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
    Task<ContractDto> RenewAsync(int id, RenewContractRequest request, CancellationToken cancellationToken = default);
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

        var today = DateOnly.FromDateTime(VietnamTimeHelper.Now());
        var list = await query.OrderByDescending(c => c.StartDate).ToListAsync(cancellationToken);

        return await MapListAsync(list, today, cancellationToken);
    }

    private async Task<IReadOnlyList<ContractDto>> MapListAsync(List<Contract> list, DateOnly today, CancellationToken cancellationToken)
    {
        var employeeIds = list.Select(c => c.EmployeeId).Distinct().ToList();
        var latestStart = (await _dbContext.Contracts.AsNoTracking()
                .Where(c => employeeIds.Contains(c.EmployeeId) && (c.Status == "Active" || c.Status == "Draft"))
                .Select(c => new { c.EmployeeId, c.StartDate })
                .ToListAsync(cancellationToken))
            .GroupBy(c => c.EmployeeId)
            .ToDictionary(g => g.Key, g => g.Max(c => c.StartDate));
        return list.Select(c => MapDto(c, today) with
        {
            HasSuccessor = latestStart.TryGetValue(c.EmployeeId, out var start) && start > c.StartDate
        }).ToList();
    }

    public async Task<IReadOnlyList<ContractDto>> GetExpiringAsync(int days = 30, CancellationToken cancellationToken = default)
    {
        days = Math.Clamp(days, 1, 365);
        var today = DateOnly.FromDateTime(VietnamTimeHelper.Now());
        var threshold = today.AddDays(days);

        var list = await _dbContext.Contracts
            .AsNoTracking()
            .Include(c => c.Employee)
                .ThenInclude(e => e.Department)
            .Where(c => c.Status == "Active" && c.EndDate != null && c.EndDate <= threshold && c.Employee.Status != "Resigned")
            .OrderBy(c => c.EndDate)
            .ToListAsync(cancellationToken);

        // Người đã có hợp đồng kế tiếp thì không cần nhắc nữa.
        return (await MapListAsync(list, today, cancellationToken)).Where(c => !c.HasSuccessor).ToList();
    }

    public async Task<ContractDto> GetByIdAsync(int id, CancellationToken cancellationToken = default)
    {
        var contract = await _dbContext.Contracts
            .AsNoTracking()
            .Include(c => c.Employee)
                .ThenInclude(e => e.Department)
            .FirstOrDefaultAsync(c => c.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy hợp đồng mã {id}.");

        return MapDto(contract, DateOnly.FromDateTime(VietnamTimeHelper.Now()));
    }

    public async Task<ContractDto> CreateAsync(CreateContractRequest request, CancellationToken cancellationToken = default)
    {
        if (await _dbContext.Contracts.AnyAsync(c => c.ContractNumber == request.ContractNumber.Trim(), cancellationToken))
            throw new AppException($"Số hợp đồng '{request.ContractNumber}' đã tồn tại.", 409);

        var empExists = await _dbContext.Employees.AnyAsync(e => e.Id == request.EmployeeId, cancellationToken);
        if (!empExists)
            throw new NotFoundException($"Không tìm thấy nhân viên mã {request.EmployeeId}.");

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
            ?? throw new NotFoundException($"Không tìm thấy hợp đồng mã {id}.");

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

    /// <summary>Tạo hợp đồng kế tiếp. Hợp đồng cũ giữ hiệu lực đến hết ngày kết thúc của nó.</summary>
    public async Task<ContractDto> RenewAsync(int id, RenewContractRequest request, CancellationToken cancellationToken = default)
    {
        var old = await _dbContext.Contracts.AsNoTracking().Include(c => c.Employee).FirstOrDefaultAsync(c => c.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy hợp đồng mã {id}.");

        if (old.Status is not ("Active" or "Expired"))
            throw new AppException("Chỉ gia hạn được hợp đồng đang hiệu lực hoặc đã hết hạn.");
        if (old.EndDate is null)
            throw new AppException("Hợp đồng không xác định thời hạn không cần gia hạn.");
        if (old.Employee.Status == "Resigned" || old.Employee.TerminationDate.HasValue)
            throw new AppException("Nhân viên đã nghỉ hoặc đã được duyệt nghỉ việc, không thể gia hạn hợp đồng.");
        if (await _dbContext.Contracts.AnyAsync(c => c.EmployeeId == old.EmployeeId && c.StartDate > old.StartDate
                && (c.Status == "Active" || c.Status == "Draft"), cancellationToken))
            throw new AppException("Hợp đồng này đã được gia hạn trước đó.", 409);
        if (string.IsNullOrWhiteSpace(request.ContractNumber) || request.ContractNumber.Trim().Length > 50)
            throw new BusinessValidationException("contractNumber", "Số hợp đồng phải có từ 1 đến 50 ký tự.");
        if (request.ContractType is not ("FixedTerm" or "Indefinite"))
            throw new BusinessValidationException("contractType", "Hợp đồng gia hạn phải là loại xác định thời hạn hoặc không xác định thời hạn.");
        if (request.BaseSalary < 0 || request.AllowanceAmount < 0)
            throw new BusinessValidationException("baseSalary", "Lương và phụ cấp không được âm.");
        if (request.StartDate <= old.EndDate.Value)
            throw new BusinessValidationException("startDate", $"Ngày bắt đầu phải sau ngày kết thúc hợp đồng cũ ({old.EndDate:dd/MM/yyyy}).");

        if (request.ContractType == "FixedTerm")
        {
            if (!request.EndDate.HasValue)
                throw new BusinessValidationException("endDate", "Hợp đồng xác định thời hạn phải có ngày kết thúc.");
            // Điều 20 Bộ luật Lao động 2019
            if (request.EndDate.Value >= request.StartDate.AddMonths(36))
                throw new BusinessValidationException("endDate", "Hợp đồng xác định thời hạn không được quá 36 tháng.");
            var fixedTerms = await _dbContext.Contracts.CountAsync(c => c.EmployeeId == old.EmployeeId
                && c.ContractType == "FixedTerm" && c.Status != "Draft", cancellationToken);
            if (fixedTerms >= 2)
                throw new BusinessValidationException("contractType", "Nhân viên đã ký 2 hợp đồng xác định thời hạn, lần này phải ký loại không xác định thời hạn.");
        }

        return await CreateAsync(new CreateContractRequest(
            request.ContractNumber,
            old.EmployeeId,
            request.ContractType,
            request.StartDate,
            request.ContractType == "Indefinite" ? null : request.EndDate,
            request.BaseSalary,
            request.AllowanceAmount,
            request.SignedDate,
            "Active",
            string.IsNullOrWhiteSpace(request.Notes) ? $"Gia hạn từ hợp đồng {old.ContractNumber}" : request.Notes), cancellationToken);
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
            ?? throw new NotFoundException($"Không tìm thấy hợp đồng mã {id}.");

        _dbContext.Contracts.Remove(entity);
        await _dbContext.SaveChangesAsync(cancellationToken);
    }

    public async Task<ContractDto> UpdateFileUrlAsync(int id, string fileUrl, CancellationToken cancellationToken = default)
    {
        var entity = await _dbContext.Contracts.FirstOrDefaultAsync(c => c.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy hợp đồng mã {id}.");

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
            daysRemaining,
            EmployeeAvatarUrl: c.Employee.AvatarUrl
        );
    }
}

