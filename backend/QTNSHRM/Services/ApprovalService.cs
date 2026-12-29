using System.Text.Json;
using System.Text.Json.Nodes;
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

public interface IApprovalService
{
    Task<ApprovalCenterResponse> GetApprovalCenterAsync(CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> CreateAsync(CreateApprovalRequestDto request, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> ApproveAsync(int id, string? comment, CancellationToken cancellationToken = default, ApprovedAttendanceTimes? approvedAttendance = null);
    Task<ApprovalRequestDto> RejectAsync(int id, string? comment, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> WithdrawAsync(int id, string? reason, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> CancelAsync(int id, string? reason, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> RequestRevokeAsync(int id, string reason, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> ProcessRevokeAsync(int id, bool approved, string? note, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> TransferStepAsync(int id, TransferApprovalStepRequest request, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> ReturnStepAsync(int id, ReturnApprovalStepRequest request, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> AddApproverAsync(int id, AddApprovalApproverRequest request, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> RemoveApproverAsync(int id, RemoveApprovalApproverRequest request, CancellationToken cancellationToken = default);
    Task<HandoverApprovalResponse> HandoverAsync(HandoverApprovalRequest request, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<ApproverCandidateDto>> GetApproverCandidatesAsync(CancellationToken cancellationToken = default);
    Task<BatchApprovalActionResponse> BatchActionAsync(BatchApprovalActionRequest request, CancellationToken cancellationToken = default);
    Task<PreviewApprovalFlowResponse> PreviewFlowAsync(PreviewApprovalFlowRequest request, CancellationToken cancellationToken = default);
    Task<PreviewApprovalFlowResponse> SimulateFlowAsync(SimulateApprovalFlowRequest request, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> MarkPaidAsync(int id, MarkPaidRequest request, CancellationToken cancellationToken = default);
    Task<int> RemindAsync(int id, CancellationToken cancellationToken = default);
    Task<int> EscalateOverdueApprovalsAsync(CancellationToken cancellationToken = default);
    Task<int> RemindOverdueApprovalsAsync(CancellationToken cancellationToken = default);
    Task<int> RemindOpenAdvancesAsync(CancellationToken cancellationToken = default);
    Task<FinanceSummaryResponse> GetFinanceSummaryAsync(int? month, int? year, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<ApprovalDelegationDto>> GetMyDelegationsAsync(CancellationToken cancellationToken = default);
    Task<ApprovalDelegationDto> CreateDelegationAsync(UpsertDelegationRequest request, CancellationToken cancellationToken = default);
    Task DeleteDelegationAsync(int id, CancellationToken cancellationToken = default);
}

public partial class ApprovalService : IApprovalService
{
    private readonly QTNSHRMDbContext _dbContext;
    private readonly ICurrentUserProvider _currentUser;
    private readonly ILeaveService _leaveService;
    private readonly ApprovalSettings _settings;
    private readonly IHubContext<NotificationHub>? _hubContext;
    private readonly ISystemSettingService? _settingService;
    private readonly IMessageLocalizer? _localizer;
    private readonly IOutboxService? _outbox;
    private readonly IHrAutomationService? _hrAutomation;

    public ApprovalService(
        QTNSHRMDbContext dbContext,
        ICurrentUserProvider currentUser,
        ILeaveService leaveService,
        IHubContext<NotificationHub>? hubContext = null,
        IOptions<ApprovalSettings>? approvalSettings = null,
        ISystemSettingService? settingService = null,
        IMessageLocalizer? localizer = null,
        IOutboxService? outbox = null,
        IHrAutomationService? hrAutomation = null)
    {
        _dbContext = dbContext;
        _currentUser = currentUser;
        _leaveService = leaveService;
        _hubContext = hubContext;
        _settings = approvalSettings?.Value ?? new ApprovalSettings();
        _settingService = settingService;
        _localizer = localizer;
        _outbox = outbox;
        _hrAutomation = hrAutomation;
    }

    public async Task<ApprovalCenterResponse> GetApprovalCenterAsync(CancellationToken cancellationToken = default)
    {
        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");

        var allRequests = await _dbContext.ApprovalRequests
            .AsNoTracking()
            .Include(r => r.Requester)
                .ThenInclude(e => e.Department)
            .Include(r => r.Steps)
                .ThenInclude(s => s.Approver)
            .OrderByDescending(r => r.SubmittedAt)
            .ToListAsync(cancellationToken);

        var ccUserLookup = await LoadCcUserLookupAsync(allRequests, cancellationToken);

        var settlements = MapSettlements(allRequests);
        ApprovalRequestDto ToDto(ApprovalRequest r) => MapDto(r, ccUserLookup) with { Advance = DescribeAdvance(r, settlements) };

        var myRequests = allRequests
            .Where(r => r.RequesterId == empId)
            .Select(ToDto)
            .ToList();

        var pendingMyApproval = allRequests
            .Where(r => r.Status == "Pending" &&
                        r.Steps.Any(s => s.ApproverId == empId && s.Status == "Pending"))
            .Select(ToDto)
            .ToList();

        var processedByMe = allRequests
            .Where(r => r.Steps.Any(s => s.ApproverId == empId && (s.Status == "Approved" || s.Status == "Rejected")))
            .Select(ToDto)
            .ToList();

        var isFinancePayer = _currentUser.Has(Permissions.PayrollPay);
        var waitingPayment = isFinancePayer
            ? allRequests
                .Where(r => r.Category == "Finance" && r.Status == "Approved" && r.PaymentStatus == "Unpaid")
                .Select(ToDto)
                .ToList()
            : new List<ApprovalRequestDto>();

        return new ApprovalCenterResponse(
            PendingApprovalCount: pendingMyApproval.Count,
            MyRequests: myRequests,
            PendingMyApproval: pendingMyApproval,
            ProcessedByMe: processedByMe,
            WaitingPayment: waitingPayment,
            PendingRevokes: allRequests
                .Where(r => r.RevokeStatus == "PendingRevoke" && r.RequesterId != empId &&
                            (_currentUser.IsHr() || r.Steps.Any(s => s.ApproverId == empId)))
                .Select(ToDto)
                .ToList(),
            OpenAdvances: allRequests
                .Where(r => (isFinancePayer || r.RequesterId == empId) &&
                            DescribeAdvance(r, settlements) is { State: not "Settled" })
                .Select(ToDto)
                .OrderBy(r => r.Advance!.DueDate ?? DateOnly.MaxValue)
                .ToList()
        );
    }

    public async Task<ApprovalRequestDto> GetByIdAsync(int id, CancellationToken cancellationToken = default)
    {
        var req = await _dbContext.ApprovalRequests
            .AsNoTracking()
            .Include(r => r.Requester)
                .ThenInclude(e => e.Department)
            .Include(r => r.Steps)
                .ThenInclude(s => s.Approver)
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy đơn phê duyệt mã {id}.");

        if (!_currentUser.IsHr())
        {
            var empId = _currentUser.EmployeeId;
            var userId = _currentUser.UserId;
            var isParticipant =
                (empId.HasValue && (req.RequesterId == empId.Value || req.Steps.Any(s => s.ApproverId == empId.Value))) ||
                (userId.HasValue && ParseCcUserIds(req.CcUserIdsJson).Contains(userId.Value));

            // Kế toán cần xem đơn tài chính đã duyệt để chi tiền
            isParticipant = isParticipant || (req.Category == "Finance" && req.Status == "Approved" && _currentUser.Has(Permissions.PayrollPay));

            if (!isParticipant && _currentUser.IsManager() && empId.HasValue)
            {
                var managedDeptIds = await GetManagedDepartmentIdsAsync(empId.Value, cancellationToken);
                isParticipant = managedDeptIds.Contains(req.Requester.DepartmentId) || req.Requester.ManagerId == empId.Value;
            }

            if (!isParticipant)
                throw new ForbiddenException("Bạn không có quyền xem đơn phê duyệt này.");
        }

        var ccUserLookup = await LoadCcUserLookupAsync(new[] { req }, cancellationToken);
        var dto = MapDto(req, ccUserLookup);
        return req.RequestType == "CashAdvance"
            ? dto with { Advance = DescribeAdvance(req, await LoadSettlementsAsync(new[] { req.RequesterId }, cancellationToken)) }
            : dto;
    }

    public async Task<int> RemindAsync(int id, CancellationToken cancellationToken = default)
    {
        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");
        var request = await _dbContext.ApprovalRequests
            .Include(r => r.Requester)
            .Include(r => r.Steps)
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy đơn mã {id}.");
        if (request.Status != "Pending")
            throw new AppException("Chỉ có thể nhắc đơn đang chờ duyệt.");
        if (request.RequesterId != empId && !string.Equals(_currentUser.Role, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
            throw new ForbiddenException("Chỉ người gửi đơn mới có thể nhắc người duyệt.");
        var count = await SendApprovalRemindersAsync(new[] { request }, TimeSpan.FromHours(1), cancellationToken);
        if (count == 0)
            throw new AppException("Vừa nhắc người duyệt gần đây. Vui lòng thử lại sau ít phút.");
        return count;
    }

    public async Task<int> RemindOverdueApprovalsAsync(CancellationToken cancellationToken = default)
    {
        var threshold = DateTime.UtcNow.AddHours(-24);
        var requests = await _dbContext.ApprovalRequests
            .AsNoTracking()
            .Include(r => r.Requester)
            .Include(r => r.Steps)
            .Where(r => r.Status == "Pending" && r.SubmittedAt <= threshold)
            .ToListAsync(cancellationToken);
        return await SendApprovalRemindersAsync(requests, TimeSpan.FromHours(24), cancellationToken);
    }

    /// <summary>
    /// Chuyển bước chờ duyệt lên cấp trên khi quá số ngày làm việc cấu hình,
    /// hoặc ngay lập tức khi người duyệt không còn tài khoản hoạt động.
    /// </summary>
    public async Task<int> EscalateOverdueApprovalsAsync(CancellationToken cancellationToken = default)
    {
        var limit = (await GetWorkflowRulesAsync(cancellationToken)).EscalateAfterDays;
        if (limit <= 0) return 0;

        var requests = await _dbContext.ApprovalRequests
            .Include(r => r.Requester)
            .Include(r => r.Steps)
            .Where(r => r.Status == "Pending")
            .ToListAsync(cancellationToken);
        if (requests.Count == 0) return 0;

        var employees = await _dbContext.Employees.AsNoTracking()
            .Select(e => new { e.Id, e.FullName, e.ManagerId, e.DepartmentId, e.Status })
            .ToDictionaryAsync(e => e.Id, cancellationToken);
        var departments = await _dbContext.Departments.AsNoTracking()
            .Select(d => new { d.Id, d.ParentId, d.ManagerId })
            .ToDictionaryAsync(d => d.Id, cancellationToken);
        var activeUsers = await _dbContext.Users.AsNoTracking()
            .Where(u => u.IsActive && u.EmployeeId != null)
            .Select(u => new { u.Id, EmployeeId = u.EmployeeId!.Value })
            .ToListAsync(cancellationToken);
        var directorIds = await _dbContext.Users.AsNoTracking().Where(u => u.IsActive && u.EmployeeId != null)
            .InRole(UserAccessResolver.Director).OrderBy(u => u.Id).Select(u => u.EmployeeId).ToListAsync(cancellationToken);
        directorIds.AddRange(await _dbContext.Users.AsNoTracking().Where(u => u.IsActive && u.EmployeeId != null)
            .InRole(UserAccessResolver.SuperAdmin).OrderBy(u => u.Id).Select(u => u.EmployeeId).ToListAsync(cancellationToken));
        var activeEmployeeIds = activeUsers.Select(u => u.EmployeeId).ToHashSet();

        var requestIds = requests.Select(r => r.Id.ToString()).ToList();
        var lastEscalations = (await _dbContext.AuditLogs.AsNoTracking()
                .Where(a => a.Action == EscalationAction && a.EntityName == "ApprovalRequests" && requestIds.Contains(a.EntityId!))
                .Select(a => new { a.EntityId, a.CreatedAt })
                .ToListAsync(cancellationToken))
            .GroupBy(a => a.EntityId!)
            .ToDictionary(g => g.Key, g => g.Max(a => a.CreatedAt));

        int? FindSuperior(int approverId, ApprovalRequest request)
        {
            bool Usable(int? id) => id.HasValue && id != approverId && id != request.RequesterId
                && activeEmployeeIds.Contains(id.Value)
                && employees.TryGetValue(id.Value, out var e) && e.Status != "Resigned";

            // Đi dần theo quản lý trực tiếp, sau đó theo trưởng các phòng ban cấp trên
            var seen = new HashSet<int> { approverId };
            var current = employees.GetValueOrDefault(approverId)?.ManagerId;
            while (current.HasValue && seen.Add(current.Value))
            {
                if (Usable(current)) return current;
                current = employees.GetValueOrDefault(current.Value)?.ManagerId;
            }
            var deptSeen = new HashSet<int>();
            int? deptId = employees.GetValueOrDefault(approverId)?.DepartmentId;
            while (deptId.HasValue && deptSeen.Add(deptId.Value) && departments.TryGetValue(deptId.Value, out var dept))
            {
                if (Usable(dept.ManagerId)) return dept.ManagerId;
                deptId = dept.ParentId;
            }
            return directorIds.FirstOrDefault(Usable);
        }

        var count = 0;
        var nowUtc = DateTime.UtcNow;
        foreach (var request in requests)
        {
            var pending = request.Steps.Where(s => s.Status == "Pending").ToList();
            if (pending.Count == 0) continue;
            var order = pending.Min(s => s.StepOrder);
            var waitingSince = request.Steps
                .Where(s => s.StepOrder < order && s.ActionAt.HasValue)
                .Select(s => s.ActionAt!.Value)
                .Append(request.SubmittedAt)
                .Max();
            if (lastEscalations.TryGetValue(request.Id.ToString(), out var last) && last > waitingSince)
                waitingSince = last;
            var waitedDays = CountWorkingDays(waitingSince, nowUtc);

            foreach (var step in pending.Where(s => s.StepOrder == order))
            {
                var approverGone = !activeEmployeeIds.Contains(step.ApproverId);
                if (!approverGone && waitedDays < limit) continue;
                var superiorId = FindSuperior(step.ApproverId, request);
                if (superiorId is null || pending.Any(s => s.StepOrder == order && s.ApproverId == superiorId)) continue;

                var oldApproverId = step.ApproverId;
                var oldName = employees.GetValueOrDefault(oldApproverId)?.FullName ?? "người duyệt cũ";
                var newName = employees[superiorId.Value].FullName;
                var reason = approverGone ? "người duyệt không còn tài khoản hoạt động" : $"đã chờ {waitedDays} ngày làm việc";
                step.ApproverId = superiorId.Value;
                _dbContext.AuditLogs.Add(new AuditLog
                {
                    Action = EscalationAction,
                    EntityName = "ApprovalRequests",
                    EntityId = request.Id.ToString(),
                    OldValues = JsonSerializer.Serialize(new { ApproverId = oldApproverId, Approver = oldName }),
                    NewValues = JsonSerializer.Serialize(new { step.ApproverId, Approver = newName, Reason = reason }),
                    CreatedAt = nowUtc
                });
                request.UpdatedAt = nowUtc;
                await _dbContext.SaveChangesAsync(cancellationToken);

                var url = $"/approvals?requestId={request.Id}";
                await CreateNotificationForEmployeeAsync(superiorId.Value, "Đơn chuyển cấp cần bạn duyệt",
                    $"Đơn \"{request.Title}\" của {request.Requester.FullName} chuyển từ {oldName} sang bạn vì {reason}.", "Approval", request.Id, url, cancellationToken);
                if (!approverGone)
                    await CreateNotificationForEmployeeAsync(oldApproverId, "Đơn đã chuyển lên cấp trên",
                        $"Đơn \"{request.Title}\" {reason} nên đã chuyển cho {newName} duyệt.", "Approval", request.Id, url, cancellationToken);
                await CreateNotificationForEmployeeAsync(request.RequesterId, "Đơn của bạn đã chuyển cấp duyệt",
                    $"Đơn \"{request.Title}\" đang chờ {newName} duyệt thay {oldName}.", "Approval", request.Id, url, cancellationToken);
                count++;
            }
        }
        return count;
    }

    private const string EscalationAction = "ApprovalEscalated";

    /// <summary>Số ngày làm việc trọn vẹn (thứ Hai đến thứ Sáu, giờ Việt Nam) giữa hai thời điểm UTC.</summary>
    public static int CountWorkingDays(DateTime fromUtc, DateTime toUtc)
    {
        var from = fromUtc.AddHours(7);
        var to = toUtc.AddHours(7);
        var days = 0;
        for (var at = from.AddDays(1); at <= to; at = at.AddDays(1))
            if (at.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday)) days++;
        return days;
    }

    private async Task<int> SendApprovalRemindersAsync(
        IReadOnlyCollection<ApprovalRequest> requests,
        TimeSpan cooldown,
        CancellationToken cancellationToken)
    {
        if (requests.Count == 0) return 0;
        var requestIds = requests.Select(r => r.Id).ToList();
        var approverEmployeeIds = requests
            .SelectMany(r => r.Steps.Where(s => s.Status == "Pending").Select(s => s.ApproverId))
            .Distinct()
            .ToList();
        var users = await _dbContext.Users.AsNoTracking()
            .Where(u => u.EmployeeId.HasValue && approverEmployeeIds.Contains(u.EmployeeId.Value))
            .Select(u => new { u.Id, EmployeeId = u.EmployeeId!.Value })
            .ToListAsync(cancellationToken);
        var userIdsByEmployee = users.GroupBy(u => u.EmployeeId).ToDictionary(g => g.Key, g => g.Select(u => u.Id).ToList());
        var cooldownStart = DateTime.UtcNow - cooldown;
        var recent = await _dbContext.Notifications.AsNoTracking()
            .Where(n => n.Type == "ApprovalReminder" && n.ReferenceId.HasValue &&
                        requestIds.Contains(n.ReferenceId.Value) && n.CreatedAt >= cooldownStart)
            .Select(n => new { n.UserId, RequestId = n.ReferenceId!.Value })
            .ToListAsync(cancellationToken);
        var recentSet = recent.Select(n => (n.UserId, n.RequestId)).ToHashSet();
        var created = 0;
        foreach (var request in requests)
        {
            var pendingApproverIds = request.Steps
                .Where(s => s.Status == "Pending")
                .Select(s => s.ApproverId)
                .Distinct();
            foreach (var approverEmployeeId in pendingApproverIds)
            {
                if (!userIdsByEmployee.TryGetValue(approverEmployeeId, out var userIds)) continue;
                foreach (var userId in userIds)
                {
                    if (recentSet.Contains((userId, request.Id))) continue;
                    var waitHours = Math.Max(1, (int)(DateTime.UtcNow - request.SubmittedAt).TotalHours);
                    await CreateNotificationForUserIdAsync(
                        userId,
                        "Nhắc duyệt đơn chờ quá hạn",
                        $"Đơn \"{request.Title}\" của {request.Requester?.FullName ?? "nhân viên"} đã chờ duyệt {waitHours} giờ. Vui lòng xử lý sớm.",
                        "ApprovalReminder",
                        request.Id,
                        $"/approvals?requestId={request.Id}",
                        cancellationToken);
                    recentSet.Add((userId, request.Id));
                    created++;
                }
            }
        }
        return created;
    }

    private async Task<HashSet<int>> GetManagedDepartmentIdsAsync(int managerEmployeeId, CancellationToken cancellationToken)
    {
        var allDepts = await _dbContext.Departments
            .AsNoTracking()
            .Select(d => new { d.Id, d.ParentId, d.ManagerId })
            .ToListAsync(cancellationToken);

        var result = new HashSet<int>();
        var queue = new Queue<int>(allDepts.Where(d => d.ManagerId == managerEmployeeId).Select(d => d.Id));

        while (queue.Count > 0)
        {
            var current = queue.Dequeue();
            if (!result.Add(current)) continue;
            foreach (var child in allDepts.Where(d => d.ParentId == current))
            {
                queue.Enqueue(child.Id);
            }
        }

        return result;
    }

    public async Task<ApprovalRequestDto> CreateAsync(CreateApprovalRequestDto request, CancellationToken cancellationToken = default)
    {
        await using var tx = _dbContext.Database.IsRelational() && _dbContext.Database.CurrentTransaction is null
            ? await _dbContext.Database.BeginTransactionAsync(cancellationToken)
            : null;

        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");

        var requester = await _dbContext.Employees
            .Include(e => e.Department)
            .FirstOrDefaultAsync(e => e.Id == empId, cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy hồ sơ nhân viên.");

        var workflowRules = await GetWorkflowRulesAsync(cancellationToken);
        var tplRule = workflowRules.Templates.FirstOrDefault(t => string.Equals(t.RequestType, request.RequestType, StringComparison.OrdinalIgnoreCase));
        if (tplRule is { IsEnabled: false })
            throw new AppException($"Mẫu đơn '{request.RequestType}' hiện đang bị tạm khóa bởi quản trị viên.");
        ValidateFormSchema(tplRule, request.ExtraFields);

        var category = ResolveCategory(request.RequestType);
        string payloadJson;
        decimal? totalAmount = request.TotalAmount;
        decimal? leaveOrTripDays = null;
        string? leaveTypeCodeToSave = request.LeaveTypeCode;
        string? leaveSessionToSave = null;
        TimeOnly? leaveStartTimeToSave = request.LeaveStartTime;
        TimeOnly? leaveEndTimeToSave = request.LeaveEndTime;
        decimal? leaveDurationHoursToSave = null;
        decimal? leaveDurationDaysToSave = null;

        switch (request.RequestType)
        {
            case "Leave":
            case "LEAVE":
                if (!request.StartDate.HasValue || !request.EndDate.HasValue || (!request.LeaveTypeId.HasValue && string.IsNullOrWhiteSpace(request.LeaveTypeCode)))
                    throw new BusinessValidationException("leaveTypeCode", "Vui lòng nhập đầy đủ loại phép, ngày bắt đầu và ngày kết thúc.");

                if (request.EndDate.Value < request.StartDate.Value)
                    throw new BusinessValidationException("endDate", "Ngày kết thúc không được nhỏ hơn ngày bắt đầu.");

                var rawSess = (request.Session ?? "FullDay").Trim();
                var session = rawSess.Equals("Hourly", StringComparison.OrdinalIgnoreCase)
                    ? "Hourly"
                    : NormalizeSession(request.Session);

                if (session is "Morning" or "Afternoon" or "Hourly" && request.StartDate.Value != request.EndDate.Value)
                    throw new BusinessValidationException("endDate", "Nghỉ nửa ngày hoặc theo giờ bắt buộc ngày bắt đầu và ngày kết thúc phải trùng nhau.");

                LeaveType? leaveType = null;
                if (request.LeaveTypeId.HasValue)
                    leaveType = await _dbContext.LeaveTypes.AsNoTracking().FirstOrDefaultAsync(lt => lt.Id == request.LeaveTypeId.Value, cancellationToken);

                LeaveTypeConfig? leaveCfg = null;
                if (!string.IsNullOrWhiteSpace(request.LeaveTypeCode))
                {
                    leaveCfg = await _dbContext.LeaveTypeConfigs.AsNoTracking()
                        .FirstOrDefaultAsync(c => c.Code == request.LeaveTypeCode.Trim(), cancellationToken)
                        ?? throw new BusinessValidationException("leaveTypeCode", $"Loại nghỉ '{request.LeaveTypeCode}' không tồn tại.");
                }
                else if (leaveType is not null)
                {
                    leaveCfg = await _dbContext.LeaveTypeConfigs.AsNoTracking()
                        .FirstOrDefaultAsync(c => c.Code.ToUpper() == leaveType.LeaveTypeCode.ToUpper(), cancellationToken);
                }

                if (leaveCfg is not null)
                {
                    if (!leaveCfg.IsActive)
                        throw new BusinessValidationException("leaveTypeCode", $"Loại nghỉ '{leaveCfg.NameVi}' hiện đang tạm khóa.");
                    if (string.Equals(requester.Status, "Probation", StringComparison.OrdinalIgnoreCase) && !leaveCfg.AllowProbation)
                        throw new BusinessValidationException("leaveTypeCode", $"Nhân viên thử việc không được phép sử dụng loại nghỉ '{leaveCfg.NameVi}'.");
                    if (!leaveCfg.GenderRestriction.Equals("All", StringComparison.OrdinalIgnoreCase) &&
                        !leaveCfg.GenderRestriction.Equals((requester.Gender ?? "").Trim(), StringComparison.OrdinalIgnoreCase))
                        throw new BusinessValidationException("leaveTypeCode", $"Loại nghỉ '{leaveCfg.NameVi}' chỉ áp dụng cho giới tính {leaveCfg.GenderRestriction}.");

                    if (leaveCfg.MinUnit == "Day" && session != "FullDay")
                        throw new BusinessValidationException("session", $"Loại nghỉ '{leaveCfg.NameVi}' chỉ cho phép nghỉ cả ngày (Day).");
                    if (leaveCfg.MinUnit == "HalfDay" && session == "Hourly")
                        throw new BusinessValidationException("session", $"Loại nghỉ '{leaveCfg.NameVi}' không hỗ trợ nghỉ theo giờ.");

                    var todayVn = DateOnly.FromDateTime(VietnamTimeHelper.Now());
                    if (request.StartDate.Value < todayVn.AddDays(-leaveCfg.AllowRetroactiveDays))
                        throw new BusinessValidationException("startDate", $"Chỉ được nộp đơn bù tối đa {leaveCfg.AllowRetroactiveDays} ngày quá khứ.");
                }

                // Check-in attendance context matching on StartDate
                var dayLog = await _dbContext.AttendanceLogs.AsNoTracking()
                    .FirstOrDefaultAsync(a => a.EmployeeId == empId && a.WorkDate == request.StartDate.Value, cancellationToken);
                if (dayLog is not null && dayLog.CheckInTime.HasValue)
                {
                    var attRules = _settingService is not null
                        ? await _settingService.GetAsync<AttendanceRulesSettings>(SettingKeys.AttendanceRules, cancellationToken)
                        : new AttendanceRulesSettings();
                    var morningEnd = TimeOnly.TryParse(attRules.MorningShiftEnd, out var me) ? me : new TimeOnly(12, 0);
                    var shiftHrs = attRules.HoursPerWorkDay > 0 ? attRules.HoursPerWorkDay : 8m;

                    if (dayLog.CheckOutTime.HasValue && dayLog.WorkHours >= 0.75m * shiftHrs)
                        throw new BusinessValidationException("session", "Bạn đã hoàn tất chấm công ngày này, không thể đăng ký nghỉ.");

                    if (TimeOnly.FromDateTime(dayLog.CheckInTime.Value) < morningEnd && !dayLog.CheckOutTime.HasValue &&
                        (session == "FullDay" || session == "Morning"))
                        throw new BusinessValidationException("session", "Bạn đã chấm công vào buổi sáng, chỉ có thể đăng ký nghỉ buổi Chiều hoặc theo giờ.");
                }

                decimal calculatedDays;
                decimal calculatedHours;
                if (session == "Hourly")
                {
                    if (!request.LeaveStartTime.HasValue || !request.LeaveEndTime.HasValue || request.LeaveEndTime.Value <= request.LeaveStartTime.Value)
                        throw new BusinessValidationException("leaveEndTime", "Giờ kết thúc nghỉ phải lớn hơn giờ bắt đầu.");
                    calculatedHours = Math.Round((decimal)(request.LeaveEndTime.Value.ToTimeSpan() - request.LeaveStartTime.Value.ToTimeSpan()).TotalHours, 2);
                    if (leaveCfg?.Code == "Breastfeeding" && calculatedHours > 1.0m)
                        throw new BusinessValidationException("leaveEndTime", "Nghỉ nuôi con nhỏ chỉ được tối đa 1 giờ/ngày.");
                    calculatedDays = Math.Round(calculatedHours / 8m, 2);
                }
                else if (leaveCfg?.CountMethod == "CalendarDays" && session == "FullDay")
                {
                    calculatedDays = (decimal)(request.EndDate.Value.DayNumber - request.StartDate.Value.DayNumber + 1);
                    calculatedHours = calculatedDays * 8m;
                }
                else
                {
                    calculatedDays = CalculateWorkingLeaveDays(request.StartDate.Value, request.EndDate.Value, session);
                    calculatedHours = calculatedDays * 8m;
                }

                if (leaveCfg is not null)
                {
                    if (leaveCfg.MaxDaysPerRequest.HasValue && calculatedDays > leaveCfg.MaxDaysPerRequest.Value)
                        throw new BusinessValidationException("totalDays", $"Số ngày nghỉ ({calculatedDays}) vượt quá mức tối đa {leaveCfg.MaxDaysPerRequest.Value} ngày/lần.");
                    if (leaveCfg.RequireDocThresholdDays.HasValue && calculatedDays >= leaveCfg.RequireDocThresholdDays.Value &&
                        (request.Attachments is null || request.Attachments.Count == 0))
                        throw new BusinessValidationException("attachments", $"Loại nghỉ '{leaveCfg.NameVi}' từ {leaveCfg.RequireDocThresholdDays.Value} ngày trở lên bắt buộc có chứng từ đính kèm.");
                }

                await EnsureRangeNotInLockedPayrollAsync(request.StartDate.Value, request.EndDate.Value, cancellationToken);
                await EnsureNoOverlappingLeaveAsync(empId, request.StartDate.Value, request.EndDate.Value, session, cancellationToken);

                if (leaveType is not null && (leaveCfg is null || leaveCfg.DeductsLeaveBalance))
                {
                    var validation = await _leaveService.ValidateBalanceAsync(
                        empId, leaveType.Id, calculatedDays, request.StartDate.Value.Year,
                        request.StartDate, request.EndDate, cancellationToken);
                    if (!validation.IsValid)
                        throw new BusinessValidationException("totalDays", validation.Message);

                    if (leaveType.IsPaid && !string.Equals(leaveType.LeaveTypeCode, "UNPAID", StringComparison.OrdinalIgnoreCase))
                    {
                        var balance = await _dbContext.LeaveBalances.FirstOrDefaultAsync(lb =>
                            lb.EmployeeId == empId && lb.LeaveTypeId == leaveType.Id && lb.Year == request.StartDate.Value.Year, cancellationToken);
                        if (balance is not null)
                        {
                            balance.PendingDays += calculatedDays;
                            balance.UpdatedAt = DateTime.UtcNow;
                        }
                    }
                }

                leaveTypeCodeToSave = leaveCfg?.Code ?? leaveType?.LeaveTypeCode;
                leaveSessionToSave = session;
                leaveDurationHoursToSave = calculatedHours;
                leaveDurationDaysToSave = calculatedDays;
                leaveOrTripDays = calculatedDays;
                payloadJson = JsonSerializer.Serialize(new
                {
                    leaveTypeId = leaveType?.Id ?? 0,
                    leaveTypeCode = leaveTypeCodeToSave ?? "",
                    leaveTypeName = leaveCfg?.NameVi ?? leaveType?.LeaveTypeName ?? "",
                    startDate = request.StartDate.Value.ToString("yyyy-MM-dd"),
                    endDate = request.EndDate.Value.ToString("yyyy-MM-dd"),
                    totalDays = calculatedDays,
                    totalHours = calculatedHours,
                    session
                });
                break;

            case "OT":
            case "OVERTIME":
                if (!request.WorkDate.HasValue || !request.OtHours.HasValue || request.OtHours.Value <= 0)
                    throw new AppException("Vui lòng nhập ngày làm thêm và số giờ làm thêm hợp lệ.");

                await EnsureRangeNotInLockedPayrollAsync(request.WorkDate.Value, request.WorkDate.Value, cancellationToken);
                await EnsureNoApprovedLeaveOnDateAsync(empId, request.WorkDate.Value, cancellationToken);

                if (_settingService is not null)
                {
                    var attRules = await _settingService.GetAsync<AttendanceRulesSettings>(SettingKeys.AttendanceRules, cancellationToken);
                    if (attRules.OtMaxHoursPerDay > 0 && request.OtHours.Value > attRules.OtMaxHoursPerDay)
                        throw new AppException($"Số giờ làm thêm trong 1 ngày không được vượt quá {attRules.OtMaxHoursPerDay:0.##} giờ theo quy định.");
                }

                var compType = string.Equals(request.CompensationType, "CompOff", StringComparison.OrdinalIgnoreCase)
                    ? "CompOff"
                    : "Paid";

                payloadJson = JsonSerializer.Serialize(new
                {
                    workDate = request.WorkDate.Value.ToString("yyyy-MM-dd"),
                    startTime = request.StartTime ?? "18:00",
                    endTime = request.EndTime ?? "20:00",
                    otHours = request.OtHours.Value,
                    compensationType = compType
                });
                break;

            case "LateEarly":
                if (!request.WorkDate.HasValue || !request.Minutes.HasValue || request.Minutes.Value <= 0)
                    throw new AppException("Vui lòng nhập ngày và số phút đi muộn/về sớm.");

                await EnsureRangeNotInLockedPayrollAsync(request.WorkDate.Value, request.WorkDate.Value, cancellationToken);

                payloadJson = await BuildLateEarlyPayloadAsync(empId, request, cancellationToken);
                break;

            case "AttendanceFix":
            case "ATTENDANCE_EXPLANATION":
                if (!request.WorkDate.HasValue || string.IsNullOrWhiteSpace(request.StartTime) || string.IsNullOrWhiteSpace(request.EndTime))
                    throw new AppException("Vui lòng nhập ngày và giờ vào/ra bổ sung.");

                await EnsureRangeNotInLockedPayrollAsync(request.WorkDate.Value, request.WorkDate.Value, cancellationToken);

                payloadJson = await BuildAttendanceFixPayloadAsync(
                    requester, request.WorkDate.Value, request.StartTime, request.EndTime, cancellationToken);
                break;

            case "WFH":
            {
                var start = request.StartDate ?? request.WorkDate ?? throw new AppException("Vui lòng chọn ngày làm việc từ xa.");
                var end = request.EndDate ?? start;
                if (end < start) throw new BusinessValidationException("endDate", "Ngày kết thúc không được nhỏ hơn ngày bắt đầu.");
                await EnsureRangeNotInLockedPayrollAsync(start, end, cancellationToken);
                await EnsureNoOverlappingLeaveAsync(empId, start, end, "FullDay", cancellationToken);
                var days = CalculateWorkingLeaveDays(start, end, "FullDay");
                leaveOrTripDays = days;
                payloadJson = JsonSerializer.Serialize(new
                {
                    startDate = start.ToString("yyyy-MM-dd"),
                    endDate = end.ToString("yyyy-MM-dd"),
                    totalDays = days,
                    details = request.Details ?? request.Reason
                });
                break;
            }

            case "BusinessTrip":
            case "BUSINESS_TRIP":
            {
                if (!request.StartDate.HasValue || !request.EndDate.HasValue)
                    throw new AppException("Vui lòng nhập ngày bắt đầu và kết thúc công tác.");
                if (request.EndDate.Value < request.StartDate.Value)
                    throw new AppException("Ngày kết thúc không được nhỏ hơn ngày bắt đầu.");
                await EnsureRangeNotInLockedPayrollAsync(request.StartDate.Value, request.EndDate.Value, cancellationToken);
                var days = (decimal)(request.EndDate.Value.DayNumber - request.StartDate.Value.DayNumber + 1);
                leaveOrTripDays = days;
                payloadJson = JsonSerializer.Serialize(new
                {
                    startDate = request.StartDate.Value.ToString("yyyy-MM-dd"),
                    endDate = request.EndDate.Value.ToString("yyyy-MM-dd"),
                    totalDays = days,
                    destination = request.Destination?.Trim() ?? "",
                    estimatedBudget = request.TotalAmount ?? 0m
                });
                break;
            }

            case "Payment":
            {
                var items = NormalizeExpenseItems(request.Items);
                if (items.Count == 0 || items.Any(i => i.Amount <= 0))
                    throw new BusinessValidationException("items", "Đơn tài chính bắt buộc có ít nhất 1 dòng chi tiết với số tiền > 0.");
                var itemsSum = items.Sum(i => i.Amount);
                if (request.TotalAmount.HasValue && Math.Abs(request.TotalAmount.Value - itemsSum) > 0.01m)
                    throw new BusinessValidationException("totalAmount", "Tổng số tiền đơn tài chính phải khớp chính xác tổng các dòng chi tiết.");
                totalAmount = itemsSum;
                payloadJson = JsonSerializer.Serialize(new
                {
                    vendorName = request.VendorName?.Trim() ?? "",
                    invoiceNumber = request.InvoiceNumber?.Trim() ?? "",
                    dueDate = request.DueDate?.ToString("yyyy-MM-dd") ?? "",
                    bankName = request.BankName?.Trim() ?? "",
                    bankAccountNo = request.BankAccountNo?.Trim() ?? "",
                    accountHolder = request.AccountHolder?.Trim() ?? "",
                    items
                });
                break;
            }

            case "Reimbursement":
            {
                var items = NormalizeExpenseItems(request.Items);
                // Tạm ứng không dùng đến thì hoàn ứng không có dòng chi nào, trả lại toàn bộ.
                if (items.Any(i => i.Amount <= 0) || (items.Count == 0 && request.AdvanceRequestId is null))
                    throw new BusinessValidationException("items", "Đơn tài chính bắt buộc có ít nhất 1 dòng chi tiết với số tiền > 0.");
                var itemsSum = items.Sum(i => i.Amount);
                if (request.TotalAmount.HasValue && Math.Abs(request.TotalAmount.Value - itemsSum) > 0.01m)
                    throw new BusinessValidationException("totalAmount", "Tổng số tiền đơn tài chính phải khớp chính xác tổng các dòng chi tiết.");
                if (items.Count > 0 && request.Attachments is not { Count: > 0 })
                    throw new BusinessValidationException("attachments", "Đơn hoàn ứng bắt buộc phải có ít nhất 1 tệp chứng từ đính kèm.");
                totalAmount = itemsSum;
                payloadJson = await BuildReimbursementPayloadAsync(empId, request, items, cancellationToken);
                break;
            }

            case "CashAdvance":
            {
                var items = NormalizeExpenseItems(request.Items);
                if (items.Count == 0 || items.Any(i => i.Amount <= 0))
                    throw new BusinessValidationException("items", "Đơn tài chính bắt buộc có ít nhất 1 dòng chi tiết với số tiền > 0.");
                var itemsSum = items.Sum(i => i.Amount);
                if (request.TotalAmount.HasValue && Math.Abs(request.TotalAmount.Value - itemsSum) > 0.01m)
                    throw new BusinessValidationException("totalAmount", "Tổng số tiền đơn tài chính phải khớp chính xác tổng các dòng chi tiết.");
                if (request.ExpectedDate < DateOnly.FromDateTime(VietnamTimeHelper.Now()))
                    throw new BusinessValidationException("expectedDate", "Hạn hoàn ứng không được là ngày đã qua.");
                totalAmount = itemsSum;
                var unsettled = await GetUnsettledAdvanceTotalAsync(empId, cancellationToken);
                payloadJson = JsonSerializer.Serialize(new
                {
                    expectedDate = request.ExpectedDate?.ToString("yyyy-MM-dd") ?? "",
                    bankName = request.BankName?.Trim() ?? "",
                    bankAccountNo = request.BankAccountNo?.Trim() ?? "",
                    accountHolder = request.AccountHolder?.Trim() ?? "",
                    unsettledAdvanceAmount = unsettled > 0 ? unsettled : (decimal?)null,
                    items
                });
                break;
            }

            case "Purchase":
            {
                var items = NormalizeExpenseItems(request.Items);
                if (items.Count > 0)
                    totalAmount = items.Sum(i => i.Amount);
                if (!totalAmount.HasValue || totalAmount.Value <= 0)
                    throw new AppException("Vui lòng nhập danh sách hoặc tổng giá trị đề xuất mua sắm.");
                payloadJson = JsonSerializer.Serialize(new
                {
                    expectedDate = request.ExpectedDate?.ToString("yyyy-MM-dd") ?? "",
                    items
                });
                break;
            }

            case "Recruitment":
            {
                if (string.IsNullOrWhiteSpace(request.PositionTitle))
                    throw new AppException("Vui lòng nhập vị trí cần tuyển dụng.");
                payloadJson = JsonSerializer.Serialize(new
                {
                    positionTitle = request.PositionTitle.Trim(),
                    headcount = request.Headcount ?? 1,
                    expectedOnboardDate = request.ExpectedOnboardDate ?? "",
                    details = request.Details?.Trim() ?? ""
                });
                break;
            }

            case "Resignation":
            {
                if (!request.LastWorkingDate.HasValue)
                    throw new AppException("Vui lòng chọn ngày làm việc cuối cùng dự kiến.");
                payloadJson = JsonSerializer.Serialize(new
                {
                    lastWorkingDate = request.LastWorkingDate.Value.ToString("yyyy-MM-dd"),
                    handoverNote = request.HandoverNote?.Trim() ?? ""
                });
                break;
            }

            case "General":
            {
                payloadJson = JsonSerializer.Serialize(new
                {
                    details = request.Details?.Trim() ?? request.Reason?.Trim() ?? ""
                });
                break;
            }

            case "ProfileUpdate":
            case "EMPLOYEE_PROFILE_UPDATE":
            {
                if (request.ConfirmProfilePayload != true)
                    throw new AppException("Vui lòng xác nhận thông tin cập nhật hồ sơ trước khi gửi.");
                var changes = BuildProfileUpdatePayload(requester, request.ExtraFields);
                payloadJson = JsonSerializer.Serialize(new
                {
                    changes = changes
                        .Select(c => new { field = c.Field, label = c.Label, oldValue = c.OldValue, newValue = c.NewValue })
                        .ToList(),
                    totalFields = changes.Count,
                    reason = request.Reason?.Trim()
                });
                break;
            }

            default:
                throw new AppException($"Loại đơn '{request.RequestType}' không được hỗ trợ.");
        }

        if (request.ExtraFields is { Count: > 0 } && request.RequestType is not ("ProfileUpdate" or "EMPLOYEE_PROFILE_UPDATE"))
        {
            using var payloadDoc = JsonDocument.Parse(payloadJson);
            var payloadDict = payloadDoc.RootElement
                .EnumerateObject()
                .ToDictionary(p => p.Name, p => (object?)p.Value.Clone());
            payloadDict["extraFields"] = request.ExtraFields;
            if (tplRule?.FormFields is { Count: > 0 })
            {
                payloadDict["extraFieldLabels"] = tplRule.FormFields
                    .Where(f => !string.IsNullOrWhiteSpace(f.Key))
                    .ToDictionary(f => f.Key, f => string.IsNullOrWhiteSpace(f.Label) ? f.Key : f.Label);
            }
            payloadJson = JsonSerializer.Serialize(payloadDict);
        }

        var (plannedSteps, autoCcUserIds) = await BuildRoutingPlanAsync(
            requester,
            request.RequestType,
            totalAmount,
            leaveOrTripDays,
            request.OtHours,
            request.OptionalSecondApproverId,
            cancellationToken);

        var ccUserIds = (request.CcUserIds ?? Array.Empty<int>())
            .Concat(autoCcUserIds)
            .Where(id => id > 0)
            .Distinct()
            .ToList();

        var attachmentsJson = request.Attachments is { Count: > 0 }
            ? JsonSerializer.Serialize(request.Attachments)
            : null;

        var entity = new ApprovalRequest
        {
            RequestCode = $"REQ-{request.RequestType.ToUpperInvariant()}-{VietnamTimeHelper.Now():yyMMdd}-{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}",
            RequesterId = empId,
            RequestType = request.RequestType,
            Category = category,
            Title = request.Title.Trim(),
            Reason = request.Reason?.Trim(),
            PayloadJson = payloadJson,
            TotalAmount = totalAmount,
            AttachmentsJson = attachmentsJson,
            CcUserIdsJson = ccUserIds.Count > 0 ? JsonSerializer.Serialize(ccUserIds) : null,
            LeaveTypeCode = leaveTypeCodeToSave,
            LeaveSession = leaveSessionToSave,
            LeaveStartTime = leaveStartTimeToSave,
            LeaveEndTime = leaveEndTimeToSave,
            LeaveDurationHours = leaveDurationHoursToSave,
            LeaveDurationDays = leaveDurationDaysToSave,
            CurrentStep = 1,
            Status = "Pending",
            PaymentStatus = category == "Finance" ? "Unpaid" : "None",
            SubmittedAt = DateTime.UtcNow,
            CreatedAt = DateTime.UtcNow
        };

        foreach (var step in plannedSteps)
        {
            entity.Steps.Add(new ApprovalStep
            {
                StepOrder = step.StepOrder,
                ApproverId = step.ApproverId,
                StepRole = step.StepRole,
                Status = step.StepOrder == 1 ? "Pending" : "Waiting",
                CreatedAt = DateTime.UtcNow
            });
        }

        _dbContext.ApprovalRequests.Add(entity);
        await _dbContext.SaveChangesAsync(cancellationToken);

        var firstOrder = plannedSteps.Min(s => s.StepOrder);
        foreach (var firstApproverId in plannedSteps
                     .Where(s => s.StepOrder == firstOrder)
                     .Select(s => s.ApproverId)
                     .Distinct())
        {
            await CreateNotificationForEmployeeAsync(
                firstApproverId,
                "Yêu cầu phê duyệt mới",
                $"{requester.FullName} đã gửi đơn: {entity.Title}",
                "Approval",
                entity.Id,
                "/approvals",
                cancellationToken);
        }

        if (tx is not null) await tx.CommitAsync(cancellationToken);
        return await GetByIdAsync(entity.Id, cancellationToken);
    }

    public async Task<ApprovalRequestDto> ApproveAsync(int id, string? comment, CancellationToken cancellationToken = default, ApprovedAttendanceTimes? approvedAttendance = null)
    {
        await using var tx = _dbContext.Database.IsRelational() && _dbContext.Database.CurrentTransaction is null
            ? await _dbContext.Database.BeginTransactionAsync(cancellationToken)
            : null;

        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");

        var request = await _dbContext.ApprovalRequests
            .Include(r => r.Requester)
            .Include(r => r.Steps)
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy đơn mã {id}.");

        if (request.Status != "Pending")
            throw new AppException("Đơn này đã được xử lý trước đó.");

        if (request.RequesterId == empId)
            throw new ForbiddenException("Bạn không thể tự phê duyệt đơn của chính mình.");

        var pendingSteps = request.Steps.Where(s => s.Status == "Pending").ToList();
        if (pendingSteps.Count == 0)
            throw new AppException("Không tìm thấy bước phê duyệt hiện tại.");
        var currentOrder = pendingSteps.Min(s => s.StepOrder);
        var currentStep = pendingSteps
            .FirstOrDefault(s => s.StepOrder == currentOrder && s.ApproverId == empId)
            ?? pendingSteps.FirstOrDefault(s => s.StepOrder == currentOrder)
            ?? throw new AppException("Không tìm thấy bước phê duyệt hiện tại.");

        if (currentStep.ApproverId != empId && !string.Equals(_currentUser.Role, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
            throw new ForbiddenException("Bạn không phải người duyệt ở bước hiện tại.");

        await EnsureRequestDatesNotInLockedPayrollAsync(request, cancellationToken);

        var decisionNote = IsAttendanceFix(request) ? ApplyApprovedAttendanceTimes(request, approvedAttendance)
            : request.RequestType == LateEarlyPermits.RequestType ? ApplyApprovedMinutes(request, approvedAttendance?.Minutes)
            : null;

        currentStep.Status = "Approved";
        currentStep.Comment = JoinComment(decisionNote, comment);
        currentStep.ActionAt = DateTime.UtcNow;

        // Nếu bước hiện tại có nhiều người duyệt song song, chờ tất cả duyệt xong mới đi tiếp.
        var stillPendingInGroup = request.Steps.Any(s =>
            s.StepOrder == currentStep.StepOrder && s.Status == "Pending");

        if (stillPendingInGroup)
        {
            request.UpdatedAt = DateTime.UtcNow;
            await _dbContext.SaveChangesAsync(cancellationToken);
        }
        else
        {
            var nextOrder = request.Steps
                .Where(s => s.StepOrder > currentStep.StepOrder && s.Status == "Waiting")
                .Select(s => (int?)s.StepOrder)
                .Min();

            if (nextOrder.HasValue)
            {
                var nextSteps = request.Steps
                    .Where(s => s.StepOrder == nextOrder.Value && s.Status == "Waiting")
                    .ToList();
                foreach (var nextStep in nextSteps)
                    nextStep.Status = "Pending";
                request.CurrentStep = nextOrder.Value;
                request.UpdatedAt = DateTime.UtcNow;
                await _dbContext.SaveChangesAsync(cancellationToken);

                foreach (var approverId in nextSteps.Select(s => s.ApproverId).Distinct())
                {
                    await CreateNotificationForEmployeeAsync(
                        approverId,
                        "Đơn chờ duyệt bước tiếp theo",
                        $"Đơn '{request.Title}' của {request.Requester.FullName} đang chờ bạn phê duyệt.",
                        "Approval",
                        request.Id,
                        "/approvals",
                        cancellationToken);
                }
            }
            else
            {
                await EnsureRequestDatesNotInLockedPayrollAsync(request, cancellationToken);

                // Final approval -> Execute Post-Approval Hook
                request.Status = "Approved";
                request.CompletedAt = DateTime.UtcNow;
                request.UpdatedAt = DateTime.UtcNow;

                try
                {
                    await ExecutePostApprovalHookAsync(request, cancellationToken);
                }
                catch (KeyNotFoundException)
                {
                    throw new BusinessValidationException("payload",
                        "Đơn này thiếu thông tin bắt buộc nên chưa duyệt được. Vui lòng từ chối và đề nghị người gửi tạo lại đơn.");
                }
                await _dbContext.SaveChangesAsync(cancellationToken);

                await CreateNotificationForEmployeeAsync(
                    request.RequesterId,
                    "Đơn đã được phê duyệt",
                    $"Đơn '{request.Title}' của bạn đã được phê duyệt hoàn tất.{DescribeApprovedAttendance(request)}",
                    "Approval",
                    request.Id,
                    "/approvals",
                    cancellationToken);

                foreach (var ccUserId in ParseCcUserIds(request.CcUserIdsJson))
                {
                    await CreateNotificationForUserIdAsync(
                        ccUserId,
                        "Thông báo đơn đã duyệt",
                        $"Đơn '{request.Title}' của {request.Requester.FullName} đã được phê duyệt hoàn tất.",
                        "Approval",
                        request.Id,
                        "/approvals",
                        cancellationToken);
                }

                await ExecuteAutoTriggersAsync(request, "Approved", cancellationToken);
            }
        }

        if (tx is not null) await tx.CommitAsync(cancellationToken);
        return await GetByIdAsync(request.Id, cancellationToken);
    }

    public async Task<ApprovalRequestDto> RejectAsync(int id, string? comment, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(comment) || comment.Trim().Length < 5)
            throw new BusinessValidationException("comment", "Lý do từ chối đơn phải có tối thiểu 5 ký tự.");

        await using var tx = _dbContext.Database.IsRelational() && _dbContext.Database.CurrentTransaction is null
            ? await _dbContext.Database.BeginTransactionAsync(cancellationToken)
            : null;

        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");

        var request = await _dbContext.ApprovalRequests
            .Include(r => r.Requester)
            .Include(r => r.Steps)
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy đơn mã {id}.");

        if (request.Status != "Pending")
            throw new AppException("Đơn này đã được xử lý trước đó.");

        if (request.RequesterId == empId)
            throw new ForbiddenException("Bạn không thể tự phê duyệt đơn của chính mình.");

        var pendingSteps = request.Steps.Where(s => s.Status == "Pending").ToList();
        if (pendingSteps.Count == 0)
            throw new AppException("Không tìm thấy bước phê duyệt hiện tại.");
        var currentOrder = pendingSteps.Min(s => s.StepOrder);
        var currentStep = pendingSteps
            .FirstOrDefault(s => s.StepOrder == currentOrder && s.ApproverId == empId)
            ?? pendingSteps.FirstOrDefault(s => s.StepOrder == currentOrder)
            ?? throw new AppException("Không tìm thấy bước phê duyệt hiện tại.");

        if (currentStep.ApproverId != empId && !string.Equals(_currentUser.Role, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
            throw new ForbiddenException("Bạn không phải người duyệt ở bước hiện tại.");

        await EnsureRequestDatesNotInLockedPayrollAsync(request, cancellationToken);

        currentStep.Status = "Rejected";
        currentStep.Comment = comment?.Trim();
        currentStep.ActionAt = DateTime.UtcNow;
        foreach (var remaining in request.Steps.Where(s =>
                     s.Id != currentStep.Id && (s.Status is "Pending" or "Waiting")))
        {
            remaining.Status = "Skipped";
        }

        request.Status = "Rejected";
        request.CompletedAt = DateTime.UtcNow;
        request.UpdatedAt = DateTime.UtcNow;

        // Release reserved LeaveBalance PendingDays if Leave request is rejected
        if (request.RequestType is "Leave" or "LEAVE")
        {
            using var doc = JsonDocument.Parse(request.PayloadJson);
            var root = doc.RootElement;
            if (root.TryGetProperty("leaveTypeId", out var ltEl) &&
                root.TryGetProperty("totalDays", out var daysEl) &&
                root.TryGetProperty("startDate", out var startEl))
            {
                var leaveTypeId = ltEl.GetInt32();
                var totalDays = daysEl.GetDecimal();
                var year = DateOnly.Parse(startEl.GetString()!).Year;

                var balance = await _dbContext.LeaveBalances.FirstOrDefaultAsync(lb =>
                    lb.EmployeeId == request.RequesterId && lb.LeaveTypeId == leaveTypeId && lb.Year == year, cancellationToken);
                if (balance is not null)
                {
                    balance.PendingDays = Math.Max(0m, balance.PendingDays - totalDays);
                    balance.UpdatedAt = DateTime.UtcNow;
                }
            }
        }

        await _dbContext.SaveChangesAsync(cancellationToken);

        await CreateNotificationForEmployeeAsync(
            request.RequesterId,
            "Đơn bị từ chối",
            $"Đơn '{request.Title}' của bạn đã bị từ chối. Lý do: {comment ?? "Không có"}",
            "Approval",
            request.Id,
            "/approvals",
            cancellationToken);

        await ExecuteAutoTriggersAsync(request, "Rejected", cancellationToken);

        if (tx is not null) await tx.CommitAsync(cancellationToken);
        return await GetByIdAsync(request.Id, cancellationToken);
    }

    public async Task<ApprovalRequestDto> WithdrawAsync(int id, string? reason, CancellationToken cancellationToken = default)
    {
        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");

        var request = await _dbContext.ApprovalRequests
            .Include(r => r.Steps)
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy đơn mã {id}.");

        if (request.RequesterId != empId && !string.Equals(_currentUser.Role, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
            throw new ForbiddenException("Bạn chỉ có thể thu hồi đơn của chính mình.");

        if (request.Status != "Pending")
            throw new AppException("Chỉ có thể thu hồi đơn đang ở trạng thái chờ duyệt.");

        if (request.RequestType is "Leave" or "LEAVE")
        {
            using var doc = JsonDocument.Parse(request.PayloadJson);
            var root = doc.RootElement;
            if (root.TryGetProperty("leaveTypeId", out var ltEl) &&
                root.TryGetProperty("totalDays", out var daysEl) &&
                root.TryGetProperty("startDate", out var startEl))
            {
                var leaveTypeId = ltEl.GetInt32();
                var totalDays = daysEl.GetDecimal();
                var year = DateOnly.Parse(startEl.GetString()!).Year;

                var balance = await _dbContext.LeaveBalances.FirstOrDefaultAsync(lb =>
                    lb.EmployeeId == request.RequesterId && lb.LeaveTypeId == leaveTypeId && lb.Year == year, cancellationToken);
                if (balance is not null)
                {
                    balance.PendingDays = Math.Max(0m, balance.PendingDays - totalDays);
                    balance.UpdatedAt = DateTime.UtcNow;
                }
            }
        }

        request.Status = "Withdrawn";
        request.CompletedAt = DateTime.UtcNow;
        request.UpdatedAt = DateTime.UtcNow;
        if (!string.IsNullOrWhiteSpace(reason))
            request.Reason = $"{request.Reason} [Đã thu hồi: {reason.Trim()}]";
        foreach (var step in request.Steps.Where(s => s.Status is "Pending" or "Waiting"))
            step.Status = "Skipped";

        await _dbContext.SaveChangesAsync(cancellationToken);
        await ExecuteAutoTriggersAsync(request, "Withdrawn", cancellationToken);
        return await GetByIdAsync(request.Id, cancellationToken);
    }

    public async Task<ApprovalRequestDto> CancelAsync(int id, string? reason, CancellationToken cancellationToken = default)
    {
        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");

        var request = await _dbContext.ApprovalRequests
            .Include(r => r.Steps)
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy đơn mã {id}.");

        if (request.RequesterId != empId && !string.Equals(_currentUser.Role, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
            throw new ForbiddenException("Bạn chỉ có thể hủy đơn của chính mình.");

        if (request.Status == "Pending")
            return await WithdrawAsync(id, reason, cancellationToken);

        // Đơn đã duyệt đã ảnh hưởng tới công, phép, hồ sơ nên người gửi chỉ được xin hủy, người duyệt quyết định.
        if (request.RequesterId == empId)
            return await RequestRevokeAsync(id, reason ?? "", cancellationToken);

        if (request.Status != "Approved")
            throw new AppException("Chỉ có thể hủy đơn đã được phê duyệt.");

        await using var tx = _dbContext.Database.IsRelational()
            ? await _dbContext.Database.BeginTransactionAsync(cancellationToken)
            : null;
        EnsureCanUndo(request);
        await EnsureRequestDatesNotInLockedPayrollAsync(request, cancellationToken);
        await UndoApprovedEffectsAsync(request, cancellationToken);

        request.Status = "Cancelled";
        if (request.RevokeStatus == "PendingRevoke") request.RevokeStatus = "Revoked";
        request.CompletedAt = DateTime.UtcNow;
        request.UpdatedAt = DateTime.UtcNow;
        if (!string.IsNullOrWhiteSpace(reason))
            request.Reason = $"{request.Reason} [Đã hủy: {reason.Trim()}]";

        await _dbContext.SaveChangesAsync(cancellationToken);
        if (tx is not null) await tx.CommitAsync(cancellationToken);
        return await GetByIdAsync(request.Id, cancellationToken);
    }

    private static void EnsureCanUndo(ApprovalRequest request)
    {
        if (request.PaymentStatus == "Paid")
            throw new AppException("Khoản này đã chi tiền nên không thể hủy đơn. Vui lòng liên hệ kế toán để thu hồi.");
        if (request.RequestType is "ProfileUpdate" or "EMPLOYEE_PROFILE_UPDATE")
            throw new AppException("Thông tin đã được cập nhật vào hồ sơ. Vui lòng gửi yêu cầu cập nhật mới nếu cần đổi lại.");
    }

    /// <summary>Trả lại mọi thay đổi mà việc duyệt đơn đã gây ra. Trả về số ngày phép được hoàn.</summary>
    private async Task<decimal> UndoApprovedEffectsAsync(ApprovalRequest request, CancellationToken cancellationToken)
    {
        var now = DateTime.UtcNow;
        var root = JsonNode.Parse(request.PayloadJson);
        DateOnly? Date(string key) => DateOnly.TryParse(root?[key]?.ToString(), out var d) ? d : null;
        var restored = 0m;

        if (request.PaymentStatus == "Unpaid") request.PaymentStatus = "None";

        switch (request.RequestType)
        {
            case "Resignation" when _hrAutomation is not null:
                await _hrAutomation.CancelResignationAsync(request, _currentUser.UserId, cancellationToken);
                break;

            case "AttendanceFix":
            case "ATTENDANCE_EXPLANATION":
                await RestoreAttendanceBeforeFixAsync(request, cancellationToken);
                break;

            case LateEarlyPermits.RequestType:
                if (Date("workDate") is { } permitDate)
                    await RecalculateLateEarlyAsync(request.RequesterId, permitDate, cancellationToken, request.Id);
                break;

            case "Leave":
            case "LEAVE":
            {
                if (Date("startDate") is not { } start || Date("endDate") is not { } end ||
                    root?["leaveTypeId"] is null || root["totalDays"] is null) break;
                var leaveTypeId = root["leaveTypeId"]!.GetValue<int>();
                var totalDays = root["totalDays"]!.GetValue<decimal>();
                var balance = await _dbContext.LeaveBalances.FirstOrDefaultAsync(lb =>
                    lb.EmployeeId == request.RequesterId && lb.LeaveTypeId == leaveTypeId && lb.Year == start.Year, cancellationToken);
                if (balance is not null)
                {
                    balance.UsedDays = Math.Max(0m, balance.UsedDays - totalDays);
                    balance.UpdatedAt = now;
                    restored = totalDays;
                    AddLedger(balance, "Restored", totalDays, $"Hoàn {totalDays:0.##} ngày phép do hủy đơn #{request.RequestCode}");
                }
                await RemoveApprovedDaysAsync(request, start, end, "OnLeave", cancellationToken);
                break;
            }

            case "WFH":
            case "BusinessTrip":
            case "BUSINESS_TRIP":
            {
                if (Date("startDate") is { } start && Date("endDate") is { } end)
                    await RemoveApprovedDaysAsync(request, start, end, request.RequestType == "WFH" ? "WFH" : null, cancellationToken);
                break;
            }

            case "OT":
            case "OVERTIME":
            {
                if (Date("workDate") is not { } workDate || root?["otHours"] is null) break;
                var otHours = root["otHours"]!.GetValue<decimal>();
                if (string.Equals(root["compensationType"]?.ToString(), "CompOff", StringComparison.OrdinalIgnoreCase))
                {
                    var compDays = Math.Round(otHours / 8m, 2, MidpointRounding.AwayFromZero);
                    var balance = await _dbContext.LeaveBalances.FirstOrDefaultAsync(lb =>
                        lb.EmployeeId == request.RequesterId && lb.LeaveType.LeaveTypeCode == "COMP_OFF" && lb.Year == workDate.Year, cancellationToken);
                    if (balance is null) break;
                    if (balance.TotalDays + balance.CarriedOverDays - balance.UsedDays - balance.PendingDays < compDays)
                        throw new AppException("Ngày nghỉ bù từ đơn này đã được dùng hoặc đang xin nghỉ, không thể hủy đơn.");
                    balance.TotalDays -= compDays;
                    balance.UpdatedAt = now;
                    AddLedger(balance, "Adjustment", -compDays, $"Thu lại nghỉ bù do hủy đơn #{request.RequestCode}");
                    break;
                }
                var log = await _dbContext.AttendanceLogs.FirstOrDefaultAsync(
                    a => a.EmployeeId == request.RequesterId && a.WorkDate == workDate, cancellationToken);
                if (log is null) break;
                if (log.CheckInTime is null && log.Status == "Present" && log.Notes?.Contains(request.RequestCode) == true)
                    _dbContext.AttendanceLogs.Remove(log);
                else if (!await IsGroupOvertimeAutoAppliedAsync(request.RequesterId, cancellationToken))
                {
                    log.OvertimeHours = Math.Max(0m, log.OvertimeHours - otHours);
                    log.UpdatedAt = now;
                }
                break;
            }
        }
        return restored;

        void AddLedger(LeaveBalance balance, string type, decimal delta, string note) =>
            _dbContext.LeaveLedgers.Add(new LeaveLedger
            {
                EmployeeId = balance.EmployeeId,
                LeaveTypeId = balance.LeaveTypeId,
                Year = balance.Year,
                TransactionType = type,
                DeltaDays = delta,
                BalanceAfter = balance.TotalDays + balance.CarriedOverDays - balance.UsedDays - balance.PendingDays,
                ReferenceType = "ApprovalRequest",
                ReferenceId = request.Id,
                Note = note,
                CreatedByUserId = _currentUser.UserId,
                CreatedAt = now
            });
    }

    /// <summary>Bỏ các ngày công do đơn tạo ra; ngày có chấm công thật thì tính lại theo giờ đã chấm.</summary>
    private async Task RemoveApprovedDaysAsync(ApprovalRequest request, DateOnly start, DateOnly end, string? status, CancellationToken cancellationToken)
    {
        var code = request.RequestCode;
        var logs = await _dbContext.AttendanceLogs.Include(a => a.WorkShift)
            .Where(a => a.EmployeeId == request.RequesterId && a.WorkDate >= start && a.WorkDate <= end &&
                        (a.Status == status || (a.Notes != null && a.Notes.Contains(code))))
            .ToListAsync(cancellationToken);
        foreach (var log in logs)
        {
            if (log.CheckInTime is not { } checkIn)
            {
                _dbContext.AttendanceLogs.Remove(log);
                continue;
            }
            await SetLateEarlyAsync(log, cancellationToken, request.Id);
            log.WorkHours = log.CheckOutTime is { } checkOut ? CalculateFixWorkHours(checkIn, checkOut, log.WorkShift) : 0m;
            if (log.Notes?.Contains(code) == true) log.Notes = null;
            log.UpdatedAt = DateTime.UtcNow;
        }
    }

    private async Task EnsureRangeNotInLockedPayrollAsync(DateOnly startDate, DateOnly endDate, CancellationToken cancellationToken)
    {
        var lockedPeriod = await _dbContext.PayrollPeriods
            .AsNoTracking()
            .FirstOrDefaultAsync(p =>
                (p.Status == "Closed" || p.Status == "Locked" || p.Status == "Paid") &&
                p.StartDate <= endDate && startDate <= p.EndDate, cancellationToken);

        if (lockedPeriod is not null)
        {
            throw new AppException(
                $"Kỳ lương tháng {lockedPeriod.Month:00}/{lockedPeriod.Year} đã chốt/phát hành, không thể thực hiện thao tác trong khoảng thời gian này.",
                400);
        }

        var checkCursor = new DateOnly(startDate.Year, startDate.Month, 1);
        var endMonth = new DateOnly(endDate.Year, endDate.Month, 1);
        while (checkCursor <= endMonth)
        {
            var isAttLocked = await _dbContext.AttendancePeriods
                .AsNoTracking()
                .AnyAsync(ap => ap.Year == checkCursor.Year && ap.Month == checkCursor.Month && ap.Status == "Locked", cancellationToken);
            if (isAttLocked)
            {
                throw new AppException(
                    $"Bảng công tháng {checkCursor.Month:00}/{checkCursor.Year} đã chốt, không thể thực hiện thao tác trong tháng này.",
                    400);
            }
            checkCursor = checkCursor.AddMonths(1);
        }
    }

    public async Task<ApprovalRequestDto> RequestRevokeAsync(int id, string reason, CancellationToken cancellationToken = default)
    {
        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết hồ sơ nhân viên.");
        if (string.IsNullOrWhiteSpace(reason) || reason.Trim().Length < 5)
            throw new BusinessValidationException("reason", "Lý do xin hủy đơn phải có tối thiểu 5 ký tự.");

        var request = await _dbContext.ApprovalRequests
            .Include(r => r.Requester)
            .Include(r => r.Steps)
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy đơn phê duyệt mã {id}.");

        if (request.RequesterId != empId)
            throw new ForbiddenException("Chỉ người tạo đơn mới được gửi yêu cầu xin hủy đơn.");
        if (request.Status != "Approved")
            throw new AppException("Chỉ có thể xin hủy đối với đơn đã được phê duyệt.");
        if (request.RevokeStatus is "PendingRevoke" or "Revoked")
            throw new AppException(_localizer?.Get("Approval.AlreadyRevokedOrCancelled") ?? "Đơn này đã được gửi yêu cầu hủy hoặc đã hủy trước đó.");
        EnsureCanUndo(request);

        try
        {
            await EnsureRequestDatesNotInLockedPayrollAsync(request, cancellationToken);
        }
        catch (AppException ex) when (ex.Message.Contains("Bảng công", StringComparison.OrdinalIgnoreCase))
        {
            throw new AppException("Bảng công tháng này đã chốt, không thể hủy đơn.", 400);
        }

        request.RevokeStatus = "PendingRevoke";
        request.RevokeReason = reason.Trim();
        request.RevokeRequestedAt = DateTime.UtcNow;
        request.UpdatedAt = DateTime.UtcNow;
        await _dbContext.SaveChangesAsync(cancellationToken);

        var approverEmpIds = request.Steps.Where(s => s.Status == "Approved" && s.ApproverId != empId)
            .GroupBy(s => s.StepOrder).OrderByDescending(g => g.Key).FirstOrDefault()?
            .Select(s => s.ApproverId).ToList() ?? new List<int>();
        var targetUserIds = await _dbContext.Users.AsNoTracking()
            .Where(u => u.EmployeeId != null && approverEmpIds.Contains(u.EmployeeId.Value) && u.IsActive)
            .Select(u => u.Id)
            .ToListAsync(cancellationToken);
        if (targetUserIds.Count == 0)
        {
            targetUserIds = await _dbContext.Users.AsNoTracking()
                .Where(u => u.IsActive && u.EmployeeId != empId).InRole("HR")
                .Select(u => u.Id)
                .ToListAsync(cancellationToken);
        }

        foreach (var uid in targetUserIds.Distinct())
        {
            await CreateNotificationForUserIdAsync(
                uid,
                $"Yêu cầu hủy đơn #{request.RequestCode}",
                $"{request.Requester.FullName} xin hủy đơn \"{request.Title}\". Lý do: {request.RevokeReason}",
                "ApprovalRevoke",
                request.Id,
                $"/approvals?requestId={request.Id}",
                cancellationToken);
        }

        return await GetByIdAsync(request.Id, cancellationToken);
    }

    public async Task<ApprovalRequestDto> ProcessRevokeAsync(int id, bool approved, string? note, CancellationToken cancellationToken = default)
    {
        var userId = _currentUser.UserId ?? throw new UnauthorizedException();
        var empId = _currentUser.EmployeeId;

        await using var tx = _dbContext.Database.IsRelational()
            ? await _dbContext.Database.BeginTransactionAsync(cancellationToken)
            : null;

        var request = await _dbContext.ApprovalRequests
            .Include(r => r.Requester)
            .Include(r => r.Steps)
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy đơn phê duyệt mã {id}.");

        var isApprover = empId.HasValue && request.Steps.Any(s => s.ApproverId == empId.Value);
        // Quyền duyệt đơn chung không đủ: quản lý phòng khác không được hủy đơn mà họ không duyệt
        var isHrOrAdmin = _currentUser.IsHr();

        if (!isApprover && !isHrOrAdmin)
            throw new ForbiddenException(_localizer?.Get("Approval.ForbiddenRevoke") ?? "Bạn không có quyền xử lý yêu cầu hủy đơn này.");
        if (request.RequesterId == empId)
            throw new ForbiddenException("Bạn không thể tự duyệt yêu cầu hủy đơn của mình.");
        if (request.RevokeStatus != "PendingRevoke")
            throw new AppException(_localizer?.Get("Approval.NotPendingRevoke") ?? "Đơn này không ở trạng thái chờ duyệt hủy.");

        var now = DateTime.UtcNow;
        request.RevokeProcessedByUserId = userId;
        request.RevokeProcessedAt = now;
        request.RevokeProcessorNote = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
        request.UpdatedAt = now;

        decimal restoredLeaveDays = 0m;

        if (!approved)
        {
            request.RevokeStatus = "RevokeRejected";
            await _dbContext.SaveChangesAsync(cancellationToken);
            if (tx is not null) await tx.CommitAsync(cancellationToken);

            var reqUid = await _dbContext.Users.AsNoTracking()
                .Where(u => u.EmployeeId == request.RequesterId && u.IsActive)
                .Select(u => (int?)u.Id)
                .FirstOrDefaultAsync(cancellationToken);
            if (reqUid.HasValue)
            {
                await CreateNotificationForUserIdAsync(
                    reqUid.Value,
                    $"Từ chối hủy đơn #{request.RequestCode}",
                    $"Yêu cầu hủy đơn \"{request.Title}\" đã bị từ chối. Ghi chú: {request.RevokeProcessorNote ?? "Không có"}",
                    "ApprovalRevoke",
                    request.Id,
                    $"/approvals?requestId={request.Id}",
                    cancellationToken);
            }
            return await GetByIdAsync(request.Id, cancellationToken);
        }

        try
        {
            await EnsureRequestDatesNotInLockedPayrollAsync(request, cancellationToken);
        }
        catch (AppException ex) when (ex.Message.Contains("Bảng công", StringComparison.OrdinalIgnoreCase))
        {
            throw new AppException("Bảng công tháng này đã chốt, không thể hủy đơn.", 400);
        }

        EnsureCanUndo(request);
        restoredLeaveDays = await UndoApprovedEffectsAsync(request, cancellationToken);
        request.RevokeStatus = "Revoked";
        request.Status = "Revoked";

        _dbContext.AuditLogs.Add(new AuditLog
        {
            UserId = userId,
            Action = "ApprovalRevoked",
            EntityName = "ApprovalRequests",
            EntityId = request.Id.ToString(),
            OldValues = JsonSerializer.Serialize(new { Status = "Approved", RevokeStatus = "PendingRevoke" }),
            NewValues = JsonSerializer.Serialize(new { request.Status, request.RevokeStatus, RestoredLeaveDays = restoredLeaveDays, Note = request.RevokeProcessorNote }),
            CreatedAt = now
        });

        await _dbContext.SaveChangesAsync(cancellationToken);
        if (tx is not null) await tx.CommitAsync(cancellationToken);

        var requesterInfo = await _dbContext.Users.AsNoTracking()
            .Where(u => u.EmployeeId == request.RequesterId && u.IsActive)
            .Select(u => new { u.Id, u.PreferredLanguage })
            .FirstOrDefaultAsync(cancellationToken);
        if (requesterInfo is not null)
        {
            var targetLang = requesterInfo.PreferredLanguage ?? "vi";
            var extraMsg = restoredLeaveDays > 0
                ? (targetLang == "en"
                    ? $" Restored {restoredLeaveDays:0.##} leave day(s)."
                    : $" Đã hoàn lại {restoredLeaveDays:0.##} ngày phép.")
                : "";
            var notifTitle = _localizer?.GetForCulture(targetLang, "Notification.LeaveRevoked.Title")
                ?? $"Đã hủy đơn #{request.RequestCode}";
            var notifBody = _localizer?.GetForCulture(targetLang, "Notification.LeaveRevoked.Body", request.Title, extraMsg)
                ?? $"Yêu cầu hủy đơn \"{request.Title}\" đã được phê duyệt.{extraMsg}";

            await CreateNotificationForUserIdAsync(
                requesterInfo.Id,
                notifTitle,
                notifBody,
                "ApprovalRevoke",
                request.Id,
                $"/approvals?requestId={request.Id}",
                cancellationToken);
        }

        return await GetByIdAsync(request.Id, cancellationToken);
    }

    private async Task EnsureRequestDatesNotInLockedPayrollAsync(ApprovalRequest request, CancellationToken cancellationToken)
    {
        using var doc = JsonDocument.Parse(request.PayloadJson);
        var root = doc.RootElement;

        DateOnly? start = null;
        DateOnly? end = null;
        DateOnly? workDate = null;

        if (root.TryGetProperty("startDate", out var startEl) &&
            startEl.ValueKind == JsonValueKind.String &&
            DateOnly.TryParse(startEl.GetString(), out var parsedStart))
            start = parsedStart;

        if (root.TryGetProperty("endDate", out var endEl) &&
            endEl.ValueKind == JsonValueKind.String &&
            DateOnly.TryParse(endEl.GetString(), out var parsedEnd))
            end = parsedEnd;

        if (root.TryGetProperty("workDate", out var workEl) &&
            workEl.ValueKind == JsonValueKind.String &&
            DateOnly.TryParse(workEl.GetString(), out var parsedWork))
            workDate = parsedWork;

        if (start.HasValue || end.HasValue)
        {
            var from = start ?? end!.Value;
            var to = end ?? start!.Value;
            await EnsureRangeNotInLockedPayrollAsync(from, to, cancellationToken);
        }
        else if (workDate.HasValue)
        {
            await EnsureRangeNotInLockedPayrollAsync(workDate.Value, workDate.Value, cancellationToken);
        }
    }

    private async Task EnsureNoOverlappingLeaveAsync(int employeeId, DateOnly newStart, DateOnly newEnd, string newSession, CancellationToken cancellationToken)
    {
        var existingLeaves = await _dbContext.ApprovalRequests
            .AsNoTracking()
            .Where(r => r.RequesterId == employeeId &&
                        (r.RequestType == "Leave" || r.RequestType == "LEAVE" || r.RequestType == "WFH") &&
                        (r.Status == "Pending" || r.Status == "Approved"))
            .ToListAsync(cancellationToken);

        foreach (var item in existingLeaves)
        {
            using var doc = JsonDocument.Parse(item.PayloadJson);
            var root = doc.RootElement;
            if (root.TryGetProperty("startDate", out var sEl) && root.TryGetProperty("endDate", out var eEl))
            {
                var exStart = DateOnly.Parse(sEl.GetString()!);
                var exEnd = DateOnly.Parse(eEl.GetString()!);

                if (exStart <= newEnd && newStart <= exEnd)
                {
                    var exSession = root.TryGetProperty("session", out var sessEl)
                        ? NormalizeSession(sessEl.GetString())
                        : "FullDay";
                    if (newStart == newEnd && exStart == exEnd &&
                        ((newSession == "Morning" && exSession == "Afternoon") ||
                         (newSession == "Afternoon" && exSession == "Morning")))
                    {
                        continue;
                    }

                    throw new BusinessValidationException(
                        "startDate",
                        $"Bạn đã có đơn ({item.RequestCode}) trùng khoảng thời gian {exStart:dd/MM/yyyy} - {exEnd:dd/MM/yyyy}.");
                }
            }
        }
    }

    private async Task EnsureNoApprovedLeaveOnDateAsync(int employeeId, DateOnly workDate, CancellationToken cancellationToken)
    {
        var approvedLeaves = await _dbContext.ApprovalRequests
            .AsNoTracking()
            .Where(r => r.RequesterId == employeeId &&
                        (r.RequestType == "Leave" || r.RequestType == "LEAVE") &&
                        r.Status == "Approved")
            .ToListAsync(cancellationToken);

        foreach (var item in approvedLeaves)
        {
            using var doc = JsonDocument.Parse(item.PayloadJson);
            var root = doc.RootElement;
            if (root.TryGetProperty("startDate", out var sEl) && root.TryGetProperty("endDate", out var eEl))
            {
                var exStart = DateOnly.Parse(sEl.GetString()!);
                var exEnd = DateOnly.Parse(eEl.GetString()!);
                var exSession = root.TryGetProperty("session", out var sessEl)
                    ? NormalizeSession(sessEl.GetString())
                    : "FullDay";
                if (exStart <= workDate && workDate <= exEnd && exSession == "FullDay")
                {
                    throw new BusinessValidationException("workDate", $"Không thể đăng ký làm thêm giờ vào ngày {workDate:dd/MM/yyyy} vì đã có đơn nghỉ phép cả ngày được duyệt.");
                }
            }
        }
    }

    private static bool IsAttendanceFix(ApprovalRequest request) =>
        request.RequestType is "AttendanceFix" or "ATTENDANCE_EXPLANATION";

    private static TimeOnly ParseClock(string? value, string field, string label) =>
        TimeOnly.TryParse(value, System.Globalization.CultureInfo.InvariantCulture, out var time)
            ? new TimeOnly(time.Hour, time.Minute)
            : throw new BusinessValidationException(field, $"{label} không hợp lệ, vui lòng nhập theo dạng giờ:phút.");

    private static string? JoinComment(string? decisionNote, string? comment)
    {
        var text = string.Join(" ", new[] { decisionNote, comment?.Trim() }.Where(x => !string.IsNullOrEmpty(x)));
        return text.Length == 0 ? comment?.Trim() : text.Length <= 500 ? text : text[..500];
    }

    /// <summary>Lưu giờ xin sửa kèm giờ chấm công thực tế để người duyệt đối chiếu. Bảng công chưa thay đổi ở bước này.</summary>
    private async Task<string> BuildAttendanceFixPayloadAsync(
        Employee requester, DateOnly workDate, string startTime, string endTime, CancellationToken cancellationToken)
    {
        var checkIn = ParseClock(startTime, "startTime", "Giờ vào");
        var checkOut = ParseClock(endTime, "endTime", "Giờ ra");
        if (checkOut <= checkIn)
            throw new BusinessValidationException("endTime", "Giờ ra phải lớn hơn giờ vào.");

        var today = DateOnly.FromDateTime(VietnamTimeHelper.Now());
        if (workDate > today)
            throw new BusinessValidationException("workDate", "Không thể xin sửa công cho ngày chưa tới.");

        var workDateText = workDate.ToString("yyyy-MM-dd");
        var pendingPayloads = await _dbContext.ApprovalRequests.AsNoTracking()
            .Where(r => r.RequesterId == requester.Id && r.Status == "Pending" &&
                        (r.RequestType == "AttendanceFix" || r.RequestType == "ATTENDANCE_EXPLANATION"))
            .Select(r => new { r.RequestCode, r.PayloadJson })
            .ToListAsync(cancellationToken);
        var duplicate = pendingPayloads.FirstOrDefault(p =>
            string.Equals(JsonNode.Parse(p.PayloadJson)?["workDate"]?.ToString(), workDateText, StringComparison.Ordinal));
        if (duplicate is not null)
            throw new BusinessValidationException("workDate",
                $"Ngày {workDate:dd/MM/yyyy} đã có đơn {duplicate.RequestCode} đang chờ duyệt. Hãy chờ kết quả hoặc rút đơn đó trước.");

        var log = await _dbContext.AttendanceLogs.AsNoTracking().Include(a => a.WorkShift)
            .FirstOrDefaultAsync(a => a.EmployeeId == requester.Id && a.WorkDate == workDate, cancellationToken);
        if (workDate == today && log is { CheckInTime: not null, CheckOutTime: null })
            throw new BusinessValidationException("workDate", "Hôm nay bạn chưa chấm công ra. Vui lòng gửi đơn sau khi chấm công ra.");

        var shift = log?.WorkShift
            ?? await _dbContext.WorkShifts.AsNoTracking().FirstAsync(w => w.Id == (requester.DefaultShiftId ?? 1), cancellationToken);
        var (expectedStart, _) = await GetExpectedHoursAsync(requester.Id, shift, workDate, cancellationToken);

        return JsonSerializer.Serialize(new
        {
            workDate = workDateText,
            checkInTime = checkIn.ToString("HH:mm"),
            checkOutTime = checkOut.ToString("HH:mm"),
            actualCheckIn = log?.CheckInTime?.ToString("HH:mm"),
            actualCheckOut = log?.CheckOutTime?.ToString("HH:mm"),
            actualLateMinutes = log?.LateMinutes ?? 0,
            expectedStart = expectedStart.ToString("HH:mm"),
            graceMinutes = shift.GraceMinutes
        });
    }

    /// <summary>Giờ bắt đầu/kết thúc phải có mặt trong ngày, đã trừ phần nghỉ phép nửa ngày hoặc theo giờ được duyệt.</summary>
    private async Task<(DateTime Start, DateTime End)> GetExpectedHoursAsync(
        int employeeId, WorkShift shift, DateOnly workDate, CancellationToken cancellationToken, int excludeRequestId = 0)
    {
        var start = workDate.ToDateTime(shift.StartTime);
        var end = workDate.ToDateTime(shift.EndTime);
        var leaves = await _dbContext.ApprovalRequests.AsNoTracking()
            .Where(r => r.RequesterId == employeeId && r.Status == "Approved" && r.Id != excludeRequestId &&
                        (r.RequestType == "Leave" || r.RequestType == "LEAVE") &&
                        (r.LeaveSession == "Morning" || r.LeaveSession == "Afternoon" || r.LeaveSession == "Hourly"))
            .ToListAsync(cancellationToken);
        var workDateText = workDate.ToString("yyyy-MM-dd");
        foreach (var leave in leaves)
        {
            var payload = JsonNode.Parse(leave.PayloadJson);
            if (string.CompareOrdinal(payload?["startDate"]?.ToString(), workDateText) > 0 ||
                string.CompareOrdinal(payload?["endDate"]?.ToString(), workDateText) < 0) continue;

            var rules = _settingService is not null
                ? await _settingService.GetAsync<AttendanceRulesSettings>(SettingKeys.AttendanceRules, cancellationToken)
                : new AttendanceRulesSettings();
            var hours = (double)(leave.LeaveDurationHours ?? 0m);
            if (leave.LeaveSession == "Morning")
                start = workDate.ToDateTime(TimeOnly.TryParse(rules.AfternoonShiftStart, out var pm) ? pm : new TimeOnly(13, 30));
            else if (leave.LeaveSession == "Afternoon")
                end = workDate.ToDateTime(TimeOnly.TryParse(rules.MorningShiftEnd, out var am) ? am : new TimeOnly(12, 0));
            else if (hours > 0 && leave.LeaveStartTime <= shift.StartTime)
                start = start.AddHours(hours);
            else if (hours > 0 && leave.LeaveEndTime >= shift.EndTime)
                end = end.AddHours(-hours);
        }
        var (lateAllowed, earlyAllowed) = await LateEarlyPermits.GetAllowanceAsync(_dbContext, employeeId, workDate, cancellationToken, excludeRequestId);
        return (start.AddMinutes(lateAllowed), end.AddMinutes(-earlyAllowed));
    }

    /// <summary>Mức đang có hiệu lực trên đơn: giờ người duyệt đã chốt, nếu chưa chốt thì là giờ nhân viên xin.</summary>
    private static (TimeOnly In, TimeOnly Out) GetEffectiveAttendanceTimes(JsonNode payload) => (
        ParseClock((payload["approvedCheckIn"] ?? payload["checkInTime"] ?? throw new KeyNotFoundException("checkInTime")).ToString(), "approvedCheckIn", "Giờ vào"),
        ParseClock((payload["approvedCheckOut"] ?? payload["checkOutTime"] ?? throw new KeyNotFoundException("checkOutTime")).ToString(), "approvedCheckOut", "Giờ ra"));

    /// <summary>Ghi giờ do người duyệt chốt vào đơn (người duyệt sau có thể đổi lại). Trả về ghi chú khi mức duyệt thay đổi.</summary>
    private static string? ApplyApprovedAttendanceTimes(ApprovalRequest request, ApprovedAttendanceTimes? approved)
    {
        if (string.IsNullOrWhiteSpace(approved?.CheckIn) && string.IsNullOrWhiteSpace(approved?.CheckOut)) return null;

        var payload = JsonNode.Parse(request.PayloadJson)!;
        var checkIn = string.IsNullOrWhiteSpace(approved.CheckIn)
            ? GetEffectiveAttendanceTimes(payload).In
            : ParseClock(approved.CheckIn, "approvedCheckIn", "Giờ vào được duyệt");
        var checkOut = string.IsNullOrWhiteSpace(approved.CheckOut)
            ? GetEffectiveAttendanceTimes(payload).Out
            : ParseClock(approved.CheckOut, "approvedCheckOut", "Giờ ra được duyệt");
        if (checkOut <= checkIn)
            throw new BusinessValidationException("approvedCheckOut", "Giờ ra được duyệt phải lớn hơn giờ vào được duyệt.");
        if ((checkIn, checkOut) == GetEffectiveAttendanceTimes(payload)) return null;

        payload["approvedCheckIn"] = checkIn.ToString("HH:mm");
        payload["approvedCheckOut"] = checkOut.ToString("HH:mm");
        request.PayloadJson = payload.ToJsonString();
        return $"[Chốt giờ được duyệt: {checkIn:HH:mm} – {checkOut:HH:mm}]";
    }

    private async Task<string> BuildLateEarlyPayloadAsync(int employeeId, CreateApprovalRequestDto request, CancellationToken cancellationToken)
    {
        var workDate = request.WorkDate!.Value;
        var subType = string.Equals(request.SubType, "EarlyLeave", StringComparison.OrdinalIgnoreCase) ? "EarlyLeave" : "Late";
        if (request.Minutes > LateEarlyPermits.MaxMinutes)
            throw new BusinessValidationException("minutes", $"Số phút không được vượt quá {LateEarlyPermits.MaxMinutes}.");

        var permits = await LateEarlyPermits.LoadAsync(_dbContext, employeeId, workDate, workDate, cancellationToken, includePending: true);
        if (permits.GetValueOrDefault(workDate)?.FirstOrDefault(p => p.SubType == subType) is { } existing)
            throw new BusinessValidationException("workDate",
                $"Ngày {workDate:dd/MM/yyyy} đã có đơn {(subType == "Late" ? "đi muộn" : "về sớm")} {existing.RequestCode}.");

        var log = await _dbContext.AttendanceLogs.AsNoTracking()
            .FirstOrDefaultAsync(a => a.EmployeeId == employeeId && a.WorkDate == workDate, cancellationToken);
        return JsonSerializer.Serialize(new
        {
            workDate = workDate.ToString("yyyy-MM-dd"),
            subType,
            minutes = request.Minutes!.Value,
            actualTime = (subType == "Late" ? log?.CheckInTime : log?.CheckOutTime)?.ToString("HH:mm"),
            actualMinutes = subType == "Late" ? log?.LateMinutes : log?.EarlyLeaveMins
        });
    }

    /// <summary>Ghi số phút người duyệt chốt vào đơn đi muộn/về sớm. Trả về ghi chú khi mức duyệt thay đổi.</summary>
    private static string? ApplyApprovedMinutes(ApprovalRequest request, int? minutes)
    {
        var payload = JsonNode.Parse(request.PayloadJson)!;
        if (minutes is null || minutes == LateEarlyPermits.Minutes(payload)) return null;
        if (minutes is < 1 or > LateEarlyPermits.MaxMinutes)
            throw new BusinessValidationException("approvedMinutes", $"Số phút được duyệt phải từ 1 đến {LateEarlyPermits.MaxMinutes}.");
        payload["approvedMinutes"] = minutes.Value;
        request.PayloadJson = payload.ToJsonString();
        return $"[Chốt số phút được duyệt: {minutes}]";
    }

    /// <summary>Tính lại số phút muộn/về sớm của ngày đã chấm công; giờ vào, giờ ra và số giờ làm giữ nguyên.</summary>
    private async Task<AttendanceLog?> RecalculateLateEarlyAsync(
        int employeeId, DateOnly workDate, CancellationToken cancellationToken, int excludeRequestId = 0)
    {
        var log = await _dbContext.AttendanceLogs.Include(a => a.WorkShift)
            .FirstOrDefaultAsync(a => a.EmployeeId == employeeId && a.WorkDate == workDate, cancellationToken);
        if (log?.CheckInTime is null || log.Status is not ("Present" or "Late" or "EarlyLeave")) return null;
        await SetLateEarlyAsync(log, cancellationToken, excludeRequestId);
        log.UpdatedAt = DateTime.UtcNow;
        return log;
    }

    private async Task SetLateEarlyAsync(AttendanceLog log, CancellationToken cancellationToken, int excludeRequestId = 0)
    {
        var (start, end) = await GetExpectedHoursAsync(log.EmployeeId, log.WorkShift, log.WorkDate, cancellationToken, excludeRequestId);
        log.LateMinutes = log.CheckInTime > start.AddMinutes(log.WorkShift.GraceMinutes)
            ? (int)Math.Ceiling((log.CheckInTime.Value - start).TotalMinutes) : 0;
        log.EarlyLeaveMins = log.CheckOutTime < end ? (int)Math.Ceiling((end - log.CheckOutTime.Value).TotalMinutes) : 0;
        log.Status = log.LateMinutes > 0 ? "Late" : log.EarlyLeaveMins > 0 ? "EarlyLeave" : "Present";
    }

    private static string DescribeApprovedAttendance(ApprovalRequest request)
    {
        if (request.RequestType == LateEarlyPermits.RequestType)
        {
            var permit = JsonNode.Parse(request.PayloadJson)!;
            var remaining = permit["remainingMinutes"]?.GetValue<int>();
            return $" Số phút được duyệt: {LateEarlyPermits.Minutes(permit)}" +
                   (remaining is null ? "." : remaining > 0 ? $", vượt mức {remaining} phút." : ", ngày công đã được cập nhật.");
        }
        if (!IsAttendanceFix(request)) return "";
        var payload = JsonNode.Parse(request.PayloadJson)!;
        var late = payload["approvedLateMinutes"]?.GetValue<int>() ?? 0;
        return $" Giờ được duyệt: {payload["approvedCheckIn"]} – {payload["approvedCheckOut"]}" +
               (late > 0 ? $", còn tính muộn {late} phút." : ", không tính đi muộn.");
    }

    private static decimal CalculateFixWorkHours(DateTime checkIn, DateTime checkOut, WorkShift shift)
    {
        var span = checkOut - checkIn;
        if (shift.BreakStartTime.HasValue && shift.BreakEndTime.HasValue)
        {
            var date = DateOnly.FromDateTime(checkIn);
            var breakStart = date.ToDateTime(shift.BreakStartTime.Value);
            var breakEnd = date.ToDateTime(shift.BreakEndTime.Value);
            var from = checkIn > breakStart ? checkIn : breakStart;
            var to = checkOut < breakEnd ? checkOut : breakEnd;
            if (to > from) span -= to - from;
        }
        else
        {
            span -= TimeSpan.FromHours(1);
        }
        return Math.Max(0m, Math.Round((decimal)span.TotalHours, 2));
    }

    /// <summary>Chỉ chạy khi đơn được duyệt xong bước cuối: lúc này bảng công mới được cập nhật theo giờ đã chốt.</summary>
    private async Task ApplyAttendanceFixAsync(
        ApprovalRequest request, Employee emp, int defaultShiftId, CancellationToken cancellationToken)
    {
        var payload = JsonNode.Parse(request.PayloadJson)!;
        var workDate = DateOnly.Parse((payload["workDate"] ?? throw new KeyNotFoundException("workDate")).ToString());
        var (approvedIn, approvedOut) = GetEffectiveAttendanceTimes(payload);
        var checkIn = workDate.ToDateTime(approvedIn);
        var checkOut = workDate.ToDateTime(approvedOut);

        var log = await _dbContext.AttendanceLogs.Include(a => a.WorkShift)
            .FirstOrDefaultAsync(a => a.EmployeeId == emp.Id && a.WorkDate == workDate, cancellationToken);
        var shift = log?.WorkShift ?? emp.DefaultShift
            ?? await _dbContext.WorkShifts.FirstAsync(w => w.Id == defaultShiftId, cancellationToken);
        var (expectedStart, expectedEnd) = await GetExpectedHoursAsync(emp.Id, shift, workDate, cancellationToken);

        var isWfh = log?.Status == "WFH";
        var lateMins = !isWfh && checkIn > expectedStart.AddMinutes(shift.GraceMinutes)
            ? (int)Math.Ceiling((checkIn - expectedStart).TotalMinutes) : 0;
        var earlyMins = !isWfh && checkOut < expectedEnd ? (int)Math.Ceiling((expectedEnd - checkOut).TotalMinutes) : 0;
        var workHours = CalculateFixWorkHours(checkIn, checkOut, shift);

        // Ngày chấm công nhiều lượt: giữ khoảng nghỉ giữa các lượt, chỉ cộng/trừ phần giờ thay đổi ở đầu và cuối ngày.
        if (log is { CheckInTime: not null, CheckOutTime: not null } &&
            await _dbContext.AttendancePunches.CountAsync(p => p.EmployeeId == emp.Id && p.WorkDate == workDate, cancellationToken) > 1)
        {
            workHours = Math.Max(0m,
                log.WorkHours + workHours - CalculateFixWorkHours(log.CheckInTime.Value, log.CheckOutTime.Value, shift));
        }

        payload["approvedCheckIn"] = approvedIn.ToString("HH:mm");
        payload["approvedCheckOut"] = approvedOut.ToString("HH:mm");
        payload["approvedLateMinutes"] = lateMins;
        if (log is not null)
        {
            payload["previousLog"] = JsonSerializer.SerializeToNode(new AttendanceSnapshot(
                log.CheckInTime, log.CheckOutTime, log.CheckInSource, log.CheckOutSource,
                log.LateMinutes, log.EarlyLeaveMins, log.WorkHours, log.Status, log.Notes));
        }
        request.PayloadJson = payload.ToJsonString();

        if (log is null)
        {
            log = new AttendanceLog
            {
                EmployeeId = emp.Id,
                WorkShiftId = shift.Id,
                WorkDate = workDate,
                CreatedAt = DateTime.UtcNow
            };
            _dbContext.AttendanceLogs.Add(log);
        }
        else
        {
            log.UpdatedAt = DateTime.UtcNow;
        }
        log.CheckInTime = checkIn;
        log.CheckOutTime = checkOut;
        log.CheckInSource = "ManualExplanation";
        log.CheckOutSource = "ManualExplanation";
        log.LateMinutes = lateMins;
        log.EarlyLeaveMins = earlyMins;
        log.WorkHours = workHours;
        log.Status = isWfh ? "WFH" : lateMins > 0 ? "Late" : earlyMins > 0 ? "EarlyLeave" : "Present";
        log.Notes = AttendanceFixNote(request);
    }

    private static string AttendanceFixNote(ApprovalRequest request) => $"Giải trình công theo đơn {request.RequestCode}";

    private sealed record AttendanceSnapshot(
        DateTime? CheckInTime, DateTime? CheckOutTime, string? CheckInSource, string? CheckOutSource,
        int LateMinutes, int EarlyLeaveMins, decimal WorkHours, string Status, string? Notes);

    /// <summary>Hủy đơn sửa công đã duyệt thì trả bảng công về như trước, trừ khi ngày đó đã được sửa bằng cách khác.</summary>
    private async Task RestoreAttendanceBeforeFixAsync(ApprovalRequest request, CancellationToken cancellationToken)
    {
        var payload = JsonNode.Parse(request.PayloadJson);
        // Đơn duyệt từ trước khi có tính năng này không lưu giờ cũ nên không thể trả lại.
        if (payload?["approvedLateMinutes"] is null || !DateOnly.TryParse(payload["workDate"]?.ToString(), out var workDate)) return;

        var note = AttendanceFixNote(request);
        var log = await _dbContext.AttendanceLogs.FirstOrDefaultAsync(
            a => a.EmployeeId == request.RequesterId && a.WorkDate == workDate && a.Notes == note, cancellationToken);
        if (log is null) return;

        var previous = payload["previousLog"]?.Deserialize<AttendanceSnapshot>();
        if (previous is null)
        {
            _dbContext.AttendanceLogs.Remove(log);
            return;
        }
        log.CheckInTime = previous.CheckInTime;
        log.CheckOutTime = previous.CheckOutTime;
        log.CheckInSource = previous.CheckInSource;
        log.CheckOutSource = previous.CheckOutSource;
        log.LateMinutes = previous.LateMinutes;
        log.EarlyLeaveMins = previous.EarlyLeaveMins;
        log.WorkHours = previous.WorkHours;
        log.Status = previous.Status;
        log.Notes = previous.Notes;
        log.UpdatedAt = DateTime.UtcNow;
    }

    private async Task ExecutePostApprovalHookAsync(ApprovalRequest request, CancellationToken cancellationToken)
    {
        using var doc = JsonDocument.Parse(request.PayloadJson);
        var root = doc.RootElement;

        var emp = await _dbContext.Employees
            .Include(e => e.DefaultShift)
            .FirstAsync(e => e.Id == request.RequesterId, cancellationToken);
        var defaultShiftId = emp.DefaultShiftId ?? 1;

        switch (request.RequestType)
        {
            case "Leave":
            case "LEAVE":
            {
                var leaveTypeId = root.GetProperty("leaveTypeId").GetInt32();
                var totalDays = root.GetProperty("totalDays").GetDecimal();
                var startDate = DateOnly.Parse(root.GetProperty("startDate").GetString()!);
                var endDate = DateOnly.Parse(root.GetProperty("endDate").GetString()!);

                var leaveType = await _dbContext.LeaveTypes.AsNoTracking().FirstOrDefaultAsync(lt => lt.Id == leaveTypeId, cancellationToken);
                if (leaveType is not null && leaveType.IsPaid && !string.Equals(leaveType.LeaveTypeCode, "UNPAID", StringComparison.OrdinalIgnoreCase))
                {
                    var balance = await _dbContext.LeaveBalances.FirstOrDefaultAsync(lb =>
                        lb.EmployeeId == emp.Id && lb.LeaveTypeId == leaveTypeId && lb.Year == startDate.Year, cancellationToken);
                    if (balance is not null)
                    {
                        balance.PendingDays = Math.Max(0m, balance.PendingDays - totalDays);
                        balance.UsedDays += totalDays;
                        balance.UpdatedAt = DateTime.UtcNow;
                        _dbContext.LeaveLedgers.Add(new LeaveLedger
                        {
                            EmployeeId = emp.Id,
                            LeaveTypeId = leaveTypeId,
                            Year = startDate.Year,
                            TransactionType = "Used",
                            DeltaDays = -totalDays,
                            BalanceAfter = balance.TotalDays + balance.CarriedOverDays - balance.UsedDays - balance.PendingDays,
                            ReferenceType = "ApprovalRequest",
                            ReferenceId = request.Id,
                            Note = $"Nghỉ phép được duyệt ({startDate:dd/MM/yyyy} - {endDate:dd/MM/yyyy})",
                            CreatedByUserId = _currentUser.UserId,
                            CreatedAt = DateTime.UtcNow
                        });
                    }
                }

                var leaveGroupSchedule = await _dbContext.AttendanceGroupMembers
                    .AsNoTracking()
                    .Where(m => m.EmployeeId == emp.Id)
                    .SelectMany(m => m.AttendanceGroup.Schedule)
                    .ToListAsync(cancellationToken);
                for (var dt = startDate; dt <= endDate; dt = dt.AddDays(1))
                {
                    if (leaveGroupSchedule.Count > 0)
                    {
                        var scheduleDay = leaveGroupSchedule.FirstOrDefault(s => s.DayOfWeek == (int)dt.DayOfWeek);
                        if (scheduleDay is null || !scheduleDay.IsWorkingDay) continue;
                    }
                    else if (dt.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday)
                    {
                        continue;
                    }

                    var log = await _dbContext.AttendanceLogs
                        .FirstOrDefaultAsync(a => a.EmployeeId == emp.Id && a.WorkDate == dt, cancellationToken);
                    if (log is null)
                    {
                        _dbContext.AttendanceLogs.Add(new AttendanceLog
                        {
                            EmployeeId = emp.Id,
                            WorkShiftId = defaultShiftId,
                            WorkDate = dt,
                            Status = "OnLeave",
                            Notes = $"Nghỉ phép theo đơn {request.RequestCode}",
                            CreatedAt = DateTime.UtcNow
                        });
                    }
                    else
                    {
                        log.Status = "OnLeave";
                        log.Notes = $"Nghỉ phép theo đơn {request.RequestCode}";
                        log.WorkHours = 0m;
                        log.OvertimeHours = 0m;
                        log.LateMinutes = 0;
                        log.EarlyLeaveMins = 0;
                        log.UpdatedAt = DateTime.UtcNow;
                    }
                }
                break;
            }

            case "OT":
            case "OVERTIME":
            {
                var workDate = DateOnly.Parse(root.GetProperty("workDate").GetString()!);
                var otHours = root.GetProperty("otHours").GetDecimal();
                var compType = root.TryGetProperty("compensationType", out var ctEl) ? ctEl.GetString() : "Paid";

                if (string.Equals(compType, "CompOff", StringComparison.OrdinalIgnoreCase))
                {
                    var compDays = Math.Round(otHours / 8m, 2, MidpointRounding.AwayFromZero);
                    var compTypeEntity = await _dbContext.LeaveTypes
                        .AsNoTracking()
                        .FirstOrDefaultAsync(lt => lt.LeaveTypeCode == "COMP_OFF", cancellationToken);
                    if (compTypeEntity is null)
                    {
                        compTypeEntity = new LeaveType
                        {
                            LeaveTypeCode = "COMP_OFF",
                            LeaveTypeName = "Nghỉ bù",
                            DefaultDaysPerYear = 0m,
                            IsPaid = true,
                            RequiresAttachment = false,
                            IsActive = true
                        };
                        _dbContext.LeaveTypes.Add(compTypeEntity);
                        await _dbContext.SaveChangesAsync(cancellationToken);
                    }

                    var bal = await _dbContext.LeaveBalances.FirstOrDefaultAsync(
                        lb => lb.EmployeeId == emp.Id && lb.LeaveTypeId == compTypeEntity.Id && lb.Year == workDate.Year,
                        cancellationToken);
                    decimal compBalAfter;
                    if (bal is null)
                    {
                        _dbContext.LeaveBalances.Add(new LeaveBalance
                        {
                            EmployeeId = emp.Id,
                            LeaveTypeId = compTypeEntity.Id,
                            Year = workDate.Year,
                            TotalDays = compDays,
                            UsedDays = 0m,
                            PendingDays = 0m,
                            UpdatedAt = DateTime.UtcNow
                        });
                        compBalAfter = compDays;
                    }
                    else
                    {
                        bal.TotalDays += compDays;
                        bal.UpdatedAt = DateTime.UtcNow;
                        compBalAfter = bal.TotalDays + bal.CarriedOverDays - bal.UsedDays - bal.PendingDays;
                    }
                    _dbContext.LeaveLedgers.Add(new LeaveLedger
                    {
                        EmployeeId = emp.Id,
                        LeaveTypeId = compTypeEntity.Id,
                        Year = workDate.Year,
                        TransactionType = "CompOffEarned",
                        DeltaDays = compDays,
                        BalanceAfter = compBalAfter,
                        ReferenceType = "ApprovalRequest",
                        ReferenceId = request.Id,
                        Note = $"Quy đổi làm thêm giờ {otHours:0.##}h ngày {workDate:dd/MM/yyyy} thành nghỉ bù",
                        CreatedByUserId = _currentUser.UserId,
                        CreatedAt = DateTime.UtcNow
                    });
                }
                else
                {
                    var log = await _dbContext.AttendanceLogs
                        .FirstOrDefaultAsync(a => a.EmployeeId == emp.Id && a.WorkDate == workDate, cancellationToken);
                    if (log is null)
                    {
                        _dbContext.AttendanceLogs.Add(new AttendanceLog
                        {
                            EmployeeId = emp.Id,
                            WorkShiftId = defaultShiftId,
                            WorkDate = workDate,
                            OvertimeHours = otHours,
                            Status = "Present",
                            Notes = $"Làm thêm giờ theo đơn {request.RequestCode}",
                            CreatedAt = DateTime.UtcNow
                        });
                    }
                    else
                    {
                        if (!await IsGroupOvertimeAutoAppliedAsync(emp.Id, cancellationToken))
                            log.OvertimeHours += otHours;
                        log.UpdatedAt = DateTime.UtcNow;
                    }
                }
                break;
            }

            case "AttendanceFix":
            case "ATTENDANCE_EXPLANATION":
            {
                await ApplyAttendanceFixAsync(request, emp, defaultShiftId, cancellationToken);
                break;
            }

            case LateEarlyPermits.RequestType:
            {
                // Lưu trạng thái đã duyệt trước để phép tính bên dưới thấy đơn này.
                await _dbContext.SaveChangesAsync(cancellationToken);
                var log = await RecalculateLateEarlyAsync(emp.Id, DateOnly.Parse(root.GetProperty("workDate").GetString()!), cancellationToken);
                if (log is null) break; // Chưa chấm công hoặc đang nghỉ: áp dụng khi chấm công.
                var payload = JsonNode.Parse(request.PayloadJson)!;
                payload["remainingMinutes"] = payload["subType"]?.ToString() == "EarlyLeave" ? log.EarlyLeaveMins : log.LateMinutes;
                request.PayloadJson = payload.ToJsonString();
                break;
            }

            case "ProfileUpdate":
            case "EMPLOYEE_PROFILE_UPDATE":
            {
                await ApplyProfileUpdateApprovedAsync(request, cancellationToken);
                break;
            }

            case "WFH":
            case "BusinessTrip":
            case "BUSINESS_TRIP":
            {
                var startDate = DateOnly.Parse(root.GetProperty("startDate").GetString()!);
                var endDate = DateOnly.Parse(root.GetProperty("endDate").GetString()!);
                var isWfh = string.Equals(request.RequestType, "WFH", StringComparison.OrdinalIgnoreCase);
                var status = isWfh ? "WFH" : "Present";
                var note = isWfh ? $"Làm từ xa theo đơn {request.RequestCode}" : $"Công tác theo đơn {request.RequestCode}";

                for (var dt = startDate; dt <= endDate; dt = dt.AddDays(1))
                {
                    if (dt.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday)
                        continue;

                    var log = await _dbContext.AttendanceLogs
                        .FirstOrDefaultAsync(a => a.EmployeeId == emp.Id && a.WorkDate == dt, cancellationToken);
                    if (log is null)
                    {
                        _dbContext.AttendanceLogs.Add(new AttendanceLog
                        {
                            EmployeeId = emp.Id,
                            WorkShiftId = defaultShiftId,
                            WorkDate = dt,
                            WorkHours = 8m,
                            Status = status,
                            Notes = note,
                            CreatedAt = DateTime.UtcNow
                        });
                    }
                    else
                    {
                        log.Status = status;
                        log.WorkHours = Math.Max(log.WorkHours, 8m);
                        log.Notes = note;
                        log.UpdatedAt = DateTime.UtcNow;
                    }
                }
                break;
            }

            case "Resignation":
            {
                if (_hrAutomation is not null)
                    await _hrAutomation.ApplyApprovedResignationAsync(request, _currentUser.UserId, cancellationToken);
                break;
            }
        }

        if (request.Category == "Finance")
        {
            var advanceId = LinkedAdvanceId(request);
            if (advanceId.HasValue && (await LoadSettlementsAsync(new[] { request.RequesterId }, cancellationToken))
                    .TryGetValue(advanceId.Value, out var other) && other.Id != request.Id && other.Status == "Approved")
                throw new AppException($"Khoản tạm ứng này đã được hoàn ứng bằng đơn {other.RequestCode}.");
            var cash = CashAmount(request);
            request.PaymentStatus = cash == 0 ? "None" : "Unpaid";
            if (cash == 0) return;
            var cbEmployeeIds = await _dbContext.Users
                .AsNoTracking()
                .Where(u => u.EmployeeId != null && u.IsActive).InRole("Accountant")
                .Select(u => u.EmployeeId!.Value)
                .ToListAsync(cancellationToken);
            if (cbEmployeeIds.Count == 0)
                cbEmployeeIds = await _dbContext.Users.AsNoTracking()
                    .Where(u => u.EmployeeId != null && u.IsActive).InRole("CB")
                    .Select(u => u.EmployeeId!.Value)
                    .ToListAsync(cancellationToken);

            foreach (var cbEmpId in cbEmployeeIds.Distinct())
            {
                await CreateNotificationForEmployeeAsync(
                    cbEmpId,
                    cash < 0 ? "Có tiền tạm ứng thừa cần thu lại" : "Có khoản chi đã được duyệt, chờ thanh toán",
                    cash < 0
                        ? $"Đơn hoàn ứng '{request.Title}' của {emp.FullName} đã được duyệt, cần thu lại {-cash:N0} VNĐ."
                        : $"Đơn '{request.Title}' ({cash:N0} VNĐ) đã được duyệt và đang chờ chi tiền.",
                    "Finance",
                    request.Id,
                    $"/approvals?requestId={request.Id}",
                    cancellationToken);
            }
        }
    }

    public async Task<PreviewApprovalFlowResponse> PreviewFlowAsync(PreviewApprovalFlowRequest request, CancellationToken cancellationToken = default)
    {
        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");

        var requester = await _dbContext.Employees
            .AsNoTracking()
            .FirstOrDefaultAsync(e => e.Id == empId, cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy hồ sơ nhân viên.");

        decimal? days = null;
        if (request.StartDate.HasValue && request.EndDate.HasValue && request.EndDate.Value >= request.StartDate.Value)
        {
            if (request.RequestType is "BusinessTrip" or "BUSINESS_TRIP")
                days = (decimal)(request.EndDate.Value.DayNumber - request.StartDate.Value.DayNumber + 1);
            else if (request.RequestType is "Leave" or "LEAVE" or "WFH")
            {
                var session = NormalizeSession(request.Session);
                if (session is "Morning" or "Afternoon" && request.StartDate.Value == request.EndDate.Value)
                    days = 0.5m;
                else
                {
                    decimal d = 0m;
                    for (var dt = request.StartDate.Value; dt <= request.EndDate.Value; dt = dt.AddDays(1))
                        if (dt.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday)) d += 1m;
                    days = d;
                }
            }
        }

        return await DescribeFlowAsync(requester, request.RequestType, request.TotalAmount, days, request.OtHours,
            request.OptionalSecondApproverId, null, cancellationToken);
    }

    public async Task<PreviewApprovalFlowResponse> SimulateFlowAsync(SimulateApprovalFlowRequest request, CancellationToken cancellationToken = default)
    {
        var requester = await _dbContext.Employees
            .AsNoTracking()
            .FirstOrDefaultAsync(e => e.Id == request.EmployeeId, cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy nhân viên để chạy thử.");
        return await DescribeFlowAsync(requester, request.RequestType, request.TotalAmount, request.Days, request.OtHours,
            null, request.Rules, cancellationToken);
    }

    private async Task<PreviewApprovalFlowResponse> DescribeFlowAsync(
        Employee requester,
        string requestType,
        decimal? totalAmount,
        decimal? days,
        decimal? otHours,
        int? optionalSecondApproverId,
        ApprovalWorkflowRulesSettings? draftRules,
        CancellationToken cancellationToken)
    {
        var category = ResolveCategory(requestType);
        var notes = new List<string>();
        var (plannedSteps, autoCcUserIds) = await BuildRoutingPlanAsync(
            requester,
            requestType,
            totalAmount,
            days,
            otHours,
            optionalSecondApproverId,
            cancellationToken,
            draftRules,
            notes);

        var approverIds = plannedSteps.Select(s => s.ApproverId).Distinct().ToList();
        var approvers = await _dbContext.Employees
            .AsNoTracking()
            .Where(e => approverIds.Contains(e.Id))
            .ToDictionaryAsync(e => e.Id, cancellationToken);

        var stepDtos = plannedSteps.Select(s =>
        {
            approvers.TryGetValue(s.ApproverId, out var emp);
            return new PreviewApprovalStepDto(s.StepOrder, s.ApproverId, emp?.FullName ?? $"NV #{s.ApproverId}", emp?.AvatarUrl, s.StepRole);
        }).ToList();

        var ccUsers = autoCcUserIds.Count > 0
            ? await _dbContext.Users
                .AsNoTracking()
                .Include(u => u.Role)
                .Include(u => u.Employee)
                .Where(u => autoCcUserIds.Contains(u.Id))
                .Select(u => new CcUserDto(u.Id, u.Employee != null ? u.Employee.FullName : u.Email, u.Role.RoleCode))
                .ToListAsync(cancellationToken)
            : new List<CcUserDto>();

        return new PreviewApprovalFlowResponse(category, stepDtos, ccUsers, notes);
    }

    public async Task<ApprovalRequestDto> MarkPaidAsync(int id, MarkPaidRequest request, CancellationToken cancellationToken = default)
    {
        if (!_currentUser.Has(Permissions.PayrollPay))
            throw new ForbiddenException("Chỉ Kế toán mới có thể xác nhận chi tiền.");

        var entity = await _dbContext.ApprovalRequests
            .Include(r => r.Requester)
            .Include(r => r.Steps)
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy đơn mã {id}.");

        if (entity.Status != "Approved" || entity.PaymentStatus != "Unpaid")
            throw new AppException("Chỉ có thể xác nhận chi tiền cho đơn đã duyệt và đang chờ chi.");
        if (entity.RevokeStatus == "PendingRevoke")
            throw new AppException("Người gửi đang xin hủy đơn này. Vui lòng chờ người duyệt xử lý yêu cầu hủy trước khi chi tiền.");

        var oldStatus = entity.PaymentStatus;
        entity.PaymentStatus = "Paid";
        entity.PaidBy = _currentUser.UserId;
        entity.PaidAt = DateTime.UtcNow;
        entity.PaymentProofUrl = request.PaymentProofUrl?.Trim();
        entity.UpdatedAt = DateTime.UtcNow;
        if (!string.IsNullOrWhiteSpace(request.Note))
            entity.Reason = string.IsNullOrWhiteSpace(entity.Reason) ? $"[UNC: {request.Note.Trim()}]" : $"{entity.Reason} [UNC: {request.Note.Trim()}]";

        _dbContext.AuditLogs.Add(new AuditLog
        {
            UserId = _currentUser.UserId,
            Action = "MarkPaid",
            EntityName = "ApprovalRequests",
            EntityId = entity.Id.ToString(),
            OldValues = JsonSerializer.Serialize(new { PaymentStatus = oldStatus }),
            NewValues = JsonSerializer.Serialize(new { entity.PaymentStatus, entity.PaidBy, entity.PaidAt, entity.PaymentProofUrl, request.Note }),
            CreatedAt = DateTime.UtcNow
        });

        await _dbContext.SaveChangesAsync(cancellationToken);

        var cash = CashAmount(entity);
        var due = DescribeAdvance(entity, new Dictionary<int, ApprovalRequest>());
        await CreateNotificationForEmployeeAsync(
            entity.RequesterId,
            cash < 0 ? "Đã nhận lại tiền tạm ứng thừa" : "Khoản chi đã được thanh toán",
            cash < 0
                ? $"Kế toán đã nhận lại {-cash:N0} VNĐ theo đơn '{entity.Title}'. Khoản tạm ứng đã tất toán."
                : $"Đơn '{entity.Title}' ({cash:N0} VNĐ) đã được kế toán/bộ phận Lương & Phúc lợi xác nhận chi tiền." +
                  (due is null ? "" : $" Vui lòng gửi đơn hoàn ứng{(due.DueDate is { } d ? $" trước ngày {d:dd/MM/yyyy}" : " sau khi chi tiêu")}."),
            "Finance",
            entity.Id,
            $"/approvals?requestId={entity.Id}",
            cancellationToken);

        return await GetByIdAsync(entity.Id, cancellationToken);
    }

    public async Task<FinanceSummaryResponse> GetFinanceSummaryAsync(int? month, int? year, CancellationToken cancellationToken = default)
    {
        var now = VietnamTimeHelper.Now();
        var m = month is >= 1 and <= 12 ? month.Value : now.Month;
        var y = year is >= 2000 and <= 2100 ? year.Value : now.Year;

        var startUtc = new DateTime(y, m, 1, 0, 0, 0, DateTimeKind.Utc);
        var endUtc = startUtc.AddMonths(1);

        var financeRequests = await _dbContext.ApprovalRequests
            .AsNoTracking()
            .Where(r => r.Category == "Finance" && r.Status == "Approved" && r.SubmittedAt >= startUtc && r.SubmittedAt < endUtc)
            .ToListAsync(cancellationToken);

        var byType = financeRequests
            .GroupBy(r => r.RequestType)
            .Select(g => new FinanceSummaryItemDto(
                g.Key,
                g.Sum(x => CashAmount(x)),
                g.Where(x => x.PaymentStatus == "Paid").Sum(x => CashAmount(x)),
                g.Where(x => x.PaymentStatus == "Unpaid").Sum(x => CashAmount(x)),
                g.Count()))
            .ToList();

        return new FinanceSummaryResponse(
            m,
            y,
            byType.Sum(x => x.ApprovedTotal),
            byType.Sum(x => x.PaidTotal),
            byType.Sum(x => x.UnpaidTotal),
            byType);
    }

    private static void ValidateFormSchema(ApprovalTemplateRuleItem? tplRule, Dictionary<string, string?>? extraFields)
    {
        if (tplRule?.FormFields is not { Count: > 0 }) return;
        var supplied = extraFields ?? new Dictionary<string, string?>();
        foreach (var field in tplRule.FormFields)
        {
            if (string.IsNullOrWhiteSpace(field.Key)) continue;
            var label = string.IsNullOrWhiteSpace(field.Label) ? field.Key : field.Label;
            supplied.TryGetValue(field.Key, out var raw);
            var value = raw?.Trim();
            if (field.Required && string.IsNullOrWhiteSpace(value))
                throw new AppException($"Vui lòng nhập '{label}'.");
            if (string.IsNullOrWhiteSpace(value)) continue;

            switch ((field.FieldType ?? string.Empty).Trim().ToLowerInvariant())
            {
                case "number":
                    if (!decimal.TryParse(value, out _))
                        throw new AppException($"'{label}' phải là số.");
                    break;
                case "date":
                    if (!DateOnly.TryParse(value, out _))
                        throw new AppException($"'{label}' phải là ngày hợp lệ (năm-tháng-ngày).");
                    break;
                case "select":
                    if (field.Options is { Count: > 0 } &&
                        !field.Options.Any(o => string.Equals(o, value, StringComparison.OrdinalIgnoreCase)))
                        throw new AppException($"'{label}' không nằm trong danh sách lựa chọn.");
                    break;
            }
        }
    }

    private async Task<(List<(int StepOrder, int ApproverId, string StepRole)> Steps, List<int> AutoCcUserIds)> BuildRoutingPlanAsync(
        Employee requester,
        string requestType,
        decimal? totalAmount,
        decimal? leaveOrTripDays,
        decimal? otHours,
        int? optionalSecondApproverId,
        CancellationToken cancellationToken,
        ApprovalWorkflowRulesSettings? draftRules = null,
        List<string>? notes = null)
    {
        var empId = requester.Id;
        var roleUsers = (await _dbContext.Users
            .AsNoTracking()
            .Where(u => u.EmployeeId != null && u.IsActive)
            .InRole("HR", "CB", UserAccessResolver.Director, UserAccessResolver.SuperAdmin)
            .OrderBy(u => u.Id)
            .Select(u => new
            {
                u.Id,
                EmployeeId = u.EmployeeId!.Value,
                u.Role.RoleCode,
                Extra = u.ExtraRoles.Where(x => x.Role.IsActive).Select(x => x.Role.RoleCode).ToList()
            })
            .ToListAsync(cancellationToken))
            // Có nhiều người cùng vai trò thì ưu tiên người không phải người gửi đơn
            .OrderBy(u => u.EmployeeId == empId)
            .ToList();

        var hrUser = roleUsers.FirstOrDefault(u => u.RoleCode == "HR") ?? roleUsers.FirstOrDefault(u => u.Extra.Contains("HR"));
        var cbUser = roleUsers.FirstOrDefault(u => u.RoleCode == "CB") ?? roleUsers.FirstOrDefault(u => u.Extra.Contains("CB"));
        // Cấp duyệt cao nhất là Giám đốc; công ty chưa gán Giám đốc thì dùng SuperAdmin như trước
        var directorUser = roleUsers.FirstOrDefault(u => u.RoleCode == UserAccessResolver.Director || u.Extra.Contains(UserAccessResolver.Director));
        var superAdminUser = directorUser ?? roleUsers.FirstOrDefault(u => u.RoleCode == UserAccessResolver.SuperAdmin);
        var execRole = directorUser is null ? UserAccessResolver.SuperAdmin : UserAccessResolver.Director;

        var hrEmpId = hrUser?.EmployeeId ?? 0;
        var cbEmpId = cbUser?.EmployeeId ?? 0;
        var saEmpId = superAdminUser?.EmployeeId ?? 0;

        var deptHeadEmpId = requester.Department?.ManagerId
            ?? await _dbContext.Departments.AsNoTracking()
                .Where(d => d.Id == requester.DepartmentId)
                .Select(d => d.ManagerId)
                .FirstOrDefaultAsync(cancellationToken)
            ?? 0;

        // Mỗi phần tử là một "bước duyệt"; bước có thể chứa nhiều người duyệt song song.
        var rawGroups = new List<List<(int ApproverId, string StepRole)>>();
        var autoCcUserIds = new List<int>();

        void AddRaw(int approverId, string stepRole) =>
            rawGroups.Add(new List<(int ApproverId, string StepRole)> { (approverId, stepRole) });

        void AddRoleStep(string roleSpec)
        {
            var group = new List<(int ApproverId, string StepRole)>();
            foreach (var roleName in (roleSpec ?? string.Empty)
                         .Split('|', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            {
                if (string.Equals(roleName, "DirectManager", StringComparison.OrdinalIgnoreCase))
                {
                    if (requester.ManagerId.HasValue && requester.ManagerId.Value != empId)
                        group.Add((requester.ManagerId.Value, "DirectManager"));
                    else if (deptHeadEmpId > 0 && deptHeadEmpId != empId)
                        group.Add((deptHeadEmpId, "DepartmentHead"));
                    else if (saEmpId > 0 && saEmpId != empId)
                        group.Add((saEmpId, execRole));
                    else if (hrEmpId > 0 && hrEmpId != empId)
                        group.Add((hrEmpId, "HR"));
                }
                else if (string.Equals(roleName, "DepartmentHead", StringComparison.OrdinalIgnoreCase))
                {
                    if (deptHeadEmpId > 0 && deptHeadEmpId != empId)
                        group.Add((deptHeadEmpId, "DepartmentHead"));
                    else if (requester.ManagerId.HasValue && requester.ManagerId.Value != empId)
                        group.Add((requester.ManagerId.Value, "DirectManager"));
                    else if (hrEmpId > 0 && hrEmpId != empId)
                        group.Add((hrEmpId, "HR"));
                    else if (saEmpId > 0 && saEmpId != empId)
                        group.Add((saEmpId, execRole));
                }
                else if (string.Equals(roleName, "HR", StringComparison.OrdinalIgnoreCase) && hrEmpId > 0)
                    group.Add((hrEmpId, "HR"));
                else if (string.Equals(roleName, "CB", StringComparison.OrdinalIgnoreCase) && cbEmpId > 0)
                    group.Add((cbEmpId, "CB"));
                else if (IsExecutiveRole(roleName) && saEmpId > 0)
                    group.Add((saEmpId, execRole));
            }
            if (group.Count > 0)
                rawGroups.Add(group);
            else
                notes?.Add($"Bỏ qua bước {StepRoleLabel(roleSpec)}: chưa có ai giữ vai trò này.");
        }

        var rules = draftRules ?? await GetWorkflowRulesAsync(cancellationToken);
        var amount = totalAmount ?? 0m;
        var normalizedType = requestType switch
        {
            "LEAVE" => "Leave",
            "OVERTIME" => "OT",
            "ATTENDANCE_EXPLANATION" => "AttendanceFix",
            "BUSINESS_TRIP" => "BusinessTrip",
            _ => requestType
        };

        var tplRule = rules.Templates.FirstOrDefault(t =>
            string.Equals(t.RequestType, normalizedType, StringComparison.OrdinalIgnoreCase)
            || string.Equals(t.RequestType, requestType, StringComparison.OrdinalIgnoreCase));

        // Apply configured Auto CC roles from template
        if (tplRule?.AutoCcRoles is { Count: > 0 })
        {
            foreach (var ccRole in tplRule.AutoCcRoles)
            {
                if (string.Equals(ccRole, "HR", StringComparison.OrdinalIgnoreCase) && hrUser is not null)
                    autoCcUserIds.Add(hrUser.Id);
                else if (string.Equals(ccRole, "CB", StringComparison.OrdinalIgnoreCase) && cbUser is not null)
                    autoCcUserIds.Add(cbUser.Id);
                else if (IsExecutiveRole(ccRole) && superAdminUser is not null)
                    autoCcUserIds.Add(superAdminUser.Id);
            }
        }

        var isFinanceType = normalizedType is "Payment" or "Reimbursement" or "CashAdvance" or "Purchase";
        if (normalizedType == "ProfileUpdate")
        {
            AddRoleStep("HR");
        }
        else if (isFinanceType)
        {
            var matchedTier = rules.FinanceTiers
                .OrderBy(t => t.MaxAmount ?? decimal.MaxValue)
                .FirstOrDefault(t => !t.MaxAmount.HasValue || amount <= t.MaxAmount.Value);

            if (matchedTier is { Roles.Count: > 0 })
            {
                notes?.Add(matchedTier.MaxAmount.HasValue
                    ? $"Số tiền {Vnd(amount)} thuộc mốc đến {Vnd(matchedTier.MaxAmount.Value)}."
                    : $"Số tiền {Vnd(amount)} thuộc mốc cao nhất.");
                foreach (var role in matchedTier.Roles)
                    AddRoleStep(role);
            }
            else if (tplRule?.Steps is { Count: > 0 })
            {
                foreach (var role in tplRule.Steps)
                    AddRoleStep(role);
            }
            else
            {
                AddRoleStep("DirectManager");
                if (cbEmpId > 0) AddRaw(cbEmpId, "CB");
                if (amount > _settings.Tier2AmountLimit && saEmpId > 0) AddRaw(saEmpId, execRole);
                else if (amount > _settings.Tier1AmountLimit && hrEmpId > 0) AddRaw(hrEmpId, "HR");
            }
        }
        else if (tplRule?.Steps is { Count: > 0 })
        {
            var configuredSteps = tplRule.Steps;
            if (normalizedType == "Leave" && (leaveOrTripDays ?? 1m) <= rules.LeaveManagerMaxDays && configuredSteps.Count > 1)
            {
                AddRoleStep(configuredSteps[0]);
                if (hrUser is not null) autoCcUserIds.Add(hrUser.Id);
                notes?.Add($"Nghỉ từ {rules.LeaveManagerMaxDays} ngày trở xuống nên chỉ cần bước đầu duyệt, Nhân sự nhận bản sao.");
            }
            else if (normalizedType == "OT" && (otHours ?? 0m) <= rules.OtManagerMaxHours && configuredSteps.Count > 1)
            {
                AddRoleStep(configuredSteps[0]);
                notes?.Add($"Làm thêm từ {rules.OtManagerMaxHours:0.##} giờ trở xuống nên chỉ cần bước đầu duyệt.");
            }
            else if (normalizedType == "BusinessTrip")
            {
                var needsExec = amount > rules.BusinessTripAmountThreshold || (leaveOrTripDays ?? 0m) > rules.BusinessTripDaysThreshold;
                foreach (var role in configuredSteps)
                {
                    if (IsExecutiveRole(role) && !needsExec && configuredSteps.Count > 1)
                    {
                        notes?.Add($"Không cần Giám đốc vì chuyến đi không quá {rules.BusinessTripDaysThreshold} ngày và không quá {Vnd(rules.BusinessTripAmountThreshold)}.");
                        continue;
                    }
                    AddRoleStep(role);
                }
            }
            else
            {
                foreach (var role in configuredSteps)
                    AddRoleStep(role);
            }

            if (normalizedType == "General" && optionalSecondApproverId.HasValue && optionalSecondApproverId.Value > 0 && optionalSecondApproverId.Value != empId)
                AddRaw(optionalSecondApproverId.Value, "OptionalApprover");
        }
        else
        {
            // Legacy fallback when template has no custom Steps configured
            AddRoleStep("DirectManager");
            switch (normalizedType)
            {
                case "Leave":
                    if ((leaveOrTripDays ?? 1m) <= rules.LeaveManagerMaxDays)
                    {
                        if (hrUser is not null) autoCcUserIds.Add(hrUser.Id);
                    }
                    else if (hrEmpId > 0) AddRaw(hrEmpId, "HR");
                    break;
                case "OT":
                    if ((otHours ?? 0m) > rules.OtManagerMaxHours && hrEmpId > 0)
                        AddRaw(hrEmpId, "HR");
                    break;
                case "LateEarly":
                case "AttendanceFix":
                    if (hrEmpId > 0) AddRaw(hrEmpId, "HR");
                    break;
                case "WFH":
                    if (hrUser is not null) autoCcUserIds.Add(hrUser.Id);
                    break;
                case "BusinessTrip":
                    if (hrEmpId > 0) AddRaw(hrEmpId, "HR");
                    if ((amount > rules.BusinessTripAmountThreshold || (leaveOrTripDays ?? 0m) > rules.BusinessTripDaysThreshold) && saEmpId > 0)
                        AddRaw(saEmpId, execRole);
                    break;
                case "Recruitment":
                case "Resignation":
                    if (hrEmpId > 0) AddRaw(hrEmpId, "HR");
                    if (saEmpId > 0) AddRaw(saEmpId, execRole);
                    break;
                case "General":
                    if (optionalSecondApproverId.HasValue && optionalSecondApproverId.Value > 0 && optionalSecondApproverId.Value != empId)
                        AddRaw(optionalSecondApproverId.Value, "OptionalApprover");
                    break;
            }
        }

        // Apply active ApprovalDelegations for today if enabled
        var delegatedByFromEmpId = new Dictionary<int, int>();
        if (rules.AllowDelegation)
        {
            var today = DateOnly.FromDateTime(VietnamTimeHelper.Now());
            var activeDelegations = await _dbContext.ApprovalDelegations
                .AsNoTracking()
                .Include(d => d.FromUser)
                .Include(d => d.ToUser)
                .Where(d => d.IsActive && d.StartDate <= today && today <= d.EndDate)
                .ToListAsync(cancellationToken);

            delegatedByFromEmpId = activeDelegations
                .Where(d => d.FromUser.EmployeeId.HasValue && d.ToUser.EmployeeId.HasValue)
                .GroupBy(d => d.FromUser.EmployeeId!.Value)
                .ToDictionary(g => g.Key, g => g.OrderByDescending(x => x.Id).First().ToUser.EmployeeId!.Value);
        }

        // Remove self-approvals, resolve delegation, giữ nhóm song song theo StepOrder
        var deduped = new List<(int StepOrder, int ApproverId, string StepRole)>();
        var groupOrder = 0;
        var previousSingleApproverId = -1;
        foreach (var group in rawGroups)
        {
            var resolvedGroup = new List<(int ApproverId, string StepRole)>();
            foreach (var item in group.Where(s => s.ApproverId > 0 && s.ApproverId != empId))
            {
                var resolvedId = item.ApproverId;
                var resolvedRole = item.StepRole;
                if (delegatedByFromEmpId.TryGetValue(resolvedId, out var delegateEmpId) && delegateEmpId != empId)
                {
                    resolvedId = delegateEmpId;
                    resolvedRole = $"{resolvedRole} (Ủy quyền)";
                }

                if (resolvedGroup.Any(x => x.ApproverId == resolvedId))
                    continue;
                resolvedGroup.Add((resolvedId, resolvedRole));
            }

            if (resolvedGroup.Count == 0)
            {
                notes?.Add($"Bỏ qua bước {StepRoleLabel(group[0].StepRole)} vì người duyệt chính là người gửi đơn.");
                continue;
            }

            if (group.Any(s => s.ApproverId == empId))
                notes?.Add($"Bỏ {StepRoleLabel(group.First(s => s.ApproverId == empId).StepRole)} khỏi bước duyệt song song vì chính là người gửi đơn.");

            if (rules.AutoMergeDuplicateApprover
                && resolvedGroup.Count == 1
                && resolvedGroup[0].ApproverId == previousSingleApproverId)
            {
                notes?.Add($"Gộp bước {StepRoleLabel(resolvedGroup[0].StepRole)} vào bước trước vì cùng một người duyệt.");
                continue;
            }

            groupOrder++;
            foreach (var item in resolvedGroup)
                deduped.Add((groupOrder, item.ApproverId, item.StepRole));
            previousSingleApproverId = resolvedGroup.Count == 1 ? resolvedGroup[0].ApproverId : -1;
        }

        if (deduped.Count == 0)
        {
            var fallbackId = saEmpId > 0 && saEmpId != empId ? saEmpId : (hrEmpId > 0 && hrEmpId != empId ? hrEmpId : empId);
            var fallbackRole = fallbackId == saEmpId ? execRole : (fallbackId == hrEmpId ? "HR" : "DirectManager");
            deduped.Add((1, fallbackId, fallbackRole));
            notes?.Add("Không tìm được người duyệt theo cấu hình nên đơn chuyển cho cấp quản trị.");
        }

        return (deduped, autoCcUserIds.Distinct().ToList());
    }

    private static string Vnd(decimal value) =>
        value.ToString("N0", System.Globalization.CultureInfo.GetCultureInfo("vi-VN")) + " ₫";

    private static string StepRoleLabel(string? roleSpec) => string.Join(" và ", (roleSpec ?? string.Empty)
        .Replace(" (Ủy quyền)", string.Empty)
        .Split('|', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
        .Select(r => r switch
        {
            "DirectManager" => "Quản lý trực tiếp",
            "DepartmentHead" => "Trưởng phòng",
            "HR" => "Nhân sự",
            "CB" => "Lương & Phúc lợi",
            "OptionalApprover" => "Người duyệt bổ sung",
            _ => IsExecutiveRole(r) ? "Giám đốc" : r
        }));

    private static bool IsExecutiveRole(string role) =>
        role.Equals(UserAccessResolver.SuperAdmin, StringComparison.OrdinalIgnoreCase)
        || role.Equals(UserAccessResolver.Director, StringComparison.OrdinalIgnoreCase);

    private async Task<ApprovalWorkflowRulesSettings> GetWorkflowRulesAsync(CancellationToken cancellationToken)
    {
        var rules = _settingService is not null
            ? await _settingService.GetAsync<ApprovalWorkflowRulesSettings>(SettingKeys.ApprovalWorkflowRules, cancellationToken)
            : new ApprovalWorkflowRulesSettings
        {
            LeaveManagerMaxDays = _settings.LeaveTwoTierDaysThreshold,
            BusinessTripAmountThreshold = _settings.BusinessTripAmountThreshold,
            BusinessTripDaysThreshold = _settings.BusinessTripDaysThreshold,
            FinanceTiers = new()
            {
                new() { MaxAmount = _settings.Tier1AmountLimit, Roles = new() { "DirectManager", "CB" } },
                new() { MaxAmount = _settings.Tier2AmountLimit, Roles = new() { "DirectManager", "CB", "HR" } },
                new() { MaxAmount = null, Roles = new() { "DirectManager", "CB", "SuperAdmin" } }
            }
        };
        if (!rules.Templates.Any(t => string.Equals(t.RequestType, "ProfileUpdate", StringComparison.OrdinalIgnoreCase)))
            rules.Templates.Add(new ApprovalTemplateRuleItem
            {
                RequestType = "ProfileUpdate",
                IsEnabled = true,
                Steps = new() { "HR" },
                AutoCcRoles = new()
            });
        return rules;
    }

    private static string ResolveCategory(string requestType) => requestType switch
    {
        "Payment" or "Reimbursement" or "CashAdvance" => "Finance",
        "Recruitment" or "Resignation" => "HR",
        "Purchase" or "General" => "Admin",
        "ProfileUpdate" or "EMPLOYEE_PROFILE_UPDATE" => "HR",
        _ => "Attendance"
    };

    private static readonly Dictionary<string, string> SelfServiceProfileFields = new(StringComparer.OrdinalIgnoreCase)
    {
        ["phoneNumber"] = "Số điện thoại",
        ["dateOfBirth"] = "Ngày sinh",
        ["gender"] = "Giới tính",
        ["identityCardNumber"] = "Số CCCD/CMND",
        ["identityNumber"] = "Số định danh",
        ["identityIssueDate"] = "Ngày cấp",
        ["identityIssuePlace"] = "Nơi cấp",
        ["emergencyContactJson"] = "Liên hệ khẩn cấp",
        ["dependentsJson"] = "Người phụ thuộc",
        ["taxCode"] = "Mã số thuế",
        ["socialInsuranceNo"] = "Số BHXH",
        ["address"] = "Địa chỉ",
        ["bankAccountNo"] = "Số tài khoản ngân hàng",
        ["bankName"] = "Ngân hàng"
    };

    private static List<(string Field, string Label, string? OldValue, string? NewValue)> BuildProfileUpdatePayload(
        Employee employee, Dictionary<string, string?>? extraFields)
    {
        if (extraFields is null || extraFields.Count == 0)
            throw new AppException("Không có thông tin nào cần cập nhật.");
        var existing = new Dictionary<string, string?>(StringComparer.OrdinalIgnoreCase)
        {
            ["phoneNumber"] = employee.PhoneNumber,
            ["dateOfBirth"] = employee.DateOfBirth?.ToString("yyyy-MM-dd"),
            ["gender"] = employee.Gender,
            ["identityCardNumber"] = employee.IdentityCardNumber,
            ["identityNumber"] = employee.IdentityNumber,
            ["identityIssueDate"] = employee.IdentityIssueDate?.ToString("yyyy-MM-dd"),
            ["identityIssuePlace"] = employee.IdentityIssuePlace,
            ["emergencyContactJson"] = employee.EmergencyContactJson,
            ["dependentsJson"] = employee.DependentsJson,
            ["taxCode"] = employee.TaxCode,
            ["socialInsuranceNo"] = employee.SocialInsuranceNo,
            ["address"] = employee.Address,
            ["bankAccountNo"] = employee.BankAccountNo,
            ["bankName"] = employee.BankName
        };
        var changes = new List<(string, string, string?, string?)>();
        foreach (var (key, value) in extraFields)
        {
            if (!SelfServiceProfileFields.TryGetValue(key, out var label)) continue;
            var oldValue = existing[key];
            var newValue = string.IsNullOrWhiteSpace(value) ? null : value.Trim();
            if (string.Equals(oldValue ?? "", newValue ?? "", StringComparison.Ordinal)) continue;
            if (key.Equals("dateOfBirth", StringComparison.OrdinalIgnoreCase) ||
                key.Equals("identityIssueDate", StringComparison.OrdinalIgnoreCase))
            {
                if (newValue is not null && !DateOnly.TryParse(newValue, out _))
                    throw new AppException($"{label} phải có định dạng năm-tháng-ngày.");
            }
            if (key.Equals("gender", StringComparison.OrdinalIgnoreCase) && newValue is not null &&
                newValue is not ("Male" or "Female" or "Other"))
                throw new AppException("Giới tính phải là Nam, Nữ hoặc Khác.");
            if (newValue is { Length: > 1000 })
                throw new AppException($"{label} quá dài (tối đa 1000 ký tự).");
            changes.Add((key, label, oldValue, newValue));
        }
        if (changes.Count == 0)
            throw new AppException("Không có thay đổi nào so với hồ sơ hiện tại.");
        return changes;
    }

    private async Task ApplyProfileUpdateApprovedAsync(ApprovalRequest request, CancellationToken cancellationToken)
    {
        var employee = await _dbContext.Employees.FirstOrDefaultAsync(e => e.Id == request.RequesterId, cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy hồ sơ nhân viên.");
        using var doc = JsonDocument.Parse(request.PayloadJson);
        if (!doc.RootElement.TryGetProperty("changes", out var changes)) return;
        var applied = new List<object>();
        foreach (var change in changes.EnumerateArray())
        {
            var field = change.GetProperty("field").GetString() ?? "";
            var newValue = change.TryGetProperty("newValue", out var nv) && nv.ValueKind == JsonValueKind.String ? nv.GetString() : null;
            var oldValue = change.TryGetProperty("oldValue", out var ov) && ov.ValueKind == JsonValueKind.String ? ov.GetString() : null;
            switch (field.ToLowerInvariant())
            {
                case "phonenumber": employee.PhoneNumber = newValue; break;
                case "dateofbirth": employee.DateOfBirth = string.IsNullOrWhiteSpace(newValue) ? null : DateOnly.Parse(newValue); break;
                case "gender": employee.Gender = newValue; break;
                case "identitycardnumber": employee.IdentityCardNumber = newValue; break;
                case "identitynumber": employee.IdentityNumber = newValue; break;
                case "identityissuedate": employee.IdentityIssueDate = string.IsNullOrWhiteSpace(newValue) ? null : DateOnly.Parse(newValue); break;
                case "identityissueplace": employee.IdentityIssuePlace = newValue; break;
                case "emergencycontactjson": employee.EmergencyContactJson = newValue; break;
                case "dependentsjson": employee.DependentsJson = newValue; break;
                case "taxcode": employee.TaxCode = newValue; break;
                case "socialinsuranceno": employee.SocialInsuranceNo = newValue; break;
                case "address": employee.Address = newValue; break;
                case "bankaccountno": employee.BankAccountNo = newValue; break;
                case "bankname": employee.BankName = newValue; break;
                default: continue;
            }
            applied.Add(new { field, oldValue, newValue });
        }
        if (applied.Count == 0) return;
        employee.UpdatedAt = DateTime.UtcNow;
        _dbContext.EmployeeHistories.Add(new EmployeeHistory
        {
            EmployeeId = employee.Id,
            EventType = "ProfileUpdated",
            EffectiveDate = DateOnly.FromDateTime(VietnamTimeHelper.Now()),
            OldValueJson = JsonSerializer.Serialize(applied),
            NewValueJson = JsonSerializer.Serialize(new { requestCode = request.RequestCode }),
            Note = $"Cập nhật hồ sơ cá nhân theo đơn {request.RequestCode}",
            CreatedBy = _currentUser.UserId,
            CreatedAt = DateTime.UtcNow
        });
    }

    private static List<ExpenseLineItemDto> NormalizeExpenseItems(IReadOnlyList<ExpenseLineItemDto>? items)
    {
        if (items is null || items.Count == 0) return new List<ExpenseLineItemDto>();
        return items
            .Where(i => !string.IsNullOrWhiteSpace(i.Description))
            .Select(i => new ExpenseLineItemDto(
                i.Description.Trim(),
                i.Quantity > 0 ? i.Quantity : 1,
                i.UnitPrice >= 0 ? i.UnitPrice : 0,
                Math.Round((i.Quantity > 0 ? i.Quantity : 1) * (i.UnitPrice >= 0 ? i.UnitPrice : 0), 2)))
            .ToList();
    }

    public async Task<ApprovalRequestDto> TransferStepAsync(int id, TransferApprovalStepRequest transferRequest, CancellationToken cancellationToken = default)
    {
        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");
        var request = await LoadRequestForStepActionAsync(id, cancellationToken);
        var currentStep = FindActionableStep(request, empId)
            ?? throw new ForbiddenException("Bạn không phải người duyệt ở bước hiện tại.");

        var target = await RequireActiveApproverEmployeeAsync(transferRequest.TargetEmployeeId, cancellationToken);
        if (target.Id == request.RequesterId)
            throw new AppException("Không thể chuyển cho chính người tạo đơn.");
        if (request.Steps.Any(s =>
                s.Id != currentStep.Id &&
                s.StepOrder == currentStep.StepOrder &&
                s.ApproverId == target.Id &&
                s.Status is "Pending" or "Waiting"))
            throw new AppException("Người này đã có trong bước duyệt hiện tại.");

        var oldApproverId = currentStep.ApproverId;
        currentStep.ApproverId = target.Id;
        currentStep.StepRole = "Forwarded";
        request.UpdatedAt = DateTime.UtcNow;
        await _dbContext.SaveChangesAsync(cancellationToken);

        await CreateNotificationForEmployeeAsync(
            target.Id,
            "Bạn được chuyển tiếp một bước phê duyệt",
            $"Đơn '{request.Title}' vừa được chuyển cho bạn phê duyệt." +
            (string.IsNullOrWhiteSpace(transferRequest.Comment) ? "" : $" Ghi chú: {transferRequest.Comment.Trim()}"),
            "Approval",
            request.Id,
            "/approvals",
            cancellationToken);

        return await GetByIdAsync(request.Id, cancellationToken);
    }

    public async Task<ApprovalRequestDto> ReturnStepAsync(int id, ReturnApprovalStepRequest returnRequest, CancellationToken cancellationToken = default)
    {
        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");
        var request = await LoadRequestForStepActionAsync(id, cancellationToken);
        var currentStep = FindActionableStep(request, empId)
            ?? throw new ForbiddenException("Bạn không phải người duyệt ở bước hiện tại.");

        var currentOrder = currentStep.StepOrder;
        var targetOrder = returnRequest.TargetStepOrder
            ?? request.Steps
                .Where(s => s.StepOrder < currentOrder)
                .Select(s => (int?)s.StepOrder)
                .Max();
        if (!targetOrder.HasValue)
            throw new AppException("Không có bước duyệt trước đó để trả lại.");
        if (targetOrder.Value >= currentOrder)
            throw new AppException("Chỉ có thể trả lại đến bước duyệt trước bước hiện tại.");
        if (!request.Steps.Any(s => s.StepOrder == targetOrder.Value))
            throw new AppException("Bước duyệt cần trả lại không tồn tại.");

        var now = DateTime.UtcNow;
        foreach (var step in request.Steps.Where(s => s.StepOrder >= targetOrder.Value && s.StepOrder <= currentOrder))
        {
            step.Comment = null;
            step.ActionAt = null;
            step.Status = step.StepOrder == targetOrder.Value ? "Pending" : "Waiting";
        }
        request.CurrentStep = targetOrder.Value;
        request.UpdatedAt = now;
        await _dbContext.SaveChangesAsync(cancellationToken);

        foreach (var approverId in request.Steps
                     .Where(s => s.StepOrder == targetOrder.Value)
                     .Select(s => s.ApproverId)
                     .Distinct())
        {
            await CreateNotificationForEmployeeAsync(
                approverId,
                "Đơn phê duyệt được trả lại bước trước",
                $"Đơn '{request.Title}' đã được trả lại cho bạn xử lý." +
                (string.IsNullOrWhiteSpace(returnRequest.Comment) ? "" : $" Lý do: {returnRequest.Comment.Trim()}"),
                "Approval",
                request.Id,
                "/approvals",
                cancellationToken);
        }

        return await GetByIdAsync(request.Id, cancellationToken);
    }

    public async Task<ApprovalRequestDto> AddApproverAsync(int id, AddApprovalApproverRequest addRequest, CancellationToken cancellationToken = default)
    {
        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");
        var request = await LoadRequestForStepActionAsync(id, cancellationToken);
        var currentStep = FindActionableStep(request, empId)
            ?? throw new ForbiddenException("Bạn không phải người duyệt ở bước hiện tại.");

        var target = await RequireActiveApproverEmployeeAsync(addRequest.TargetEmployeeId, cancellationToken);
        if (target.Id == request.RequesterId)
            throw new AppException("Không thể thêm chính người tạo đơn làm người duyệt.");

        var maxOrder = request.Steps.Max(s => s.StepOrder);
        var afterOrder = addRequest.AfterStepOrder ?? currentStep.StepOrder;
        if (afterOrder < currentStep.StepOrder)
            throw new AppException("Chỉ có thể thêm người duyệt sau bước hiện tại.");
        if (afterOrder > maxOrder || !request.Steps.Any(s => s.StepOrder == afterOrder))
            throw new AppException("Bước duyệt để chèn sau không tồn tại.");
        if (request.Steps.Any(s =>
                s.StepOrder == afterOrder + 1 &&
                s.ApproverId == target.Id &&
                s.Status is "Pending" or "Waiting"))
            throw new AppException("Người này đã có trong bước kế tiếp.");

        foreach (var step in request.Steps
                     .Where(s => s.StepOrder > afterOrder)
                     .OrderByDescending(s => s.StepOrder))
            step.StepOrder++;

        request.Steps.Add(new ApprovalStep
        {
            StepOrder = afterOrder + 1,
            ApproverId = target.Id,
            StepRole = string.IsNullOrWhiteSpace(addRequest.StepRole) ? "AdditionalApprover" : addRequest.StepRole.Trim(),
            Status = "Waiting",
            Comment = string.IsNullOrWhiteSpace(addRequest.Comment) ? null : addRequest.Comment.Trim(),
            CreatedAt = DateTime.UtcNow
        });
        request.UpdatedAt = DateTime.UtcNow;
        await _dbContext.SaveChangesAsync(cancellationToken);

        await CreateNotificationForEmployeeAsync(
            target.Id,
            "Bạn được thêm vào quy trình phê duyệt",
            $"Bạn vừa được thêm làm người duyệt cho đơn '{request.Title}'.",
            "Approval",
            request.Id,
            "/approvals",
            cancellationToken);

        return await GetByIdAsync(request.Id, cancellationToken);
    }

    public async Task<ApprovalRequestDto> RemoveApproverAsync(int id, RemoveApprovalApproverRequest removeRequest, CancellationToken cancellationToken = default)
    {
        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");
        var request = await LoadRequestForStepActionAsync(id, cancellationToken);
        if (FindActionableStep(request, empId) is null)
            throw new ForbiddenException("Bạn không phải người duyệt ở bước hiện tại.");

        var target = request.Steps.FirstOrDefault(s => s.Id == removeRequest.StepId)
            ?? throw new NotFoundException("Không tìm thấy bước duyệt cần xóa.");
        if (target.Status is not ("Pending" or "Waiting"))
            throw new AppException("Chỉ có thể xóa bước duyệt chưa được xử lý.");

        var remainingActive = request.Steps.Count(s =>
            s.Id != target.Id && s.Status is "Pending" or "Waiting");
        if (remainingActive == 0)
            throw new AppException("Không thể xóa người duyệt cuối cùng của đơn đang chờ.");

        var wasPending = target.Status == "Pending";
        var targetOrder = target.StepOrder;
        _dbContext.ApprovalSteps.Remove(target);
        request.Steps.Remove(target);
        request.UpdatedAt = DateTime.UtcNow;

        var promotedApprovers = new List<int>();
        if (wasPending && !request.Steps.Any(s => s.Status == "Pending"))
        {
            var nextOrder = request.Steps
                .Where(s => s.StepOrder > targetOrder && s.Status == "Waiting")
                .Select(s => (int?)s.StepOrder)
                .Min();
            if (nextOrder.HasValue)
            {
                foreach (var step in request.Steps.Where(s => s.StepOrder == nextOrder.Value && s.Status == "Waiting"))
                {
                    step.Status = "Pending";
                    promotedApprovers.Add(step.ApproverId);
                }
                request.CurrentStep = nextOrder.Value;
            }
        }

        await _dbContext.SaveChangesAsync(cancellationToken);

        foreach (var approverId in promotedApprovers.Distinct())
        {
            await CreateNotificationForEmployeeAsync(
                approverId,
                "Đơn phê duyệt đang chờ bạn xử lý",
                $"Đơn '{request.Title}' đã chuyển sang bước phê duyệt của bạn.",
                "Approval",
                request.Id,
                "/approvals",
                cancellationToken);
        }

        return await GetByIdAsync(request.Id, cancellationToken);
    }

    public async Task<HandoverApprovalResponse> HandoverAsync(HandoverApprovalRequest handoverRequest, CancellationToken cancellationToken = default)
    {
        if (!_currentUser.Permissions.Contains(Permissions.EmployeesManage, StringComparer.OrdinalIgnoreCase)
            && !_currentUser.Permissions.Contains(Permissions.SystemRolesManage, StringComparer.OrdinalIgnoreCase)
            && !string.Equals(_currentUser.Role, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
            throw new ForbiddenException("Chỉ Nhân sự/Quản trị hệ thống mới có quyền bàn giao đơn phê duyệt.");
        if (handoverRequest.FromEmployeeId == handoverRequest.ToEmployeeId)
            throw new AppException("Người nhận bàn giao phải khác người bàn giao.");

        await RequireActiveApproverEmployeeAsync(handoverRequest.ToEmployeeId, cancellationToken);
        var steps = await _dbContext.ApprovalSteps
            .Include(s => s.ApprovalRequest).ThenInclude(r => r.Requester)
            .Where(s => s.ApproverId == handoverRequest.FromEmployeeId
                        && (s.Status == "Pending" || s.Status == "Waiting")
                        && s.ApprovalRequest.Status == "Pending")
            .ToListAsync(cancellationToken);

        var affectedRequestIds = new HashSet<int>();
        var transferred = 0;
        foreach (var step in steps)
        {
            var alreadyAssigned = await _dbContext.ApprovalSteps.AnyAsync(s =>
                s.ApprovalRequestId == step.ApprovalRequestId &&
                s.StepOrder == step.StepOrder &&
                s.Id != step.Id &&
                s.ApproverId == handoverRequest.ToEmployeeId, cancellationToken);
            if (alreadyAssigned)
            {
                step.Status = "Skipped";
                continue;
            }

            step.ApproverId = handoverRequest.ToEmployeeId;
            step.StepRole = string.IsNullOrWhiteSpace(step.StepRole) ? "Handover" : $"{step.StepRole} (Handover)";
            transferred++;
            affectedRequestIds.Add(step.ApprovalRequestId);
        }
        await _dbContext.SaveChangesAsync(cancellationToken);

        foreach (var requestId in affectedRequestIds)
        {
            var step = steps.First(s => s.ApprovalRequestId == requestId);
            await CreateNotificationForEmployeeAsync(
                handoverRequest.ToEmployeeId,
                "Bạn nhận bàn giao đơn phê duyệt",
                $"Bạn được bàn giao xử lý đơn '{step.ApprovalRequest.Title}'.",
                "Approval",
                requestId,
                "/approvals",
                cancellationToken);
        }

        return new HandoverApprovalResponse(transferred, affectedRequestIds.Count);
    }

    public async Task<IReadOnlyList<ApproverCandidateDto>> GetApproverCandidatesAsync(CancellationToken cancellationToken = default)
    {
        return await _dbContext.Users
            .AsNoTracking()
            .Include(u => u.Employee).ThenInclude(e => e!.Department)
            .Where(u => u.IsActive && u.EmployeeId != null && u.Employee!.Status != "Resigned")
            .OrderBy(u => u.Employee!.FullName)
            .Select(u => new ApproverCandidateDto(
                u.EmployeeId!.Value,
                u.Id,
                u.Employee!.FullName,
                u.Employee!.Department != null ? u.Employee!.Department.DepartmentName : null))
            .ToListAsync(cancellationToken);
    }

    private async Task<ApprovalRequest> LoadRequestForStepActionAsync(int id, CancellationToken cancellationToken)
    {
        var request = await _dbContext.ApprovalRequests
            .Include(r => r.Requester)
            .Include(r => r.Steps)
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy đơn mã {id}.");
        if (request.Status != "Pending")
            throw new AppException("Chỉ thao tác được trên đơn đang chờ duyệt.");
        return request;
    }

    private ApprovalStep? FindActionableStep(ApprovalRequest request, int empId)
    {
        var pending = request.Steps.Where(s => s.Status == "Pending").ToList();
        if (pending.Count == 0) return null;
        var currentOrder = pending.Min(s => s.StepOrder);
        var own = pending.FirstOrDefault(s => s.StepOrder == currentOrder && s.ApproverId == empId);
        if (own is not null) return own;
        return string.Equals(_currentUser.Role, "SuperAdmin", StringComparison.OrdinalIgnoreCase)
            ? pending.First(s => s.StepOrder == currentOrder)
            : null;
    }

    private async Task<Employee> RequireActiveApproverEmployeeAsync(int employeeId, CancellationToken cancellationToken)
    {
        var employee = await _dbContext.Employees
            .AsNoTracking()
            .FirstOrDefaultAsync(e => e.Id == employeeId && e.Status != "Resigned", cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy nhân viên được chọn.");
        var hasActiveUser = await _dbContext.Users
            .AsNoTracking()
            .AnyAsync(u => u.EmployeeId == employeeId && u.IsActive, cancellationToken);
        if (!hasActiveUser)
            throw new AppException("Nhân viên được chọn chưa có tài khoản đang hoạt động để phê duyệt.");
        return employee;
    }

    private async Task ExecuteAutoTriggersAsync(ApprovalRequest request, string eventName, CancellationToken cancellationToken)
    {
        var rules = await GetWorkflowRulesAsync(cancellationToken);
        var triggers = (rules.AutoTriggers ?? new List<ApprovalAutoTriggerRule>())
            .Where(t => string.Equals(t.Event, eventName, StringComparison.OrdinalIgnoreCase)
                        && string.Equals(t.Action, "NotifyRoles", StringComparison.OrdinalIgnoreCase)
                        && t.Roles.Count > 0)
            .ToList();
        if (triggers.Count == 0) return;

        var title = eventName switch
        {
            "Approved" => $"Đơn '{request.Title}' đã được duyệt hoàn tất",
            "Rejected" => $"Đơn '{request.Title}' đã bị từ chối",
            "Withdrawn" => $"Đơn '{request.Title}' đã được thu hồi",
            _ => $"Cập nhật đơn '{request.Title}'"
        };

        foreach (var trigger in triggers)
        {
            var roleCodes = trigger.Roles.Where(r => !string.IsNullOrWhiteSpace(r)).Distinct().ToArray();
            var targetUserIds = await _dbContext.Users
                .AsNoTracking()
                .Where(u => u.IsActive).InRole(roleCodes)
                .Select(u => u.Id)
                .ToListAsync(cancellationToken);

            foreach (var targetUserId in targetUserIds)
            {
                var message = string.IsNullOrWhiteSpace(trigger.Message)
                    ? title
                    : trigger.Message!.Replace("{title}", request.Title);
                await CreateNotificationForUserIdAsync(
                    targetUserId,
                    "Tự động thông báo phê duyệt",
                    message,
                    "ApprovalAutoTrigger",
                    request.Id,
                    "/approvals",
                    cancellationToken);
            }
        }
    }

    private async Task CreateNotificationForEmployeeAsync(
        int employeeId,
        string title,
        string message,
        string type,
        int? referenceId,
        string actionUrl,
        CancellationToken cancellationToken)
    {
        var userId = await _dbContext.Users
            .AsNoTracking()
            .Where(u => u.EmployeeId == employeeId)
            .Select(u => u.Id)
            .FirstOrDefaultAsync(cancellationToken);

        if (userId <= 0) return;

        await CreateNotificationForUserIdAsync(userId, title, message, type, referenceId, actionUrl, cancellationToken);
    }

    private async Task CreateNotificationForUserIdAsync(
        int userId,
        string title,
        string message,
        string type,
        int? referenceId,
        string actionUrl,
        CancellationToken cancellationToken)
    {
        var notification = new Notification
        {
            UserId = userId,
            Title = title,
            Message = message,
            Type = type,
            ReferenceId = referenceId,
            ActionUrl = actionUrl,
            IsRead = false,
            CreatedAt = DateTime.UtcNow
        };
        _dbContext.Notifications.Add(notification);

        await _dbContext.SaveChangesAsync(cancellationToken);

        if (_outbox is not null)
        {
            await _outbox.EnqueueNotificationAsync(userId, new NotificationDto(
                notification.Id, notification.Title, notification.Message, notification.Type,
                notification.ReferenceId, notification.ActionUrl, notification.IsRead, notification.CreatedAt), cancellationToken);
            await _dbContext.SaveChangesAsync(cancellationToken);
        }
        else if (_hubContext is not null)
        {
            await _hubContext.Clients.Group($"user_{userId}").SendAsync("ReceiveNotification", new NotificationDto(
                notification.Id, notification.Title, notification.Message, notification.Type,
                notification.ReferenceId, notification.ActionUrl, notification.IsRead, notification.CreatedAt), cancellationToken);
        }
    }

    private static string NormalizeSession(string? session) => session switch
    {
        "Morning" => "Morning",
        "Afternoon" => "Afternoon",
        _ => "FullDay"
    };

    /// <summary>
    /// Nhóm chấm công tắt "OT phải duyệt" thì OT đã được tính tự động lúc check-out;
    /// khi duyệt/hủy đơn OT không cộng/trừ thêm lần nữa.
    /// </summary>
    private async Task<bool> IsGroupOvertimeAutoAppliedAsync(int employeeId, CancellationToken cancellationToken)
    {
        return await _dbContext.AttendanceGroupMembers
            .AsNoTracking()
            .AnyAsync(m => m.EmployeeId == employeeId && !m.AttendanceGroup.RequireOvertimeApproval, cancellationToken);
    }

    private static decimal CalculateWorkingLeaveDays(DateOnly startDate, DateOnly endDate, string session)
    {
        if (session is "Morning" or "Afternoon" && startDate == endDate)
        {
            if (startDate.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday)
                throw new AppException("Ngày nghỉ chọn rơi vào cuối tuần (Thứ 7/Chủ nhật).");
            return 0.5m;
        }

        decimal total = 0m;
        for (var dt = startDate; dt <= endDate; dt = dt.AddDays(1))
        {
            if (dt.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday)
                continue;
            total += 1.0m;
        }

        if (total <= 0m)
            throw new AppException("Khoảng thời gian chọn chỉ gồm Thứ 7/Chủ nhật, không có ngày làm việc.");

        return total;
    }

    private static List<int> ParseCcUserIds(string? ccUserIdsJson)
    {
        if (string.IsNullOrWhiteSpace(ccUserIdsJson)) return new List<int>();
        try
        {
            return JsonSerializer.Deserialize<List<int>>(ccUserIdsJson) ?? new List<int>();
        }
        catch
        {
            return new List<int>();
        }
    }

    private async Task<Dictionary<int, CcUserDto>> LoadCcUserLookupAsync(IEnumerable<ApprovalRequest> requests, CancellationToken cancellationToken)
    {
        var allIds = requests
            .SelectMany(r => ParseCcUserIds(r.CcUserIdsJson))
            .Distinct()
            .ToList();

        if (allIds.Count == 0)
            return new Dictionary<int, CcUserDto>();

        return await _dbContext.Users
            .AsNoTracking()
            .Include(u => u.Role)
            .Include(u => u.Employee)
            .Where(u => allIds.Contains(u.Id))
            .ToDictionaryAsync(
                u => u.Id,
                u => new CcUserDto(u.Id, u.Employee != null ? u.Employee.FullName : u.Email, u.Role.RoleCode),
                cancellationToken);
    }

    public async Task<IReadOnlyList<ApprovalDelegationDto>> GetMyDelegationsAsync(CancellationToken cancellationToken = default)
    {
        var userId = _currentUser.UserId ?? throw new ForbiddenException("Chưa xác thực người dùng.");
        var isPrivileged = _currentUser.IsHr();

        var query = _dbContext.ApprovalDelegations
            .AsNoTracking()
            .Include(d => d.FromUser).ThenInclude(u => u.Employee)
            .Include(d => d.ToUser).ThenInclude(u => u.Employee)
            .AsQueryable();

        if (!isPrivileged)
            query = query.Where(d => d.FromUserId == userId || d.ToUserId == userId);

        var list = await query.OrderByDescending(d => d.Id).ToListAsync(cancellationToken);
        return list.Select(d => new ApprovalDelegationDto(
            d.Id,
            d.FromUserId,
            d.FromUser.Employee?.FullName ?? d.FromUser.Email,
            d.ToUserId,
            d.ToUser.Employee?.FullName ?? d.ToUser.Email,
            d.StartDate,
            d.EndDate,
            d.IsActive)).ToList();
    }

    public async Task<ApprovalDelegationDto> CreateDelegationAsync(UpsertDelegationRequest request, CancellationToken cancellationToken = default)
    {
        var userId = _currentUser.UserId ?? throw new ForbiddenException("Chưa xác thực người dùng.");
        if (request.ToUserId == userId)
            throw new AppException("Không thể tự ủy quyền cho chính mình.");
        if (request.EndDate < request.StartDate)
            throw new AppException("Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.");
        if (request.EndDate < DateOnly.FromDateTime(VietnamTimeHelper.Now()))
            throw new AppException("Khoảng thời gian ủy quyền đã qua.");
        if (_settingService is not null
            && !(await _settingService.GetAsync<ApprovalWorkflowRulesSettings>(SettingKeys.ApprovalWorkflowRules, cancellationToken)).AllowDelegation)
            throw new AppException("Công ty đang tắt ủy quyền duyệt. Hãy liên hệ quản trị hệ thống để bật.");
        if (await _dbContext.ApprovalDelegations.AnyAsync(
                d => d.FromUserId == userId && d.IsActive && d.StartDate <= request.EndDate && request.StartDate <= d.EndDate, cancellationToken))
            throw new AppException("Bạn đã có ủy quyền trong khoảng thời gian này. Hãy hủy ủy quyền cũ trước.");

        var toUserExists = await _dbContext.Users.AnyAsync(u => u.Id == request.ToUserId && u.IsActive, cancellationToken);
        if (!toUserExists)
            throw new NotFoundException("Không tìm thấy người nhận ủy quyền hợp lệ.");

        var entity = new ApprovalDelegation
        {
            FromUserId = userId,
            ToUserId = request.ToUserId,
            StartDate = request.StartDate,
            EndDate = request.EndDate,
            IsActive = request.IsActive,
            CreatedAt = DateTime.UtcNow
        };
        _dbContext.ApprovalDelegations.Add(entity);
        await _dbContext.SaveChangesAsync(cancellationToken);

        var created = await _dbContext.ApprovalDelegations
            .AsNoTracking()
            .Include(d => d.FromUser).ThenInclude(u => u.Employee)
            .Include(d => d.ToUser).ThenInclude(u => u.Employee)
            .FirstAsync(d => d.Id == entity.Id, cancellationToken);

        return new ApprovalDelegationDto(
            created.Id,
            created.FromUserId,
            created.FromUser.Employee?.FullName ?? created.FromUser.Email,
            created.ToUserId,
            created.ToUser.Employee?.FullName ?? created.ToUser.Email,
            created.StartDate,
            created.EndDate,
            created.IsActive);
    }

    public async Task DeleteDelegationAsync(int id, CancellationToken cancellationToken = default)
    {
        var userId = _currentUser.UserId ?? throw new ForbiddenException("Chưa xác thực người dùng.");
        var entity = await _dbContext.ApprovalDelegations.FirstOrDefaultAsync(d => d.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy cấu hình ủy quyền mã {id}.");

        if (entity.FromUserId != userId && !_currentUser.IsHr())
            throw new ForbiddenException("Bạn không có quyền xóa ủy quyền này.");

        _dbContext.ApprovalDelegations.Remove(entity);
        await _dbContext.SaveChangesAsync(cancellationToken);
    }

    private static List<AttachmentItemDto> ParseAttachments(string? attachmentsJson)
    {
        if (string.IsNullOrWhiteSpace(attachmentsJson)) return new List<AttachmentItemDto>();
        try
        {
            return JsonSerializer.Deserialize<List<AttachmentItemDto>>(attachmentsJson) ?? new List<AttachmentItemDto>();
        }
        catch
        {
            return new List<AttachmentItemDto>();
        }
    }

    private static ApprovalRequestDto MapDto(ApprovalRequest r, IReadOnlyDictionary<int, CcUserDto>? ccLookup = null)
    {
        var ccUsers = ParseCcUserIds(r.CcUserIdsJson)
            .Select(id => ccLookup is not null && ccLookup.TryGetValue(id, out var dto)
                ? dto
                : new CcUserDto(id, $"User #{id}", string.Empty))
            .ToList();

        return new(
            r.Id,
            r.RequestCode,
            r.RequesterId,
            r.Requester.EmployeeCode,
            r.Requester.FullName,
            r.Requester.Department.DepartmentName,
            r.RequestType,
            r.Category,
            r.Title,
            r.Reason,
            r.PayloadJson,
            r.TotalAmount,
            r.AttachmentsJson,
            ParseAttachments(r.AttachmentsJson),
            r.CcUserIdsJson,
            ccUsers,
            r.CurrentStep,
            r.Status,
            r.PaymentStatus,
            r.PaidBy,
            r.PaidAt,
            r.PaymentProofUrl,
            r.SubmittedAt,
            r.CompletedAt,
            r.Steps.OrderBy(s => s.StepOrder).Select(s => new ApprovalStepDto(
                s.Id,
                s.StepOrder,
                s.ApproverId,
                s.Approver.EmployeeCode,
                s.Approver.FullName,
                s.StepRole,
                s.Status,
                s.Comment,
                s.ActionAt,
                s.Approver.AvatarUrl
            )).ToList(),
            r.RevokeStatus,
            r.RevokeReason,
            r.RevokeRequestedAt,
            r.RevokeProcessorNote,
            r.Requester.AvatarUrl
        );
    }

    public async Task<BatchApprovalActionResponse> BatchActionAsync(
        BatchApprovalActionRequest request,
        CancellationToken cancellationToken = default)
    {
        if (request.RequestIds is null || request.RequestIds.Count == 0)
            throw new AppException("Vui lòng chọn ít nhất 1 đơn để xử lý hàng loạt.");

        var isApprove = string.Equals(request.Action, "Approve", StringComparison.OrdinalIgnoreCase);
        var isReject = string.Equals(request.Action, "Reject", StringComparison.OrdinalIgnoreCase);
        if (!isApprove && !isReject)
            throw new AppException("Hành động không hợp lệ. Chỉ được duyệt hoặc từ chối.");

        var distinctIds = request.RequestIds.Distinct().ToList();
        var codesMap = await _dbContext.ApprovalRequests
            .AsNoTracking()
            .Where(r => distinctIds.Contains(r.Id))
            .ToDictionaryAsync(r => r.Id, r => r.RequestCode, cancellationToken);

        var results = new List<BatchApprovalItemResult>();
        int successCount = 0;

        foreach (var id in distinctIds)
        {
            var code = codesMap.TryGetValue(id, out var c) ? c : $"#{id}";
            try
            {
                if (isApprove)
                    await ApproveAsync(id, request.Comment, cancellationToken);
                else
                    await RejectAsync(id, request.Comment, cancellationToken);

                successCount++;
                results.Add(new BatchApprovalItemResult(id, code, true, isApprove ? "Đã duyệt" : "Đã từ chối"));
            }
            catch (Exception ex)
            {
                results.Add(new BatchApprovalItemResult(id, code, false, ex.Message));
            }
        }

        return new BatchApprovalActionResponse(
            distinctIds.Count,
            successCount,
            distinctIds.Count - successCount,
            results);
    }
}
