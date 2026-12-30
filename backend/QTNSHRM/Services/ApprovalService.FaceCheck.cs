using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Data;
using QTNSHRM.Models;

namespace QTNSHRM.Services;

/// <summary>
/// Máy không nhận ra khuôn mặt thì nhân viên gửi ảnh vừa chụp cho quản lý xác minh.
/// Giờ chấm công do máy chủ ghi lúc gửi, và chỉ vào bảng công khi quản lý duyệt.
/// </summary>
public partial class ApprovalService
{
    private const string FaceCheckType = "FaceCheck";

    private async Task<string> BuildFaceCheckPayloadAsync(Employee requester, CreateApprovalRequestDto request, CancellationToken ct)
    {
        var isOut = request.SubType == "out";
        if (!isOut && request.SubType != "in") throw new AppException("Vui lòng chọn chấm công vào hoặc chấm công ra.");
        var photo = FacePhotos.Decode(request.PhotoBase64);
        var now = VietnamTimeHelper.Now();
        var today = DateOnly.FromDateTime(now);
        await EnsureRangeNotInLockedPayrollAsync(today, today, ct);

        var pending = await _dbContext.ApprovalRequests.AsNoTracking()
            .Where(r => r.RequesterId == requester.Id && r.RequestType == FaceCheckType && r.Status == "Pending")
            .Select(r => r.PayloadJson).ToListAsync(ct);
        if (pending.Select(p => JsonNode.Parse(p)!).Any(p => p["workDate"]!.ToString() == today.ToString("yyyy-MM-dd") && p["mode"]!.ToString() == request.SubType))
            throw new AppException($"Lần chấm công {(isOut ? "ra" : "vào")} hôm nay đang chờ quản lý xác minh, bạn không cần gửi lại.");

        var log = await _dbContext.AttendanceLogs.AsNoTracking()
            .FirstOrDefaultAsync(a => a.EmployeeId == requester.Id && a.WorkDate == today, ct);
        if (log?.Status is "OnLeave" or "Holiday") throw new AppException("Hôm nay bạn đang nghỉ phép hoặc nghỉ lễ nên không thể chấm công.");
        if (!isOut && log?.CheckInTime is { } checkIn) throw new AppException($"Bạn đã chấm công vào hôm nay lúc {checkIn:HH:mm}.");
        if (isOut && log?.CheckOutTime is { } checkOut) throw new AppException($"Bạn đã chấm công ra hôm nay lúc {checkOut:HH:mm}.");

        var photoUrl = _env is null ? null
            : await FacePhotos.SaveAsync(photo, _env, $"attendance/{now:yyyyMM}", $"check_{request.SubType}_{requester.Id}", ct);
        return JsonSerializer.Serialize(new
        {
            workDate = today.ToString("yyyy-MM-dd"),
            mode = request.SubType,
            time = now.ToString("HH:mm"),
            photoUrl,
            registeredPhotoUrl = requester.FacePhotoUrl ?? requester.FacePendingPhotoUrl,
            ip = _currentUser.IpAddress
        });
    }

    private static string SignFaceCheckPhotos(string payloadJson)
    {
        var payload = JsonNode.Parse(payloadJson)!;
        foreach (var key in new[] { "photoUrl", "registeredPhotoUrl" })
            payload[key] = FacePhotos.Sign(payload[key]?.ToString());
        return payload.ToJsonString();
    }

    private async Task ApplyFaceCheckAsync(ApprovalRequest request, Employee emp, int defaultShiftId, CancellationToken ct)
    {
        var payload = JsonNode.Parse(request.PayloadJson)!;
        var workDate = DateOnly.Parse(payload["workDate"]!.ToString());
        var time = workDate.ToDateTime(TimeOnly.Parse(payload["time"]!.ToString()));
        var photoUrl = payload["photoUrl"]?.ToString();
        var isOut = payload["mode"]!.ToString() == "out";

        var log = await _dbContext.AttendanceLogs.Include(a => a.WorkShift)
            .FirstOrDefaultAsync(a => a.EmployeeId == emp.Id && a.WorkDate == workDate, ct);
        if (log is null)
        {
            var shift = emp.DefaultShift ?? await _dbContext.WorkShifts.FirstAsync(w => w.Id == defaultShiftId, ct);
            log = new AttendanceLog { EmployeeId = emp.Id, WorkShiftId = shift.Id, WorkShift = shift, WorkDate = workDate, Status = "Present", CreatedAt = DateTime.UtcNow };
            _dbContext.AttendanceLogs.Add(log);
        }
        var punches = await _dbContext.AttendancePunches
            .Where(p => p.EmployeeId == emp.Id && p.WorkDate == workDate).OrderBy(p => p.CheckInTime).ToListAsync(ct);

        // Nhân viên có thể đã tự chấm được sau khi gửi: giữ giờ vào sớm nhất và giờ ra muộn nhất.
        if (!isOut && (log.CheckInTime is null || time < log.CheckInTime))
        {
            log.CheckInTime = time;
            log.CheckInSource = FaceCheckType;
            log.CheckInPhotoUrl = photoUrl;
            if (punches.FirstOrDefault() is { } first) (first.CheckInTime, first.CheckInSource, first.CheckInPhotoUrl) = (time, FaceCheckType, photoUrl);
        }
        else if (isOut && (log.CheckOutTime is null || time > log.CheckOutTime))
        {
            log.CheckOutTime = time;
            log.CheckOutSource = FaceCheckType;
            log.CheckOutPhotoUrl = photoUrl;
            if (punches.LastOrDefault() is { } last) (last.CheckOutTime, last.CheckOutSource, last.CheckOutPhotoUrl) = (time, FaceCheckType, photoUrl);
        }

        // Nhóm chấm công nhiều lượt tính công từ từng lượt, nên lần đã xác minh cũng phải có một lượt.
        var groupId = await _dbContext.AttendanceGroupMembers.Where(m => m.EmployeeId == emp.Id)
            .Select(m => (int?)m.AttendanceGroupId).FirstOrDefaultAsync(ct);
        if (punches.Count == 0 && groupId is not null && log.CheckInTime is not null)
        {
            _dbContext.AttendancePunches.Add(new AttendancePunch
            {
                EmployeeId = emp.Id,
                WorkShiftId = log.WorkShiftId,
                AttendanceGroupId = groupId,
                WorkDate = workDate,
                CheckInTime = log.CheckInTime.Value,
                CheckOutTime = log.CheckOutTime,
                CheckInSource = log.CheckInSource,
                CheckOutSource = log.CheckOutSource,
                CheckInPhotoUrl = log.CheckInPhotoUrl,
                CheckOutPhotoUrl = log.CheckOutPhotoUrl,
                IsWfh = log.Status == "WFH",
                CreatedAt = DateTime.UtcNow
            });
        }

        if (log.CheckInTime is not null && log.Status != "WFH") await SetLateEarlyAsync(log, ct);
        if (log is { CheckInTime: { } from, CheckOutTime: { } to })
        {
            log.WorkHours = punches.Count > 1
                ? punches.Where(p => p.CheckOutTime is not null).Sum(p => CalculateFixWorkHours(p.CheckInTime, p.CheckOutTime!.Value, log.WorkShift))
                : CalculateFixWorkHours(from, to, log.WorkShift);
        }
        log.UpdatedAt = DateTime.UtcNow;
    }
}
