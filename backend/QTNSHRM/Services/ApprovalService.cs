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

public interface IApprovalService
{
    Task<ApprovalCenterResponse> GetApprovalCenterAsync(CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> CreateAsync(CreateApprovalRequestDto request, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> ApproveAsync(int id, string? comment, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> RejectAsync(int id, string? comment, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> WithdrawAsync(int id, string? reason, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> CancelAsync(int id, string? reason, CancellationToken cancellationToken = default);
    Task<BatchApprovalActionResponse> BatchActionAsync(BatchApprovalActionRequest request, CancellationToken cancellationToken = default);
    Task<PreviewApprovalFlowResponse> PreviewFlowAsync(PreviewApprovalFlowRequest request, CancellationToken cancellationToken = default);
    Task<ApprovalRequestDto> MarkPaidAsync(int id, MarkPaidRequest request, CancellationToken cancellationToken = default);
    Task<FinanceSummaryResponse> GetFinanceSummaryAsync(int? month, int? year, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<ApprovalDelegationDto>> GetMyDelegationsAsync(CancellationToken cancellationToken = default);
    Task<ApprovalDelegationDto> CreateDelegationAsync(UpsertDelegationRequest request, CancellationToken cancellationToken = default);
    Task DeleteDelegationAsync(int id, CancellationToken cancellationToken = default);
}

public class ApprovalService : IApprovalService
{
    private readonly QTNSHRMDbContext _dbContext;
    private readonly ICurrentUserProvider _currentUser;
    private readonly ILeaveService _leaveService;
    private readonly ApprovalSettings _settings;
    private readonly IHubContext<NotificationHub>? _hubContext;
    private readonly ISystemSettingService? _settingService;

    public ApprovalService(
        QTNSHRMDbContext dbContext,
        ICurrentUserProvider currentUser,
        ILeaveService leaveService,
        IHubContext<NotificationHub>? hubContext = null,
        IOptions<ApprovalSettings>? approvalSettings = null,
        ISystemSettingService? settingService = null)
    {
        _dbContext = dbContext;
        _currentUser = currentUser;
        _leaveService = leaveService;
        _hubContext = hubContext;
        _settings = approvalSettings?.Value ?? new ApprovalSettings();
        _settingService = settingService;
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

        var myRequests = allRequests
            .Where(r => r.RequesterId == empId)
            .Select(r => MapDto(r, ccUserLookup))
            .ToList();

        var pendingMyApproval = allRequests
            .Where(r => r.Status == "Pending" &&
                        r.Steps.Any(s => s.ApproverId == empId && s.Status == "Pending"))
            .Select(r => MapDto(r, ccUserLookup))
            .ToList();

        var processedByMe = allRequests
            .Where(r => r.Steps.Any(s => s.ApproverId == empId && (s.Status == "Approved" || s.Status == "Rejected")))
            .Select(r => MapDto(r, ccUserLookup))
            .ToList();

        var isFinancePayer = _currentUser.Role is "SuperAdmin"
            || _currentUser.Permissions.Contains(Permissions.PayrollManage, StringComparer.OrdinalIgnoreCase);
        var waitingPayment = isFinancePayer
            ? allRequests
                .Where(r => r.Category == "Finance" && r.Status == "Approved" && r.PaymentStatus == "Unpaid")
                .Select(r => MapDto(r, ccUserLookup))
                .ToList()
            : new List<ApprovalRequestDto>();

        return new ApprovalCenterResponse(
            PendingApprovalCount: pendingMyApproval.Count,
            MyRequests: myRequests,
            PendingMyApproval: pendingMyApproval,
            ProcessedByMe: processedByMe,
            WaitingPayment: waitingPayment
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
            ?? throw new NotFoundException($"Không tìm thấy đơn phê duyệt với Id = {id}.");

        var role = _currentUser.Role;
        if (role is not ("SuperAdmin" or "HR"))
        {
            var empId = _currentUser.EmployeeId;
            var userId = _currentUser.UserId;
            var isParticipant =
                (empId.HasValue && (req.RequesterId == empId.Value || req.Steps.Any(s => s.ApproverId == empId.Value))) ||
                (userId.HasValue && ParseCcUserIds(req.CcUserIdsJson).Contains(userId.Value));

            if (!isParticipant && string.Equals(role, "Manager", StringComparison.OrdinalIgnoreCase) && empId.HasValue)
            {
                var managedDeptIds = await GetManagedDepartmentIdsAsync(empId.Value, cancellationToken);
                isParticipant = managedDeptIds.Contains(req.Requester.DepartmentId) || req.Requester.ManagerId == empId.Value;
            }

            if (!isParticipant)
                throw new ForbiddenException("Bạn không có quyền xem đơn phê duyệt này.");
        }

        var ccUserLookup = await LoadCcUserLookupAsync(new[] { req }, cancellationToken);
        return MapDto(req, ccUserLookup);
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

        var category = ResolveCategory(request.RequestType);
        string payloadJson;
        decimal? totalAmount = request.TotalAmount;
        decimal? leaveOrTripDays = null;

        switch (request.RequestType)
        {
            case "Leave":
            case "LEAVE":
                if (!request.LeaveTypeId.HasValue || !request.StartDate.HasValue || !request.EndDate.HasValue)
                    throw new AppException("Vui lòng nhập đầy đủ loại phép, ngày bắt đầu và ngày kết thúc.");

                if (request.EndDate.Value < request.StartDate.Value)
                    throw new AppException("Ngày kết thúc không được nhỏ hơn ngày bắt đầu.");

                var session = NormalizeSession(request.Session);
                var calculatedDays = CalculateWorkingLeaveDays(request.StartDate.Value, request.EndDate.Value, session);

                await EnsureRangeNotInLockedPayrollAsync(request.StartDate.Value, request.EndDate.Value, cancellationToken);
                await EnsureNoOverlappingLeaveAsync(empId, request.StartDate.Value, request.EndDate.Value, cancellationToken);

                var validation = await _leaveService.ValidateBalanceAsync(
                    empId, request.LeaveTypeId.Value, calculatedDays, request.StartDate.Value.Year,
                    request.StartDate, request.EndDate, cancellationToken);
                if (!validation.IsValid)
                    throw new AppException(validation.Message);

                var leaveType = await _dbContext.LeaveTypes.AsNoTracking().FirstAsync(lt => lt.Id == request.LeaveTypeId.Value, cancellationToken);

                // Reserve pending days if paid leave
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

                leaveOrTripDays = calculatedDays;
                payloadJson = JsonSerializer.Serialize(new
                {
                    leaveTypeId = leaveType.Id,
                    leaveTypeCode = leaveType.LeaveTypeCode,
                    leaveTypeName = leaveType.LeaveTypeName,
                    startDate = request.StartDate.Value.ToString("yyyy-MM-dd"),
                    endDate = request.EndDate.Value.ToString("yyyy-MM-dd"),
                    totalDays = calculatedDays,
                    session
                });
                break;

            case "OT":
            case "OVERTIME":
                if (!request.WorkDate.HasValue || !request.OtHours.HasValue || request.OtHours.Value <= 0)
                    throw new AppException("Vui lòng nhập ngày làm thêm và số giờ OT hợp lệ.");

                await EnsureRangeNotInLockedPayrollAsync(request.WorkDate.Value, request.WorkDate.Value, cancellationToken);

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

                payloadJson = JsonSerializer.Serialize(new
                {
                    workDate = request.WorkDate.Value.ToString("yyyy-MM-dd"),
                    subType = request.SubType ?? "Late",
                    minutes = request.Minutes.Value
                });
                break;

            case "AttendanceFix":
            case "ATTENDANCE_EXPLANATION":
                if (!request.WorkDate.HasValue || string.IsNullOrWhiteSpace(request.StartTime) || string.IsNullOrWhiteSpace(request.EndTime))
                    throw new AppException("Vui lòng nhập ngày và giờ vào/ra bổ sung.");

                await EnsureRangeNotInLockedPayrollAsync(request.WorkDate.Value, request.WorkDate.Value, cancellationToken);

                payloadJson = JsonSerializer.Serialize(new
                {
                    workDate = request.WorkDate.Value.ToString("yyyy-MM-dd"),
                    checkInTime = request.StartTime,
                    checkOutTime = request.EndTime
                });
                break;

            case "WFH":
            {
                var start = request.StartDate ?? request.WorkDate ?? throw new AppException("Vui lòng chọn ngày làm việc từ xa (WFH).");
                var end = request.EndDate ?? start;
                if (end < start) throw new AppException("Ngày kết thúc không được nhỏ hơn ngày bắt đầu.");
                await EnsureRangeNotInLockedPayrollAsync(start, end, cancellationToken);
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
                if (!totalAmount.HasValue || totalAmount.Value <= 0)
                    throw new AppException("Vui lòng nhập số tiền đề nghị thanh toán hợp lệ.");
                payloadJson = JsonSerializer.Serialize(new
                {
                    vendorName = request.VendorName?.Trim() ?? "",
                    invoiceNumber = request.InvoiceNumber?.Trim() ?? "",
                    dueDate = request.DueDate?.ToString("yyyy-MM-dd") ?? "",
                    bankName = request.BankName?.Trim() ?? "",
                    bankAccountNo = request.BankAccountNo?.Trim() ?? "",
                    accountHolder = request.AccountHolder?.Trim() ?? ""
                });
                break;
            }

            case "Reimbursement":
            {
                var items = NormalizeExpenseItems(request.Items);
                if (items.Count > 0)
                    totalAmount = items.Sum(i => i.Amount);
                if (!totalAmount.HasValue || totalAmount.Value <= 0)
                    throw new AppException("Vui lòng nhập chi tiết hoặc số tiền hoàn ứng hợp lệ.");
                payloadJson = JsonSerializer.Serialize(new
                {
                    bankName = request.BankName?.Trim() ?? "",
                    bankAccountNo = request.BankAccountNo?.Trim() ?? "",
                    accountHolder = request.AccountHolder?.Trim() ?? "",
                    items
                });
                break;
            }

            case "CashAdvance":
            {
                if (!totalAmount.HasValue || totalAmount.Value <= 0)
                    throw new AppException("Vui lòng nhập số tiền tạm ứng hợp lệ.");
                payloadJson = JsonSerializer.Serialize(new
                {
                    expectedDate = request.ExpectedDate?.ToString("yyyy-MM-dd") ?? "",
                    bankName = request.BankName?.Trim() ?? "",
                    bankAccountNo = request.BankAccountNo?.Trim() ?? "",
                    accountHolder = request.AccountHolder?.Trim() ?? ""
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

            default:
                throw new AppException($"Loại đơn '{request.RequestType}' không được hỗ trợ.");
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
            RequestCode = $"REQ-{request.RequestType.ToUpperInvariant()}-{DateTime.UtcNow:yyyyMMddHHmmss}",
            RequesterId = empId,
            RequestType = request.RequestType,
            Category = category,
            Title = request.Title.Trim(),
            Reason = request.Reason?.Trim(),
            PayloadJson = payloadJson,
            TotalAmount = totalAmount,
            AttachmentsJson = attachmentsJson,
            CcUserIdsJson = ccUserIds.Count > 0 ? JsonSerializer.Serialize(ccUserIds) : null,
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

        var firstApproverId = plannedSteps[0].ApproverId;
        await CreateNotificationForEmployeeAsync(
            firstApproverId,
            "Yêu cầu phê duyệt mới",
            $"{requester.FullName} đã gửi đơn: {entity.Title}",
            "Approval",
            entity.Id,
            "/approvals",
            cancellationToken);

        return await GetByIdAsync(entity.Id, cancellationToken);
    }

    public async Task<ApprovalRequestDto> ApproveAsync(int id, string? comment, CancellationToken cancellationToken = default)
    {
        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");

        var request = await _dbContext.ApprovalRequests
            .Include(r => r.Requester)
            .Include(r => r.Steps)
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy đơn với Id = {id}.");

        if (request.Status != "Pending")
            throw new AppException("Đơn này đã được xử lý trước đó.");

        if (request.RequesterId == empId)
            throw new ForbiddenException("Bạn không thể tự phê duyệt đơn của chính mình.");

        var currentStep = request.Steps
            .OrderBy(s => s.StepOrder)
            .FirstOrDefault(s => s.Status == "Pending")
            ?? throw new AppException("Không tìm thấy bước phê duyệt hiện tại.");

        if (currentStep.ApproverId != empId && !string.Equals(_currentUser.Role, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
            throw new ForbiddenException("Bạn không phải người duyệt ở bước hiện tại.");

        currentStep.Status = "Approved";
        currentStep.Comment = comment?.Trim();
        currentStep.ActionAt = DateTime.UtcNow;

        var nextStep = request.Steps
            .OrderBy(s => s.StepOrder)
            .FirstOrDefault(s => s.StepOrder > currentStep.StepOrder && s.Status == "Waiting");

        if (nextStep is not null)
        {
            nextStep.Status = "Pending";
            request.CurrentStep = nextStep.StepOrder;
            request.UpdatedAt = DateTime.UtcNow;
            await _dbContext.SaveChangesAsync(cancellationToken);

            await CreateNotificationForEmployeeAsync(
                nextStep.ApproverId,
                "Đơn chờ duyệt bước tiếp theo",
                $"Đơn '{request.Title}' của {request.Requester.FullName} đang chờ bạn phê duyệt.",
                "Approval",
                request.Id,
                "/approvals",
                cancellationToken);
        }
        else
        {
            await EnsureRequestDatesNotInLockedPayrollAsync(request, cancellationToken);

            // Final approval -> Execute Post-Approval Hook
            request.Status = "Approved";
            request.CompletedAt = DateTime.UtcNow;
            request.UpdatedAt = DateTime.UtcNow;

            await ExecutePostApprovalHookAsync(request, cancellationToken);
            await _dbContext.SaveChangesAsync(cancellationToken);

            await CreateNotificationForEmployeeAsync(
                request.RequesterId,
                "Đơn đã được phê duyệt",
                $"Đơn '{request.Title}' của bạn đã được phê duyệt hoàn tất.",
                "Approval",
                request.Id,
                "/approvals",
                cancellationToken);

            foreach (var ccUserId in ParseCcUserIds(request.CcUserIdsJson))
            {
                await CreateNotificationForUserIdAsync(
                    ccUserId,
                    "Thông báo đơn đã duyệt (CC)",
                    $"Đơn '{request.Title}' của {request.Requester.FullName} đã được phê duyệt hoàn tất.",
                    "Approval",
                    request.Id,
                    "/approvals",
                    cancellationToken);
            }
        }

        return await GetByIdAsync(request.Id, cancellationToken);
    }

    public async Task<ApprovalRequestDto> RejectAsync(int id, string? comment, CancellationToken cancellationToken = default)
    {
        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");

        var request = await _dbContext.ApprovalRequests
            .Include(r => r.Requester)
            .Include(r => r.Steps)
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy đơn với Id = {id}.");

        if (request.Status != "Pending")
            throw new AppException("Đơn này đã được xử lý trước đó.");

        if (request.RequesterId == empId)
            throw new ForbiddenException("Bạn không thể tự phê duyệt đơn của chính mình.");

        var currentStep = request.Steps
            .OrderBy(s => s.StepOrder)
            .FirstOrDefault(s => s.Status == "Pending")
            ?? throw new AppException("Không tìm thấy bước phê duyệt hiện tại.");

        if (currentStep.ApproverId != empId && !string.Equals(_currentUser.Role, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
            throw new ForbiddenException("Bạn không phải người duyệt ở bước hiện tại.");

        currentStep.Status = "Rejected";
        currentStep.Comment = comment?.Trim();
        currentStep.ActionAt = DateTime.UtcNow;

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

        return await GetByIdAsync(request.Id, cancellationToken);
    }

    public async Task<ApprovalRequestDto> WithdrawAsync(int id, string? reason, CancellationToken cancellationToken = default)
    {
        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");

        var request = await _dbContext.ApprovalRequests
            .Include(r => r.Steps)
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy đơn với Id = {id}.");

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

        await _dbContext.SaveChangesAsync(cancellationToken);
        return await GetByIdAsync(request.Id, cancellationToken);
    }

    public async Task<ApprovalRequestDto> CancelAsync(int id, string? reason, CancellationToken cancellationToken = default)
    {
        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");

        var request = await _dbContext.ApprovalRequests
            .Include(r => r.Steps)
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy đơn với Id = {id}.");

        if (request.RequesterId != empId && !string.Equals(_currentUser.Role, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
            throw new ForbiddenException("Bạn chỉ có thể hủy đơn của chính mình.");

        if (request.Status == "Pending")
            return await WithdrawAsync(id, reason, cancellationToken);

        if (request.Status != "Approved")
            throw new AppException("Chỉ có thể hủy đơn đã được phê duyệt.");

        if (request.RequestType is "Leave" or "LEAVE")
        {
            using var doc = JsonDocument.Parse(request.PayloadJson);
            var root = doc.RootElement;
            if (root.TryGetProperty("leaveTypeId", out var ltEl) &&
                root.TryGetProperty("totalDays", out var daysEl) &&
                root.TryGetProperty("startDate", out var startEl) &&
                root.TryGetProperty("endDate", out var endEl))
            {
                var leaveTypeId = ltEl.GetInt32();
                var totalDays = daysEl.GetDecimal();
                var startDate = DateOnly.Parse(startEl.GetString()!);
                var endDate = DateOnly.Parse(endEl.GetString()!);

                await EnsureRangeNotInLockedPayrollAsync(startDate, endDate, cancellationToken);

                var balance = await _dbContext.LeaveBalances.FirstOrDefaultAsync(lb =>
                    lb.EmployeeId == request.RequesterId && lb.LeaveTypeId == leaveTypeId && lb.Year == startDate.Year, cancellationToken);
                if (balance is not null)
                {
                    balance.UsedDays = Math.Max(0m, balance.UsedDays - totalDays);
                    balance.UpdatedAt = DateTime.UtcNow;
                }

                var leaveLogs = await _dbContext.AttendanceLogs
                    .Where(a => a.EmployeeId == request.RequesterId &&
                                a.WorkDate >= startDate && a.WorkDate <= endDate &&
                                a.Status == "OnLeave")
                    .ToListAsync(cancellationToken);
                _dbContext.AttendanceLogs.RemoveRange(leaveLogs);
            }
        }
        else if (request.RequestType is "OT" or "OVERTIME")
        {
            using var doc = JsonDocument.Parse(request.PayloadJson);
            var root = doc.RootElement;
            if (root.TryGetProperty("workDate", out var wdEl) && root.TryGetProperty("otHours", out var otEl))
            {
                var workDate = DateOnly.Parse(wdEl.GetString()!);
                var otHours = otEl.GetDecimal();
                await EnsureRangeNotInLockedPayrollAsync(workDate, workDate, cancellationToken);

                var compType = root.TryGetProperty("compensationType", out var ctEl) ? ctEl.GetString() : "Paid";
                if (string.Equals(compType, "CompOff", StringComparison.OrdinalIgnoreCase))
                {
                    var compDays = Math.Round(otHours / 8m, 2, MidpointRounding.AwayFromZero);
                    var compTypeEntity = await _dbContext.LeaveTypes
                        .AsNoTracking()
                        .FirstOrDefaultAsync(lt => lt.LeaveTypeCode == "COMP_OFF", cancellationToken);
                    if (compTypeEntity is not null)
                    {
                        var bal = await _dbContext.LeaveBalances.FirstOrDefaultAsync(
                            lb => lb.EmployeeId == request.RequesterId && lb.LeaveTypeId == compTypeEntity.Id && lb.Year == workDate.Year,
                            cancellationToken);
                        if (bal is not null)
                        {
                            bal.TotalDays = Math.Max(0m, bal.TotalDays - compDays);
                            bal.UpdatedAt = DateTime.UtcNow;
                        }
                    }
                }
                else
                {
                    var log = await _dbContext.AttendanceLogs
                        .FirstOrDefaultAsync(a => a.EmployeeId == request.RequesterId && a.WorkDate == workDate, cancellationToken);
                    if (log is not null)
                    {
                        log.OvertimeHours = Math.Max(0m, log.OvertimeHours - otHours);
                        log.UpdatedAt = DateTime.UtcNow;
                    }
                }
            }
        }

        request.Status = "Cancelled";
        request.CompletedAt = DateTime.UtcNow;
        request.UpdatedAt = DateTime.UtcNow;
        if (!string.IsNullOrWhiteSpace(reason))
            request.Reason = $"{request.Reason} [Đã hủy: {reason.Trim()}]";

        await _dbContext.SaveChangesAsync(cancellationToken);
        return await GetByIdAsync(request.Id, cancellationToken);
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
    }

    private async Task EnsureRequestDatesNotInLockedPayrollAsync(ApprovalRequest request, CancellationToken cancellationToken)
    {
        using var doc = JsonDocument.Parse(request.PayloadJson);
        var root = doc.RootElement;

        if (root.TryGetProperty("startDate", out var startEl) && root.TryGetProperty("endDate", out var endEl))
        {
            var start = DateOnly.Parse(startEl.GetString()!);
            var end = DateOnly.Parse(endEl.GetString()!);
            await EnsureRangeNotInLockedPayrollAsync(start, end, cancellationToken);
        }
        else if (root.TryGetProperty("workDate", out var workEl))
        {
            var dt = DateOnly.Parse(workEl.GetString()!);
            await EnsureRangeNotInLockedPayrollAsync(dt, dt, cancellationToken);
        }
    }

    private async Task EnsureNoOverlappingLeaveAsync(int employeeId, DateOnly newStart, DateOnly newEnd, CancellationToken cancellationToken)
    {
        var existingLeaves = await _dbContext.ApprovalRequests
            .AsNoTracking()
            .Where(r => r.RequesterId == employeeId &&
                        (r.RequestType == "Leave" || r.RequestType == "LEAVE") &&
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
                    throw new AppException(
                        $"Bạn đã có đơn nghỉ phép ({item.RequestCode}) trùng khoảng thời gian {exStart:dd/MM/yyyy} - {exEnd:dd/MM/yyyy}.",
                        400);
                }
            }
        }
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
                    }
                }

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
                            Status = "OnLeave",
                            Notes = $"Nghỉ phép theo đơn {request.RequestCode}",
                            CreatedAt = DateTime.UtcNow
                        });
                    }
                    else
                    {
                        log.Status = "OnLeave";
                        log.Notes = $"Nghỉ phép theo đơn {request.RequestCode}";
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
                    }
                    else
                    {
                        bal.TotalDays += compDays;
                        bal.UpdatedAt = DateTime.UtcNow;
                    }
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
                            Notes = $"OT theo đơn {request.RequestCode}",
                            CreatedAt = DateTime.UtcNow
                        });
                    }
                    else
                    {
                        log.OvertimeHours += otHours;
                        log.UpdatedAt = DateTime.UtcNow;
                    }
                }
                break;
            }

            case "AttendanceFix":
            case "ATTENDANCE_EXPLANATION":
            {
                var workDate = DateOnly.Parse(root.GetProperty("workDate").GetString()!);
                var checkInStr = root.GetProperty("checkInTime").GetString()!;
                var checkOutStr = root.GetProperty("checkOutTime").GetString()!;

                var checkInTime = workDate.ToDateTime(TimeOnly.Parse(checkInStr));
                var checkOutTime = workDate.ToDateTime(TimeOnly.Parse(checkOutStr));

                var shift = emp.DefaultShift ?? await _dbContext.WorkShifts.FirstAsync(w => w.Id == defaultShiftId, cancellationToken);
                var shiftStart = workDate.ToDateTime(shift.StartTime).AddMinutes(shift.GraceMinutes);
                var lateMins = checkInTime > shiftStart ? (int)Math.Ceiling((checkInTime - workDate.ToDateTime(shift.StartTime)).TotalMinutes) : 0;
                var workHours = Math.Max(0m, Math.Round((decimal)(checkOutTime - checkInTime).TotalHours - 1m, 2));

                var log = await _dbContext.AttendanceLogs
                    .FirstOrDefaultAsync(a => a.EmployeeId == emp.Id && a.WorkDate == workDate, cancellationToken);
                if (log is null)
                {
                    _dbContext.AttendanceLogs.Add(new AttendanceLog
                    {
                        EmployeeId = emp.Id,
                        WorkShiftId = shift.Id,
                        WorkDate = workDate,
                        CheckInTime = checkInTime,
                        CheckOutTime = checkOutTime,
                        CheckInSource = "ManualExplanation",
                        CheckOutSource = "ManualExplanation",
                        LateMinutes = lateMins,
                        WorkHours = workHours,
                        Status = lateMins > 0 ? "Late" : "Present",
                        Notes = $"Giải trình công theo đơn {request.RequestCode}",
                        CreatedAt = DateTime.UtcNow
                    });
                }
                else
                {
                    log.CheckInTime = checkInTime;
                    log.CheckOutTime = checkOutTime;
                    log.CheckInSource = "ManualExplanation";
                    log.CheckOutSource = "ManualExplanation";
                    log.LateMinutes = lateMins;
                    log.WorkHours = workHours;
                    log.Status = lateMins > 0 ? "Late" : "Present";
                    log.Notes = $"Giải trình công theo đơn {request.RequestCode}";
                    log.UpdatedAt = DateTime.UtcNow;
                }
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
                var note = isWfh ? $"WFH theo đơn {request.RequestCode}" : $"Công tác theo đơn {request.RequestCode}";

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
        }

        if (request.Category == "Finance")
        {
            request.PaymentStatus = "Unpaid";
            var cbEmployeeIds = await _dbContext.Users
                .AsNoTracking()
                .Include(u => u.Role)
                .Where(u => u.Role.RoleCode == "CB" && u.EmployeeId != null && u.IsActive)
                .Select(u => u.EmployeeId!.Value)
                .ToListAsync(cancellationToken);

            foreach (var cbEmpId in cbEmployeeIds.Distinct())
            {
                await CreateNotificationForEmployeeAsync(
                    cbEmpId,
                    "Có khoản chi đã được duyệt, chờ thanh toán",
                    $"Đơn '{request.Title}' ({request.TotalAmount ?? 0:N0} VNĐ) đã được duyệt và đang chờ chi tiền.",
                    "Finance",
                    request.Id,
                    "/approvals",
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

        var category = ResolveCategory(request.RequestType);
        var (plannedSteps, autoCcUserIds) = await BuildRoutingPlanAsync(
            requester,
            request.RequestType,
            request.TotalAmount,
            days,
            request.OtHours,
            request.OptionalSecondApproverId,
            cancellationToken);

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

        return new PreviewApprovalFlowResponse(category, stepDtos, ccUsers);
    }

    public async Task<ApprovalRequestDto> MarkPaidAsync(int id, MarkPaidRequest request, CancellationToken cancellationToken = default)
    {
        if (_currentUser.Role != "SuperAdmin"
            && !_currentUser.Permissions.Contains(Permissions.PayrollManage, StringComparer.OrdinalIgnoreCase))
            throw new ForbiddenException("Chỉ người có quyền quản lý bảng lương mới có thể xác nhận chi tiền.");

        var entity = await _dbContext.ApprovalRequests
            .Include(r => r.Requester)
            .Include(r => r.Steps)
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy đơn với Id = {id}.");

        if (entity.Status != "Approved" || entity.PaymentStatus != "Unpaid")
            throw new AppException("Chỉ có thể xác nhận chi tiền cho đơn đã duyệt và đang chờ chi (Unpaid).");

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

        await CreateNotificationForEmployeeAsync(
            entity.RequesterId,
            "Khoản chi đã được thanh toán",
            $"Đơn '{entity.Title}' ({entity.TotalAmount ?? 0:N0} VNĐ) đã được kế toán/C&B xác nhận chi tiền.",
            "Finance",
            entity.Id,
            "/approvals",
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
                g.Sum(x => x.TotalAmount ?? 0m),
                g.Where(x => x.PaymentStatus == "Paid").Sum(x => x.TotalAmount ?? 0m),
                g.Where(x => x.PaymentStatus == "Unpaid").Sum(x => x.TotalAmount ?? 0m),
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

    private async Task<(List<(int StepOrder, int ApproverId, string StepRole)> Steps, List<int> AutoCcUserIds)> BuildRoutingPlanAsync(
        Employee requester,
        string requestType,
        decimal? totalAmount,
        decimal? leaveOrTripDays,
        decimal? otHours,
        int? optionalSecondApproverId,
        CancellationToken cancellationToken)
    {
        var empId = requester.Id;
        var roleUsers = await _dbContext.Users
            .AsNoTracking()
            .Include(u => u.Role)
            .Where(u => u.EmployeeId != null && u.IsActive &&
                        (u.Role.RoleCode == "HR" || u.Role.RoleCode == "CB" || u.Role.RoleCode == "SuperAdmin"))
            .Select(u => new { u.Id, u.Role.RoleCode, EmployeeId = u.EmployeeId!.Value })
            .ToListAsync(cancellationToken);

        var hrUser = roleUsers.FirstOrDefault(u => u.RoleCode == "HR");
        var cbUser = roleUsers.FirstOrDefault(u => u.RoleCode == "CB");
        var superAdminUser = roleUsers.FirstOrDefault(u => u.RoleCode == "SuperAdmin");

        var hrEmpId = hrUser?.EmployeeId ?? 0;
        var cbEmpId = cbUser?.EmployeeId ?? 0;
        var saEmpId = superAdminUser?.EmployeeId ?? 0;

        var rawSteps = new List<(int ApproverId, string StepRole)>();
        var autoCcUserIds = new List<int>();

        // Step 1: Direct Manager (fallback to SuperAdmin, then HR)
        if (requester.ManagerId.HasValue && requester.ManagerId.Value != empId)
            rawSteps.Add((requester.ManagerId.Value, "DirectManager"));
        else if (saEmpId > 0 && saEmpId != empId)
            rawSteps.Add((saEmpId, "SuperAdmin"));
        else if (hrEmpId > 0 && hrEmpId != empId)
            rawSteps.Add((hrEmpId, "HR"));

        var rules = await GetWorkflowRulesAsync(cancellationToken);
        var amount = totalAmount ?? 0m;
        switch (requestType)
        {
            case "Leave":
            case "LEAVE":
                if ((leaveOrTripDays ?? 1m) <= rules.LeaveManagerMaxDays)
                {
                    if (hrUser is not null) autoCcUserIds.Add(hrUser.Id);
                }
                else if (hrEmpId > 0)
                {
                    rawSteps.Add((hrEmpId, "HR"));
                }
                break;

            case "OT":
            case "OVERTIME":
                if ((otHours ?? 0m) > rules.OtManagerMaxHours && hrEmpId > 0)
                    rawSteps.Add((hrEmpId, "HR"));
                break;

            case "LateEarly":
            case "AttendanceFix":
            case "ATTENDANCE_EXPLANATION":
                if (hrEmpId > 0) rawSteps.Add((hrEmpId, "HR"));
                break;

            case "WFH":
                if (hrUser is not null) autoCcUserIds.Add(hrUser.Id);
                break;

            case "BusinessTrip":
            case "BUSINESS_TRIP":
                if (hrEmpId > 0) rawSteps.Add((hrEmpId, "HR"));
                if ((amount > rules.BusinessTripAmountThreshold || (leaveOrTripDays ?? 0m) > rules.BusinessTripDaysThreshold) && saEmpId > 0)
                    rawSteps.Add((saEmpId, "SuperAdmin"));
                break;

            case "Payment":
            case "Reimbursement":
            case "CashAdvance":
            case "Purchase":
                var matchedTier = rules.FinanceTiers
                    .OrderBy(t => t.MaxAmount ?? decimal.MaxValue)
                    .FirstOrDefault(t => !t.MaxAmount.HasValue || amount <= t.MaxAmount.Value);
                if (matchedTier is not null)
                {
                    foreach (var role in matchedTier.Roles.Where(r => !string.Equals(r, "DirectManager", StringComparison.OrdinalIgnoreCase)))
                    {
                        if (role == "CB" && cbEmpId > 0) rawSteps.Add((cbEmpId, "CB"));
                        else if (role == "HR" && hrEmpId > 0) rawSteps.Add((hrEmpId, "HR"));
                        else if (role == "SuperAdmin" && saEmpId > 0) rawSteps.Add((saEmpId, "SuperAdmin"));
                    }
                }
                else
                {
                    if (cbEmpId > 0) rawSteps.Add((cbEmpId, "CB"));
                    if (amount > _settings.Tier2AmountLimit && saEmpId > 0) rawSteps.Add((saEmpId, "SuperAdmin"));
                    else if (amount > _settings.Tier1AmountLimit && hrEmpId > 0) rawSteps.Add((hrEmpId, "HR"));
                }
                break;

            case "Recruitment":
            case "Resignation":
                if (hrEmpId > 0) rawSteps.Add((hrEmpId, "HR"));
                if (saEmpId > 0) rawSteps.Add((saEmpId, "SuperAdmin"));
                break;

            case "General":
                if (optionalSecondApproverId.HasValue && optionalSecondApproverId.Value > 0 && optionalSecondApproverId.Value != empId)
                    rawSteps.Add((optionalSecondApproverId.Value, "OptionalApprover"));
                break;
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

        // Remove self-approvals & deduplicate consecutive identical approvers
        var deduped = new List<(int StepOrder, int ApproverId, string StepRole)>();
        foreach (var item in rawSteps.Where(s => s.ApproverId > 0 && s.ApproverId != empId))
        {
            var resolvedId = item.ApproverId;
            var resolvedRole = item.StepRole;
            if (delegatedByFromEmpId.TryGetValue(resolvedId, out var delegateEmpId) && delegateEmpId != empId)
            {
                resolvedId = delegateEmpId;
                resolvedRole = $"{resolvedRole} (Ủy quyền)";
            }

            if (rules.AutoMergeDuplicateApprover && deduped.Count > 0 && deduped[^1].ApproverId == resolvedId)
                continue;
            deduped.Add((deduped.Count + 1, resolvedId, resolvedRole));
        }

        if (deduped.Count == 0)
        {
            var fallbackId = saEmpId > 0 && saEmpId != empId ? saEmpId : (hrEmpId > 0 && hrEmpId != empId ? hrEmpId : empId);
            var fallbackRole = fallbackId == saEmpId ? "SuperAdmin" : (fallbackId == hrEmpId ? "HR" : "DirectManager");
            deduped.Add((1, fallbackId, fallbackRole));
        }

        return (deduped, autoCcUserIds.Distinct().ToList());
    }

    private async Task<ApprovalWorkflowRulesSettings> GetWorkflowRulesAsync(CancellationToken cancellationToken)
    {
        if (_settingService is not null)
            return await _settingService.GetAsync<ApprovalWorkflowRulesSettings>(SettingKeys.ApprovalWorkflowRules, cancellationToken);

        return new ApprovalWorkflowRulesSettings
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
    }

    private static string ResolveCategory(string requestType) => requestType switch
    {
        "Payment" or "Reimbursement" or "CashAdvance" => "Finance",
        "Recruitment" or "Resignation" => "HR",
        "Purchase" or "General" => "Admin",
        _ => "Attendance"
    };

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

        if (_hubContext is not null)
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
        var isPrivileged = _currentUser.Role is "SuperAdmin" or "HR";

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
            ?? throw new NotFoundException($"Không tìm thấy cấu hình ủy quyền Id = {id}.");

        if (entity.FromUserId != userId && _currentUser.Role is not ("SuperAdmin" or "HR"))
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
                s.ActionAt
            )).ToList()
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
            throw new AppException("Hành động không hợp lệ. Chỉ chấp nhận Approve hoặc Reject.");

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
