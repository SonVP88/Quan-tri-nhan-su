using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Models;
using QTNSHRM.Provider;

namespace QTNSHRM.Services;

public interface ILeaveService
{
    Task<IReadOnlyList<LeaveTypeDto>> GetLeaveTypesAsync(CancellationToken cancellationToken = default);
    Task<LeaveTypeDto> CreateLeaveTypeAsync(CreateLeaveTypeRequest request, CancellationToken cancellationToken = default);
    Task<LeaveTypeDto> UpdateLeaveTypeAsync(int id, UpdateLeaveTypeRequest request, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<LeaveBalanceDto>> GetBalancesAsync(int? employeeId, int? year, bool all = false, CancellationToken cancellationToken = default);
    Task<LeaveBalanceDto> AdjustBalanceAsync(AdjustLeaveBalanceRequest request, CancellationToken cancellationToken = default);
    Task<ValidateLeaveBalanceResponse> ValidateBalanceAsync(int employeeId, int leaveTypeId, decimal requestedDays, int? year, CancellationToken cancellationToken = default);
}

public class LeaveService : ILeaveService
{
    private readonly QTNSHRMDbContext _dbContext;
    private readonly ICurrentUserProvider _currentUser;

    public LeaveService(QTNSHRMDbContext dbContext, ICurrentUserProvider currentUser)
    {
        _dbContext = dbContext;
        _currentUser = currentUser;
    }

    public async Task<IReadOnlyList<LeaveTypeDto>> GetLeaveTypesAsync(CancellationToken cancellationToken = default)
    {
        return await _dbContext.LeaveTypes
            .AsNoTracking()
            .OrderBy(lt => lt.Id)
            .Select(lt => new LeaveTypeDto(
                lt.Id,
                lt.LeaveTypeCode,
                lt.LeaveTypeName,
                lt.DefaultDaysPerYear,
                lt.IsPaid,
                lt.RequiresAttachment,
                lt.Description,
                lt.IsActive
            ))
            .ToListAsync(cancellationToken);
    }

    public async Task<LeaveTypeDto> CreateLeaveTypeAsync(CreateLeaveTypeRequest request, CancellationToken cancellationToken = default)
    {
        var code = request.LeaveTypeCode.Trim().ToUpperInvariant();
        if (await _dbContext.LeaveTypes.AnyAsync(lt => lt.LeaveTypeCode == code, cancellationToken))
            throw new AppException($"Mã loại phép '{code}' đã tồn tại.", 409);

        var entity = new LeaveType
        {
            LeaveTypeCode = code,
            LeaveTypeName = request.LeaveTypeName.Trim(),
            DefaultDaysPerYear = request.DefaultDaysPerYear,
            IsPaid = request.IsPaid,
            RequiresAttachment = request.RequiresAttachment,
            Description = request.Description?.Trim(),
            IsActive = true,
            CreatedAt = DateTime.UtcNow
        };

        _dbContext.LeaveTypes.Add(entity);
        await _dbContext.SaveChangesAsync(cancellationToken);

        return new LeaveTypeDto(entity.Id, entity.LeaveTypeCode, entity.LeaveTypeName, entity.DefaultDaysPerYear, entity.IsPaid, entity.RequiresAttachment, entity.Description, entity.IsActive);
    }

    public async Task<LeaveTypeDto> UpdateLeaveTypeAsync(int id, UpdateLeaveTypeRequest request, CancellationToken cancellationToken = default)
    {
        var entity = await _dbContext.LeaveTypes.FirstOrDefaultAsync(lt => lt.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy loại phép với Id = {id}.");

        entity.LeaveTypeName = request.LeaveTypeName.Trim();
        entity.DefaultDaysPerYear = request.DefaultDaysPerYear;
        entity.IsPaid = request.IsPaid;
        entity.RequiresAttachment = request.RequiresAttachment;
        entity.Description = request.Description?.Trim();
        entity.IsActive = request.IsActive;

        await _dbContext.SaveChangesAsync(cancellationToken);
        return new LeaveTypeDto(entity.Id, entity.LeaveTypeCode, entity.LeaveTypeName, entity.DefaultDaysPerYear, entity.IsPaid, entity.RequiresAttachment, entity.Description, entity.IsActive);
    }

    public async Task<IReadOnlyList<LeaveBalanceDto>> GetBalancesAsync(int? employeeId, int? year, bool all = false, CancellationToken cancellationToken = default)
    {
        var targetYear = year ?? DateTime.UtcNow.Year;
        var targetEmpId = all ? null : (employeeId ?? _currentUser.EmployeeId);

        var query = _dbContext.LeaveBalances
            .AsNoTracking()
            .Include(lb => lb.Employee)
            .Include(lb => lb.LeaveType)
            .Where(lb => lb.Year == targetYear);

        if (targetEmpId.HasValue)
        {
            query = query.Where(lb => lb.EmployeeId == targetEmpId.Value);
        }

        var list = await query.OrderBy(lb => lb.Employee.EmployeeCode).ThenBy(lb => lb.LeaveTypeId).ToListAsync(cancellationToken);

        return list.Select(lb => new LeaveBalanceDto(
            lb.Id,
            lb.EmployeeId,
            lb.Employee.EmployeeCode,
            lb.Employee.FullName,
            lb.LeaveTypeId,
            lb.LeaveType.LeaveTypeCode,
            lb.LeaveType.LeaveTypeName,
            lb.LeaveType.IsPaid,
            lb.Year,
            lb.TotalDays,
            lb.UsedDays,
            lb.PendingDays,
            lb.TotalDays - lb.UsedDays - lb.PendingDays
        )).ToList();
    }

    public async Task<LeaveBalanceDto> AdjustBalanceAsync(AdjustLeaveBalanceRequest request, CancellationToken cancellationToken = default)
    {
        var entity = await _dbContext.LeaveBalances
            .Include(lb => lb.Employee)
            .Include(lb => lb.LeaveType)
            .FirstOrDefaultAsync(lb =>
                lb.EmployeeId == request.EmployeeId &&
                lb.LeaveTypeId == request.LeaveTypeId &&
                lb.Year == request.Year, cancellationToken);

        if (entity is null)
        {
            entity = new LeaveBalance
            {
                EmployeeId = request.EmployeeId,
                LeaveTypeId = request.LeaveTypeId,
                Year = request.Year,
                TotalDays = request.TotalDays,
                UsedDays = 0m,
                PendingDays = 0m,
                UpdatedAt = DateTime.UtcNow
            };
            _dbContext.LeaveBalances.Add(entity);
            await _dbContext.SaveChangesAsync(cancellationToken);

            entity = await _dbContext.LeaveBalances
                .AsNoTracking()
                .Include(lb => lb.Employee)
                .Include(lb => lb.LeaveType)
                .FirstAsync(lb => lb.Id == entity.Id, cancellationToken);
        }
        else
        {
            entity.TotalDays = request.TotalDays;
            entity.UpdatedAt = DateTime.UtcNow;
            await _dbContext.SaveChangesAsync(cancellationToken);
        }

        return new LeaveBalanceDto(
            entity.Id,
            entity.EmployeeId,
            entity.Employee.EmployeeCode,
            entity.Employee.FullName,
            entity.LeaveTypeId,
            entity.LeaveType.LeaveTypeCode,
            entity.LeaveType.LeaveTypeName,
            entity.LeaveType.IsPaid,
            entity.Year,
            entity.TotalDays,
            entity.UsedDays,
            entity.PendingDays,
            entity.TotalDays - entity.UsedDays - entity.PendingDays
        );
    }

    public async Task<ValidateLeaveBalanceResponse> ValidateBalanceAsync(
        int employeeId,
        int leaveTypeId,
        decimal requestedDays,
        int? year,
        CancellationToken cancellationToken = default)
    {
        if (requestedDays <= 0)
            return new ValidateLeaveBalanceResponse(false, "Số ngày nghỉ phải lớn hơn 0.", 0m);

        var leaveType = await _dbContext.LeaveTypes
            .AsNoTracking()
            .FirstOrDefaultAsync(lt => lt.Id == leaveTypeId, cancellationToken)
            ?? throw new NotFoundException("Loại phép không tồn tại.");

        // Unpaid leave is not constrained by remaining leave balance
        if (!leaveType.IsPaid || string.Equals(leaveType.LeaveTypeCode, "UNPAID", StringComparison.OrdinalIgnoreCase))
        {
            return new ValidateLeaveBalanceResponse(true, "Nghỉ không lương hợp lệ.", 0m);
        }

        var targetYear = year ?? DateTime.UtcNow.Year;
        var balance = await _dbContext.LeaveBalances
            .AsNoTracking()
            .FirstOrDefaultAsync(lb =>
                lb.EmployeeId == employeeId &&
                lb.LeaveTypeId == leaveTypeId &&
                lb.Year == targetYear, cancellationToken);

        decimal remaining = balance is not null
            ? balance.TotalDays - balance.UsedDays - balance.PendingDays
            : 0m;

        if (requestedDays > remaining)
        {
            return new ValidateLeaveBalanceResponse(
                false,
                $"Số ngày xin nghỉ ({requestedDays} ngày) vượt quá quỹ phép còn lại ({remaining} ngày) của loại '{leaveType.LeaveTypeName}'.",
                remaining
            );
        }

        return new ValidateLeaveBalanceResponse(true, $"Hợp lệ (còn {remaining} ngày phép).", remaining);
    }
}

