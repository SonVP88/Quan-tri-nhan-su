using System.Text.Json;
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
    Task<PayrollPeriodDto> SubmitPeriodAsync(int periodId, CancellationToken cancellationToken = default);
    Task<PayrollPeriodDto> ApprovePeriodAsync(int periodId, string? comment, CancellationToken cancellationToken = default);
    Task<PayrollPeriodDto> RejectPeriodAsync(int periodId, string? comment, CancellationToken cancellationToken = default);
    Task<PayrollPeriodDto> LockPeriodAsync(int periodId, CancellationToken cancellationToken = default);
    Task<PayrollPeriodDto> PublishPeriodAsync(int periodId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<PayslipDto>> GetMyPayslipsAsync(CancellationToken cancellationToken = default);
    Task<PayslipDto> SubmitPayslipFeedbackAsync(int payslipId, PayslipFeedbackRequest request, CancellationToken cancellationToken = default);
}

public class PayrollService : IPayrollService
{
    private readonly QTNSHRMDbContext _dbContext;
    private readonly ICurrentUserProvider _currentUser;
    private readonly PayrollSettings _settings;
    private readonly IHubContext<NotificationHub>? _hubContext;
    private readonly IEmailService? _emailService;
    private readonly ISystemSettingService? _settingService;
    private readonly IMessageLocalizer? _localizer;
    private readonly IOutboxService? _outbox;

    public PayrollService(
        QTNSHRMDbContext dbContext,
        ICurrentUserProvider currentUser,
        IOptions<PayrollSettings> settings,
        IHubContext<NotificationHub>? hubContext = null,
        IEmailService? emailService = null,
        ISystemSettingService? settingService = null,
        IMessageLocalizer? localizer = null,
        IOutboxService? outbox = null)
    {
        _dbContext = dbContext;
        _currentUser = currentUser;
        _settings = settings.Value;
        _hubContext = hubContext;
        _emailService = emailService;
        _settingService = settingService;
        _localizer = localizer;
        _outbox = outbox;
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
            throw new BusinessValidationException("month", "Tháng phải từ 1 đến 12.");

        var nowVn = VietnamTimeHelper.Now();
        if (new DateOnly(request.Year, request.Month, 1) > new DateOnly(nowVn.Year, nowVn.Month, 1))
            throw new BusinessValidationException("month", "Không thể tạo hoặc tính kỳ lương cho tháng ở tương lai.");

        var periodType = string.Equals(request.PeriodType, "Bonus", StringComparison.OrdinalIgnoreCase)
            ? "Bonus"
            : "Monthly";

        if (await _dbContext.PayrollPeriods.AnyAsync(p => p.Year == request.Year && p.Month == request.Month && p.PeriodType == periodType, cancellationToken))
            throw new AppException($"Kỳ {(periodType == "Bonus" ? "thưởng" : "lương")} tháng {request.Month:00}/{request.Year} đã tồn tại.", 409);

        var start = new DateOnly(request.Year, request.Month, 1);
        var end = new DateOnly(request.Year, request.Month, DateTime.DaysInMonth(request.Year, request.Month));

        var entity = new PayrollPeriod
        {
            PeriodCode = periodType == "Bonus" ? $"BONUS-{request.Year}-{request.Month:00}" : $"PAY-{request.Year}-{request.Month:00}",
            PeriodType = periodType,
            Year = request.Year,
            Month = request.Month,
            StartDate = start,
            EndDate = end,
            StandardWorkDays = request.StandardWorkDays > 0 ? request.StandardWorkDays : 22.00m,
            Status = "Draft",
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

        var isPayrollAdmin = HasPerm(Permissions.PayrollManage) || HasPerm(Permissions.PayrollApprove);
        if (!isPayrollAdmin && payslip.EmployeeId != _currentUser.EmployeeId)
            throw new ForbiddenException("Bạn không có quyền xem phiếu lương của nhân viên khác.");

        if (!isPayrollAdmin && payslip.PayrollPeriod.Status is not ("Paid" or "TaxFiled"))
            throw new ForbiddenException("Phiếu lương chưa được phát hành.");

        return MapPayslipDto(payslip);
    }

    public async Task<IReadOnlyList<PayslipDto>> CalculatePeriodAsync(int periodId, CancellationToken cancellationToken = default)
    {
        var period = await _dbContext.PayrollPeriods
            .FirstOrDefaultAsync(p => p.Id == periodId, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy kỳ lương Id = {periodId}.");

        if (period.Status is "PendingApproval" or "Approved" or "Closed" or "Locked" or "Paid")
            throw new BusinessValidationException("periodId", "Kỳ lương đang chờ duyệt, đã duyệt hoặc đã chốt/phát hành, không thể tính lại.");

        var nowVn = VietnamTimeHelper.Now();
        if (new DateOnly(period.Year, period.Month, 1) > new DateOnly(nowVn.Year, nowVn.Month, 1))
            throw new BusinessValidationException("month", "Không thể tạo hoặc tính kỳ lương cho tháng ở tương lai.");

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

        var probationPassedHistories = await _dbContext.EmployeeHistories
            .AsNoTracking()
            .Where(h => h.EventType == "ProbationPassed" &&
                        h.EffectiveDate >= period.StartDate &&
                        h.EffectiveDate <= period.EndDate)
            .ToListAsync(cancellationToken);

        var payrollRules = await GetPayrollRulesAsync(cancellationToken);
        if (payrollRules.RequireLockedAttendance)
        {
            var isAttendanceLocked = await _dbContext.AttendancePeriods
                .AsNoTracking()
                .AnyAsync(ap => ap.Year == period.Year && ap.Month == period.Month && ap.Status == "Locked", cancellationToken);
            if (!isAttendanceLocked)
                throw new AppException(
                    _localizer?.Get("Payroll.AttendanceNotLocked", period.Month, period.Year)
                    ?? $"Bảng công tháng {period.Month:00}/{period.Year} chưa được chốt (Locked). Vui lòng hoàn tất đối soát & chốt công trước khi tính lương.");
        }

        var salaryHistories = await _dbContext.EmployeeSalaryHistories
            .AsNoTracking()
            .Where(h => h.EffectiveDate <= period.EndDate)
            .OrderBy(h => h.EffectiveDate)
            .ThenBy(h => h.Id)
            .ToListAsync(cancellationToken);
        var attRules = _settingService is not null
            ? await _settingService.GetAsync<AttendanceRulesSettings>(SettingKeys.AttendanceRules, cancellationToken)
            : new AttendanceRulesSettings();
        var holidayDates = attRules.Holidays
            .Select(h => DateOnly.TryParse(h.Date, out var dt) ? dt : (DateOnly?)null)
            .Where(d => d.HasValue)
            .Select(d => d!.Value)
            .ToHashSet();

        foreach (var emp in employees)
        {
            var empLogs = attendanceLogs.Where(a => a.EmployeeId == emp.Id).ToList();

            decimal actualWorkDays = empLogs.Count(a => a.Status is "Present" or "Late" or "EarlyLeave" or "WFH");
            decimal paidLeaveDays = empLogs.Count(a => a.Status == "OnLeave");
            decimal unpaidLeaveDays = empLogs.Count(a => a.Status == "Absent");
            decimal otWeekdayHours = empLogs.Where(a => !holidayDates.Contains(a.WorkDate) && a.WorkDate.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday)).Sum(a => a.OvertimeHours);
            decimal otWeekendHours = empLogs.Where(a => !holidayDates.Contains(a.WorkDate) && a.WorkDate.DayOfWeek is (DayOfWeek.Saturday or DayOfWeek.Sunday)).Sum(a => a.OvertimeHours);
            decimal otHolidayHours = empLogs.Where(a => holidayDates.Contains(a.WorkDate)).Sum(a => a.OvertimeHours);
            decimal otHours = otWeekdayHours + otWeekendHours + otHolidayHours;
            decimal totalHours = empLogs.Sum(a => a.WorkHours);

            decimal effectiveWorkDays = actualWorkDays + paidLeaveDays;
            if (empLogs.Count == 0)
            {
                effectiveWorkDays = period.StandardWorkDays;
                actualWorkDays = period.StandardWorkDays;
                totalHours = period.StandardWorkDays * 8m;
            }

            // Mid-month proration if EmployeeSalaryHistories or ProbationPassed has transition in this period
            decimal? probationDaysOverride = null;
            decimal? officialDaysOverride = null;
            SplitSegmentInput? splitSegment = null;

            var empHistories = salaryHistories.Where(h => h.EmployeeId == emp.Id).ToList();
            var midTransition = empHistories
                .Where(h => h.EffectiveDate > period.StartDate && h.EffectiveDate <= period.EndDate)
                .OrderByDescending(h => h.EffectiveDate)
                .FirstOrDefault();

            if (midTransition is not null)
            {
                var preHistory = empHistories
                    .Where(h => h.EffectiveDate < midTransition.EffectiveDate)
                    .OrderByDescending(h => h.EffectiveDate)
                    .FirstOrDefault();

                decimal seg1Days;
                decimal seg2Days;
                if (empLogs.Count > 0)
                {
                    seg1Days = empLogs.Count(a => a.WorkDate < midTransition.EffectiveDate && a.Status is "Present" or "Late" or "EarlyLeave" or "WFH" or "OnLeave");
                    seg2Days = Math.Max(0m, effectiveWorkDays - seg1Days);
                }
                else
                {
                    decimal preDays = 0m;
                    decimal postDays = 0m;
                    for (var dt = period.StartDate; dt <= period.EndDate; dt = dt.AddDays(1))
                    {
                        if (dt.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday) continue;
                        if (dt < midTransition.EffectiveDate) preDays += 1m;
                        else postDays += 1m;
                    }
                    var totalCal = preDays + postDays;
                    seg1Days = totalCal > 0 ? Math.Round(effectiveWorkDays * (preDays / totalCal), 2) : 0m;
                    seg2Days = Math.Max(0m, effectiveWorkDays - seg1Days);
                }

                splitSegment = new SplitSegmentInput(
                    Seg1From: period.StartDate,
                    Seg1To: midTransition.EffectiveDate.AddDays(-1),
                    Seg1Status: preHistory?.EmploymentStatus ?? "Probation",
                    Seg1BaseSalary: preHistory?.BaseSalary ?? emp.BaseSalary,
                    Seg1WorkedDays: seg1Days,
                    Seg2From: midTransition.EffectiveDate,
                    Seg2To: period.EndDate,
                    Seg2Status: midTransition.EmploymentStatus,
                    Seg2BaseSalary: midTransition.BaseSalary,
                    Seg2InsuranceSalary: midTransition.InsuranceSalary,
                    Seg2WorkedDays: seg2Days
                );
            }
            else
            {
                var passedHistory = probationPassedHistories
                    .Where(h => h.EmployeeId == emp.Id)
                    .OrderByDescending(h => h.EffectiveDate)
                    .FirstOrDefault();
                if (passedHistory is not null)
                {
                    if (empLogs.Count > 0)
                    {
                        probationDaysOverride = empLogs.Count(a => a.WorkDate < passedHistory.EffectiveDate && a.Status is "Present" or "Late" or "EarlyLeave" or "WFH" or "OnLeave");
                        officialDaysOverride = Math.Max(0m, effectiveWorkDays - probationDaysOverride.Value);
                    }
                    else
                    {
                        decimal preDays = 0m;
                        decimal postDays = 0m;
                        for (var dt = period.StartDate; dt <= period.EndDate; dt = dt.AddDays(1))
                        {
                            if (dt.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday) continue;
                            if (dt < passedHistory.EffectiveDate) preDays += 1m;
                            else postDays += 1m;
                        }
                        var totalCal = preDays + postDays;
                        if (totalCal > 0)
                        {
                            probationDaysOverride = Math.Round(effectiveWorkDays * (preDays / totalCal), 2);
                            officialDaysOverride = Math.Max(0m, effectiveWorkDays - probationDaysOverride.Value);
                        }
                    }
                }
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

            RecalculatePayslipAmounts(payslip, emp, effectiveWorkDays, period.StandardWorkDays, payrollRules, totalHours, probationDaysOverride, officialDaysOverride, otWeekdayHours, otWeekendHours, otHolidayHours, splitSegment);

            // Populate extended Tax & Employer Cost fields from TaxInsurancePolicies / Adjustments / Verified Dependents
            var activePolicy = await _dbContext.TaxInsurancePolicies.AsNoTracking()
                .Where(p => p.IsActive && p.EffectiveFrom <= period.EndDate)
                .OrderByDescending(p => p.EffectiveFrom).ThenByDescending(p => p.Id)
                .FirstOrDefaultAsync(cancellationToken);
            if (activePolicy is not null)
            {
                if (period.PolicyId != activePolicy.Id)
                {
                    period.PolicyId = activePolicy.Id;
                    period.PolicySnapshotJson = JsonSerializer.Serialize(TaxCalculationEngine.ToSnapshot(activePolicy));
                }
            }

            var verifiedDepsCount = await _dbContext.EmployeeDependents.AsNoTracking()
                .CountAsync(d => d.EmployeeId == emp.Id && d.VerificationStatus == "Verified"
                    && d.EffectiveFrom <= period.EndDate
                    && (d.EffectiveTo == null || d.EffectiveTo >= period.StartDate), cancellationToken);
            var appliedDeps = Math.Max(emp.DependentCount, verifiedDepsCount);
            var empTaxProfile = await _dbContext.EmployeeTaxProfiles.AsNoTracking()
                .FirstOrDefaultAsync(t => t.EmployeeId == emp.Id, cancellationToken);
            bool hasVerifiedC08 = empTaxProfile is { HasCommitment08: true, VerificationStatus: "Verified" }
                && empTaxProfile.Commitment08Year == period.Year
                && !string.IsNullOrWhiteSpace(empTaxProfile.TaxCode);

            decimal ot100Pay = emp.BaseSalary > 0 && period.StandardWorkDays > 0
                ? Math.Round((emp.BaseSalary / (period.StandardWorkDays * 8m)) * otHours, 0)
                : 0m;
            decimal otTaxExempt = Math.Max(0m, payslip.OvertimePay - ot100Pay);
            payslip.OtTaxExemptAmount = otTaxExempt;
            payslip.TaxExemptIncome = otTaxExempt;
            payslip.DependentsAppliedCount = appliedDeps;
            payslip.TotalDeductionsForTax = payslip.BHXH_Employee + payslip.BHYT_Employee + payslip.BHTN_Employee + payslip.PersonalDeduction + payslip.DependentDeduction;
            payslip.AssessableIncome = Math.Max(0m, payslip.TaxableIncome - payslip.TotalDeductionsForTax);
            payslip.TaxMethod = emp.EmploymentType is "Probation" or "PartTime" or "Intern"
                ? (hasVerifiedC08 || emp.HasTaxCommitment08 ? "Commitment08Exempt" : "Flat10Percent")
                : "Progressive";
            payslip.EmployerBhxh = payslip.BHXH_Employer;
            payslip.EmployerBhyt = payslip.BHYT_Employer;
            payslip.EmployerBhtn = payslip.BHTN_Employer;
            payslip.EmployerUnionFee = payslip.InsuranceSalaryBase > 0 ? Math.Round(payslip.InsuranceSalaryBase * 0.02m, 0) : 0m;
            payslip.TotalEmployerCost = payslip.GrossSalary + payslip.EmployerBhxh + payslip.EmployerBhyt + payslip.EmployerBhtn + payslip.EmployerUnionFee;

            payslip.UpdatedAt = DateTime.UtcNow;
        }

        period.Status = "Calculated";
        period.CalculatedByUserId = _currentUser.UserId;
        period.CalculatedAt = DateTime.UtcNow;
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

        if (payslip.PayrollPeriod.Status is "PendingApproval" or "Approved" or "Closed" or "Locked" or "Paid")
            throw new BusinessValidationException("payslipId", "Kỳ lương đang chờ duyệt hoặc đã chốt, không thể chỉnh sửa phiếu lương.");

        if (string.IsNullOrWhiteSpace(request.Notes))
            throw new BusinessValidationException("notes", "Điều chỉnh lương thủ công bắt buộc phải nhập lý do.");

        payslip.Allowances = request.Allowances;
        payslip.Bonus = request.Bonus;
        payslip.OtherDeductions = request.OtherDeductions;
        payslip.Notes = request.Notes.Trim();

        var payrollRules = await GetPayrollRulesAsync(cancellationToken);
        var effectiveDays = payslip.ActualWorkDays + payslip.PaidLeaveDays;
        RecalculatePayslipAmounts(payslip, payslip.Employee, effectiveDays, payslip.StandardWorkDays, payrollRules);
        var totalEmpInsurance = payslip.BHXH_Employee + payslip.BHYT_Employee + payslip.BHTN_Employee;
        if (payslip.GrossSalary - totalEmpInsurance - payslip.PIT_Tax - payslip.OtherDeductions < 0)
            throw new BusinessValidationException("otherDeductions", "Điều chỉnh không được làm lương thực lĩnh (NetSalary) nhỏ hơn 0.");
        payslip.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);
        return MapPayslipDto(payslip);
    }

    public async Task<PayrollPeriodDto> SubmitPeriodAsync(int periodId, CancellationToken cancellationToken = default)
    {
        await using var tx = _dbContext.Database.IsRelational()
            ? await _dbContext.Database.BeginTransactionAsync(cancellationToken)
            : null;
        if (!HasPerm(Permissions.PayrollManage))
            throw new ForbiddenException("Chỉ người có quyền quản lý bảng lương mới có thể trình duyệt bảng lương.");

        var period = await _dbContext.PayrollPeriods
            .Include(p => p.Payslips)
            .FirstOrDefaultAsync(p => p.Id == periodId, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy kỳ lương Id = {periodId}.");

        if (period.Status != "Calculated")
            throw new AppException("Kỳ lương phải ở trạng thái Đã tính (Calculated) mới có thể trình duyệt.");

        if (period.Payslips.Count == 0)
            throw new AppException("Chưa có phiếu lương nào trong kỳ để trình duyệt.");

        period.Status = "PendingApproval";
        period.SubmittedBy = _currentUser.UserId;
        period.SubmittedAt = DateTime.UtcNow;
        period.ApprovalComment = null;
        period.UpdatedAt = DateTime.UtcNow;

        var approverUserIds = await GetUserIdsWithPermissionAsync(Permissions.PayrollApprove, cancellationToken);

        await NotifyUsersAsync(
            approverUserIds,
            $"Bảng lương tháng {period.Month:00}/{period.Year} chờ phê duyệt",
            $"Kỳ lương {period.PeriodCode} đã được trình duyệt. Vui lòng kiểm tra và phê duyệt.",
            "Payroll",
            period.Id,
            $"/payroll/periods/{period.Id}",
            cancellationToken);

        await _dbContext.SaveChangesAsync(cancellationToken);
        if (tx is not null) await tx.CommitAsync(cancellationToken);
        return MapPeriodDto(period);
    }

    public async Task<PayrollPeriodDto> ApprovePeriodAsync(int periodId, string? comment, CancellationToken cancellationToken = default)
    {
        await using var tx = _dbContext.Database.IsRelational()
            ? await _dbContext.Database.BeginTransactionAsync(cancellationToken)
            : null;
        if (!string.Equals(_currentUser.Role, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
            throw new ForbiddenException("Chỉ duy nhất SuperAdmin mới có quyền phê duyệt kỳ lương.");

        var period = await _dbContext.PayrollPeriods
            .Include(p => p.Payslips)
            .FirstOrDefaultAsync(p => p.Id == periodId, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy kỳ lương Id = {periodId}.");

        if (period.Status != "PendingApproval")
            throw new AppException("Kỳ lương phải ở trạng thái Chờ duyệt (PendingApproval) mới có thể phê duyệt.");

        bool isSelfCalculated = period.CalculatedByUserId.HasValue && period.CalculatedByUserId == _currentUser.UserId;
        if (isSelfCalculated && (string.IsNullOrWhiteSpace(comment) || comment.Trim().Length < 10))
            throw new BusinessValidationException("overrideReason", "SuperAdmin tự duyệt kỳ lương do chính mình tính bắt buộc phải nhập lý do tối thiểu 10 ký tự.");

        period.Status = "Approved";
        period.ApprovedBy = _currentUser.UserId;
        period.ApprovedByUserId = _currentUser.UserId;
        period.ApprovedAt = DateTime.UtcNow;
        period.ApprovalComment = comment?.Trim();
        period.UpdatedAt = DateTime.UtcNow;

        if (isSelfCalculated)
        {
            _dbContext.AuditLogs.Add(new AuditLog
            {
                UserId = _currentUser.UserId,
                Action = "PayrollSelfApproveOverride",
                EntityName = "PayrollPeriods",
                EntityId = period.Id.ToString(),
                NewValues = JsonSerializer.Serialize(new { period.Status, OverrideReason = comment!.Trim() }),
                IsAdminOverride = true,
                IpAddress = _currentUser.IpAddress,
                UserAgent = _currentUser.UserAgent,
                CreatedAt = DateTime.UtcNow
            });
        }

        if (period.SubmittedBy.HasValue)
        {
            await NotifyUsersAsync(
                new[] { period.SubmittedBy.Value },
                $"Bảng lương tháng {period.Month:00}/{period.Year} đã được phê duyệt",
                $"Kỳ lương {period.PeriodCode} đã được phê duyệt. Bạn có thể tiến hành chốt khóa và phát hành.",
                "Payroll",
                period.Id,
                $"/payroll/periods/{period.Id}",
                cancellationToken);
        }

        await _dbContext.SaveChangesAsync(cancellationToken);
        if (tx is not null) await tx.CommitAsync(cancellationToken);
        return MapPeriodDto(period);
    }

    public async Task<PayrollPeriodDto> RejectPeriodAsync(int periodId, string? comment, CancellationToken cancellationToken = default)
    {
        await using var tx = _dbContext.Database.IsRelational()
            ? await _dbContext.Database.BeginTransactionAsync(cancellationToken)
            : null;
        if (!string.Equals(_currentUser.Role, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
            throw new ForbiddenException("Chỉ duy nhất SuperAdmin mới có quyền từ chối/trả lại kỳ lương.");

        if (string.IsNullOrWhiteSpace(comment))
            throw new AppException("Vui lòng nhập lý do trả lại bảng lương.");

        var period = await _dbContext.PayrollPeriods
            .Include(p => p.Payslips)
            .FirstOrDefaultAsync(p => p.Id == periodId, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy kỳ lương Id = {periodId}.");

        if (period.Status != "PendingApproval")
            throw new AppException("Chỉ có thể trả lại kỳ lương đang chờ duyệt (PendingApproval).");

        period.Status = "Calculated";
        period.ApprovedBy = null;
        period.ApprovedAt = null;
        period.ApprovalComment = comment.Trim();
        period.UpdatedAt = DateTime.UtcNow;

        var cbUserIds = await GetUserIdsWithPermissionAsync(Permissions.PayrollManage, cancellationToken);

        if (period.SubmittedBy.HasValue && !cbUserIds.Contains(period.SubmittedBy.Value))
            cbUserIds.Add(period.SubmittedBy.Value);

        await NotifyUsersAsync(
            cbUserIds,
            $"Bảng lương tháng {period.Month:00}/{period.Year} bị trả lại",
            $"Lý do: {period.ApprovalComment}",
            "Payroll",
            period.Id,
            $"/payroll/periods/{period.Id}",
            cancellationToken);

        await _dbContext.SaveChangesAsync(cancellationToken);
        if (tx is not null) await tx.CommitAsync(cancellationToken);
        return MapPeriodDto(period);
    }

    public async Task<PayrollPeriodDto> LockPeriodAsync(int periodId, CancellationToken cancellationToken = default)
    {
        await using var tx = _dbContext.Database.IsRelational()
            ? await _dbContext.Database.BeginTransactionAsync(cancellationToken)
            : null;
        var period = await _dbContext.PayrollPeriods
            .Include(p => p.Payslips)
            .FirstOrDefaultAsync(p => p.Id == periodId, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy kỳ lương Id = {periodId}.");

        if (period.Status != "Approved")
            throw new AppException("Kỳ lương phải được phê duyệt (Approved) trước khi chốt khóa.");

        period.Status = "Locked";
        period.ClosedBy = _currentUser.UserId;
        period.ClosedAt = DateTime.UtcNow;
        period.UpdatedAt = DateTime.UtcNow;

        foreach (var ps in period.Payslips)
        {
            ps.Status = "Confirmed";
            ps.UpdatedAt = DateTime.UtcNow;
        }

        await _dbContext.SaveChangesAsync(cancellationToken);
        if (tx is not null) await tx.CommitAsync(cancellationToken);
        return MapPeriodDto(period);
    }

    public async Task<PayrollPeriodDto> PublishPeriodAsync(int periodId, CancellationToken cancellationToken = default)
    {
        await using var tx = _dbContext.Database.IsRelational()
            ? await _dbContext.Database.BeginTransactionAsync(cancellationToken)
            : null;
        var period = await _dbContext.PayrollPeriods
            .Include(p => p.Payslips)
                .ThenInclude(ps => ps.Employee)
            .FirstOrDefaultAsync(p => p.Id == periodId, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy kỳ lương Id = {periodId}.");

        if (period.Status is not ("Approved" or "Locked"))
            throw new AppException("Kỳ lương phải được phê duyệt (Approved) hoặc chốt khóa (Locked) trước khi phát hành phiếu lương.");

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

        var langByUserId = await _dbContext.Users.AsNoTracking()
            .Where(u => userByEmp.Values.Contains(u.Id))
            .ToDictionaryAsync(u => u.Id, u => u.PreferredLanguage ?? "vi", cancellationToken);

        foreach (var ps in period.Payslips)
        {
            ps.Status = "Paid";
            ps.UpdatedAt = DateTime.UtcNow;

            if (userByEmp.TryGetValue(ps.EmployeeId, out var userId))
            {
                var targetLang = langByUserId.GetValueOrDefault(userId, "vi");
                var title = _localizer?.GetForCulture(targetLang, "Notification.PayslipPublished.Title", period.Month, period.Year)
                    ?? $"Phiếu lương tháng {period.Month:00}/{period.Year} đã phát hành";
                var msg = _localizer?.GetForCulture(targetLang, "Notification.PayslipPublished.Body", period.Month, period.Year)
                    ?? $"Thu nhập thực lĩnh (Net): {ps.NetSalary:N0} VNĐ. Vui lòng kiểm tra tại mục Phiếu lương của tôi.";

                var notification = new Notification
                {
                    UserId = userId,
                    Title = title,
                    Message = msg,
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

        if (_outbox is not null)
        {
            foreach (var (uid, n) in createdNotifications)
            {
                await _outbox.EnqueueNotificationAsync(uid, new NotificationDto(
                    n.Id, n.Title, n.Message, n.Type, n.ReferenceId, n.ActionUrl, n.IsRead, n.CreatedAt), cancellationToken);
            }
            if (_emailService is not null)
            {
                foreach (var ps in period.Payslips)
                {
                    await _outbox.EnqueueEmailAsync(
                        ps.Employee.Email,
                        $"[QTNSHRM] Phiếu lương tháng {period.Month:00}/{period.Year}",
                        $"<p>Xin chào <b>{ps.Employee.FullName}</b>,</p><p>Phiếu lương tháng <b>{period.Month:00}/{period.Year}</b> của bạn đã được phát hành.</p><p>Thực lĩnh (Net Salary): <b>{ps.NetSalary:N0} VNĐ</b>.</p>",
                        cancellationToken);
                }
            }
            await _dbContext.SaveChangesAsync(cancellationToken);
        }
        else if (_hubContext is not null)
        {
            foreach (var (uid, n) in createdNotifications)
            {
                await _hubContext.Clients.Group($"user_{uid}").SendAsync("ReceiveNotification", new NotificationDto(
                    n.Id, n.Title, n.Message, n.Type, n.ReferenceId, n.ActionUrl, n.IsRead, n.CreatedAt), cancellationToken);
            }
        }

        if (_outbox is null && _emailService is not null)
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

        if (tx is not null) await tx.CommitAsync(cancellationToken);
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
            .Where(p => p.EmployeeId == empId && (p.PayrollPeriod.Status == "Paid" || p.PayrollPeriod.Status == "TaxFiled"))
            .OrderByDescending(p => p.PayrollPeriod.Year)
            .ThenByDescending(p => p.PayrollPeriod.Month)
            .ToListAsync(cancellationToken);

        return list.Select(MapPayslipDto).ToList();
    }

    private async Task<PayrollRulesSettings> GetPayrollRulesAsync(CancellationToken cancellationToken)
    {
        if (_settingService is not null)
            return await _settingService.GetAsync<PayrollRulesSettings>(SettingKeys.PayrollRules, cancellationToken);

        return new PayrollRulesSettings
        {
            SocialInsuranceRate = _settings.BhxhEmployeeRate * 100m,
            HealthInsuranceRate = _settings.BhytEmployeeRate * 100m,
            UnemploymentInsuranceRate = _settings.BhtnEmployeeRate * 100m,
            SocialInsuranceEmployerRate = _settings.BhxhEmployerRate * 100m,
            HealthInsuranceEmployerRate = _settings.BhytEmployerRate * 100m,
            UnemploymentInsuranceEmployerRate = _settings.BhtnEmployerRate * 100m,
            SocialInsuranceCap = _settings.SocialHealthInsuranceCap,
            UnemploymentInsuranceCap = _settings.UnemploymentInsuranceCap,
            PersonalDeduction = _settings.PersonalDeduction,
            DependentDeduction = _settings.DependentDeduction,
            OtWeekdayRate = _settings.OtWeekdayMultiplier * 100m,
            OtWeekendRate = _settings.OtWeekendMultiplier * 100m,
            OtHolidayRate = _settings.OtHolidayMultiplier * 100m
        };
    }

    private sealed record SplitSegmentInput(
        DateOnly Seg1From,
        DateOnly Seg1To,
        string Seg1Status,
        decimal Seg1BaseSalary,
        decimal Seg1WorkedDays,
        DateOnly Seg2From,
        DateOnly Seg2To,
        string Seg2Status,
        decimal Seg2BaseSalary,
        decimal Seg2InsuranceSalary,
        decimal Seg2WorkedDays
    );

    private void RecalculatePayslipAmounts(
        Payslip payslip,
        Employee emp,
        decimal effectiveWorkDays,
        decimal standardWorkDays,
        PayrollRulesSettings rules,
        decimal? totalWorkHours = null,
        decimal? probationDaysOverride = null,
        decimal? officialDaysOverride = null,
        decimal otWeekdayHours = 0m,
        decimal otWeekendHours = 0m,
        decimal otHolidayHours = 0m,
        SplitSegmentInput? splitSegment = null)
    {
        decimal stdDays = standardWorkDays > 0 ? standardWorkDays : 22m;
        decimal hoursPerDay = 8m;
        var empType = string.Equals(emp.Status, "Probation", StringComparison.OrdinalIgnoreCase)
            ? "Probation"
            : (!string.IsNullOrWhiteSpace(emp.EmploymentType) ? emp.EmploymentType : "Official");
        var salaryType = string.IsNullOrWhiteSpace(emp.SalaryType) ? "Gross" : emp.SalaryType;
        decimal probationRate = emp.ProbationRate > 0 ? emp.ProbationRate : rules.ProbationDefaultRate;
        decimal otWeekdayMult = rules.OtWeekdayRate / 100m;
        decimal otWeekendMult = rules.OtWeekendRate / 100m;
        decimal otHolidayMult = rules.OtHolidayRate / 100m;

        decimal CalcOtPay(decimal hourlyRate)
        {
            if (otWeekdayHours + otWeekendHours + otHolidayHours > 0m)
            {
                return Math.Round(hourlyRate * (otWeekdayHours * otWeekdayMult + otWeekendHours * otWeekendMult + otHolidayHours * otHolidayMult), 0);
            }
            return Math.Round(hourlyRate * payslip.OvertimeHours * otWeekdayMult, 0);
        }

        payslip.EmploymentTypeSnapshot = empType;
        payslip.SalaryTypeSnapshot = salaryType;

        var breakdown = new List<object>();

        decimal proratedBase;
        decimal otPay;
        List<object>? splitSegmentsPayload = null;

        if (splitSegment is not null)
        {
            decimal seg1Amount = Math.Round((splitSegment.Seg1BaseSalary / stdDays) * splitSegment.Seg1WorkedDays, 0);
            decimal seg2Amount = Math.Round((splitSegment.Seg2BaseSalary / stdDays) * splitSegment.Seg2WorkedDays, 0);
            proratedBase = seg1Amount + seg2Amount;
            decimal hourlyRate = splitSegment.Seg2BaseSalary / (stdDays * hoursPerDay);
            otPay = CalcOtPay(hourlyRate);

            splitSegmentsPayload = new List<object>
            {
                new
                {
                    label = $"Giai đoạn 1 ({splitSegment.Seg1Status})",
                    fromDate = splitSegment.Seg1From.ToString("dd/MM/yyyy"),
                    toDate = splitSegment.Seg1To.ToString("dd/MM/yyyy"),
                    status = splitSegment.Seg1Status,
                    baseSalary = splitSegment.Seg1BaseSalary,
                    workedDays = splitSegment.Seg1WorkedDays,
                    amount = seg1Amount
                },
                new
                {
                    label = $"Giai đoạn 2 ({splitSegment.Seg2Status})",
                    fromDate = splitSegment.Seg2From.ToString("dd/MM/yyyy"),
                    toDate = splitSegment.Seg2To.ToString("dd/MM/yyyy"),
                    status = splitSegment.Seg2Status,
                    baseSalary = splitSegment.Seg2BaseSalary,
                    workedDays = splitSegment.Seg2WorkedDays,
                    amount = seg2Amount
                }
            };

            breakdown.Add(new { label = $"Đoạn 1: {splitSegment.Seg1Status} ({splitSegment.Seg1From:dd/MM}-{splitSegment.Seg1To:dd/MM})", formula = $"{splitSegment.Seg1BaseSalary:N0} × ({splitSegment.Seg1WorkedDays:0.##}/{stdDays:0.##})", amount = seg1Amount });
            breakdown.Add(new { label = $"Đoạn 2: {splitSegment.Seg2Status} ({splitSegment.Seg2From:dd/MM}-{splitSegment.Seg2To:dd/MM})", formula = $"{splitSegment.Seg2BaseSalary:N0} × ({splitSegment.Seg2WorkedDays:0.##}/{stdDays:0.##})", amount = seg2Amount });
        }
        else if (empType is "PartTime" or "Intern")
        {
            decimal hours = totalWorkHours ?? (effectiveWorkDays * hoursPerDay);
            if (emp.HourlyRate.HasValue && emp.HourlyRate.Value > 0m)
            {
                proratedBase = Math.Round(hours * emp.HourlyRate.Value, 0);
                otPay = CalcOtPay(emp.HourlyRate.Value);
                breakdown.Add(new { label = "Lương theo giờ", formula = $"{hours:0.##} giờ × {emp.HourlyRate.Value:N0} đ", amount = proratedBase });
            }
            else
            {
                proratedBase = Math.Round(payslip.BaseSalary * (effectiveWorkDays / stdDays), 0);
                otPay = 0m;
                breakdown.Add(new { label = "Trợ cấp / Lương cố định", formula = $"{payslip.BaseSalary:N0} × ({effectiveWorkDays:0.##}/{stdDays:0.##})", amount = proratedBase });
            }
        }
        else if (probationDaysOverride.HasValue && officialDaysOverride.HasValue)
        {
            decimal probPart = Math.Round(payslip.BaseSalary * (probationRate / 100m) * (probationDaysOverride.Value / stdDays), 0);
            decimal offPart = Math.Round(payslip.BaseSalary * (officialDaysOverride.Value / stdDays), 0);
            proratedBase = probPart + offPart;
            decimal hourlyRate = payslip.BaseSalary / (stdDays * hoursPerDay);
            otPay = CalcOtPay(hourlyRate);
            breakdown.Add(new { label = $"Lương thử việc ({probationRate:0}%)", formula = $"{probationDaysOverride.Value:0.##}/{stdDays:0.##} công", amount = probPart });
            breakdown.Add(new { label = "Lương chính thức (100%)", formula = $"{officialDaysOverride.Value:0.##}/{stdDays:0.##} công", amount = offPart });
        }
        else if (string.Equals(empType, "Probation", StringComparison.OrdinalIgnoreCase))
        {
            decimal effectiveBase = payslip.BaseSalary * (probationRate / 100m);
            proratedBase = Math.Round(effectiveBase * (effectiveWorkDays / stdDays), 0);
            decimal hourlyRate = effectiveBase / (stdDays * hoursPerDay);
            otPay = CalcOtPay(hourlyRate);
            breakdown.Add(new { label = $"Lương thử việc ({probationRate:0}%)", formula = $"{effectiveBase:N0} × ({effectiveWorkDays:0.##}/{stdDays:0.##})", amount = proratedBase });
        }
        else
        {
            proratedBase = Math.Round(payslip.BaseSalary * (effectiveWorkDays / stdDays), 0);
            decimal hourlyRate = payslip.BaseSalary / (stdDays * hoursPerDay);
            otPay = CalcOtPay(hourlyRate);
            breakdown.Add(new { label = "Lương chính theo công", formula = $"{payslip.BaseSalary:N0} × ({effectiveWorkDays:0.##}/{stdDays:0.##})", amount = proratedBase });
        }

        payslip.OvertimePay = otPay;
        if (otPay > 0) breakdown.Add(new { label = "Tiền tăng ca (OT)", formula = $"{payslip.OvertimeHours:0.##} giờ", amount = otPay });
        if (payslip.Allowances > 0) breakdown.Add(new { label = "Phụ cấp", formula = "Theo hợp đồng / điều chỉnh", amount = payslip.Allowances });
        if (payslip.Bonus > 0) breakdown.Add(new { label = "Thưởng", formula = "Điều chỉnh kỳ lương", amount = payslip.Bonus });

        decimal incomeBeforeTaxAndIns = proratedBase + payslip.Allowances + otPay + payslip.Bonus;

        // 14-day BHXH rule when split-month or Official
        bool skipInsuranceForLowOfficialDays = splitSegment is not null
            && splitSegment.Seg2Status.Equals("Official", StringComparison.OrdinalIgnoreCase)
            && splitSegment.Seg2WorkedDays < 14m;

        if ((empType is "Probation" or "PartTime" or "Intern" && !probationDaysOverride.HasValue && splitSegment is null)
            || skipInsuranceForLowOfficialDays)
        {
            payslip.InsuranceSalaryBase = 0m;
            payslip.BHXH_Employee = payslip.BHYT_Employee = payslip.BHTN_Employee = 0m;
            payslip.BHXH_Employer = payslip.BHYT_Employer = payslip.BHTN_Employer = 0m;
            payslip.PersonalDeduction = 0m;
            payslip.DependentDeduction = 0m;
            payslip.GrossSalary = incomeBeforeTaxAndIns;

            if (incomeBeforeTaxAndIns >= rules.FlatTaxThreshold && !emp.HasTaxCommitment08)
            {
                payslip.TaxCalculationMethod = "Flat10Percent";
                payslip.TaxableIncome = incomeBeforeTaxAndIns;
                payslip.PIT_Tax = Math.Round(incomeBeforeTaxAndIns * (rules.FlatTaxRate / 100m), 0);
                breakdown.Add(new { label = $"Thuế TNCN vãng lai ({rules.FlatTaxRate:0}%)", formula = $"{incomeBeforeTaxAndIns:N0} × {rules.FlatTaxRate:0}%", amount = -payslip.PIT_Tax });
            }
            else
            {
                payslip.TaxCalculationMethod = "Exempt";
                payslip.TaxableIncome = 0m;
                payslip.PIT_Tax = 0m;
                breakdown.Add(new { label = "Thuế TNCN", formula = emp.HasTaxCommitment08 ? "Miễn khấu trừ (Cam kết 08)" : $"Thu nhập < {rules.FlatTaxThreshold:N0} đ", amount = 0m });
            }

            payslip.NetSalary = Math.Max(0m, payslip.GrossSalary - payslip.PIT_Tax - payslip.OtherDeductions);
        }
        else
        {
            decimal insSalaryBase = splitSegment?.Seg2InsuranceSalary ?? emp.InsuranceSalary ?? payslip.BaseSalary;
            payslip.InsuranceSalaryBase = insSalaryBase;

            decimal bhxhBase = Math.Min(insSalaryBase, rules.SocialInsuranceCap);
            decimal bhtnBase = Math.Min(insSalaryBase, rules.UnemploymentInsuranceCap);

            payslip.BHXH_Employee = Math.Round(bhxhBase * (rules.SocialInsuranceRate / 100m), 0);
            payslip.BHYT_Employee = Math.Round(bhxhBase * (rules.HealthInsuranceRate / 100m), 0);
            payslip.BHTN_Employee = Math.Round(bhtnBase * (rules.UnemploymentInsuranceRate / 100m), 0);

            payslip.BHXH_Employer = Math.Round(bhxhBase * (rules.SocialInsuranceEmployerRate / 100m), 0);
            payslip.BHYT_Employer = Math.Round(bhxhBase * (rules.HealthInsuranceEmployerRate / 100m), 0);
            payslip.BHTN_Employer = Math.Round(bhtnBase * (rules.UnemploymentInsuranceEmployerRate / 100m), 0);

            decimal empInsuranceTotal = payslip.BHXH_Employee + payslip.BHYT_Employee + payslip.BHTN_Employee;
            payslip.PersonalDeduction = rules.PersonalDeduction;
            payslip.DependentDeduction = emp.DependentCount * rules.DependentDeduction;
            payslip.TaxCalculationMethod = "Progressive";

            if (string.Equals(salaryType, "Net", StringComparison.OrdinalIgnoreCase))
            {
                decimal desiredNet = incomeBeforeTaxAndIns;
                decimal convertedIncome = Math.Max(0m, desiredNet - payslip.PersonalDeduction - payslip.DependentDeduction);
                decimal taxableIncome = ConvertNetToTaxableIncomeTT111(convertedIncome);
                decimal pit = CalculateProgressivePit(taxableIncome, rules.TaxBrackets);

                payslip.TaxableIncome = taxableIncome;
                payslip.PIT_Tax = pit;
                payslip.GrossSalary = desiredNet + empInsuranceTotal + pit;
                payslip.NetSalary = Math.Max(0m, desiredNet - payslip.OtherDeductions);

                breakdown.Add(new { label = "Thu nhập Net mục tiêu", formula = "Quy đổi TT111 Net → Gross", amount = desiredNet });
                breakdown.Add(new { label = "Tổng thu nhập Gross quy đổi", formula = $"{desiredNet:N0} + BH ({empInsuranceTotal:N0}) + Thuế ({pit:N0})", amount = payslip.GrossSalary });
            }
            else
            {
                payslip.GrossSalary = incomeBeforeTaxAndIns;
                decimal taxable = payslip.GrossSalary - empInsuranceTotal - payslip.PersonalDeduction - payslip.DependentDeduction;
                payslip.TaxableIncome = Math.Max(0m, taxable);
                payslip.PIT_Tax = CalculateProgressivePit(payslip.TaxableIncome, rules.TaxBrackets);
                payslip.NetSalary = Math.Max(0m, payslip.GrossSalary - empInsuranceTotal - payslip.PIT_Tax - payslip.OtherDeductions);
            }

            breakdown.Add(new { label = "BHXH / BHYT / BHTN (NLĐ)", formula = $"Trên nền {insSalaryBase:N0} đ", amount = -empInsuranceTotal });
            breakdown.Add(new { label = "Giảm trừ gia cảnh", formula = $"Bản thân + {emp.DependentCount} người phụ thuộc", amount = payslip.PersonalDeduction + payslip.DependentDeduction });
            breakdown.Add(new { label = "Thuế TNCN lũy tiến 7 bậc", formula = $"Thu nhập tính thuế {payslip.TaxableIncome:N0} đ", amount = -payslip.PIT_Tax });
        }

        if (payslip.OtherDeductions > 0)
            breakdown.Add(new { label = "Khấu trừ khác", formula = "Điều chỉnh kỳ lương", amount = -payslip.OtherDeductions });
        breakdown.Add(new { label = "Thực lĩnh (Net)", formula = "Tổng thu nhập sau BH & Thuế", amount = payslip.NetSalary });

        payslip.CalculationBreakdownJson = splitSegmentsPayload is not null
            ? JsonSerializer.Serialize(new { isSplitMonth = true, segments = splitSegmentsPayload, items = breakdown })
            : JsonSerializer.Serialize(breakdown);
    }

    private static decimal CalculateProgressivePit(decimal taxableIncome, IReadOnlyList<TaxBracketRule> brackets)
    {
        if (taxableIncome <= 0m) return 0m;
        decimal tax = 0m;
        foreach (var b in brackets.OrderBy(x => x.From))
        {
            if (taxableIncome <= b.From) break;
            var upper = b.To ?? decimal.MaxValue;
            decimal slice = Math.Min(taxableIncome, upper) - b.From;
            if (slice > 0) tax += slice * (b.Rate / 100m);
        }
        return Math.Round(tax, 0);
    }

    private static decimal ConvertNetToTaxableIncomeTT111(decimal convertedIncome)
    {
        if (convertedIncome <= 0m) return 0m;
        decimal raw = convertedIncome switch
        {
            <= 4_750_000m => convertedIncome / 0.95m,
            <= 9_250_000m => (convertedIncome - 250_000m) / 0.90m,
            <= 16_050_000m => (convertedIncome - 750_000m) / 0.85m,
            <= 27_250_000m => (convertedIncome - 1_650_000m) / 0.80m,
            <= 42_250_000m => (convertedIncome - 3_250_000m) / 0.75m,
            <= 61_850_000m => (convertedIncome - 5_850_000m) / 0.70m,
            _ => (convertedIncome - 9_850_000m) / 0.65m
        };
        return Math.Round(raw, 0);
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

    private async Task NotifyUsersAsync(
        IEnumerable<int> userIds,
        string title,
        string message,
        string type,
        int? referenceId,
        string actionUrl,
        CancellationToken cancellationToken)
    {
        var distinctIds = userIds.Where(id => id > 0).Distinct().ToList();
        var notifications = new List<(int UserId, Notification Notification)>();
        foreach (var uid in distinctIds)
        {
            var n = new Notification
            {
                UserId = uid,
                Title = title,
                Message = message,
                Type = type,
                ReferenceId = referenceId,
                ActionUrl = actionUrl,
                IsRead = false,
                CreatedAt = DateTime.UtcNow
            };
            _dbContext.Notifications.Add(n);
            notifications.Add((uid, n));
        }

        if (_outbox is not null && notifications.Count > 0)
        {
            await _dbContext.SaveChangesAsync(cancellationToken);
            foreach (var (uid, n) in notifications)
            {
                await _outbox.EnqueueNotificationAsync(uid, new NotificationDto(
                    n.Id, n.Title, n.Message, n.Type, n.ReferenceId, n.ActionUrl, n.IsRead, n.CreatedAt), cancellationToken);
            }
            await _dbContext.SaveChangesAsync(cancellationToken);
        }
        else if (_hubContext is not null && notifications.Count > 0)
        {
            foreach (var (uid, n) in notifications)
            {
                await _hubContext.Clients.Group($"user_{uid}").SendAsync("ReceiveNotification", new NotificationDto(
                    n.Id, n.Title, n.Message, n.Type, n.ReferenceId, n.ActionUrl, n.IsRead, n.CreatedAt), cancellationToken);
            }
        }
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
        p.SubmittedBy,
        p.SubmittedAt,
        p.ApprovedBy,
        p.ApprovedAt,
        p.ApprovalComment,
        p.ClosedAt,
        p.Payslips.Count,
        p.Payslips.Sum(ps => ps.NetSalary),
        p.PeriodType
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
        p.EmploymentTypeSnapshot,
        p.SalaryTypeSnapshot,
        p.InsuranceSalaryBase,
        p.TaxCalculationMethod,
        p.CalculationBreakdownJson,
        p.Status,
        p.Notes,
        p.FeedbackJson,
        p.HasOpenFeedback
    );

    public async Task<PayslipDto> SubmitPayslipFeedbackAsync(
        int payslipId,
        PayslipFeedbackRequest request,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.Message) && !request.Resolve)
            throw new AppException("Vui lòng nhập nội dung thắc mắc hoặc phản hồi.");

        var payslip = await _dbContext.Payslips
            .Include(p => p.PayrollPeriod)
            .Include(p => p.Employee).ThenInclude(e => e.Department)
            .Include(p => p.Employee).ThenInclude(e => e.Position)
            .Include(p => p.Employee).ThenInclude(e => e.User)
            .FirstOrDefaultAsync(p => p.Id == payslipId, cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy phiếu lương.");

        var isCbOrAdmin = HasPerm(Permissions.PayrollManage);
        if (!isCbOrAdmin && payslip.EmployeeId != _currentUser.EmployeeId)
            throw new ForbiddenException("Bạn không có quyền gửi thắc mắc cho phiếu lương của người khác.");

        var userId = _currentUser.UserId ?? 0;
        var senderName = _currentUser.Email ?? "User";
        if (_currentUser.EmployeeId.HasValue)
        {
            var empName = await _dbContext.Employees
                .AsNoTracking()
                .Where(e => e.Id == _currentUser.EmployeeId.Value)
                .Select(e => e.FullName)
                .FirstOrDefaultAsync(cancellationToken);
            if (!string.IsNullOrWhiteSpace(empName)) senderName = empName;
        }

        var list = string.IsNullOrWhiteSpace(payslip.FeedbackJson)
            ? new List<PayslipFeedbackMessage>()
            : (JsonSerializer.Deserialize<List<PayslipFeedbackMessage>>(payslip.FeedbackJson) ?? new List<PayslipFeedbackMessage>());

        var msgText = !string.IsNullOrWhiteSpace(request.Message)
            ? request.Message.Trim()
            : "Đã xác nhận giải quyết thắc mắc phiếu lương.";

        list.Add(new PayslipFeedbackMessage(
            userId,
            senderName,
            _currentUser.Role ?? "Employee",
            msgText,
            DateTime.UtcNow));

        payslip.FeedbackJson = JsonSerializer.Serialize(list);
        payslip.HasOpenFeedback = !(isCbOrAdmin && request.Resolve);
        payslip.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);

        // Two-way notification
        if (isCbOrAdmin)
        {
            if (payslip.Employee.User is not null)
            {
                await NotifyUsersAsync(
                    new[] { payslip.Employee.User.Id },
                    request.Resolve ? "Thắc mắc phiếu lương đã được giải quyết" : "C&B đã phản hồi thắc mắc phiếu lương",
                    $"{senderName}: {msgText}",
                    "Payroll",
                    payslip.Id,
                    "/payroll/my-payslips",
                    cancellationToken);
            }
        }
        else
        {
            var cbIds = await GetUserIdsWithPermissionAsync(Permissions.PayrollManage, cancellationToken);

            await NotifyUsersAsync(
                cbIds,
                $"Thắc mắc phiếu lương kỳ {payslip.PayrollPeriod.Month:00}/{payslip.PayrollPeriod.Year}",
                $"{payslip.Employee.FullName} ({payslip.Employee.EmployeeCode}): {msgText}",
                "Payroll",
                payslip.PayrollPeriodId,
                $"/payroll/periods/{payslip.PayrollPeriodId}",
                cancellationToken);
        }

        await _dbContext.SaveChangesAsync(cancellationToken);
        return MapPayslipDto(payslip);
    }

    private bool HasPerm(string permission) =>
        string.Equals(_currentUser.Role, "SuperAdmin", StringComparison.OrdinalIgnoreCase)
        || _currentUser.Permissions.Contains(permission, StringComparer.OrdinalIgnoreCase);

    private async Task<List<int>> GetUserIdsWithPermissionAsync(string permission, CancellationToken cancellationToken)
    {
        var users = await _dbContext.Users
            .AsNoTracking()
            .Where(u => u.IsActive)
            .Select(u => new { u.Id, RoleCode = u.Role.RoleCode, u.Role.PermissionsJson })
            .ToListAsync(cancellationToken);

        return users
            .Where(u => string.Equals(u.RoleCode, "SuperAdmin", StringComparison.OrdinalIgnoreCase)
                || Permissions.Resolve(u.RoleCode, u.PermissionsJson).Contains(permission, StringComparer.OrdinalIgnoreCase))
            .Select(u => u.Id)
            .ToList();
    }
}
