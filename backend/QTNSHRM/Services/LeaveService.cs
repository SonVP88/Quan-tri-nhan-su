using System.Text.Json;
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
    Task<ValidateLeaveBalanceResponse> ValidateBalanceAsync(int employeeId, int leaveTypeId, decimal requestedDays, int? year, DateOnly? startDate, DateOnly? endDate, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<LeaveCalendarItemDto>> GetCalendarAsync(int month, int year, CancellationToken cancellationToken = default);
    Task<LeaveRolloverPreviewDto> PreviewRolloverAsync(int fromYear, int toYear, CancellationToken cancellationToken = default);
    Task<LeaveRolloverResultDto> RolloverLeaveBalancesAsync(int fromYear, int toYear, CancellationToken cancellationToken = default);
    Task EnsureSchemaAsync(CancellationToken cancellationToken = default);
    Task<IReadOnlyList<LeavePolicyDto>> GetPoliciesAsync(CancellationToken cancellationToken = default);
    Task<LeavePolicyDto> UpsertPolicyAsync(int? id, UpsertLeavePolicyRequest request, CancellationToken cancellationToken = default);
    Task DeletePolicyAsync(int id, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<LeaveLedgerDto>> GetLedgerAsync(int? employeeId, int? year, int? leaveTypeId, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<HolidayCalendarItemDto>> GetHolidaysAsync(int? year = null, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<HolidayCalendarItemDto>> UpsertHolidayAsync(HolidayCalendarItemDto request, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<HolidayCalendarItemDto>> DeleteHolidayAsync(string date, CancellationToken cancellationToken = default);
}

public class LeaveService : ILeaveService
{
    private readonly QTNSHRMDbContext _dbContext;
    private readonly ICurrentUserProvider _currentUser;
    private readonly ISystemSettingService? _settingService;

    public LeaveService(
        QTNSHRMDbContext dbContext,
        ICurrentUserProvider currentUser,
        ISystemSettingService? settingService = null)
    {
        _dbContext = dbContext;
        _currentUser = currentUser;
        _settingService = settingService;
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
            ?? throw new NotFoundException($"Không tìm thấy loại phép mã {id}.");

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

        var nowVn = VietnamTimeHelper.Now();
        var today = DateOnly.FromDateTime(nowVn);
        var currentMonth = targetYear == nowVn.Year ? nowVn.Month : 12;
        var counted = await LeaveMath.CountedCarryAsync(_dbContext, list, today, cancellationToken);

        return list.Select(lb =>
        {
            if (string.Equals(lb.LeaveType.LeaveTypeCode, "ANNUAL", StringComparison.OrdinalIgnoreCase))
            {
                // Tích luỹ theo tháng (1 ngày/tháng, cộng dồn các tháng chưa dùng trong năm).
                // Phép tồn năm trước (CarriedOverDays) dùng đến hết CarriedOverExpireDate nếu có đặt hạn.
                var accrued = LeaveMath.Accrued(lb.TotalDays, lb.Employee.HireDate, lb.Year, currentMonth);
                var activeCarried = lb.CarriedOverDays > 0m && (!lb.CarriedOverExpireDate.HasValue || today <= lb.CarriedOverExpireDate.Value)
                    ? lb.CarriedOverDays
                    : 0m;
                var remaining = Math.Max(0m, accrued + counted[lb.Id] - lb.UsedDays - lb.PendingDays);
                return new LeaveBalanceDto(
                    lb.Id,
                    lb.EmployeeId,
                    lb.Employee.EmployeeCode,
                    lb.Employee.FullName,
                    lb.LeaveTypeId,
                    lb.LeaveType.LeaveTypeCode,
                    lb.LeaveType.LeaveTypeName,
                    lb.LeaveType.IsPaid,
                    lb.Year,
                    accrued,
                    lb.UsedDays,
                    lb.PendingDays,
                    remaining,
                    activeCarried,
                    lb.CarriedOverExpireDate,
                    lb.TotalDays
                );
            }

            var otherCarried = lb.CarriedOverDays > 0m && (!lb.CarriedOverExpireDate.HasValue || today <= lb.CarriedOverExpireDate.Value)
                ? lb.CarriedOverDays
                : 0m;
            return new LeaveBalanceDto(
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
                lb.TotalDays + counted[lb.Id] - lb.UsedDays - lb.PendingDays,
                otherCarried,
                lb.CarriedOverExpireDate,
                lb.TotalDays
            );
        }).ToList();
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

        _dbContext.LeaveLedgers.Add(new LeaveLedger
        {
            EmployeeId = entity.EmployeeId,
            LeaveTypeId = entity.LeaveTypeId,
            Year = entity.Year,
            TransactionType = "Adjustment",
            DeltaDays = request.TotalDays,
            BalanceAfter = entity.TotalDays + entity.CarriedOverDays - entity.UsedDays - entity.PendingDays,
            ReferenceType = "ManualAdjust",
            Note = $"Điều chỉnh tổng quỹ phép năm {entity.Year} thành {request.TotalDays:0.##} ngày",
            CreatedByUserId = _currentUser.UserId,
            CreatedAt = DateTime.UtcNow
        });
        await _dbContext.SaveChangesAsync(cancellationToken);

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
            entity.TotalDays + entity.CarriedOverDays - entity.UsedDays - entity.PendingDays,
            entity.CarriedOverDays,
            entity.CarriedOverExpireDate,
            entity.TotalDays
        );
    }

    public Task<ValidateLeaveBalanceResponse> ValidateBalanceAsync(
        int employeeId,
        int leaveTypeId,
        decimal requestedDays,
        int? year,
        CancellationToken cancellationToken = default) =>
        ValidateBalanceAsync(employeeId, leaveTypeId, requestedDays, year, null, null, cancellationToken);

    public async Task<ValidateLeaveBalanceResponse> ValidateBalanceAsync(
        int employeeId,
        int leaveTypeId,
        decimal requestedDays,
        int? year,
        DateOnly? startDate,
        DateOnly? endDate,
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

        var targetYear = startDate?.Year ?? year ?? VietnamTimeHelper.Now().Year;
        var balance = await _dbContext.LeaveBalances
            .AsNoTracking()
            .FirstOrDefaultAsync(lb =>
                lb.EmployeeId == employeeId &&
                lb.LeaveTypeId == leaveTypeId &&
                lb.Year == targetYear, cancellationToken);
        // Phép năm trước phải còn hạn vào ngày nghỉ cuối cùng, không phải vào ngày nộp đơn.
        var leaveDate = endDate ?? startDate ?? DateOnly.FromDateTime(VietnamTimeHelper.Now());
        var carried = balance is null
            ? 0m
            : (await LeaveMath.CountedCarryAsync(_dbContext, new[] { balance }, leaveDate, cancellationToken))[balance.Id];

        // Phép năm (ANNUAL): tích luỹ theo tháng (1 ngày/tháng, cộng dồn trong năm) + phép tồn năm trước còn hạn
        if (string.Equals(leaveType.LeaveTypeCode, "ANNUAL", StringComparison.OrdinalIgnoreCase))
        {
            var nowVn = VietnamTimeHelper.Now();
            var targetMonth = endDate?.Year == targetYear
                ? endDate.Value.Month
                : (targetYear == nowVn.Year ? nowVn.Month : 12);

            var hireDate = await _dbContext.Employees.AsNoTracking()
                .Where(e => e.Id == employeeId).Select(e => e.HireDate).FirstOrDefaultAsync(cancellationToken);
            var accrued = balance is not null ? LeaveMath.Accrued(balance.TotalDays, hireDate, targetYear, targetMonth) : 0m;

            var rem = balance is not null
                ? Math.Max(0m, accrued + carried - balance.UsedDays - balance.PendingDays)
                : 0m;

            if (requestedDays > rem)
            {
                return new ValidateLeaveBalanceResponse(
                    false,
                    $"Số ngày xin nghỉ ({requestedDays} ngày) vượt quá quỹ phép tích luỹ đến tháng {targetMonth:00}/{targetYear} ({rem} ngày còn lại).",
                    rem
                );
            }

            return new ValidateLeaveBalanceResponse(true, $"Hợp lệ (còn {rem} ngày phép tích luỹ đến tháng {targetMonth:00}/{targetYear}).", rem);
        }

        decimal remaining = balance is not null
            ? balance.TotalDays + carried - balance.UsedDays - balance.PendingDays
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

    /// <summary>
    /// Ai nghỉ ngày nào trong tháng. Nhân sự xem toàn công ty, người khác xem phòng mình và người mình quản lý.
    /// Loại phép và đơn chưa duyệt chỉ hiện với nhân sự, quản lý của người đó và chính người đó.
    /// </summary>
    public async Task<IReadOnlyList<LeaveCalendarItemDto>> GetCalendarAsync(int month, int year, CancellationToken cancellationToken = default)
    {
        if (month is < 1 or > 12 || year is < 2000 or > 2100) throw new AppException("Tháng hoặc năm không hợp lệ.");
        var from = new DateOnly(year, month, 1);
        var to = from.AddMonths(1).AddDays(-1);
        var isHr = _currentUser.IsHr();
        var me = _currentUser.EmployeeId ?? 0;

        var managedDepts = new HashSet<int>();
        int? myDept = null;
        if (!isHr)
        {
            var depts = await _dbContext.Departments.AsNoTracking().Select(d => new { d.Id, d.ParentId, d.ManagerId }).ToListAsync(cancellationToken);
            var queue = new Queue<int>(depts.Where(d => d.ManagerId == me).Select(d => d.Id));
            while (queue.TryDequeue(out var id))
                if (managedDepts.Add(id))
                    foreach (var child in depts.Where(d => d.ParentId == id)) queue.Enqueue(child.Id);
            myDept = await _dbContext.Employees.Where(e => e.Id == me).Select(e => (int?)e.DepartmentId).FirstOrDefaultAsync(cancellationToken);
        }

        // Đơn nghỉ nộp trước tối đa một năm; ngày nghỉ nằm trong nội dung đơn nên lọc tiếp ở dưới.
        var since = from.AddYears(-1).ToDateTime(TimeOnly.MinValue);
        var requests = await _dbContext.ApprovalRequests.AsNoTracking()
            .Where(r => (r.RequestType == "Leave" || r.RequestType == "LEAVE")
                && (r.Status == "Approved" || r.Status == "Pending")
                && r.RevokeStatus != "Revoked"
                && r.SubmittedAt >= since
                && r.Requester.Status != "Resigned"
                && (isHr || r.RequesterId == me || r.Requester.ManagerId == me
                    || r.Requester.DepartmentId == myDept || managedDepts.Contains(r.Requester.DepartmentId)))
            .Select(r => new
            {
                r.RequesterId, r.Requester.FullName, r.Requester.DepartmentId, r.Requester.Department.DepartmentName,
                r.Requester.ManagerId, r.Status, r.PayloadJson
            })
            .ToListAsync(cancellationToken);
        var typeNames = await _dbContext.LeaveTypes.AsNoTracking().ToDictionaryAsync(t => t.Id, t => t.LeaveTypeName, cancellationToken);

        var items = new List<LeaveCalendarItemDto>();
        foreach (var r in requests)
        {
            var mayKnow = isHr || r.RequesterId == me || r.ManagerId == me || managedDepts.Contains(r.DepartmentId);
            var pending = r.Status == "Pending";
            if ((pending && !mayKnow) || string.IsNullOrWhiteSpace(r.PayloadJson)) continue;

            using var doc = System.Text.Json.JsonDocument.Parse(r.PayloadJson);
            string? Text(string name) => doc.RootElement.TryGetProperty(name, out var v) && v.ValueKind == System.Text.Json.JsonValueKind.String ? v.GetString() : null;
            if (!DateOnly.TryParse(Text("startDate"), out var start) || !DateOnly.TryParse(Text("endDate"), out var end)) continue;
            if (end < from || start > to) continue;

            string? typeName = null;
            if (mayKnow)
                typeName = Text("leaveTypeName")
                    ?? (doc.RootElement.TryGetProperty("leaveTypeId", out var t) && t.TryGetInt32(out var typeId) ? typeNames.GetValueOrDefault(typeId) : null);
            items.Add(new LeaveCalendarItemDto(r.RequesterId, r.FullName, r.DepartmentName, start, end, Text("session") ?? "FullDay", typeName, pending));
        }
        return items.OrderBy(i => i.StartDate).ThenBy(i => i.EmployeeName).ToList();
    }

    private sealed record RolloverPlan(LeaveType AnnualType, LeaveRolloverPreviewDto Preview);

    private async Task<RolloverPlan> BuildRolloverPlanAsync(int fromYear, int toYear, CancellationToken cancellationToken)
    {
        if (toYear != fromYear + 1)
            throw new AppException("Năm đích phải liền kề sau năm nguồn (ví dụ từ 2026 sang 2027).");
        var thisYear = VietnamTimeHelper.Now().Year;
        if (fromYear < thisYear - 1 || fromYear > thisYear)
            throw new AppException($"Chỉ mở được quỹ phép năm {thisYear} hoặc {thisYear + 1}.");

        var rules = _settingService is not null
            ? await _settingService.GetAsync<AttendanceRulesSettings>(SettingKeys.AttendanceRules, cancellationToken)
            : new AttendanceRulesSettings();

        decimal? maxCarry = rules.LeaveCarryOverMode switch
        {
            "None" => 0m,
            "Limited" => Math.Max(0m, rules.MaxLeaveCarryOverDays),
            _ => null
        };
        DateOnly? expireDate = null;
        if (rules.CarryOverExpiry == "Date")
        {
            var parts = (rules.CarryOverExpireMonthDay ?? "").Split('-');
            expireDate = parts.Length == 2 && int.TryParse(parts[0], out var m) && int.TryParse(parts[1], out var d) && m is >= 1 and <= 12 && d >= 1
                ? new DateOnly(toYear, m, Math.Min(d, DateTime.DaysInMonth(toYear, m)))
                : new DateOnly(toYear, 3, 31);
        }

        var annualType = await _dbContext.LeaveTypes
            .AsNoTracking()
            .FirstOrDefaultAsync(lt => lt.LeaveTypeCode == "ANNUAL", cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy loại phép năm.");

        var employees = await _dbContext.Employees
            .AsNoTracking()
            .Where(e => e.Status != "Resigned")
            .OrderBy(e => e.EmployeeCode)
            .Select(e => new { e.Id, e.EmployeeCode, e.FullName, e.Department.DepartmentName, e.Status, e.HireDate })
            .ToListAsync(cancellationToken);
        var balances = await _dbContext.LeaveBalances
            .AsNoTracking()
            .Where(lb => lb.LeaveTypeId == annualType.Id && lb.Year >= fromYear - 1 && lb.Year <= toYear)
            .ToListAsync(cancellationToken);
        var source = balances.Where(b => b.Year == fromYear).ToDictionary(b => b.EmployeeId);
        var target = balances.Where(b => b.Year == toYear).ToDictionary(b => b.EmployeeId);
        var before = balances.Where(b => b.Year == fromYear - 1).ToDictionary(b => b.EmployeeId);
        // Đến cuối năm nguồn, phép cũ đã hết hạn thì chỉ tính phần đã nghỉ trước hạn.
        var counted = await LeaveMath.CountedCarryAsync(_dbContext, source.Values, new DateOnly(toYear, 1, 1), cancellationToken);

        var rows = employees.Select(e =>
        {
            var src = source.GetValueOrDefault(e.Id);
            var earned = src is null ? 0m : LeaveMath.Accrued(src.TotalDays, e.HireDate, fromYear, 12);
            var unused = src is null ? 0m : Math.Max(0m, earned + counted[src.Id] - src.UsedDays - src.PendingDays);
            // Luật cho nghỉ gộp tối đa 3 năm: phép của năm mới cộng phép hai năm liền trước.
            var earnedBefore = LeaveMath.Accrued(before.GetValueOrDefault(e.Id)?.TotalDays ?? annualType.DefaultDaysPerYear, e.HireDate, fromYear - 1, 12);
            var carry = Math.Min(unused, Math.Min(maxCarry ?? decimal.MaxValue, earned + earnedBefore));

            // Định mức năm mới: giữ mức đang cao hơn chuẩn, cộng 1 ngày cho mỗi N năm làm việc tính đến 01/01 năm mới.
            var years = toYear - e.HireDate.Year - (e.HireDate.DayOfYear > 1 ? 1 : 0);
            var seniority = rules.AnnualLeaveSeniorityYears > 0 ? Math.Max(0, years) / rules.AnnualLeaveSeniorityYears : 0;
            var quota = e.Status == "Probation"
                ? 0m
                : Math.Max(src?.TotalDays ?? 0m, annualType.DefaultDaysPerYear + seniority);

            var opened = target.GetValueOrDefault(e.Id);
            return new LeaveRolloverRowDto(
                e.Id, e.EmployeeCode, e.FullName, e.DepartmentName,
                unused, carry, unused - carry, opened?.TotalDays ?? quota, opened is not null);
        }).ToList();

        return new RolloverPlan(annualType, new LeaveRolloverPreviewDto(
            fromYear, toYear, rules.LeaveCarryOverMode, maxCarry, expireDate, rows));
    }

    public async Task<LeaveRolloverPreviewDto> PreviewRolloverAsync(int fromYear, int toYear, CancellationToken cancellationToken = default)
        => (await BuildRolloverPlanAsync(fromYear, toYear, cancellationToken)).Preview;

    /// <summary>
    /// Mở quỹ phép năm mới cho mọi loại phép và chuyển phép năm chưa dùng.
    /// Chạy lại được: chỉ cập nhật số ngày chuyển, không đụng định mức và số đã dùng của năm mới.
    /// </summary>
    public async Task<LeaveRolloverResultDto> RolloverLeaveBalancesAsync(
        int fromYear,
        int toYear,
        CancellationToken cancellationToken = default)
    {
        var (annualType, preview) = await BuildRolloverPlanAsync(fromYear, toYear, cancellationToken);
        var types = await _dbContext.LeaveTypes.AsNoTracking().Where(lt => lt.IsActive).ToListAsync(cancellationToken);
        var existing = (await _dbContext.LeaveBalances.Where(lb => lb.Year == toYear).ToListAsync(cancellationToken))
            .ToDictionary(lb => (lb.EmployeeId, lb.LeaveTypeId));
        var now = DateTime.UtcNow;

        foreach (var row in preview.Rows)
        {
            foreach (var type in types.Where(t => t.Id != annualType.Id && !existing.ContainsKey((row.EmployeeId, t.Id))))
            {
                _dbContext.LeaveBalances.Add(new LeaveBalance
                {
                    EmployeeId = row.EmployeeId,
                    LeaveTypeId = type.Id,
                    Year = toYear,
                    TotalDays = type.DefaultDaysPerYear,
                    UpdatedAt = now
                });
            }

            var isNew = !existing.TryGetValue((row.EmployeeId, annualType.Id), out var target);
            if (isNew)
            {
                target = new LeaveBalance
                {
                    EmployeeId = row.EmployeeId,
                    LeaveTypeId = annualType.Id,
                    Year = toYear,
                    TotalDays = row.NewQuotaDays
                };
                _dbContext.LeaveBalances.Add(target);
            }

            var delta = row.CarryDays - target!.CarriedOverDays;
            DateOnly? expireDate = row.CarryDays > 0 ? preview.ExpireDate : null;
            if (!isNew && delta == 0m && target.CarriedOverExpireDate == expireDate) continue;
            target.CarriedOverDays = row.CarryDays;
            target.CarriedOverExpireDate = expireDate;
            target.UpdatedAt = now;
            if (delta == 0m) continue;

            _dbContext.LeaveLedgers.Add(new LeaveLedger
            {
                EmployeeId = row.EmployeeId,
                LeaveTypeId = annualType.Id,
                Year = toYear,
                TransactionType = "CarryOver",
                DeltaDays = delta,
                BalanceAfter = target.TotalDays + target.CarriedOverDays - target.UsedDays - target.PendingDays,
                ReferenceType = "Rollover",
                Note = $"Chuyển phép tồn năm {fromYear}, " + (expireDate is null ? "không có hạn dùng" : $"dùng đến hết {expireDate:dd/MM/yyyy}"),
                CreatedByUserId = _currentUser.UserId,
                CreatedAt = now
            });
        }

        await _dbContext.SaveChangesAsync(cancellationToken);

        return new LeaveRolloverResultDto(
            fromYear, toYear, preview.CarryMode, preview.MaxCarryOverDays, preview.ExpireDate, preview.Rows.Count, preview.Rows.Sum(r => r.CarryDays));
    }

    public async Task EnsureSchemaAsync(CancellationToken cancellationToken = default)
    {
        const string sql = """
            IF OBJECT_ID('dbo.LeavePolicies', 'U') IS NULL
            BEGIN
                CREATE TABLE dbo.LeavePolicies (
                    Id INT IDENTITY(1,1) PRIMARY KEY,
                    PolicyName NVARCHAR(150) NOT NULL,
                    TargetEmploymentType NVARCHAR(30) NULL,
                    TargetDepartmentId INT NULL REFERENCES dbo.Departments(Id),
                    LeaveTypeId INT NOT NULL REFERENCES dbo.LeaveTypes(Id),
                    AnnualQuotaDays DECIMAL(5,2) NOT NULL DEFAULT 12,
                    MonthlyAccrualDays DECIMAL(5,2) NOT NULL DEFAULT 1,
                    SeniorityBonusEveryYears INT NOT NULL DEFAULT 5,
                    SeniorityBonusDays DECIMAL(5,2) NOT NULL DEFAULT 1,
                    AllowProbationUse BIT NOT NULL DEFAULT 0,
                    IsActive BIT NOT NULL DEFAULT 1,
                    CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
                );
            END

            IF OBJECT_ID('dbo.LeaveLedgers', 'U') IS NULL
            BEGIN
                CREATE TABLE dbo.LeaveLedgers (
                    Id INT IDENTITY(1,1) PRIMARY KEY,
                    EmployeeId INT NOT NULL REFERENCES dbo.Employees(Id),
                    LeaveTypeId INT NOT NULL REFERENCES dbo.LeaveTypes(Id),
                    Year INT NOT NULL,
                    TransactionType NVARCHAR(30) NOT NULL,
                    DeltaDays DECIMAL(5,2) NOT NULL,
                    BalanceAfter DECIMAL(5,2) NOT NULL,
                    ReferenceType NVARCHAR(30) NULL,
                    ReferenceId INT NULL,
                    Note NVARCHAR(500) NULL,
                    CreatedByUserId INT NULL,
                    CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
                );
                CREATE NONCLUSTERED INDEX IX_LeaveLedgers_EmpYear ON dbo.LeaveLedgers(EmployeeId, Year, CreatedAt DESC);
            END
            """;

        await _dbContext.Database.ExecuteSqlRawAsync(sql, cancellationToken);
        await _dbContext.Database.ExecuteSqlRawAsync(SeedHistory.OnceSql("LeavePolicies", """
            IF NOT EXISTS (SELECT 1 FROM dbo.LeavePolicies) AND EXISTS (SELECT 1 FROM dbo.LeaveTypes WHERE LeaveTypeCode = N'ANNUAL')
            BEGIN
                DECLARE @annualId INT = (SELECT TOP 1 Id FROM dbo.LeaveTypes WHERE LeaveTypeCode = N'ANNUAL');
                INSERT INTO dbo.LeavePolicies (PolicyName, TargetEmploymentType, LeaveTypeId, AnnualQuotaDays, MonthlyAccrualDays, SeniorityBonusEveryYears, SeniorityBonusDays, AllowProbationUse, IsActive)
                VALUES
                    (N'Chính sách Phép năm Chính thức', N'Official', @annualId, 12, 1, 5, 1, 1, 1),
                    (N'Chính sách Phép năm Thử việc', N'Probation', @annualId, 0, 0, 5, 0, 0, 1);
            END
            """), cancellationToken);
    }

    public async Task<IReadOnlyList<LeavePolicyDto>> GetPoliciesAsync(CancellationToken cancellationToken = default)
    {
        return await _dbContext.LeavePolicies
            .AsNoTracking()
            .Include(p => p.TargetDepartment)
            .Include(p => p.LeaveType)
            .OrderBy(p => p.Id)
            .Select(p => new LeavePolicyDto(
                p.Id,
                p.PolicyName,
                p.TargetEmploymentType,
                p.TargetDepartmentId,
                p.TargetDepartment != null ? p.TargetDepartment.DepartmentName : null,
                p.LeaveTypeId,
                p.LeaveType.LeaveTypeCode,
                p.LeaveType.LeaveTypeName,
                p.AnnualQuotaDays,
                p.MonthlyAccrualDays,
                p.SeniorityBonusEveryYears,
                p.SeniorityBonusDays,
                p.AllowProbationUse,
                p.IsActive))
            .ToListAsync(cancellationToken);
    }

    public async Task<LeavePolicyDto> UpsertPolicyAsync(int? id, UpsertLeavePolicyRequest request, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.PolicyName))
            throw new AppException("Tên chính sách phép không được để trống.");

        LeavePolicy entity;
        if (id.HasValue && id.Value > 0)
        {
            entity = await _dbContext.LeavePolicies.FirstOrDefaultAsync(p => p.Id == id.Value, cancellationToken)
                ?? throw new NotFoundException($"Không tìm thấy chính sách phép mã {id.Value}.");
        }
        else
        {
            entity = new LeavePolicy { CreatedAt = DateTime.UtcNow };
            _dbContext.LeavePolicies.Add(entity);
        }

        entity.PolicyName = request.PolicyName.Trim();
        entity.TargetEmploymentType = string.IsNullOrWhiteSpace(request.TargetEmploymentType) ? null : request.TargetEmploymentType.Trim();
        entity.TargetDepartmentId = request.TargetDepartmentId;
        entity.LeaveTypeId = request.LeaveTypeId;
        entity.AnnualQuotaDays = request.AnnualQuotaDays;
        entity.MonthlyAccrualDays = request.MonthlyAccrualDays;
        entity.SeniorityBonusEveryYears = Math.Max(1, request.SeniorityBonusEveryYears);
        entity.SeniorityBonusDays = Math.Max(0, request.SeniorityBonusDays);
        entity.AllowProbationUse = request.AllowProbationUse;
        entity.IsActive = request.IsActive;

        await _dbContext.SaveChangesAsync(cancellationToken);

        var loaded = await _dbContext.LeavePolicies
            .AsNoTracking()
            .Include(p => p.TargetDepartment)
            .Include(p => p.LeaveType)
            .FirstAsync(p => p.Id == entity.Id, cancellationToken);

        return new LeavePolicyDto(
            loaded.Id, loaded.PolicyName, loaded.TargetEmploymentType, loaded.TargetDepartmentId,
            loaded.TargetDepartment?.DepartmentName, loaded.LeaveTypeId, loaded.LeaveType.LeaveTypeCode,
            loaded.LeaveType.LeaveTypeName, loaded.AnnualQuotaDays, loaded.MonthlyAccrualDays,
            loaded.SeniorityBonusEveryYears, loaded.SeniorityBonusDays, loaded.AllowProbationUse, loaded.IsActive);
    }

    public async Task DeletePolicyAsync(int id, CancellationToken cancellationToken = default)
    {
        var entity = await _dbContext.LeavePolicies.FirstOrDefaultAsync(p => p.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy chính sách phép mã {id}.");
        _dbContext.LeavePolicies.Remove(entity);
        await _dbContext.SaveChangesAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<LeaveLedgerDto>> GetLedgerAsync(
        int? employeeId,
        int? year,
        int? leaveTypeId,
        CancellationToken cancellationToken = default)
    {
        var targetEmpId = employeeId;
        if (!_currentUser.Permissions.Contains(Permissions.EmployeesView) &&
            !string.Equals(_currentUser.Role, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
        {
            targetEmpId = _currentUser.EmployeeId;
        }

        var query = _dbContext.LeaveLedgers
            .AsNoTracking()
            .Include(l => l.Employee)
            .Include(l => l.LeaveType)
            .AsQueryable();

        if (targetEmpId.HasValue) query = query.Where(l => l.EmployeeId == targetEmpId.Value);
        if (year.HasValue) query = query.Where(l => l.Year == year.Value);
        if (leaveTypeId.HasValue) query = query.Where(l => l.LeaveTypeId == leaveTypeId.Value);

        return await query
            .OrderByDescending(l => l.CreatedAt)
            .Take(200)
            .Select(l => new LeaveLedgerDto(
                l.Id,
                l.EmployeeId,
                l.Employee.EmployeeCode,
                l.Employee.FullName,
                l.LeaveTypeId,
                l.LeaveType.LeaveTypeCode,
                l.LeaveType.LeaveTypeName,
                l.Year,
                l.TransactionType,
                l.DeltaDays,
                l.BalanceAfter,
                l.ReferenceType,
                l.ReferenceId,
                l.Note,
                l.CreatedAt))
            .ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<HolidayCalendarItemDto>> GetHolidaysAsync(int? year = null, CancellationToken cancellationToken = default)
    {
        var rules = _settingService is not null
            ? await _settingService.GetAsync<AttendanceRulesSettings>(SettingKeys.AttendanceRules, cancellationToken)
            : new AttendanceRulesSettings();

        var items = (rules.Holidays ?? new List<HolidayRuleItem>())
            .Where(h => !year.HasValue || h.Date.StartsWith($"{year.Value}-", StringComparison.Ordinal))
            .OrderBy(h => h.Date)
            .Select(h => new HolidayCalendarItemDto(h.Date, h.Name))
            .ToList();

        return items;
    }

    public async Task<IReadOnlyList<HolidayCalendarItemDto>> UpsertHolidayAsync(HolidayCalendarItemDto request, CancellationToken cancellationToken = default)
    {
        if (!DateOnly.TryParse(request.Date, out var parsedDate) || string.IsNullOrWhiteSpace(request.Name))
            throw new AppException("Ngày lễ (năm-tháng-ngày) và tên ngày lễ không hợp lệ.");

        var normalizedDate = parsedDate.ToString("yyyy-MM-dd");
        var rules = _settingService is not null
            ? await _settingService.GetAsync<AttendanceRulesSettings>(SettingKeys.AttendanceRules, cancellationToken)
            : new AttendanceRulesSettings();

        rules.Holidays ??= new List<HolidayRuleItem>();
        var existing = rules.Holidays.FirstOrDefault(h => h.Date == normalizedDate);
        if (existing is not null)
            existing.Name = request.Name.Trim();
        else
            rules.Holidays.Add(new HolidayRuleItem { Date = normalizedDate, Name = request.Name.Trim() });

        if (_settingService is not null)
        {
            var json = JsonSerializer.SerializeToElement(rules, new JsonSerializerOptions(JsonSerializerDefaults.Web));
            await _settingService.UpdateAsync(SettingKeys.AttendanceRules, json, _currentUser.UserId, cancellationToken);
        }

        return await GetHolidaysAsync(null, cancellationToken);
    }

    public async Task<IReadOnlyList<HolidayCalendarItemDto>> DeleteHolidayAsync(string date, CancellationToken cancellationToken = default)
    {
        var rules = _settingService is not null
            ? await _settingService.GetAsync<AttendanceRulesSettings>(SettingKeys.AttendanceRules, cancellationToken)
            : new AttendanceRulesSettings();

        rules.Holidays = (rules.Holidays ?? new List<HolidayRuleItem>())
            .Where(h => !string.Equals(h.Date, date, StringComparison.OrdinalIgnoreCase))
            .ToList();

        if (_settingService is not null)
        {
            var json = JsonSerializer.SerializeToElement(rules, new JsonSerializerOptions(JsonSerializerDefaults.Web));
            await _settingService.UpdateAsync(SettingKeys.AttendanceRules, json, _currentUser.UserId, cancellationToken);
        }

        return await GetHolidaysAsync(null, cancellationToken);
    }
}

