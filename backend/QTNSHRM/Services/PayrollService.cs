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
    private static readonly JsonSerializerOptions PayrollJsonOptions = new() { PropertyNameCaseInsensitive = true };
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
            throw new NotFoundException($"Không tìm thấy kỳ lương mã {periodId}.");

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
            ?? throw new NotFoundException($"Không tìm thấy phiếu lương mã {payslipId}.");

        var isPayrollAdmin = HasPerm(Permissions.PayrollManage) || HasPerm(Permissions.PayrollApprove) || HasPerm(Permissions.PayrollPay);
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
            ?? throw new NotFoundException($"Không tìm thấy kỳ lương mã {periodId}.");

        if (period.Status is "PendingApproval" or "Approved" or "Closed" or "Locked" or "Paid")
            throw new BusinessValidationException("periodId", "Kỳ lương đang chờ duyệt, đã duyệt hoặc đã chốt/phát hành, không thể tính lại.");

        var nowVn = VietnamTimeHelper.Now();
        if (new DateOnly(period.Year, period.Month, 1) > new DateOnly(nowVn.Year, nowVn.Month, 1))
            throw new BusinessValidationException("month", "Không thể tạo hoặc tính kỳ lương cho tháng ở tương lai.");

        var payrollRules = await GetPayrollRulesAsync(cancellationToken);
        if (payrollRules.RequireLockedAttendance)
        {
            var isAttendanceLocked = await _dbContext.AttendancePeriods
                .AsNoTracking()
                .AnyAsync(ap => ap.Year == period.Year && ap.Month == period.Month && ap.Status == "Locked", cancellationToken);
            if (!isAttendanceLocked)
                throw new AppException(
                    _localizer?.Get("Payroll.AttendanceNotLocked", period.Month, period.Year)
                    ?? $"Bảng công tháng {period.Month:00}/{period.Year} chưa được chốt. Vui lòng hoàn tất đối soát & chốt công trước khi tính lương.");
        }

        // Include employees who worked during the period, including those who resigned mid-period.
        // Future hires and employees who left before the period starts are excluded.
        var employees = await _dbContext.Employees
            .Include(e => e.Contracts.Where(c => c.Status != "Draft"))
            .Where(e => e.HireDate <= period.EndDate &&
                        ((e.TerminationDate.HasValue && e.TerminationDate.Value >= period.StartDate) ||
                         (!e.TerminationDate.HasValue && e.Status != "Resigned")))
            .ToListAsync(cancellationToken);

        var existingPayslips = await _dbContext.Payslips
            .Where(p => p.PayrollPeriodId == periodId)
            .ToDictionaryAsync(p => p.EmployeeId, cancellationToken);

        var employeeIds = employees.Select(e => e.Id).ToList();
        var includedEmployeeIds = employeeIds.ToHashSet();
        var stalePayslips = existingPayslips.Values
            .Where(p => !includedEmployeeIds.Contains(p.EmployeeId))
            .ToList();
        if (stalePayslips.Count > 0)
        {
            _dbContext.Payslips.RemoveRange(stalePayslips);
            var staleEmployeeIds = stalePayslips.Select(p => p.EmployeeId).ToList();
            var released = await _dbContext.PayrollAdjustments
                .Where(a => a.SourcePayslipId != null && a.AppliedPeriodId == period.Id && staleEmployeeIds.Contains(a.EmployeeId))
                .ToListAsync(cancellationToken);
            foreach (var item in released) item.AppliedPeriodId = null;
        }
        var corrections = await LoadPendingCorrectionsAsync(period, cancellationToken);

        var data = await LoadPayrollRunDataAsync(
            period,
            employeeIds,
            preferStoredPolicy: false,
            payrollRules,
            cancellationToken);

        foreach (var emp in employees)
        {
            var activeContract = SelectContractForPeriod(emp.Contracts, period.StartDate, period.EndDate);
            var defaultAllowance = activeContract?.AllowanceAmount ?? 0m;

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

            if (payslip.Allowances == 0m && defaultAllowance > 0m)
                payslip.Allowances = defaultAllowance;
            if (corrections.TryGetValue(emp.Id, out var pending))
                ApplyCorrections(payslip, period.Id, pending);

            ApplyPayslipCalculation(payslip, emp, data);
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
            ?? throw new NotFoundException($"Không tìm thấy phiếu lương mã {payslipId}.");

        if (payslip.PayrollPeriod.Status is "PendingApproval" or "Approved" or "Closed" or "Locked" or "Paid")
            throw new BusinessValidationException("payslipId", "Kỳ lương đang chờ duyệt hoặc đã chốt, không thể chỉnh sửa phiếu lương.");

        if (string.IsNullOrWhiteSpace(request.Notes))
            throw new BusinessValidationException("notes", "Điều chỉnh lương thủ công bắt buộc phải nhập lý do.");
        if (request.NetSalaryOverride.HasValue)
        {
            if (request.NetSalaryOverride.Value < 0m)
                throw new BusinessValidationException("netSalaryOverride", "Thực nhận điều chỉnh không được âm.");
            if (string.IsNullOrWhiteSpace(request.NetSalaryOverrideReason))
                throw new BusinessValidationException("netSalaryOverrideReason", "Vui lòng nhập lý do điều chỉnh thực nhận.");
        }

        payslip.Allowances = request.Allowances;
        payslip.Bonus = request.Bonus;
        payslip.OtherDeductions = request.OtherDeductions;
        payslip.Notes = request.Notes.Trim();
        payslip.NetSalaryOverride = request.NetSalaryOverride;
        payslip.NetSalaryOverrideReason = request.NetSalaryOverride.HasValue ? request.NetSalaryOverrideReason!.Trim() : null;
        payslip.NetSalaryOverrideByUserId = request.NetSalaryOverride.HasValue ? _currentUser.UserId : null;
        payslip.NetSalaryOverrideAt = request.NetSalaryOverride.HasValue ? DateTime.UtcNow : null;

        var payrollRules = await GetPayrollRulesAsync(cancellationToken);
        var data = await LoadPayrollRunDataAsync(
            payslip.PayrollPeriod,
            new[] { payslip.EmployeeId },
            preferStoredPolicy: true,
            payrollRules,
            cancellationToken);
        ApplyPayslipCalculation(payslip, payslip.Employee, data);

        if (payslip.NetSalary < 0m)
            throw new BusinessValidationException("otherDeductions", "Điều chỉnh không được làm lương thực lĩnh nhỏ hơn 0.");
        if (request.NetSalaryOverride.HasValue && request.NetSalaryOverride.Value > payslip.GrossSalary)
            throw new BusinessValidationException("netSalaryOverride", "Thực nhận điều chỉnh không được lớn hơn tổng thu nhập.");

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
            ?? throw new NotFoundException($"Không tìm thấy kỳ lương mã {periodId}.");

        if (period.Status != "Calculated")
            throw new AppException("Kỳ lương phải ở trạng thái Đã tính mới có thể trình duyệt.");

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
        if (!HasPerm(Permissions.PayrollApprove))
            throw new ForbiddenException("Chỉ Giám đốc hoặc người có quyền phê duyệt bảng lương mới có thể phê duyệt kỳ lương.");

        var period = await _dbContext.PayrollPeriods
            .Include(p => p.Payslips)
            .FirstOrDefaultAsync(p => p.Id == periodId, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy kỳ lương mã {periodId}.");

        if (period.Status != "PendingApproval")
            throw new AppException("Kỳ lương phải ở trạng thái Chờ duyệt mới có thể phê duyệt.");

        var me = _currentUser.UserId;
        var prepared = me.HasValue && (period.CalculatedByUserId == me || period.SubmittedBy == me
            || period.Payslips.Any(p => p.NetSalaryOverrideByUserId == me)
            || await _dbContext.PayrollAdjustments.AnyAsync(a => a.PayrollPeriodId == period.Id && a.CreatedByUserId == me, cancellationToken));
        if (prepared)
            throw new ForbiddenException("Bạn đã tính, điều chỉnh hoặc trình kỳ lương này nên không được tự duyệt. Cần một người khác có quyền duyệt lương.");

        period.Status = "Approved";
        period.ApprovedBy = _currentUser.UserId;
        period.ApprovedByUserId = _currentUser.UserId;
        period.ApprovedAt = DateTime.UtcNow;
        period.ApprovalComment = comment?.Trim();
        period.UpdatedAt = DateTime.UtcNow;

        if (period.SubmittedBy.HasValue)
        {
            await NotifyUsersAsync(
                (await GetUserIdsWithPermissionAsync(Permissions.PayrollPay, cancellationToken)).Append(period.SubmittedBy.Value).Distinct().ToArray(),
                $"Bảng lương tháng {period.Month:00}/{period.Year} đã được phê duyệt",
                $"Kỳ lương {period.PeriodCode} đã được phê duyệt. Kế toán có thể chi trả và phát hành phiếu lương.",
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
        if (!HasPerm(Permissions.PayrollApprove))
            throw new ForbiddenException("Chỉ Giám đốc hoặc người có quyền phê duyệt bảng lương mới có thể từ chối/trả lại kỳ lương.");

        if (string.IsNullOrWhiteSpace(comment))
            throw new AppException("Vui lòng nhập lý do trả lại bảng lương.");

        var period = await _dbContext.PayrollPeriods
            .Include(p => p.Payslips)
            .FirstOrDefaultAsync(p => p.Id == periodId, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy kỳ lương mã {periodId}.");

        if (period.Status != "PendingApproval")
            throw new AppException("Chỉ có thể trả lại kỳ lương đang chờ duyệt.");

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
            ?? throw new NotFoundException($"Không tìm thấy kỳ lương mã {periodId}.");

        if (period.Status != "Approved")
            throw new AppException("Kỳ lương phải được phê duyệt trước khi chốt khóa.");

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
            ?? throw new NotFoundException($"Không tìm thấy kỳ lương mã {periodId}.");

        if (period.Status is not ("Approved" or "Locked"))
            throw new AppException("Kỳ lương phải được phê duyệt hoặc chốt khóa trước khi phát hành phiếu lương.");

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
                    ?? $"Thu nhập thực lĩnh: {ps.NetSalary:N0} VNĐ. Vui lòng kiểm tra tại mục Phiếu lương của tôi.";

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
                        $"<p>Xin chào <b>{ps.Employee.FullName}</b>,</p><p>Phiếu lương tháng <b>{period.Month:00}/{period.Year}</b> của bạn đã được phát hành.</p><p>Thực lĩnh: <b>{ps.NetSalary:N0} VNĐ</b>.</p>",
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
                    $"<p>Xin chào <b>{ps.Employee.FullName}</b>,</p><p>Phiếu lương tháng <b>{period.Month:00}/{period.Year}</b> của bạn đã được phát hành.</p><p>Thực lĩnh: <b>{ps.NetSalary:N0} VNĐ</b>.</p>",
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

    private sealed class PayrollRunData
    {
        public PayrollPeriod Period { get; init; } = null!;
        public TaxPolicySnapshot Policy { get; init; } = null!;
        public PayrollRulesSettings PayrollRules { get; init; } = new();
        public HashSet<DateOnly> Holidays { get; init; } = new();
        public decimal HoursPerDay { get; init; } = 8m;
        public Dictionary<int, Dictionary<int, bool>> Schedules { get; init; } = new();
        public Dictionary<int, List<AttendanceLog>> Logs { get; init; } = new();
        public Dictionary<int, List<EmployeeSalaryHistory>> SalaryHistories { get; init; } = new();
        public Dictionary<int, List<EmployeeHistory>> ProbationHistories { get; init; } = new();
        public Dictionary<int, List<EmployeeDependent>> Dependents { get; init; } = new();
        public Dictionary<int, EmployeeTaxProfile> TaxProfiles { get; init; } = new();
    }

    private sealed record SplitSegmentInput(
        DateOnly Seg1From,
        DateOnly Seg1To,
        string Seg1Status,
        decimal Seg1BaseSalary,
        decimal Seg1SalaryRate,
        decimal Seg1WorkedDays,
        DateOnly Seg2From,
        DateOnly Seg2To,
        string Seg2Status,
        decimal Seg2BaseSalary,
        decimal Seg2SalaryRate,
        decimal Seg2InsuranceSalary,
        decimal Seg2WorkedDays
    );

    private async Task<PayrollRunData> LoadPayrollRunDataAsync(
        PayrollPeriod period,
        IReadOnlyCollection<int> employeeIds,
        bool preferStoredPolicy,
        PayrollRulesSettings payrollRules,
        CancellationToken cancellationToken)
    {
        var attendanceRules = await GetAttendanceRulesAsync(cancellationToken);
        var holidays = ParseHolidays(attendanceRules);
        var hoursPerDay = attendanceRules.HoursPerWorkDay > 0m ? attendanceRules.HoursPerWorkDay : 8m;
        var policy = await ResolvePolicySnapshotAsync(period, payrollRules, preferStoredPolicy, cancellationToken);
        var ids = employeeIds.Distinct().ToList();
        var schedules = await LoadScheduleMapAsync(ids, cancellationToken);

        var logs = ids.Count == 0
            ? new List<AttendanceLog>()
            : await _dbContext.AttendanceLogs.AsNoTracking()
                .Where(a => ids.Contains(a.EmployeeId) && a.WorkDate >= period.StartDate && a.WorkDate <= period.EndDate)
                .ToListAsync(cancellationToken);
        var salaryHistories = ids.Count == 0
            ? new List<EmployeeSalaryHistory>()
            : await _dbContext.EmployeeSalaryHistories.AsNoTracking()
                .Where(h => ids.Contains(h.EmployeeId) && h.EffectiveDate <= period.EndDate)
                .OrderBy(h => h.EffectiveDate)
                .ThenBy(h => h.Id)
                .ToListAsync(cancellationToken);
        var probationHistories = ids.Count == 0
            ? new List<EmployeeHistory>()
            : await _dbContext.EmployeeHistories.AsNoTracking()
                .Where(h => ids.Contains(h.EmployeeId) && h.EventType == "ProbationPassed" &&
                            h.EffectiveDate >= period.StartDate && h.EffectiveDate <= period.EndDate)
                .ToListAsync(cancellationToken);
        var dependents = ids.Count == 0
            ? new List<EmployeeDependent>()
            : await _dbContext.EmployeeDependents.AsNoTracking()
                .Where(d => ids.Contains(d.EmployeeId))
                .ToListAsync(cancellationToken);
        var taxProfiles = ids.Count == 0
            ? new Dictionary<int, EmployeeTaxProfile>()
            : await _dbContext.EmployeeTaxProfiles.AsNoTracking()
                .Where(t => ids.Contains(t.EmployeeId))
                .ToDictionaryAsync(t => t.EmployeeId, cancellationToken);

        return new PayrollRunData
        {
            Period = period,
            Policy = policy,
            PayrollRules = payrollRules,
            Holidays = holidays,
            HoursPerDay = hoursPerDay,
            Schedules = schedules,
            Logs = logs.GroupBy(l => l.EmployeeId).ToDictionary(g => g.Key, g => g.ToList()),
            SalaryHistories = salaryHistories.GroupBy(h => h.EmployeeId).ToDictionary(g => g.Key, g => g.ToList()),
            ProbationHistories = probationHistories.GroupBy(h => h.EmployeeId).ToDictionary(g => g.Key, g => g.ToList()),
            Dependents = dependents.GroupBy(d => d.EmployeeId).ToDictionary(g => g.Key, g => g.ToList()),
            TaxProfiles = taxProfiles
        };
    }

    private async Task<TaxPolicySnapshot> ResolvePolicySnapshotAsync(
        PayrollPeriod period,
        PayrollRulesSettings payrollRules,
        bool preferStoredPolicy,
        CancellationToken cancellationToken)
    {
        if (preferStoredPolicy && !string.IsNullOrWhiteSpace(period.PolicySnapshotJson))
        {
            try
            {
                var stored = JsonSerializer.Deserialize<TaxPolicySnapshot>(period.PolicySnapshotJson, PayrollJsonOptions);
                if (stored is not null) return stored;
            }
            catch (JsonException)
            {
                // Fall through to the active policy / configured payroll rules.
            }
        }

        var activePolicy = await _dbContext.TaxInsurancePolicies.AsNoTracking()
            .Where(p => p.IsActive && p.EffectiveFrom <= period.EndDate)
            .OrderByDescending(p => p.EffectiveFrom)
            .ThenByDescending(p => p.Id)
            .FirstOrDefaultAsync(cancellationToken);
        if (activePolicy is not null)
        {
            var snapshot = TaxCalculationEngine.ToSnapshot(activePolicy);
            period.PolicyId = activePolicy.Id;
            period.PolicySnapshotJson = JsonSerializer.Serialize(snapshot);
            return snapshot;
        }

        var fallback = BuildFallbackPolicySnapshot(payrollRules);
        period.PolicyId = null;
        period.PolicySnapshotJson = JsonSerializer.Serialize(fallback);
        return fallback;
    }

    private static TaxPolicySnapshot BuildFallbackPolicySnapshot(PayrollRulesSettings rules)
    {
        return new TaxPolicySnapshot(
            PolicyId: 0,
            VersionName: "PayrollRulesSettings",
            PersonalDeduction: rules.PersonalDeduction,
            DependentDeduction: rules.DependentDeduction,
            TaxBrackets: BuildFallbackTaxBrackets(rules.TaxBrackets),
            FlatTaxThreshold: rules.FlatTaxThreshold,
            FlatTaxRate: rules.FlatTaxRate,
            LunchAllowanceTaxFreeCap: 0m,
            PhoneAllowanceTaxFreeCap: 0m,
            SocialInsuranceCap: rules.SocialInsuranceCap,
            UnemploymentInsuranceCap: rules.UnemploymentInsuranceCap,
            EmployeeRates: new EmployeeInsuranceRates(
                rules.SocialInsuranceRate / 100m,
                rules.HealthInsuranceRate / 100m,
                rules.UnemploymentInsuranceRate / 100m),
            EmployerRates: new EmployerInsuranceRates(
                rules.SocialInsuranceEmployerRate / 100m,
                rules.HealthInsuranceEmployerRate / 100m,
                rules.UnemploymentInsuranceEmployerRate / 100m,
                0.02m)
        );
    }

    private static List<TaxBracketItem> BuildFallbackTaxBrackets(IReadOnlyList<TaxBracketRule> rules)
    {
        if (rules.Count == 0) return TaxCalculationEngine.DefaultBrackets();

        var result = new List<TaxBracketItem>();
        var cumulative = 0m;
        foreach (var rule in rules.OrderBy(b => b.From))
        {
            var rate = rule.Rate / 100m;
            var quickSubtract = Math.Round(rule.From * rate - cumulative, 0);
            result.Add(new TaxBracketItem(rule.From, rule.To, rate, quickSubtract));
            if (rule.To.HasValue)
                cumulative += Math.Max(0m, rule.To.Value - rule.From) * rate;
        }
        return result.Count > 0 ? result : TaxCalculationEngine.DefaultBrackets();
    }

    private async Task<AttendanceRulesSettings> GetAttendanceRulesAsync(CancellationToken cancellationToken)
    {
        if (_settingService is not null)
            return await _settingService.GetAsync<AttendanceRulesSettings>(SettingKeys.AttendanceRules, cancellationToken);
        return new AttendanceRulesSettings();
    }

    private static HashSet<DateOnly> ParseHolidays(AttendanceRulesSettings rules)
    {
        return rules.Holidays
            .Select(h => DateOnly.TryParse(h.Date, out var date) ? date : (DateOnly?)null)
            .Where(d => d.HasValue)
            .Select(d => d!.Value)
            .ToHashSet();
    }

    private async Task<Dictionary<int, Dictionary<int, bool>>> LoadScheduleMapAsync(
        IReadOnlyCollection<int> employeeIds,
        CancellationToken cancellationToken)
    {
        var ids = employeeIds.ToList();
        if (ids.Count == 0) return new Dictionary<int, Dictionary<int, bool>>();
        var rows = await _dbContext.AttendanceGroupMembers.AsNoTracking()
            .Where(m => ids.Contains(m.EmployeeId) && m.AttendanceGroup.IsActive)
            .Select(m => new
            {
                m.EmployeeId,
                Days = m.AttendanceGroup.Schedule.Select(s => new { s.DayOfWeek, s.IsWorkingDay }).ToList()
            })
            .ToListAsync(cancellationToken);
        return rows
            .GroupBy(x => x.EmployeeId)
            .ToDictionary(
                g => g.Key,
                g => g.SelectMany(x => x.Days)
                    .GroupBy(d => d.DayOfWeek)
                    .ToDictionary(d => d.Key, d => d.First().IsWorkingDay));
    }

    private void ApplyPayslipCalculation(Payslip payslip, Employee emp, PayrollRunData data)
    {
        var period = data.Period;
        var rules = data.PayrollRules;
        var holidays = data.Holidays;
        var hoursPerDay = data.HoursPerDay > 0m ? data.HoursPerDay : 8m;
        data.Schedules.TryGetValue(emp.Id, out var schedule);
        var empLogs = data.Logs.TryGetValue(emp.Id, out var logs) ? logs : new List<AttendanceLog>();
        var empSalaryHistories = data.SalaryHistories.TryGetValue(emp.Id, out var histories) ? histories : new List<EmployeeSalaryHistory>();
        var empProbationHistories = data.ProbationHistories.TryGetValue(emp.Id, out var passedHistories) ? passedHistories : new List<EmployeeHistory>();
        var empDependents = data.Dependents.TryGetValue(emp.Id, out var dependentRecords) ? dependentRecords : new List<EmployeeDependent>();
        data.TaxProfiles.TryGetValue(emp.Id, out var taxProfile);

        var empType = string.Equals(emp.Status, "Probation", StringComparison.OrdinalIgnoreCase)
            ? "Probation"
            : (!string.IsNullOrWhiteSpace(emp.EmploymentType) ? emp.EmploymentType : "Official");
        var salaryType = string.IsNullOrWhiteSpace(emp.SalaryType) ? "Gross" : emp.SalaryType;
        var probationRate = emp.ProbationRate > 0m ? emp.ProbationRate : rules.ProbationDefaultRate;
        var appliedDependents = ResolveDependentsCount(emp, empDependents, period);
        var hasVerifiedC08 = ResolveCommitment08(emp, taxProfile, period.Year);
        var standardWorkDays = GetEmployeeStandardWorkDays(period, schedule, holidays);

        payslip.BaseSalary = emp.BaseSalary;
        payslip.EmploymentTypeSnapshot = empType;
        payslip.SalaryTypeSnapshot = salaryType;

        decimal actualWorkDays;
        decimal paidLeaveDays;
        decimal unpaidLeaveDays;
        decimal totalWorkHours;
        decimal effectiveWorkDays;
        if (empLogs.Count == 0)
        {
            var fallbackDays = GetFallbackWorkDays(emp, period, standardWorkDays, schedule, holidays);
            actualWorkDays = fallbackDays;
            paidLeaveDays = 0m;
            unpaidLeaveDays = 0m;
            effectiveWorkDays = fallbackDays;
            totalWorkHours = fallbackDays * hoursPerDay;
        }
        else
        {
            actualWorkDays = empLogs.Count(a => a.Status is "Present" or "Late" or "EarlyLeave" or "WFH");
            paidLeaveDays = empLogs.Count(a => a.Status == "OnLeave");
            unpaidLeaveDays = empLogs.Count(a => a.Status == "Absent");
            effectiveWorkDays = actualWorkDays + paidLeaveDays;
            totalWorkHours = empLogs.Sum(a => a.WorkHours);
        }

        decimal otWeekdayHours = 0m;
        decimal otWeekendHours = 0m;
        decimal otHolidayHours = 0m;
        foreach (var log in empLogs.Where(a => a.OvertimeHours != 0m))
        {
            if (holidays.Contains(log.WorkDate))
                otHolidayHours += log.OvertimeHours;
            else if (IsScheduledWorkingDay(log.WorkDate, schedule))
                otWeekdayHours += log.OvertimeHours;
            else
                otWeekendHours += log.OvertimeHours;
        }
        var totalOtHours = otWeekdayHours + otWeekendHours + otHolidayHours;

        decimal? probationDaysOverride = null;
        decimal? officialDaysOverride = null;
        SplitSegmentInput? splitSegment = null;

        // Khi đã chuyển chính thức, hồ sơ nhân viên có ProbationRate = 100 nên tỷ lệ thử việc cũ phải lấy từ lịch sử lương.
        decimal SegmentSalaryRate(string status, decimal? historyRate)
        {
            if (!IsProbationStatus(status)) return 100m;
            if (historyRate is > 0m) return historyRate.Value;
            return IsProbationStatus(emp.Status) ? probationRate : rules.ProbationDefaultRate;
        }

        var midTransition = empSalaryHistories
            // Dòng lịch sử ghi lúc nhận việc (hiệu lực = ngày vào làm) không phải là một lần đổi lương giữa kỳ.
            .Where(h => h.EffectiveDate > period.StartDate && h.EffectiveDate <= period.EndDate && h.EffectiveDate > emp.HireDate)
            .OrderByDescending(h => h.EffectiveDate)
            .ThenByDescending(h => h.Id)
            .FirstOrDefault();
        if (midTransition is not null)
        {
            var preHistory = empSalaryHistories
                .Where(h => h.EffectiveDate < midTransition.EffectiveDate)
                .OrderByDescending(h => h.EffectiveDate)
                .ThenByDescending(h => h.Id)
                .FirstOrDefault();
            decimal seg1Days;
            decimal seg2Days;
            if (empLogs.Count > 0)
            {
                seg1Days = empLogs.Count(a => a.WorkDate < midTransition.EffectiveDate &&
                    a.Status is "Present" or "Late" or "EarlyLeave" or "WFH" or "OnLeave");
                seg2Days = Math.Max(0m, effectiveWorkDays - seg1Days);
            }
            else
            {
                var (pre, post) = SplitDaysBySchedule(emp, period, midTransition.EffectiveDate, effectiveWorkDays, schedule, holidays);
                seg1Days = pre;
                seg2Days = post;
            }

            splitSegment = new SplitSegmentInput(
                Seg1From: emp.HireDate > period.StartDate ? emp.HireDate : period.StartDate,
                Seg1To: midTransition.EffectiveDate.AddDays(-1),
                Seg1Status: preHistory?.EmploymentStatus ?? "Probation",
                Seg1BaseSalary: preHistory?.BaseSalary ?? emp.BaseSalary,
                Seg1SalaryRate: SegmentSalaryRate(preHistory?.EmploymentStatus ?? "Probation", preHistory?.ProbationRate),
                Seg1WorkedDays: seg1Days,
                Seg2From: midTransition.EffectiveDate,
                Seg2To: period.EndDate,
                Seg2Status: midTransition.EmploymentStatus,
                Seg2BaseSalary: midTransition.BaseSalary,
                Seg2SalaryRate: SegmentSalaryRate(midTransition.EmploymentStatus, midTransition.ProbationRate),
                Seg2InsuranceSalary: midTransition.InsuranceSalary,
                Seg2WorkedDays: seg2Days
            );
        }
        else
        {
            var passedHistory = empProbationHistories
                .OrderByDescending(h => h.EffectiveDate)
                .ThenByDescending(h => h.Id)
                .FirstOrDefault();
            if (passedHistory is not null)
            {
                if (empLogs.Count > 0)
                {
                    probationDaysOverride = empLogs.Count(a => a.WorkDate < passedHistory.EffectiveDate &&
                        a.Status is "Present" or "Late" or "EarlyLeave" or "WFH" or "OnLeave");
                    officialDaysOverride = Math.Max(0m, effectiveWorkDays - probationDaysOverride.Value);
                }
                else
                {
                    var (probationDays, officialDays) = SplitDaysBySchedule(emp, period, passedHistory.EffectiveDate, effectiveWorkDays, schedule, holidays);
                    probationDaysOverride = probationDays;
                    officialDaysOverride = officialDays;
                }
            }
        }

        var stdDays = standardWorkDays > 0m ? standardWorkDays : 22m;
        var breakdown = new List<object>();
        List<object>? splitPayload = null;
        decimal proratedBase;
        decimal otHourlyRate = 0m;

        if (splitSegment is not null)
        {
            decimal seg1Base = splitSegment.Seg1BaseSalary * (splitSegment.Seg1SalaryRate / 100m);
            decimal seg2Base = splitSegment.Seg2BaseSalary * (splitSegment.Seg2SalaryRate / 100m);
            decimal seg1Amount = Math.Round(seg1Base / stdDays * splitSegment.Seg1WorkedDays, 0);
            decimal seg2Amount = Math.Round(seg2Base / stdDays * splitSegment.Seg2WorkedDays, 0);
            proratedBase = seg1Amount + seg2Amount;
            otHourlyRate = seg2Base / (stdDays * hoursPerDay);
            splitPayload = new List<object>
            {
                new
                {
                    label = $"Giai đoạn 1 ({splitSegment.Seg1Status})",
                    fromDate = splitSegment.Seg1From.ToString("dd/MM/yyyy"),
                    toDate = splitSegment.Seg1To.ToString("dd/MM/yyyy"),
                    status = splitSegment.Seg1Status,
                    baseSalary = splitSegment.Seg1BaseSalary,
                    salaryRate = splitSegment.Seg1SalaryRate,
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
                    salaryRate = splitSegment.Seg2SalaryRate,
                    workedDays = splitSegment.Seg2WorkedDays,
                    amount = seg2Amount
                }
            };
            breakdown.Add(new { label = $"Đoạn 1: {splitSegment.Seg1Status} ({splitSegment.Seg1From:dd/MM}-{splitSegment.Seg1To:dd/MM})", formula = $"{SegmentBaseText(splitSegment.Seg1BaseSalary, splitSegment.Seg1SalaryRate)} × ({splitSegment.Seg1WorkedDays:0.##}/{stdDays:0.##})", amount = seg1Amount });
            breakdown.Add(new { label = $"Đoạn 2: {splitSegment.Seg2Status} ({splitSegment.Seg2From:dd/MM}-{splitSegment.Seg2To:dd/MM})", formula = $"{SegmentBaseText(splitSegment.Seg2BaseSalary, splitSegment.Seg2SalaryRate)} × ({splitSegment.Seg2WorkedDays:0.##}/{stdDays:0.##})", amount = seg2Amount });
        }
        else if (empType is "PartTime" or "Intern")
        {
            if (emp.HourlyRate.HasValue && emp.HourlyRate.Value > 0m)
            {
                proratedBase = Math.Round(totalWorkHours * emp.HourlyRate.Value, 0);
                otHourlyRate = emp.HourlyRate.Value;
                breakdown.Add(new { label = "Lương theo giờ", formula = $"{totalWorkHours:0.##} giờ × {emp.HourlyRate.Value:N0} đ", amount = proratedBase });
            }
            else
            {
                proratedBase = Math.Round(payslip.BaseSalary * (effectiveWorkDays / stdDays), 0);
                otHourlyRate = 0m;
                breakdown.Add(new { label = "Trợ cấp / Lương cố định", formula = $"{payslip.BaseSalary:N0} × ({effectiveWorkDays:0.##}/{stdDays:0.##})", amount = proratedBase });
            }
        }
        else if (probationDaysOverride.HasValue && officialDaysOverride.HasValue)
        {
            decimal probPart = Math.Round(payslip.BaseSalary * (probationRate / 100m) * (probationDaysOverride.Value / stdDays), 0);
            decimal offPart = Math.Round(payslip.BaseSalary * (officialDaysOverride.Value / stdDays), 0);
            proratedBase = probPart + offPart;
            otHourlyRate = payslip.BaseSalary / (stdDays * hoursPerDay);
            breakdown.Add(new { label = $"Lương thử việc ({probationRate:0}%)", formula = $"{probationDaysOverride.Value:0.##}/{stdDays:0.##} công", amount = probPart });
            breakdown.Add(new { label = "Lương chính thức (100%)", formula = $"{officialDaysOverride.Value:0.##}/{stdDays:0.##} công", amount = offPart });
        }
        else if (string.Equals(empType, "Probation", StringComparison.OrdinalIgnoreCase))
        {
            decimal effectiveBase = payslip.BaseSalary * (probationRate / 100m);
            proratedBase = Math.Round(effectiveBase * (effectiveWorkDays / stdDays), 0);
            otHourlyRate = effectiveBase / (stdDays * hoursPerDay);
            breakdown.Add(new { label = $"Lương thử việc ({probationRate:0}%)", formula = $"{effectiveBase:N0} × ({effectiveWorkDays:0.##}/{stdDays:0.##})", amount = proratedBase });
        }
        else
        {
            proratedBase = Math.Round(payslip.BaseSalary * (effectiveWorkDays / stdDays), 0);
            otHourlyRate = payslip.BaseSalary / (stdDays * hoursPerDay);
            breakdown.Add(new { label = "Lương chính theo công", formula = $"{payslip.BaseSalary:N0} × ({effectiveWorkDays:0.##}/{stdDays:0.##})", amount = proratedBase });
        }

        decimal CalcOtPay(decimal hourlyRate)
        {
            if (hourlyRate <= 0m || totalOtHours == 0m) return 0m;
            return Math.Round(hourlyRate * (
                otWeekdayHours * (rules.OtWeekdayRate / 100m) +
                otWeekendHours * (rules.OtWeekendRate / 100m) +
                otHolidayHours * (rules.OtHolidayRate / 100m)), 0);
        }

        var otPay = CalcOtPay(otHourlyRate);
        var ot100Pay = Math.Round(otHourlyRate * totalOtHours, 0);
        var otherAllowances = payslip.Allowances + payslip.Bonus;

        var engineEmploymentType = splitSegment is not null
            ? IsProbationStatus(splitSegment.Seg1Status) && IsProbationStatus(splitSegment.Seg2Status) ? "Probation" : "SplitMonth"
            : probationDaysOverride.HasValue ? "Official" : empType;
        bool insuranceEligible;
        if (splitSegment is not null)
        {
            var isOfficialSegment = splitSegment.Seg2Status.Equals("Official", StringComparison.OrdinalIgnoreCase);
            insuranceEligible = splitSegment.Seg2Status is not ("Probation" or "PartTime" or "Intern") &&
                !(isOfficialSegment && splitSegment.Seg2WorkedDays < rules.InsuranceMinWorkDays);
        }
        else if (probationDaysOverride.HasValue)
        {
            insuranceEligible = true;
        }
        else
        {
            var hiredMidPeriod = emp.HireDate > period.StartDate && emp.HireDate <= period.EndDate;
            insuranceEligible = empType is not ("Probation" or "PartTime" or "Intern") &&
                !(hiredMidPeriod && effectiveWorkDays < rules.InsuranceMinWorkDays);
        }
        var rawInsuranceBase = splitSegment?.Seg2InsuranceSalary ?? emp.InsuranceSalary ?? payslip.BaseSalary;
        var baseOrTarget = string.Equals(salaryType, "Net", StringComparison.OrdinalIgnoreCase)
            ? proratedBase + otherAllowances + otPay
            : proratedBase;

        var result = TaxCalculationEngine.Calculate(new TaxEngineInput(
            EmploymentType: engineEmploymentType,
            SalaryType: salaryType,
            BaseSalaryOrTargetNet: baseOrTarget,
            StandardWorkDays: stdDays,
            EffectiveWorkedDays: effectiveWorkDays,
            OvertimePayTotal: otPay,
            OvertimePay100Percent: ot100Pay,
            LunchAllowance: 0m,
            PhoneAllowance: 0m,
            OtherAllowances: otherAllowances,
            TaxableAdjustments: 0m,
            NonTaxableAdjustments: 0m,
            OtherDeductions: payslip.OtherDeductions,
            InsuranceSalaryBase: insuranceEligible ? rawInsuranceBase : 0m,
            IsInsuranceEligible: insuranceEligible,
            VerifiedDependentsCount: appliedDependents,
            HasVerifiedCommitment08: hasVerifiedC08,
            ProbationRate: probationRate), data.Policy);

        payslip.StandardWorkDays = stdDays;
        payslip.ActualWorkDays = actualWorkDays;
        payslip.PaidLeaveDays = paidLeaveDays;
        payslip.UnpaidLeaveDays = unpaidLeaveDays;
        payslip.OvertimeHours = totalOtHours;
        payslip.OvertimePay = otPay;
        payslip.GrossSalary = result.GrossSalary;
        payslip.BHXH_Employee = result.BhxhEmployee;
        payslip.BHYT_Employee = result.BhytEmployee;
        payslip.BHTN_Employee = result.BhtnEmployee;
        payslip.BHXH_Employer = result.EmployerBhxh;
        payslip.BHYT_Employer = result.EmployerBhyt;
        payslip.BHTN_Employer = result.EmployerBhtn;
        payslip.TaxableIncome = result.AssessableIncome;
        payslip.PersonalDeduction = result.PersonalDeduction;
        payslip.DependentDeduction = result.DependentDeduction;
        payslip.PIT_Tax = result.PitTax;
        payslip.NetSalary = payslip.NetSalaryOverride ?? result.NetSalary;
        payslip.InsuranceSalaryBase = insuranceEligible ? rawInsuranceBase : 0m;
        payslip.TaxCalculationMethod = result.TaxMethod == "Commitment08Exempt" ? "Exempt" : result.TaxMethod;
        payslip.TaxMethod = result.TaxMethod;
        payslip.TaxExemptIncome = result.TaxExemptIncome;
        payslip.OtTaxExemptAmount = result.OtTaxExemptAmount;
        payslip.DependentsAppliedCount = appliedDependents;
        payslip.TotalDeductionsForTax = result.TotalDeductionsForTax;
        payslip.AssessableIncome = result.AssessableIncome;
        payslip.EmployerBhxh = result.EmployerBhxh;
        payslip.EmployerBhyt = result.EmployerBhyt;
        payslip.EmployerBhtn = result.EmployerBhtn;
        payslip.EmployerUnionFee = result.EmployerUnionFee;
        payslip.TotalEmployerCost = result.TotalEmployerCost;

        if (otPay > 0m)
            breakdown.Add(new
            {
                label = "Tiền tăng ca",
                formula = $"Ngày thường {otWeekdayHours:0.##}h × {rules.OtWeekdayRate:0}% · Ngày nghỉ {otWeekendHours:0.##}h × {rules.OtWeekendRate:0}% · Ngày lễ {otHolidayHours:0.##}h × {rules.OtHolidayRate:0}%",
                amount = otPay
            });
        if (payslip.Allowances > 0m)
            breakdown.Add(new { label = "Phụ cấp", formula = "Theo hợp đồng / điều chỉnh", amount = payslip.Allowances });
        if (payslip.Bonus > 0m)
            breakdown.Add(new { label = "Thưởng", formula = "Điều chỉnh kỳ lương", amount = payslip.Bonus });
        if (result.TaxExemptIncome > 0m)
            breakdown.Add(new { label = "Thu nhập miễn thuế", formula = data.Policy.OvertimeFullyExempt ? "Toàn bộ tiền tăng ca và phụ cấp miễn thuế theo chính sách" : "Phần tăng ca vượt mức 100% và phụ cấp miễn thuế theo chính sách", amount = result.TaxExemptIncome });
        var employeeInsurance = result.BhxhEmployee + result.BhytEmployee + result.BhtnEmployee;
        if (employeeInsurance > 0m)
            breakdown.Add(new { label = "BHXH / BHYT / BHTN (NLĐ)", formula = $"Trên nền {rawInsuranceBase:N0} đ", amount = -employeeInsurance });
        if (result.PersonalDeduction + result.DependentDeduction > 0m)
            breakdown.Add(new { label = "Giảm trừ gia cảnh", formula = $"Bản thân + {appliedDependents} người phụ thuộc", amount = result.PersonalDeduction + result.DependentDeduction });
        if (result.PitTax > 0m)
        {
            var taxLabel = result.TaxMethod == "Flat10Percent" ? "vãng lai"
                : result.TaxMethod == "Commitment08Exempt" ? "theo cam kết 08"
                : "lũy tiến";
            breakdown.Add(new { label = $"Thuế TNCN {taxLabel}", formula = $"Thu nhập tính thuế {result.AssessableIncome:N0} đ", amount = -result.PitTax });
        }
        if (payslip.OtherDeductions > 0m)
            breakdown.Add(new { label = "Khấu trừ khác", formula = "Điều chỉnh kỳ lương", amount = -payslip.OtherDeductions });
        if (payslip.NetSalaryOverride.HasValue)
        {
            breakdown.Add(new { label = "Thực nhận tự động", formula = "Theo thuế / BHXH hiện hành", amount = result.NetSalary });
            breakdown.Add(new
            {
                label = "Điều chỉnh thực nhận",
                formula = string.IsNullOrWhiteSpace(payslip.NetSalaryOverrideReason)
                    ? "Kế toán điều chỉnh"
                    : $"Kế toán điều chỉnh: {payslip.NetSalaryOverrideReason}",
                amount = payslip.NetSalaryOverride.Value - result.NetSalary
            });
        }
        breakdown.Add(new
        {
            label = "Thực lĩnh",
            formula = payslip.NetSalaryOverride.HasValue ? "Theo điều chỉnh của kế toán" : "Tổng thu nhập sau bảo hiểm & thuế",
            amount = payslip.NetSalary
        });

        payslip.CalculationBreakdownJson = splitPayload is not null
            ? JsonSerializer.Serialize(new { isSplitMonth = true, segments = splitPayload, items = breakdown })
            : JsonSerializer.Serialize(breakdown);
    }

    private static bool IsProbationStatus(string? status)
        => string.Equals(status, "Probation", StringComparison.OrdinalIgnoreCase);

    private static string SegmentBaseText(decimal baseSalary, decimal rate)
        => rate == 100m ? $"{baseSalary:N0}" : $"{baseSalary:N0} × {rate:0.##}%";

    private static decimal GetEmployeeStandardWorkDays(PayrollPeriod period, IReadOnlyDictionary<int, bool>? schedule, IReadOnlySet<DateOnly> holidays)
    {
        if (schedule is { Count: > 0 })
        {
            var scheduledDays = CountScheduledDays(period.StartDate, period.EndDate, schedule, holidays);
            if (scheduledDays > 0) return scheduledDays;
        }
        return period.StandardWorkDays > 0m ? period.StandardWorkDays : 22m;
    }

    /// <summary>
    /// Hợp đồng áp dụng cho kỳ lương: ưu tiên bản có hiệu lực trong kỳ. Nếu hợp đồng đã hết hạn mà chưa ký lại,
    /// dùng bản gần nhất để nhân viên đang làm không mất phụ cấp.
    /// </summary>
    public static Contract? SelectContractForPeriod(IEnumerable<Contract> contracts, DateOnly start, DateOnly end)
    {
        var started = contracts.Where(c => c.Status != "Draft" && c.StartDate <= end)
            .OrderByDescending(c => c.StartDate).ToList();
        return started.FirstOrDefault(c => c.EndDate is null || c.EndDate >= start)
            ?? started.FirstOrDefault(c => c.Status != "Terminated")
            ?? contracts.Where(c => c.Status == "Active").OrderBy(c => c.StartDate).FirstOrDefault();
    }

    private static decimal GetFallbackWorkDays(
        Employee emp,
        PayrollPeriod period,
        decimal standardWorkDays,
        IReadOnlyDictionary<int, bool>? schedule,
        IReadOnlySet<DateOnly> holidays)
    {
        var employedFullPeriod = emp.HireDate <= period.StartDate &&
            (!emp.TerminationDate.HasValue || emp.TerminationDate.Value >= period.EndDate);
        if (employedFullPeriod) return standardWorkDays;

        var from = emp.HireDate > period.StartDate ? emp.HireDate : period.StartDate;
        var to = emp.TerminationDate.HasValue && emp.TerminationDate.Value < period.EndDate
            ? emp.TerminationDate.Value
            : period.EndDate;
        if (to < from) return 0m;

        if (schedule is { Count: > 0 })
            return CountScheduledDays(from, to, schedule, holidays);

        var fullScheduledDays = CountScheduledDays(period.StartDate, period.EndDate, null, holidays);
        if (fullScheduledDays <= 0) return 0m;
        var employedScheduledDays = CountScheduledDays(from, to, null, holidays);
        return Math.Round(standardWorkDays * employedScheduledDays / fullScheduledDays, 2);
    }

    private static (decimal Pre, decimal Post) SplitDaysBySchedule(
        Employee emp,
        PayrollPeriod period,
        DateOnly transitionDate,
        decimal effectiveWorkDays,
        IReadOnlyDictionary<int, bool>? schedule,
        IReadOnlySet<DateOnly> holidays)
    {
        var preFrom = emp.HireDate > period.StartDate ? emp.HireDate : period.StartDate;
        var preTo = transitionDate.AddDays(-1);
        if (preTo > period.EndDate) preTo = period.EndDate;
        if (emp.TerminationDate.HasValue && preTo > emp.TerminationDate.Value)
            preTo = emp.TerminationDate.Value;
        var postFrom = transitionDate < emp.HireDate ? emp.HireDate : transitionDate;
        var postTo = emp.TerminationDate.HasValue && emp.TerminationDate.Value < period.EndDate
            ? emp.TerminationDate.Value
            : period.EndDate;

        var preScheduled = preTo >= preFrom ? CountScheduledDays(preFrom, preTo, schedule, holidays) : 0;
        var postScheduled = postTo >= postFrom ? CountScheduledDays(postFrom, postTo, schedule, holidays) : 0;
        var total = preScheduled + postScheduled;
        if (total == 0) return (0m, effectiveWorkDays);
        var pre = Math.Round(effectiveWorkDays * preScheduled / total, 2);
        return (pre, Math.Max(0m, effectiveWorkDays - pre));
    }

    private static decimal CountScheduledDays(
        DateOnly from,
        DateOnly to,
        IReadOnlyDictionary<int, bool>? schedule,
        IReadOnlySet<DateOnly> holidays)
    {
        if (to < from) return 0m;
        var total = 0m;
        for (var date = from; date <= to; date = date.AddDays(1))
        {
            if (holidays.Contains(date)) continue;
            if (IsScheduledWorkingDay(date, schedule)) total += 1m;
        }
        return total;
    }

    private static bool IsScheduledWorkingDay(DateOnly date, IReadOnlyDictionary<int, bool>? schedule)
    {
        if (schedule is { Count: > 0 })
            return schedule.TryGetValue((int)date.DayOfWeek, out var isWorking) && isWorking;
        return date.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday);
    }

    private static int ResolveDependentsCount(Employee employee, IReadOnlyList<EmployeeDependent> records, PayrollPeriod period)
    {
        var applicable = records
            .Where(d => d.EffectiveFrom <= period.EndDate &&
                        (!d.EffectiveTo.HasValue || d.EffectiveTo.Value >= period.StartDate))
            .ToList();
        if (applicable.Count == 0) return employee.DependentCount;
        return applicable.Count(d => string.Equals(d.VerificationStatus, "Verified", StringComparison.OrdinalIgnoreCase));
    }

    private static bool ResolveCommitment08(Employee employee, EmployeeTaxProfile? profile, int year)
    {
        if (profile is null) return employee.HasTaxCommitment08;
        return profile.HasCommitment08 &&
               string.Equals(profile.VerificationStatus, "Verified", StringComparison.OrdinalIgnoreCase) &&
               profile.Commitment08Year == year &&
               !string.IsNullOrWhiteSpace(profile.TaxCode);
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
        p.PeriodType,
        p.Payslips.Sum(ps => ps.GrossSalary),
        p.Payslips.Count(ps => ps.HasOpenFeedback)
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
        NormalizeFeedback(p.FeedbackJson),
        p.HasOpenFeedback,
        p.GrossSalary - (p.BHXH_Employee + p.BHYT_Employee + p.BHTN_Employee) - p.PIT_Tax - p.OtherDeductions,
        p.NetSalaryOverride,
        p.NetSalaryOverrideReason
    );

    public async Task<PayslipDto> SubmitPayslipFeedbackAsync(
        int payslipId,
        PayslipFeedbackRequest request,
        CancellationToken cancellationToken = default)
    {
        var payslip = await _dbContext.Payslips
            .Include(p => p.PayrollPeriod)
            .Include(p => p.Employee).ThenInclude(e => e.Department)
            .Include(p => p.Employee).ThenInclude(e => e.Position)
            .Include(p => p.Employee).ThenInclude(e => e.User)
            .FirstOrDefaultAsync(p => p.Id == payslipId, cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy phiếu lương.");

        // Chủ phiếu lương luôn là người hỏi, kể cả khi có quyền quản lý lương, để không tự giải quyết thắc mắc của mình.
        var isOwner = payslip.EmployeeId == _currentUser.EmployeeId;
        var canManage = HasPerm(Permissions.PayrollManage);
        if (!isOwner && !canManage && !HasPerm(Permissions.PayrollApprove))
            throw new ForbiddenException("Bạn không có quyền trao đổi về phiếu lương của người khác.");
        if (isOwner && payslip.PayrollPeriod.Status is not ("Paid" or "TaxFiled"))
            throw new ForbiddenException("Phiếu lương chưa được phát hành.");

        var message = request.Message?.Trim() ?? "";
        if (message.Length == 0 && !(isOwner && request.Resolve))
            throw new BusinessValidationException("message", isOwner
                ? "Vui lòng nhập nội dung thắc mắc."
                : "Vui lòng nhập nội dung trả lời nhân viên.");
        if (message.Length > 2000)
            throw new BusinessValidationException("message", "Nội dung tối đa 2.000 ký tự.");
        if (request.Resolve && !payslip.HasOpenFeedback)
            throw new BusinessValidationException("resolve", "Thắc mắc này đã được giải quyết trước đó.");

        var amount = request.AdjustmentAmount is { } value ? Math.Round(value, 0) : 0m;
        if (amount != 0m)
        {
            if (isOwner || !canManage)
                throw new ForbiddenException("Chỉ bộ phận Lương & Phúc lợi được ghi khoản bù hoặc thu hồi.");
            if (!request.Resolve)
                throw new BusinessValidationException("adjustmentAmount", "Khoản bù hoặc thu hồi chỉ được ghi khi kết thúc thắc mắc.");
            if (Math.Abs(amount) > payslip.GrossSalary)
                throw new BusinessValidationException("adjustmentAmount", "Số tiền không được lớn hơn tổng thu nhập của phiếu lương này.");
            if (payslip.PayrollPeriod.Status is not ("Paid" or "TaxFiled"))
                throw new BusinessValidationException("adjustmentAmount", "Kỳ lương chưa chi trả, hãy sửa trực tiếp trên phiếu lương.");
            if (payslip.Employee.Status == "Resigned" || payslip.Employee.TerminationDate.HasValue)
                throw new BusinessValidationException("adjustmentAmount", "Nhân viên đã hoặc sắp nghỉ việc nên có thể không còn kỳ lương sau. Hãy xử lý ngay trong kỳ này.");
        }

        var userId = _currentUser.UserId ?? 0;
        var senderName = _currentUser.Email ?? "Người dùng";
        if (_currentUser.EmployeeId.HasValue)
        {
            var empName = await _dbContext.Employees
                .AsNoTracking()
                .Where(e => e.Id == _currentUser.EmployeeId.Value)
                .Select(e => e.FullName)
                .FirstOrDefaultAsync(cancellationToken);
            if (!string.IsNullOrWhiteSpace(empName)) senderName = empName;
        }

        var msgText = message.Length > 0 ? message : "Đã rõ, tôi không còn thắc mắc.";
        var now = DateTime.UtcNow;
        var list = ReadFeedback(payslip.FeedbackJson);
        list.Add(new PayslipFeedbackMessage(
            userId,
            senderName,
            isOwner ? "Employee" : _currentUser.Role ?? "Employee",
            msgText,
            now,
            request.Resolve ? "Resolved" : isOwner ? "Question" : "Reply",
            amount != 0m ? amount : null));

        payslip.FeedbackJson = JsonSerializer.Serialize(list, FeedbackJsonOptions);
        if (request.Resolve) payslip.HasOpenFeedback = false;
        else if (isOwner) payslip.HasOpenFeedback = true;
        payslip.UpdatedAt = now;

        var periodText = $"{payslip.PayrollPeriod.Month:00}/{payslip.PayrollPeriod.Year}";
        if (amount != 0m)
        {
            _dbContext.PayrollAdjustments.Add(new PayrollAdjustment
            {
                PayrollPeriodId = payslip.PayrollPeriodId,
                EmployeeId = payslip.EmployeeId,
                AdjustmentType = amount > 0m ? "RetroPay" : "Deduction",
                Title = $"{(amount > 0m ? "Bù" : "Thu hồi")} sai lệch lương tháng {periodText}",
                Amount = Math.Abs(amount),
                IsTaxable = amount > 0m,
                Reason = msgText.Length > 500 ? msgText[..500] : msgText,
                CreatedByUserId = userId,
                CreatedAt = now,
                SourcePayslipId = payslip.Id
            });
        }

        await _dbContext.SaveChangesAsync(cancellationToken);

        if (!isOwner)
        {
            if (payslip.Employee.User is not null)
            {
                var outcome = amount > 0m ? $" Bù {amount:N0} ₫ vào kỳ lương sau." : amount < 0m ? $" Trừ {-amount:N0} ₫ vào kỳ lương sau." : "";
                await NotifyUsersAsync(
                    new[] { payslip.Employee.User.Id },
                    request.Resolve ? $"Thắc mắc phiếu lương tháng {periodText} đã được giải quyết" : $"Có phản hồi về phiếu lương tháng {periodText}",
                    Shorten($"{senderName}: {msgText}") + outcome,
                    "Payroll",
                    payslip.Id,
                    $"/payroll/my-payslips?feedback={payslip.Id}",
                    cancellationToken);
            }
        }
        else if (!request.Resolve)
        {
            var handlerIds = (await GetUserIdsWithPermissionAsync(Permissions.PayrollManage, cancellationToken))
                .Where(id => id != userId).ToList();
            // Người duy nhất phụ trách lương hỏi về phiếu của chính mình: chuyển cho người duyệt lương.
            if (handlerIds.Count == 0)
                handlerIds = (await GetUserIdsWithPermissionAsync(Permissions.PayrollApprove, cancellationToken))
                    .Where(id => id != userId).ToList();

            await NotifyUsersAsync(
                handlerIds,
                $"Thắc mắc phiếu lương tháng {periodText}",
                Shorten($"{payslip.Employee.FullName} ({payslip.Employee.EmployeeCode}): {msgText}"),
                "Payroll",
                payslip.PayrollPeriodId,
                $"/payroll/periods/{payslip.PayrollPeriodId}?feedback={payslip.Id}",
                cancellationToken);
        }

        await _dbContext.SaveChangesAsync(cancellationToken);
        return MapPayslipDto(payslip);
    }

    private static readonly JsonSerializerOptions FeedbackJsonOptions = new(JsonSerializerDefaults.Web);

    private static string Shorten(string text) => text.Length <= 300 ? text : text[..297] + "...";

    private static List<PayslipFeedbackMessage> ReadFeedback(string? json) =>
        string.IsNullOrWhiteSpace(json)
            ? new List<PayslipFeedbackMessage>()
            : JsonSerializer.Deserialize<List<PayslipFeedbackMessage>>(json, FeedbackJsonOptions) ?? new List<PayslipFeedbackMessage>();

    /// <summary>Dữ liệu cũ lưu tên trường viết hoa chữ đầu; chuẩn hóa để giao diện đọc được.</summary>
    private static string? NormalizeFeedback(string? json) =>
        string.IsNullOrWhiteSpace(json) ? null : JsonSerializer.Serialize(ReadFeedback(json), FeedbackJsonOptions);

    /// <summary>Cộng các khoản bù/thu hồi đang chờ của kỳ trước vào phiếu lương. Mỗi khoản chỉ được cộng một lần.</summary>
    private async Task<Dictionary<int, List<PayrollAdjustment>>> LoadPendingCorrectionsAsync(PayrollPeriod period, CancellationToken cancellationToken)
    {
        if (period.PeriodType != "Monthly") return new();
        var list = await _dbContext.PayrollAdjustments
            .Where(a => a.SourcePayslipId != null && a.AppliedPeriodId == null
                && (a.PayrollPeriod!.Year < period.Year
                    || (a.PayrollPeriod.Year == period.Year && a.PayrollPeriod.Month < period.Month)))
            .ToListAsync(cancellationToken);
        return list.GroupBy(a => a.EmployeeId).ToDictionary(g => g.Key, g => g.ToList());
    }

    private static void ApplyCorrections(Payslip payslip, int periodId, IEnumerable<PayrollAdjustment> corrections)
    {
        // Thực nhận đang bị ghi đè thủ công thì khoản bù không có tác dụng: để chờ kỳ sau.
        if (payslip.NetSalaryOverride.HasValue) return;
        foreach (var item in corrections)
        {
            if (item.AdjustmentType == "Deduction") payslip.OtherDeductions += item.Amount;
            else payslip.Bonus += item.Amount;
            var note = $"{item.Title}: {item.Amount:N0} ₫";
            payslip.Notes = string.IsNullOrWhiteSpace(payslip.Notes) ? note : $"{payslip.Notes}; {note}";
            if (payslip.Notes.Length > 500) payslip.Notes = payslip.Notes[..500];
            item.AppliedPeriodId = periodId;
        }
    }

    private bool HasPerm(string permission) =>
        string.Equals(_currentUser.Role, "SuperAdmin", StringComparison.OrdinalIgnoreCase)
        || _currentUser.Permissions.Contains(permission, StringComparer.OrdinalIgnoreCase);

    private async Task<List<int>> GetUserIdsWithPermissionAsync(string permission, CancellationToken cancellationToken)
    {
        var roles = await _dbContext.Roles.AsNoTracking().Where(r => r.IsActive).ToListAsync(cancellationToken);
        var codes = roles
            .Where(r => r.RoleCode == UserAccessResolver.SuperAdmin
                || Permissions.Resolve(r.RoleCode, r.PermissionsJson).Contains(permission, StringComparer.OrdinalIgnoreCase))
            .Select(r => r.RoleCode)
            .ToArray();
        return await _dbContext.Users.AsNoTracking()
            .Where(u => u.IsActive)
            .InRole(codes)
            .Select(u => u.Id)
            .ToListAsync(cancellationToken);
    }
}
