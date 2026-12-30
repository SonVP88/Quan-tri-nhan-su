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
    Task<ApprovalRequestDto> ApproveAsync(int id, string? comment, CancellationToken cancellationToken = default, ApprovedAttendanceTimes? approvedAttendance = null, ApprovalDecisionInput? decision = null);
    Task<ApprovalRequestDto> RejectAsync(int id, string? comment, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> WithdrawAsync(int id, string? reason, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> CancelAsync(int id, string? reason, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> RequestRevokeAsync(int id, string reason, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> ProcessRevokeAsync(int id, bool approved, string? note, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> TransferStepAsync(int id, TransferApprovalStepRequest request, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> ReturnStepAsync(int id, ReturnApprovalStepRequest request, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> AddApproverAsync(int id, AddApprovalApproverRequest request, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> RemoveApproverAsync(int id, RemoveApprovalApproverRequest request, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<ApprovalEventDto>> GetEventsAsync(int id, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<ApprovalEventDto>> AddCommentAsync(int id, ApprovalCommentRequest comment, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> AddCcAsync(int id, AddApprovalCcRequest ccRequest, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<ApprovalTemplateDto>> GetTemplatesAsync(CancellationToken cancellationToken = default);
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
    private readonly IWebHostEnvironment? _env;

    public ApprovalService(
        QTNSHRMDbContext dbContext,
        ICurrentUserProvider currentUser,
        ILeaveService leaveService,
        IHubContext<NotificationHub>? hubContext = null,
        IOptions<ApprovalSettings>? approvalSettings = null,
        ISystemSettingService? settingService = null,
        IMessageLocalizer? localizer = null,
        IOutboxService? outbox = null,
        IHrAutomationService? hrAutomation = null,
        IWebHostEnvironment? env = null)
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
        _env = env;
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
        var rules = await GetWorkflowRulesAsync(cancellationToken);
        var modified = allRequests.Where(IsLiveModification).Select(r => r.ModifyOfRequestId!.Value).ToHashSet();
        ApprovalRequestDto ToDto(ApprovalRequest r) => HideFields(MapDto(r, ccUserLookup) with
        {
            Advance = DescribeAdvance(r, settlements),
            Actions = r.RequesterId == empId ? DescribeActions(r, rules, modified.Contains(r.Id)) : null
        }, rules);
        // Chuyển duyệt hay trả lại xong thì bước không còn đứng tên mình, nhưng vẫn là đơn mình đã xử lý
        var handledIds = (await _dbContext.ApprovalEvents.AsNoTracking()
            .Where(e => e.EmployeeId == empId && HandledKinds.Contains(e.Kind))
            .Select(e => e.ApprovalRequestId).Distinct().ToListAsync(cancellationToken)).ToHashSet();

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
            .Where(r => r.RequesterId != empId && (handledIds.Contains(r.Id) ||
                        r.Steps.Any(s => s.ApproverId == empId && (s.Status == "Approved" || s.Status == "Rejected"))))
            .Select(ToDto)
            .ToList();

        var activeApprovers = await LoadActiveEmployeeIdsAsync(cancellationToken);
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
                            CanDecideRevoke(r, activeApprovers))
                .Select(ToDto)
                .ToList(),
            OpenAdvances: allRequests
                .Where(r => (isFinancePayer || r.RequesterId == empId) &&
                            DescribeAdvance(r, settlements) is { State: not "Settled" })
                .Select(ToDto)
                .OrderBy(r => r.Advance?.DueDate ?? DateOnly.MaxValue)
                .ToList(),
            CcToMe: allRequests
                .Where(r => r.RequesterId != empId && ParseCcUserIds(r.CcUserIdsJson).Contains(_currentUser.UserId ?? 0))
                .Select(ToDto)
                .ToList()
        );
    }

    private static readonly string[] HandledKinds = { "Approved", "Rejected", "Transfer", "Return", "AddApprover" };

    private async Task<HashSet<int>> LoadActiveEmployeeIdsAsync(CancellationToken ct) =>
        (await _dbContext.Users.AsNoTracking().Where(u => u.IsActive && u.EmployeeId != null).Select(u => u.EmployeeId!.Value).ToListAsync(ct)).ToHashSet();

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

            isParticipant = isParticipant || (empId.HasValue &&
                await _dbContext.ApprovalEvents.AnyAsync(e => e.ApprovalRequestId == id && e.EmployeeId == empId && HandledKinds.Contains(e.Kind), cancellationToken));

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
        var rules = await GetWorkflowRulesAsync(cancellationToken);
        var dto = MapDto(req, ccUserLookup);
        if (req.RequesterId == _currentUser.EmployeeId)
            dto = dto with { Actions = DescribeActions(req, rules, await HasModificationAsync(req.Id, cancellationToken)) };
        if (req.RequestType == "CashAdvance")
            dto = dto with { Advance = DescribeAdvance(req, await LoadSettlementsAsync(new[] { req.RequesterId }, cancellationToken)) };
        return HideFields(dto, rules);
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

        // Trả lại, chuyển hay thêm người duyệt thì tính chờ lại từ lúc đó
        var pendingIds = requests.Select(r => r.Id).ToList();
        var lastMoves = (await _dbContext.ApprovalEvents.AsNoTracking()
                .Where(e => pendingIds.Contains(e.ApprovalRequestId) && e.Kind != "Comment" && e.Kind != "Cc")
                .Select(e => new { e.ApprovalRequestId, e.CreatedAt }).ToListAsync(cancellationToken))
            .GroupBy(e => e.ApprovalRequestId).ToDictionary(g => g.Key, g => g.Max(e => e.CreatedAt));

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
            if (lastMoves.TryGetValue(request.Id, out var moved) && moved > waitingSince) waitingSince = moved;
            var waitedDays = CountWorkingDays(waitingSince, nowUtc);

            var group = pending.Where(s => s.StepOrder == order).OrderBy(s => activeEmployeeIds.Contains(s.ApproverId)).ToList();
            // Bước chỉ cần một người duyệt: còn ai làm việc thì chưa cần chuyển, và chỉ chuyển một người
            var anyOne = group.Count > 1 && group[0].Mode == ApprovalFlow.Any;
            if (anyOne && waitedDays < limit && group.Any(s => activeEmployeeIds.Contains(s.ApproverId))) continue;
            foreach (var step in anyOne ? group.Take(1) : group)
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
                LogEvent(request, "Escalate", $"Chuyển từ {oldName} sang {newName} vì {reason}.", bySystem: true);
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
        var resubmit = request.ResubmitRequestId is { } resubmitId
            ? await _dbContext.ApprovalRequests.Include(r => r.Steps).FirstOrDefaultAsync(r => r.Id == resubmitId, cancellationToken) ?? throw new NotFoundException("Không tìm thấy đơn cần gửi lại.")
            : null;
        if (resubmit is not null)
        {
            if (resubmit.RequesterId != empId) throw new ForbiddenException("Bạn chỉ gửi lại được đơn của chính mình.");
            if (resubmit.Status != "Returned") throw new AppException("Đơn này không ở trạng thái chờ bạn sửa lại.");
            if (NormalizeType(resubmit.RequestType) != NormalizeType(request.RequestType)) throw new AppException("Không thể đổi sang loại đơn khác khi sửa.");
        }
        else if (!await MaySubmitAsync(tplRule, requester, cancellationToken))
            throw new ForbiddenException("Bạn không thuộc nhóm được gửi mẫu đơn này.");
        var modifyOfId = resubmit?.ModifyOfRequestId ?? request.ModifyOfRequestId;
        var original = modifyOfId is null ? null
            : resubmit is not null ? await _dbContext.ApprovalRequests.FirstOrDefaultAsync(r => r.Id == modifyOfId, cancellationToken)
            : await LoadModifiableAsync(modifyOfId.Value, request, workflowRules, cancellationToken);
        var originalPayload = original is null ? null : JsonNode.Parse(original.PayloadJson);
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
                    if (request.StartDate.Value < todayVn.AddDays(-leaveCfg.AllowRetroactiveDays) && originalPayload?["startDate"]?.ToString() != request.StartDate.Value.ToString("yyyy-MM-dd"))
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
                await EnsureNoOverlappingLeaveAsync(empId, request.StartDate.Value, request.EndDate.Value, session, cancellationToken, original?.Id);
                if (original is not null && originalPayload?["leaveTypeId"]?.GetValue<int>() != (leaveType?.Id ?? 0))
                    throw new BusinessValidationException("leaveTypeCode", "Sửa đơn đã duyệt không được đổi loại nghỉ. Hãy hủy đơn cũ và gửi đơn mới.");
                // Đơn gốc sẽ được hoàn lại khi duyệt đơn sửa, nên chỉ cần đủ phép cho phần tăng thêm
                var reused = original is not null && originalPayload?["totalDays"] is { } usedDays && originalPayload["startDate"]!.ToString().StartsWith($"{request.StartDate.Value.Year}-")
                    ? usedDays.GetValue<decimal>() : 0m;
                var heldDays = Math.Max(0m, calculatedDays - reused);

                if (leaveType is not null && (leaveCfg is null || leaveCfg.DeductsLeaveBalance))
                {
                    if (heldDays > 0)
                    {
                        var validation = await _leaveService.ValidateBalanceAsync(
                            empId, leaveType.Id, heldDays, request.StartDate.Value.Year,
                            request.StartDate, request.EndDate, cancellationToken);
                        if (!validation.IsValid)
                            throw new BusinessValidationException("totalDays", validation.Message);
                    }

                    if (leaveType.IsPaid && !string.Equals(leaveType.LeaveTypeCode, "UNPAID", StringComparison.OrdinalIgnoreCase))
                    {
                        var balance = await _dbContext.LeaveBalances.FirstOrDefaultAsync(lb =>
                            lb.EmployeeId == empId && lb.LeaveTypeId == leaveType.Id && lb.Year == request.StartDate.Value.Year, cancellationToken);
                        if (balance is not null)
                        {
                            balance.PendingDays += heldDays;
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
                if (reused > 0)
                {
                    var leavePayload = JsonNode.Parse(payloadJson)!;
                    leavePayload["heldDays"] = heldDays;
                    payloadJson = leavePayload.ToJsonString();
                }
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

            case FaceCheckType:
                payloadJson = await BuildFaceCheckPayloadAsync(requester, request, cancellationToken);
                break;

            case "WFH":
            {
                var start = request.StartDate ?? request.WorkDate ?? throw new AppException("Vui lòng chọn ngày làm việc từ xa.");
                var end = request.EndDate ?? start;
                if (end < start) throw new BusinessValidationException("endDate", "Ngày kết thúc không được nhỏ hơn ngày bắt đầu.");
                await EnsureRangeNotInLockedPayrollAsync(start, end, cancellationToken);
                await EnsureNoOverlappingLeaveAsync(empId, start, end, "FullDay", cancellationToken, original?.Id);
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

        var plan = await BuildRoutingPlanAsync(requester, new RoutingInput(request.RequestType, totalAmount, leaveOrTripDays, request.OtHours,
            leaveTypeCodeToSave, request.ExtraFields, request.ChosenApprovers ?? new(), request.OptionalSecondApproverId), cancellationToken);
        var unchosen = plan.Choices.FirstOrDefault(c => !plan.Steps.Any(s => s.StepRole.StartsWith("RequesterChoice"))
            || request.ChosenApprovers?.GetValueOrDefault(c.NodeId) is not { Count: > 0 });
        if (unchosen is not null) throw new BusinessValidationException("chosenApprovers", $"Vui lòng chọn người duyệt cho bước {unchosen.StepNumber}.");
        foreach (var chosenId in plan.Choices.SelectMany(c => request.ChosenApprovers![c.NodeId]).Distinct())
        {
            if (chosenId == empId) throw new BusinessValidationException("chosenApprovers", "Bạn không thể tự duyệt đơn của mình. Vui lòng chọn người khác.");
            await RequireActiveApproverEmployeeAsync(chosenId, cancellationToken);
        }
        if (plan.Steps.Count == 0) throw new AppException("Chưa có ai duyệt được đơn này. Vui lòng báo quản trị hệ thống kiểm tra cấu hình luồng duyệt.");

        var ccUserIds = (request.CcUserIds ?? Array.Empty<int>())
            .Concat(plan.CcUserIds)
            .Concat(resubmit is null ? new() : ParseCcUserIds(resubmit.CcUserIdsJson))
            .Where(id => id > 0 && id != _currentUser.UserId)
            .Distinct()
            .ToList();

        var attachmentsJson = request.Attachments is { Count: > 0 }
            ? JsonSerializer.Serialize(request.Attachments)
            : null;

        var now = DateTime.UtcNow;
        var entity = resubmit ?? new ApprovalRequest
        {
            RequestCode = $"REQ-{request.RequestType.ToUpperInvariant()}-{VietnamTimeHelper.Now():yyMMdd}-{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}",
            RequesterId = empId,
            RequestType = request.RequestType,
            ModifyOfRequestId = original?.Id,
            CreatedAt = now
        };
        entity.Category = category;
        entity.Title = request.Title.Trim();
        entity.Reason = request.Reason?.Trim();
        entity.PayloadJson = payloadJson;
        entity.TotalAmount = totalAmount;
        entity.AttachmentsJson = attachmentsJson;
        entity.CcUserIdsJson = ccUserIds.Count > 0 ? JsonSerializer.Serialize(ccUserIds) : null;
        entity.LeaveTypeCode = leaveTypeCodeToSave;
        entity.LeaveSession = leaveSessionToSave;
        entity.LeaveStartTime = leaveStartTimeToSave;
        entity.LeaveEndTime = leaveEndTimeToSave;
        entity.LeaveDurationHours = leaveDurationHoursToSave;
        entity.LeaveDurationDays = leaveDurationDaysToSave;
        entity.CurrentStep = 1;
        entity.Status = "Pending";
        entity.PaymentStatus = category == "Finance" ? "Unpaid" : "None";
        entity.SubmittedAt = now;

        if (resubmit is not null)
        {
            // Nội dung đã đổi nên duyệt lại từ đầu; ai đã duyệt trước đó vẫn còn trong lịch sử của đơn
            _dbContext.ApprovalSteps.RemoveRange(resubmit.Steps);
            resubmit.Steps.Clear();
            resubmit.UpdatedAt = now;
        }
        foreach (var step in plan.Steps)
        {
            entity.Steps.Add(new ApprovalStep
            {
                StepOrder = step.StepOrder,
                ApproverId = step.ApproverId,
                StepRole = step.StepRole,
                Mode = step.Mode,
                OptionsJson = step.Options.ToJson(),
                Status = step.StepOrder == 1 ? "Pending" : "Waiting",
                CreatedAt = now
            });
        }
        LogEvent(entity, resubmit is null ? "Submit" : "Resubmit", original is null || resubmit is not null ? null : $"Sửa đơn {original.RequestCode} đã duyệt.");
        if (original is not null && resubmit is null) LogEvent(original, "Modify", $"Gửi đơn {entity.RequestCode} để sửa đơn này.");

        if (resubmit is null) _dbContext.ApprovalRequests.Add(entity);
        await _dbContext.SaveChangesAsync(cancellationToken);

        var firstApprovers = plan.Steps.Where(s => s.StepOrder == 1).Select(s => s.ApproverId).Distinct().ToList();
        foreach (var approverId in firstApprovers)
            await NotifyAsync(approverId, entity, resubmit is null ? "Yêu cầu phê duyệt mới" : "Đơn đã sửa và gửi lại",
                $"{requester.FullName} đã gửi đơn: {entity.Title}", cancellationToken);
        var approverUserIds = await _dbContext.Users.AsNoTracking().Where(u => u.EmployeeId != null && firstApprovers.Contains(u.EmployeeId.Value)).Select(u => u.Id).ToListAsync(cancellationToken);
        await NotifyCcAsync(entity, "Bạn nhận bản sao một đơn", $"{requester.FullName} đã gửi đơn: {entity.Title}", cancellationToken, ccUserIds.Except(approverUserIds));

        if (tx is not null) await tx.CommitAsync(cancellationToken);
        return await GetByIdAsync(entity.Id, cancellationToken);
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
        if (request.RequestType == FaceCheckType)
            throw new AppException("Lần chấm công này đã được xác minh. Nếu giờ công chưa đúng, vui lòng gửi đơn giải trình chấm công.");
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
        var template = TemplateOf(await GetWorkflowRulesAsync(cancellationToken), request.RequestType);
        if (template is { AllowRevoke: false }) throw new AppException("Mẫu đơn này không cho xin hủy sau khi đã duyệt.");
        if (template is not null && !WithinDays(request, template.RevokeWithinDays))
            throw new AppException($"Chỉ được xin hủy trong {template.RevokeWithinDays} ngày kể từ khi đơn được duyệt.");
        if (await HasModificationAsync(request.Id, cancellationToken))
            throw new AppException("Đơn này đang có đơn sửa chờ duyệt. Hãy thu hồi đơn sửa trước.");

        try
        {
            await EnsureRequestDatesNotInLockedPayrollAsync(request, cancellationToken);
        }
        catch (AppException ex) when (ex.Message.Contains("Bảng công", StringComparison.OrdinalIgnoreCase))
        {
            throw new AppException("Bảng công tháng này đã chốt, không thể hủy đơn.", 400);
        }

        foreach (var step in request.Steps) step.RevokeAgreedAt = null;
        LogEvent(request, "RevokeRequest", reason);
        request.RevokeStatus = "PendingRevoke";
        request.RevokeReason = reason.Trim();
        request.RevokeRequestedAt = DateTime.UtcNow;
        request.UpdatedAt = DateTime.UtcNow;
        await _dbContext.SaveChangesAsync(cancellationToken);

        var approverEmpIds = RevokeDeciders(request, await LoadActiveEmployeeIdsAsync(cancellationToken));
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

        if (request.RequesterId == empId)
            throw new ForbiddenException("Bạn không thể tự duyệt yêu cầu hủy đơn của mình.");
        if (request.RevokeStatus != "PendingRevoke")
            throw new AppException(_localizer?.Get("Approval.NotPendingRevoke") ?? "Đơn này không ở trạng thái chờ duyệt hủy.");
        var activeApprovers = await LoadActiveEmployeeIdsAsync(cancellationToken);
        if (!CanDecideRevoke(request, activeApprovers))
            throw new ForbiddenException(_localizer?.Get("Approval.ForbiddenRevoke") ?? "Bạn không có quyền xử lý yêu cầu hủy đơn này.");

        var now = DateTime.UtcNow;
        LogEvent(request, approved ? "RevokeAgree" : "RevokeRefuse", note);
        if (approved)
        {
            foreach (var step in request.Steps.Where(s => s.ApproverId == empId)) step.RevokeAgreedAt = now;
            // Mọi người đã duyệt đơn đều phải đồng ý thì đơn mới được hủy
            if (RevokeDeciders(request, activeApprovers).Count > 0)
            {
                request.UpdatedAt = now;
                await _dbContext.SaveChangesAsync(cancellationToken);
                if (tx is not null) await tx.CommitAsync(cancellationToken);
                return await GetByIdAsync(request.Id, cancellationToken);
            }
        }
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

    /// <summary>Những người đã duyệt đơn, còn tài khoản, mà chưa đồng ý hủy.</summary>
    private static List<int> RevokeDeciders(ApprovalRequest request, IReadOnlySet<int> activeEmployees) => request.Steps
        .Where(s => s.Status == "Approved" && s.RevokeAgreedAt is null && s.ApproverId != request.RequesterId && activeEmployees.Contains(s.ApproverId))
        .Select(s => s.ApproverId).Distinct().ToList();

    /// <summary>Quyền duyệt đơn chung không đủ để hủy. Nhân sự chỉ quyết khi không còn người duyệt nào làm việc.</summary>
    private bool CanDecideRevoke(ApprovalRequest request, IReadOnlySet<int> activeEmployees)
    {
        var deciders = RevokeDeciders(request, activeEmployees);
        return _currentUser.EmployeeId is { } empId && deciders.Contains(empId)
            || (deciders.Count == 0 && _currentUser.IsHr());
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

    private async Task EnsureNoOverlappingLeaveAsync(int employeeId, DateOnly newStart, DateOnly newEnd, string newSession, CancellationToken cancellationToken, int? exceptRequestId = null)
    {
        var existingLeaves = await _dbContext.ApprovalRequests
            .AsNoTracking()
            .Where(r => r.RequesterId == employeeId && r.Id != exceptRequestId &&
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
                        balance.PendingDays = Math.Max(0m, balance.PendingDays - (root.TryGetProperty("heldDays", out var held) ? held.GetDecimal() : totalDays));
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

            case FaceCheckType:
                await ApplyFaceCheckAsync(request, emp, defaultShiftId, cancellationToken);
                break;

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

        return await DescribeFlowAsync(requester, new RoutingInput(request.RequestType, request.TotalAmount, days, request.OtHours,
            request.LeaveTypeCode, request.ExtraFields, request.ChosenApprovers, request.OptionalSecondApproverId), null, cancellationToken);
    }

    public async Task<PreviewApprovalFlowResponse> SimulateFlowAsync(SimulateApprovalFlowRequest request, CancellationToken cancellationToken = default)
    {
        var requester = await _dbContext.Employees
            .AsNoTracking()
            .FirstOrDefaultAsync(e => e.Id == request.EmployeeId, cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy nhân viên để chạy thử.");
        return await DescribeFlowAsync(requester, new RoutingInput(request.RequestType, request.TotalAmount, request.Days, request.OtHours,
            request.LeaveTypeCode, request.ExtraFields), request.Rules, cancellationToken);
    }

    private async Task<PreviewApprovalFlowResponse> DescribeFlowAsync(
        Employee requester,
        RoutingInput input,
        ApprovalWorkflowRulesSettings? draftRules,
        CancellationToken cancellationToken)
    {
        var category = ResolveCategory(input.RequestType);
        var notes = new List<string>();
        var plan = await BuildRoutingPlanAsync(requester, input, cancellationToken, draftRules, notes);
        var (plannedSteps, autoCcUserIds) = (plan.Steps, plan.CcUserIds);

        var approverIds = plannedSteps.Select(s => s.ApproverId).Distinct().ToList();
        var approvers = await _dbContext.Employees
            .AsNoTracking()
            .Where(e => approverIds.Contains(e.Id))
            .ToDictionaryAsync(e => e.Id, cancellationToken);

        var stepDtos = plannedSteps.Select(s =>
        {
            approvers.TryGetValue(s.ApproverId, out var emp);
            return new PreviewApprovalStepDto(s.StepOrder, s.ApproverId, emp?.FullName ?? $"NV #{s.ApproverId}", emp?.AvatarUrl, s.StepRole, s.Mode);
        }).ToList();

        var ccUsers = autoCcUserIds.Count > 0
            ? await _dbContext.Users
                .AsNoTracking()
                .Include(u => u.Role)
                .Include(u => u.Employee)
                .Where(u => autoCcUserIds.Contains(u.Id))
                .Select(u => new CcUserDto(u.Id, u.Employee != null ? u.Employee.FullName : u.Email, u.Role.RoleCode, u.EmployeeId))
                .ToListAsync(cancellationToken)
            : new List<CcUserDto>();

        return new PreviewApprovalFlowResponse(category, stepDtos, ccUsers, notes, plan.Choices);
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
                u => new CcUserDto(u.Id, u.Employee != null ? u.Employee.FullName : u.Email, u.Role.RoleCode, u.EmployeeId),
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
            r.RequestType == FaceCheckType ? SignFaceCheckPhotos(r.PayloadJson) : r.PayloadJson,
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
                s.Approver.AvatarUrl,
                s.Mode,
                ApprovalStepOptions.Parse(s.OptionsJson),
                s.AddedByEmployeeId is not null,
                s.SignatureUrl,
                s.RevokeAgreedAt
            )).ToList(),
            r.RevokeStatus,
            r.RevokeReason,
            r.RevokeRequestedAt,
            r.RevokeProcessorNote,
            r.Requester.AvatarUrl,
            ModifyOfRequestId: r.ModifyOfRequestId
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
