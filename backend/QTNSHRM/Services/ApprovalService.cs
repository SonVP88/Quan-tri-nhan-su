using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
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
    Task<ApprovalRequestDto> CancelAsync(int id, string? reason, CancellationToken cancellationToken = default);
}

public class ApprovalService : IApprovalService
{
    private readonly QTNSHRMDbContext _dbContext;
    private readonly ICurrentUserProvider _currentUser;
    private readonly ILeaveService _leaveService;
    private readonly IHubContext<NotificationHub>? _hubContext;

    public ApprovalService(
        QTNSHRMDbContext dbContext,
        ICurrentUserProvider currentUser,
        ILeaveService leaveService,
        IHubContext<NotificationHub>? hubContext = null)
    {
        _dbContext = dbContext;
        _currentUser = currentUser;
        _leaveService = leaveService;
        _hubContext = hubContext;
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

        var myRequests = allRequests
            .Where(r => r.RequesterId == empId)
            .Select(MapDto)
            .ToList();

        var pendingMyApproval = allRequests
            .Where(r => r.Status == "Pending" &&
                        r.Steps.Any(s => s.ApproverId == empId && s.Status == "Pending"))
            .Select(MapDto)
            .ToList();

        var processedByMe = allRequests
            .Where(r => r.Steps.Any(s => s.ApproverId == empId && (s.Status == "Approved" || s.Status == "Rejected")))
            .Select(MapDto)
            .ToList();

        return new ApprovalCenterResponse(
            PendingApprovalCount: pendingMyApproval.Count,
            MyRequests: myRequests,
            PendingMyApproval: pendingMyApproval,
            ProcessedByMe: processedByMe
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

        return MapDto(req);
    }

    public async Task<ApprovalRequestDto> CreateAsync(CreateApprovalRequestDto request, CancellationToken cancellationToken = default)
    {
        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");

        var requester = await _dbContext.Employees
            .Include(e => e.Department)
            .FirstOrDefaultAsync(e => e.Id == empId, cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy hồ sơ nhân viên.");

        string payloadJson;
        bool needsSecondStep = false;

        switch (request.RequestType)
        {
            case "Leave":
            case "LEAVE":
                if (!request.LeaveTypeId.HasValue || !request.StartDate.HasValue || !request.EndDate.HasValue || !request.TotalDays.HasValue)
                    throw new AppException("Vui lòng nhập đầy đủ loại phép, ngày bắt đầu, ngày kết thúc và số ngày nghỉ.");

                if (request.EndDate.Value < request.StartDate.Value)
                    throw new AppException("Ngày kết thúc không được nhỏ hơn ngày bắt đầu.");

                await EnsureRangeNotInLockedPayrollAsync(request.StartDate.Value, request.EndDate.Value, cancellationToken);
                await EnsureNoOverlappingLeaveAsync(empId, request.StartDate.Value, request.EndDate.Value, cancellationToken);

                var validation = await _leaveService.ValidateBalanceAsync(
                    empId, request.LeaveTypeId.Value, request.TotalDays.Value, request.StartDate.Value.Year, cancellationToken);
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
                        balance.PendingDays += request.TotalDays.Value;
                        balance.UpdatedAt = DateTime.UtcNow;
                    }
                }

                needsSecondStep = request.TotalDays.Value > 3m;
                payloadJson = JsonSerializer.Serialize(new
                {
                    leaveTypeId = leaveType.Id,
                    leaveTypeCode = leaveType.LeaveTypeCode,
                    leaveTypeName = leaveType.LeaveTypeName,
                    startDate = request.StartDate.Value.ToString("yyyy-MM-dd"),
                    endDate = request.EndDate.Value.ToString("yyyy-MM-dd"),
                    totalDays = request.TotalDays.Value
                });
                break;

            case "OT":
            case "OVERTIME":
                if (!request.WorkDate.HasValue || !request.OtHours.HasValue || request.OtHours.Value <= 0)
                    throw new AppException("Vui lòng nhập ngày làm thêm và số giờ OT hợp lệ.");

                await EnsureRangeNotInLockedPayrollAsync(request.WorkDate.Value, request.WorkDate.Value, cancellationToken);

                needsSecondStep = request.OtHours.Value > 4m;
                payloadJson = JsonSerializer.Serialize(new
                {
                    workDate = request.WorkDate.Value.ToString("yyyy-MM-dd"),
                    startTime = request.StartTime ?? "18:00",
                    endTime = request.EndTime ?? "20:00",
                    otHours = request.OtHours.Value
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

            default:
                throw new AppException($"Loại đơn '{request.RequestType}' không được hỗ trợ.");
        }

        // Auto-Routing Step 1: Direct Manager (fallback to HR if no direct manager)
        var hrApprover = await _dbContext.Users
            .AsNoTracking()
            .Include(u => u.Role)
            .Where(u => u.Role.RoleCode == "HR" && u.EmployeeId != null && u.IsActive)
            .Select(u => u.EmployeeId!.Value)
            .FirstOrDefaultAsync(cancellationToken);

        int step1ApproverId = requester.ManagerId.HasValue && requester.ManagerId.Value != empId
            ? requester.ManagerId.Value
            : (hrApprover > 0 && hrApprover != empId ? hrApprover : empId);

        var entity = new ApprovalRequest
        {
            RequestCode = $"REQ-{request.RequestType.ToUpperInvariant()}-{DateTime.UtcNow:yyyyMMddHHmmss}",
            RequesterId = empId,
            RequestType = request.RequestType,
            Title = request.Title.Trim(),
            Reason = request.Reason?.Trim(),
            PayloadJson = payloadJson,
            CurrentStep = 1,
            Status = "Pending",
            SubmittedAt = DateTime.UtcNow,
            CreatedAt = DateTime.UtcNow
        };

        entity.Steps.Add(new ApprovalStep
        {
            StepOrder = 1,
            ApproverId = step1ApproverId,
            StepRole = requester.ManagerId.HasValue ? "DirectManager" : "HR",
            Status = "Pending",
            CreatedAt = DateTime.UtcNow
        });

        // Auto-Routing Step 2: HR / Director if Leave > 3 days or OT > 4 hours
        if (needsSecondStep && hrApprover > 0 && hrApprover != step1ApproverId)
        {
            entity.Steps.Add(new ApprovalStep
            {
                StepOrder = 2,
                ApproverId = hrApprover,
                StepRole = "HR",
                Status = "Waiting",
                CreatedAt = DateTime.UtcNow
            });
        }

        _dbContext.ApprovalRequests.Add(entity);
        await _dbContext.SaveChangesAsync(cancellationToken);

        await CreateNotificationForEmployeeAsync(
            step1ApproverId,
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

        if (request.Status is "Rejected" or "Cancelled")
            throw new AppException("Đơn đã bị từ chối hoặc đã hủy trước đó.");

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

                if (request.Status == "Approved")
                {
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
                else if (request.Status == "Pending")
                {
                    var balance = await _dbContext.LeaveBalances.FirstOrDefaultAsync(lb =>
                        lb.EmployeeId == request.RequesterId && lb.LeaveTypeId == leaveTypeId && lb.Year == startDate.Year, cancellationToken);
                    if (balance is not null)
                    {
                        balance.PendingDays = Math.Max(0m, balance.PendingDays - totalDays);
                        balance.UpdatedAt = DateTime.UtcNow;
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

    private static ApprovalRequestDto MapDto(ApprovalRequest r) => new(
        r.Id,
        r.RequestCode,
        r.RequesterId,
        r.Requester.EmployeeCode,
        r.Requester.FullName,
        r.Requester.Department.DepartmentName,
        r.RequestType,
        r.Title,
        r.Reason,
        r.PayloadJson,
        r.CurrentStep,
        r.Status,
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

