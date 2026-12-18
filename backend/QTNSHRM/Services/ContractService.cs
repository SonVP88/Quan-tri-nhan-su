using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Models;

namespace QTNSHRM.Services;

public interface IContractService
{
    Task<IReadOnlyList<ContractDto>> GetAllAsync(int? employeeId, string? status, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<ContractDto>> GetExpiringAsync(int days = 30, CancellationToken cancellationToken = default);
    Task<ContractDto> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<ContractDto> CreateAsync(CreateContractRequest request, CancellationToken cancellationToken = default);
    Task<ContractDto> UpdateAsync(int id, UpdateContractRequest request, CancellationToken cancellationToken = default);
    Task DeleteAsync(int id, CancellationToken cancellationToken = default);
    Task<ContractDto> UpdateFileUrlAsync(int id, string fileUrl, CancellationToken cancellationToken = default);
}

public class ContractService : IContractService
{
    private readonly QTNSHRMDbContext _dbContext;

    public ContractService(QTNSHRMDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    public async Task<IReadOnlyList<ContractDto>> GetAllAsync(int? employeeId, string? status, CancellationToken cancellationToken = default)
    {
        var query = _dbContext.Contracts
            .AsNoTracking()
            .Include(c => c.Employee)
                .ThenInclude(e => e.Department)
            .AsQueryable();

        if (employeeId.HasValue)
            query = query.Where(c => c.EmployeeId == employeeId.Value);

        if (!string.IsNullOrWhiteSpace(status))
            query = query.Where(c => c.Status == status.Trim());

        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var list = await query.OrderByDescending(c => c.StartDate).ToListAsync(cancellationToken);

        return list.Select(c => MapDto(c, today)).ToList();
    }

    public async Task<IReadOnlyList<ContractDto>> GetExpiringAsync(int days = 30, CancellationToken cancellationToken = default)
    {
        days = Math.Clamp(days, 1, 365);
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var threshold = today.AddDays(days);

        var list = await _dbContext.Contracts
            .AsNoTracking()
            .Include(c => c.Employee)
                .ThenInclude(e => e.Department)
            .Where(c => c.Status == "Active" && c.EndDate != null && c.EndDate <= threshold)
            .OrderBy(c => c.EndDate)
            .ToListAsync(cancellationToken);

        return list.Select(c => MapDto(c, today)).ToList();
    }

    public async Task<ContractDto> GetByIdAsync(int id, CancellationToken cancellationToken = default)
    {
        var contract = await _dbContext.Contracts
            .AsNoTracking()
            .Include(c => c.Employee)
                .ThenInclude(e => e.Department)
            .FirstOrDefaultAsync(c => c.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy hợp đồng với Id = {id}.");

        return MapDto(contract, DateOnly.FromDateTime(DateTime.UtcNow));
    }

    public async Task<ContractDto> CreateAsync(CreateContractRequest request, CancellationToken cancellationToken = default)
    {
        if (await _dbContext.Contracts.AnyAsync(c => c.ContractNumber == request.ContractNumber.Trim(), cancellationToken))
            throw new AppException($"Số hợp đồng '{request.ContractNumber}' đã tồn tại.", 409);

        var empExists = await _dbContext.Employees.AnyAsync(e => e.Id == request.EmployeeId, cancellationToken);
        if (!empExists)
            throw new NotFoundException($"Không tìm thấy nhân viên với Id = {request.EmployeeId}.");

        await ValidateContractDatesAsync(null, request.EmployeeId, request.StartDate, request.EndDate, request.Status, cancellationToken);

        var entity = new Contract
        {
            ContractNumber = request.ContractNumber.Trim(),
            EmployeeId = request.EmployeeId,
            ContractType = request.ContractType,
            StartDate = request.StartDate,
            EndDate = request.EndDate,
            BaseSalary = request.BaseSalary,
            AllowanceAmount = request.AllowanceAmount,
            SignedDate = request.SignedDate,
            Status = request.Status,
            Notes = request.Notes?.Trim(),
            CreatedAt = DateTime.UtcNow
        };

        _dbContext.Contracts.Add(entity);
        await _dbContext.SaveChangesAsync(cancellationToken);

        return await GetByIdAsync(entity.Id, cancellationToken);
    }

    public async Task<ContractDto> UpdateAsync(int id, UpdateContractRequest request, CancellationToken cancellationToken = default)
    {
        var entity = await _dbContext.Contracts.FirstOrDefaultAsync(c => c.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy hợp đồng với Id = {id}.");

        await ValidateContractDatesAsync(id, entity.EmployeeId, request.StartDate, request.EndDate, request.Status, cancellationToken);

        entity.ContractType = request.ContractType;
        entity.StartDate = request.StartDate;
        entity.EndDate = request.EndDate;
        entity.BaseSalary = request.BaseSalary;
        entity.AllowanceAmount = request.AllowanceAmount;
        entity.SignedDate = request.SignedDate;
        entity.Status = request.Status;
        entity.Notes = request.Notes?.Trim();
        entity.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);
        return await GetByIdAsync(entity.Id, cancellationToken);
    }

    private async Task ValidateContractDatesAsync(int? excludeContractId, int employeeId, DateOnly startDate, DateOnly? endDate, string status, CancellationToken ct)
    {
        if (endDate.HasValue && endDate.Value <= startDate)
            throw new BusinessValidationException("endDate", "Ngày kết thúc hợp đồng phải sau ngày bắt đầu.");

        if (!string.Equals(status, "Active", StringComparison.OrdinalIgnoreCase))
            return;

        var newEnd = endDate ?? DateOnly.MaxValue;
        var hasOverlap = await _dbContext.Contracts.AsNoTracking()
            .Where(c => c.EmployeeId == employeeId && c.Status == "Active" && (!excludeContractId.HasValue || c.Id != excludeContractId.Value))
            .AnyAsync(c => c.StartDate <= newEnd && (c.EndDate ?? DateOnly.MaxValue) >= startDate, ct);
        if (hasOverlap)
            throw new BusinessValidationException("startDate", "Khoảng thời gian hợp đồng bị chồng lấn với hợp đồng đang hiệu lực.");
    }

    public async Task DeleteAsync(int id, CancellationToken cancellationToken = default)
    {
        var entity = await _dbContext.Contracts.FirstOrDefaultAsync(c => c.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy hợp đồng với Id = {id}.");

        _dbContext.Contracts.Remove(entity);
        await _dbContext.SaveChangesAsync(cancellationToken);
    }

    public async Task<ContractDto> UpdateFileUrlAsync(int id, string fileUrl, CancellationToken cancellationToken = default)
    {
        var entity = await _dbContext.Contracts.FirstOrDefaultAsync(c => c.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy hợp đồng với Id = {id}.");

        entity.FileUrl = fileUrl;
        entity.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);
        return await GetByIdAsync(entity.Id, cancellationToken);
    }

    private static ContractDto MapDto(Contract c, DateOnly today)
    {
        int? daysRemaining = c.EndDate.HasValue
            ? c.EndDate.Value.DayNumber - today.DayNumber
            : null;

        return new ContractDto(
            c.Id,
            c.ContractNumber,
            c.EmployeeId,
            c.Employee.EmployeeCode,
            c.Employee.FullName,
            c.Employee.Department.DepartmentName,
            c.ContractType,
            c.StartDate,
            c.EndDate,
            c.BaseSalary,
            c.AllowanceAmount,
            c.SignedDate,
            c.Status,
            c.FileUrl,
            c.Notes,
            daysRemaining
        );
    }
}

