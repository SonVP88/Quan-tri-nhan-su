using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Hubs;
using QTNSHRM.Models;
using QTNSHRM.Provider;

namespace QTNSHRM.Services;

public interface IPayrollService
{
    Task<IReadOnlyList<PayrollPeriodDto>> GetPeriodsAsync(CancellationToken cancellationToken = default);
    Task<PayrollPeriodDto> CreatePeriodAsync(CreatePayrollPeriodRequest request, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<PayslipDto>> GetPayslipsByPeriodAsync(int periodId, CancellationToken cancellationToken = default);
    Task<PayslipDto> GetPayslipByIdAsync(int payslipId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<PayslipDto>> CalculatePeriodAsync(int periodId, CancellationToken cancellationToken = default);
    Task<PayslipDto> UpdatePayslipAdjustmentAsync(int payslipId, UpdatePayslipAdjustmentRequest request, CancellationToken cancellationToken = default);
    Task<PayrollPeriodDto> LockPeriodAsync(int periodId, CancellationToken cancellationToken = default);
    Task<PayrollPeriodDto> PublishPeriodAsync(int periodId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<PayslipDto>> GetMyPayslipsAsync(CancellationToken cancellationToken = default);
}

public class PayrollService : IPayrollService
{
    private readonly QTNSHRMDbContext _dbContext;
    private readonly ICurrentUserProvider _currentUser;
    private readonly PayrollSettings _settings;
    private readonly IHubContext<NotificationHub>? _hubContext;
    private readonly IEmailService? _emailService;

    public PayrollService(
        QTNSHRMDbContext dbContext,
        ICurrentUserProvider currentUser,
        IOptions<PayrollSettings> settings,
        IHubContext<NotificationHub>? hubContext = null,
        IEmailService? emailService = null)
    {
        _dbContext = dbContext;
        _currentUser = currentUser;
        _settings = settings.Value;
        _hubContext = hubContext;
        _emailService = emailService;
    }

    public async Task<IReadOnlyList<PayrollPeriodDto>> GetPeriodsAsync(CancellationToken cancellationToken = default)
    {
        var periods = await _dbContext.PayrollPeriods
            .AsNoTracking()
            .Include(p => p.Payslips)
            .OrderByDescending(p => p.Year)
            .ThenByDescending(p => p.Month)
            .ToListAsync(cancellationToken);

        return periods.Select(MapPeriodDto).ToList();
    }

    public async Task<PayrollPeriodDto> CreatePeriodAsync(CreatePayrollPeriodRequest request, CancellationToken cancellationToken = default)
    {
        if (request.Month is < 1 or > 12)
            throw new AppException("Tháng phải từ 1 đến 12.");

        if (await _dbContext.PayrollPeriods.AnyAsync(p => p.Year == request.Year && p.Month == request.Month, cancellationToken))
            throw new AppException($"Kỳ lương tháng {request.Month:00}/{request.Year} đã tồn tại.", 409);

        var start = new DateOnly(request.Year, request.Month, 1);
        var end = new DateOnly(request.Year, request.Month, DateTime.DaysInMonth(request.Year, request.Month));

        var entity = new PayrollPeriod
        {
            PeriodCode = $"PAY-{request.Year}-{request.Month:00}",
            Year = request.Year,
            Month = request.Month,
            StartDate = start,
            EndDate = end,
            StandardWorkDays = request.StandardWorkDays > 0 ? request.StandardWorkDays : 22.00m,
            Status = "Open",
            CreatedAt = DateTime.UtcNow
        };

        _dbContext.PayrollPeriods.Add(entity);
        await _dbContext.SaveChangesAsync(cancellationToken);

        return MapPeriodDto(entity);
    }

    public async Task<IReadOnlyList<PayslipDto>> GetPayslipsByPeriodAsync(int periodId, CancellationToken cancellationToken = default)
    {
        var periodExists = await _dbContext.PayrollPeriods.AnyAsync(p => p.Id == periodId, cancellationToken);
        if (!periodExists)
            throw new NotFoundException($"Không tìm thấy kỳ lương Id = {periodId}.");

        var list = await _dbContext.Payslips
            .AsNoTracking()
            .Include(p => p.PayrollPeriod)
            .Include(p => p.Employee)
                .ThenInclude(e => e.Department)
            .Include(p => p.Employee)
                .ThenInclude(e => e.Position)
            .Where(p => p.PayrollPeriodId == periodId)
            .OrderBy(p => p.Employee.EmployeeCode)
            .ToListAsync(cancellationToken);

        return list.Select(MapPayslipDto).ToList();
    }

    public async Task<PayslipDto> GetPayslipByIdAsync(int payslipId, CancellationToken cancellationToken = default)
    {
        var payslip = await _dbContext.Payslips
            .AsNoTracking()
            .Include(p => p.PayrollPeriod)
            .Include(p => p.Employee)
                .ThenInclude(e => e.Department)
            .Include(p => p.Employee)
                .ThenInclude(e => e.Position)
            .FirstOrDefaultAsync(p => p.Id == payslipId, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy phiếu lương Id = {payslipId}.");

        var isPayrollAdmin = _currentUser.Role is "SuperAdmin" or "CB";
        if (!isPayrollAdmin && payslip.EmployeeId != _currentUser.EmployeeId)
            throw new ForbiddenException("Bạn không có quyền xem phiếu lương của nhân viên khác.");

        return MapPayslipDto(payslip);
    }

    public async Task<IReadOnlyList<PayslipDto>> CalculatePeriodAsync(int periodId, CancellationToken cancellationToken = default)
    {
        var period = await _dbContext.PayrollPeriods
            .FirstOrDefaultAsync(p => p.Id == periodId, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy kỳ lương Id = {periodId}.");

        if (period.Status is "Closed" or "Locked" or "Paid")
            throw new AppException("Kỳ lương đã chốt hoặc đã phát hành, không thể tính lại.");

        var employees = await _dbContext.Employees
            .Include(e => e.Contracts.Where(c => c.Status == "Active"))
            .Where(e => e.Status != "Resigned")
            .ToListAsync(cancellationToken);

        var attendanceLogs = await _dbContext.AttendanceLogs
            .AsNoTracking()
            .Where(a => a.WorkDate >= period.StartDate && a.WorkDate <= period.EndDate)
            .ToListAsync(cancellationToken);

        var existingPayslips = await _dbContext.Payslips
            .Where(p => p.PayrollPeriodId == periodId)
            .ToDictionaryAsync(p => p.EmployeeId, cancellationToken);

        foreach (var emp in employees)
        {
            var empLogs = attendanceLogs.Where(a => a.EmployeeId == emp.Id).ToList();

            decimal actualWorkDays = empLogs.Count(a => a.Status is "Present" or "Late" or "EarlyLeave" or "WFH");
            decimal paidLeaveDays = empLogs.Count(a => a.Status == "OnLeave");
            decimal unpaidLeaveDays = empLogs.Count(a => a.Status == "Absent");
            decimal otHours = empLogs.Sum(a => a.OvertimeHours);

            // If employee has no attendance logs in this period yet, assume standard workdays for base calculation or exact logs
            decimal effectiveWorkDays = actualWorkDays + paidLeaveDays;
            if (empLogs.Count == 0)
            {
                effectiveWorkDays = period.StandardWorkDays;
                actualWorkDays = period.StandardWorkDays;
            }

            var activeContract = emp.Contracts.OrderByDescending(c => c.StartDate).FirstOrDefault();
            decimal defaultAllowance = activeContract?.AllowanceAmount ?? 0m;

            if (!existingPayslips.TryGetValue(emp.Id, out var payslip))
            {
                payslip = new Payslip
                {
                    PayrollPeriodId = period.Id,
                    EmployeeId = emp.Id,
                    Allowances = defaultAllowance,
                    Bonus = 0m,
                    OtherDeductions = 0m,
                    Status = "Draft",
                    CreatedAt = DateTime.UtcNow
                };
                _dbContext.Payslips.Add(payslip);
            }

            payslip.StandardWorkDays = period.StandardWorkDays;
            payslip.ActualWorkDays = actualWorkDays;
            payslip.PaidLeaveDays = paidLeaveDays;
            payslip.UnpaidLeaveDays = unpaidLeaveDays;
            payslip.OvertimeHours = otHours;
            payslip.BaseSalary = emp.BaseSalary;

            if (payslip.Allowances == 0m && defaultAllowance > 0m)
                payslip.Allowances = defaultAllowance;

            RecalculatePayslipAmounts(payslip, emp, effectiveWorkDays, period.StandardWorkDays);
            payslip.UpdatedAt = DateTime.UtcNow;
        }

        period.Status = "Processing";
        period.UpdatedAt = DateTime.UtcNow;
        await _dbContext.SaveChangesAsync(cancellationToken);

        return await GetPayslipsByPeriodAsync(periodId, cancellationToken);
    }

    public async Task<PayslipDto> UpdatePayslipAdjustmentAsync(
        int payslipId,
        UpdatePayslipAdjustmentRequest request,
        CancellationToken cancellationToken = default)
    {
        var payslip = await _dbContext.Payslips
            .Include(p => p.PayrollPeriod)
            .Include(p => p.Employee)
                .ThenInclude(e => e.Department)
            .Include(p => p.Employee)
                .ThenInclude(e => e.Position)
            .FirstOrDefaultAsync(p => p.Id == payslipId, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy phiếu lương Id = {payslipId}.");

        if (payslip.PayrollPeriod.Status is "Closed" or "Locked" or "Paid")
            throw new AppException("Kỳ lương đã chốt, không thể chỉnh sửa phiếu lương.");

        payslip.Allowances = request.Allowances;
        payslip.Bonus = request.Bonus;
        payslip.OtherDeductions = request.OtherDeductions;
        payslip.Notes = request.Notes?.Trim();

        var effectiveDays = payslip.ActualWorkDays + payslip.PaidLeaveDays;
        RecalculatePayslipAmounts(payslip, payslip.Employee, effectiveDays, payslip.StandardWorkDays);
        payslip.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);
        return MapPayslipDto(payslip);
    }

    public async Task<PayrollPeriodDto> LockPeriodAsync(int periodId, CancellationToken cancellationToken = default)
    {
        var period = await _dbContext.PayrollPeriods
            .Include(p => p.Payslips)
            .FirstOrDefaultAsync(p => p.Id == periodId, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy kỳ lương Id = {periodId}.");

        if (period.Status == "Paid")
            throw new AppException("Kỳ lương đã phát hành.");

        period.Status = "Closed";
        period.ClosedBy = _currentUser.UserId;
        period.ClosedAt = DateTime.UtcNow;
        period.UpdatedAt = DateTime.UtcNow;

        foreach (var ps in period.Payslips)
        {
            ps.Status = "Confirmed";
            ps.UpdatedAt = DateTime.UtcNow;
        }

        await _dbContext.SaveChangesAsync(cancellationToken);
        return MapPeriodDto(period);
    }

    public async Task<PayrollPeriodDto> PublishPeriodAsync(int periodId, CancellationToken cancellationToken = default)
    {
        var period = await _dbContext.PayrollPeriods
            .Include(p => p.Payslips)
                .ThenInclude(ps => ps.Employee)
            .FirstOrDefaultAsync(p => p.Id == periodId, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy kỳ lương Id = {periodId}.");

        if (period.Payslips.Count == 0)
            throw new AppException("Chưa có phiếu lương nào trong kỳ để phát hành. Vui lòng tính lương trước.");

        period.Status = "Paid";
        period.ClosedBy ??= _currentUser.UserId;
        period.ClosedAt ??= DateTime.UtcNow;
        period.UpdatedAt = DateTime.UtcNow;

        var empIds = period.Payslips.Select(ps => ps.EmployeeId).ToList();
        var userByEmp = await _dbContext.Users
            .AsNoTracking()
            .Where(u => u.EmployeeId != null && empIds.Contains(u.EmployeeId.Value))
            .ToDictionaryAsync(u => u.EmployeeId!.Value, u => u.Id, cancellationToken);

        var createdNotifications = new List<(int UserId, Notification Notification)>();

        foreach (var ps in period.Payslips)
        {
            ps.Status = "Paid";
            ps.UpdatedAt = DateTime.UtcNow;

            if (userByEmp.TryGetValue(ps.EmployeeId, out var userId))
            {
                var notification = new Notification
                {
                    UserId = userId,
                    Title = $"Phiếu lương tháng {period.Month:00}/{period.Year} đã phát hành",
                    Message = $"Thu nhập thực lĩnh (Net): {ps.NetSalary:N0} VNĐ. Vui lòng kiểm tra tại mục Phiếu lương của tôi.",
                    Type = "Payroll",
                    ReferenceId = ps.Id,
                    ActionUrl = "/my-payslips",
                    IsRead = false,
                    CreatedAt = DateTime.UtcNow
                };
                _dbContext.Notifications.Add(notification);
                createdNotifications.Add((userId, notification));
            }
        }

        await _dbContext.SaveChangesAsync(cancellationToken);

        if (_hubContext is not null)
        {
            foreach (var (uid, n) in createdNotifications)
            {
                await _hubContext.Clients.Group($"user_{uid}").SendAsync("ReceiveNotification", new NotificationDto(
                    n.Id, n.Title, n.Message, n.Type, n.ReferenceId, n.ActionUrl, n.IsRead, n.CreatedAt), cancellationToken);
            }
        }

        if (_emailService is not null)
        {
            foreach (var ps in period.Payslips)
            {
                await _emailService.SendEmailAsync(
                    ps.Employee.Email,
                    $"[QTNSHRM] Phiếu lương tháng {period.Month:00}/{period.Year}",
                    $"<p>Xin chào <b>{ps.Employee.FullName}</b>,</p><p>Phiếu lương tháng <b>{period.Month:00}/{period.Year}</b> của bạn đã được phát hành.</p><p>Thực lĩnh (Net Salary): <b>{ps.NetSalary:N0} VNĐ</b>.</p>",
                    cancellationToken);
            }
        }

        return MapPeriodDto(period);
    }

    public async Task<IReadOnlyList<PayslipDto>> GetMyPayslipsAsync(CancellationToken cancellationToken = default)
    {
        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");

        var list = await _dbContext.Payslips
            .AsNoTracking()
            .Include(p => p.PayrollPeriod)
            .Include(p => p.Employee)
                .ThenInclude(e => e.Department)
            .Include(p => p.Employee)
                .ThenInclude(e => e.Position)
            .Where(p => p.EmployeeId == empId && (p.Status == "Confirmed" || p.Status == "Paid"))
            .OrderByDescending(p => p.PayrollPeriod.Year)
            .ThenByDescending(p => p.PayrollPeriod.Month)
            .ToListAsync(cancellationToken);

        return list.Select(MapPayslipDto).ToList();
    }

    private void RecalculatePayslipAmounts(Payslip payslip, Employee emp, decimal effectiveWorkDays, decimal standardWorkDays)
    {
        decimal stdDays = standardWorkDays > 0 ? standardWorkDays : 22m;
        decimal proratedBase = Math.Round(payslip.BaseSalary * (effectiveWorkDays / stdDays), 0);
        decimal hourlyRate = payslip.BaseSalary / (stdDays * 8m);
        decimal otPay = Math.Round(hourlyRate * payslip.OvertimeHours * _settings.OtWeekdayMultiplier, 0);

        payslip.OvertimePay = otPay;
        payslip.GrossSalary = proratedBase + payslip.Allowances + otPay + payslip.Bonus;

        // Compulsory insurance applies to Official employees (not Probation)
        if (!string.Equals(emp.Status, "Probation", StringComparison.OrdinalIgnoreCase))
        {
            decimal bhxhBase = Math.Min(payslip.BaseSalary, _settings.SocialHealthInsuranceCap);
            decimal bhtnBase = Math.Min(payslip.BaseSalary, _settings.UnemploymentInsuranceCap);

            payslip.BHXH_Employee = Math.Round(bhxhBase * _settings.BhxhEmployeeRate, 0);
            payslip.BHYT_Employee = Math.Round(bhxhBase * _settings.BhytEmployeeRate, 0);
            payslip.BHTN_Employee = Math.Round(bhtnBase * _settings.BhtnEmployeeRate, 0);

            payslip.BHXH_Employer = Math.Round(bhxhBase * _settings.BhxhEmployerRate, 0);
            payslip.BHYT_Employer = Math.Round(bhxhBase * _settings.BhytEmployerRate, 0);
            payslip.BHTN_Employer = Math.Round(bhtnBase * _settings.BhtnEmployerRate, 0);
        }
        else
        {
            payslip.BHXH_Employee = payslip.BHYT_Employee = payslip.BHTN_Employee = 0m;
            payslip.BHXH_Employer = payslip.BHYT_Employer = payslip.BHTN_Employer = 0m;
        }

        decimal empInsuranceTotal = payslip.BHXH_Employee + payslip.BHYT_Employee + payslip.BHTN_Employee;
        payslip.PersonalDeduction = _settings.PersonalDeduction;
        payslip.DependentDeduction = emp.DependentCount * _settings.DependentDeduction;

        decimal taxable = payslip.GrossSalary - empInsuranceTotal - payslip.PersonalDeduction - payslip.DependentDeduction;
        payslip.TaxableIncome = Math.Max(0m, taxable);
        payslip.PIT_Tax = CalculateProgressivePit(payslip.TaxableIncome);

        payslip.NetSalary = Math.Max(0m, payslip.GrossSalary - empInsuranceTotal - payslip.PIT_Tax - payslip.OtherDeductions);
    }

    /// <summary>
    /// Biểu thuế TNCN lũy tiến 7 bậc theo quy định Việt Nam:
    /// Bậc 1: <= 5M (5%) | Bậc 2: 5-10M (10%) | Bậc 3: 10-18M (15%) | Bậc 4: 18-32M (20%)
    /// Bậc 5: 32-52M (25%) | Bậc 6: 52-80M (30%) | Bậc 7: > 80M (35%)
    /// </summary>
    private static decimal CalculateProgressivePit(decimal taxableIncome)
    {
        if (taxableIncome <= 0m) return 0m;

        var brackets = new (decimal Limit, decimal Rate)[]
        {
            (5_000_000m, 0.05m),
            (10_000_000m, 0.10m),
            (18_000_000m, 0.15m),
            (32_000_000m, 0.20m),
            (52_000_000m, 0.25m),
            (80_000_000m, 0.30m),
            (decimal.MaxValue, 0.35m)
        };

        decimal tax = 0m;
        decimal prevLimit = 0m;

        foreach (var (limit, rate) in brackets)
        {
            if (taxableIncome <= prevLimit) break;
            decimal taxableInBracket = Math.Min(taxableIncome, limit) - prevLimit;
            tax += taxableInBracket * rate;
            prevLimit = limit;
        }

        return Math.Round(tax, 0);
    }

    private static PayrollPeriodDto MapPeriodDto(PayrollPeriod p) => new(
        p.Id,
        p.PeriodCode,
        p.Year,
        p.Month,
        p.StartDate,
        p.EndDate,
        p.StandardWorkDays,
        p.Status,
        p.ClosedAt,
        p.Payslips.Count,
        p.Payslips.Sum(ps => ps.NetSalary)
    );

    private static PayslipDto MapPayslipDto(Payslip p) => new(
        p.Id,
        p.PayrollPeriodId,
        p.PayrollPeriod.PeriodCode,
        p.PayrollPeriod.Year,
        p.PayrollPeriod.Month,
        p.EmployeeId,
        p.Employee.EmployeeCode,
        p.Employee.FullName,
        p.Employee.Department.DepartmentName,
        p.Employee.Position.PositionName,
        p.StandardWorkDays,
        p.ActualWorkDays,
        p.PaidLeaveDays,
        p.UnpaidLeaveDays,
        p.OvertimeHours,
        p.BaseSalary,
        p.Allowances,
        p.OvertimePay,
        p.Bonus,
        p.GrossSalary,
        p.BHXH_Employee,
        p.BHYT_Employee,
        p.BHTN_Employee,
        p.BHXH_Employer,
        p.BHYT_Employer,
        p.BHTN_Employer,
        p.TaxableIncome,
        p.PersonalDeduction,
        p.DependentDeduction,
        p.PIT_Tax,
        p.OtherDeductions,
        p.NetSalary,
        p.Status,
        p.Notes
    );
}

