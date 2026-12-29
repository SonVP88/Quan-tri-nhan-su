using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Context;
using QTNSHRM.Models;

namespace QTNSHRM.Services;

/// <summary>
/// Đơn đi muộn/về sớm. Đơn đã duyệt dời giờ bắt đầu hoặc kết thúc ca của ngày đó đúng số phút được duyệt,
/// nên chỉ phần vượt mức mới bị tính muộn hoặc về sớm.
/// </summary>
public static class LateEarlyPermits
{
    public const string RequestType = "LateEarly";
    public const int MaxMinutes = 480;

    public static async Task<Dictionary<DateOnly, List<LateEarlyPermitDto>>> LoadAsync(
        QTNSHRMDbContext db, int employeeId, DateOnly from, DateOnly to, CancellationToken ct,
        bool includePending = false, int excludeRequestId = 0)
    {
        var rows = await db.ApprovalRequests.AsNoTracking()
            .Where(r => r.RequesterId == employeeId && r.RequestType == RequestType && r.Id != excludeRequestId &&
                        (r.Status == "Approved" || (includePending && r.Status == "Pending")))
            .OrderBy(r => r.Id)
            .Select(r => new { r.RequestCode, r.PayloadJson, r.Status })
            .ToListAsync(ct);

        var result = new Dictionary<DateOnly, List<LateEarlyPermitDto>>();
        foreach (var row in rows)
        {
            var payload = JsonNode.Parse(row.PayloadJson);
            if (!DateOnly.TryParse(payload?["workDate"]?.ToString(), out var date) || date < from || date > to) continue;
            if (!result.TryGetValue(date, out var list)) result[date] = list = new();
            list.Add(new LateEarlyPermitDto(row.RequestCode, payload!["subType"]?.ToString() ?? "Late", Minutes(payload), row.Status == "Approved"));
        }
        return result;
    }

    /// <summary>Số phút đi muộn và về sớm đã được duyệt cho một ngày.</summary>
    public static async Task<(int Late, int Early)> GetAllowanceAsync(
        QTNSHRMDbContext db, int employeeId, DateOnly date, CancellationToken ct, int excludeRequestId = 0)
    {
        var permits = (await LoadAsync(db, employeeId, date, date, ct, excludeRequestId: excludeRequestId)).GetValueOrDefault(date);
        if (permits is null) return (0, 0);
        return (permits.Where(p => p.SubType != "EarlyLeave").Sum(p => p.Minutes),
                permits.Where(p => p.SubType == "EarlyLeave").Sum(p => p.Minutes));
    }

    public static int Minutes(JsonNode payload) =>
        (payload["approvedMinutes"] ?? payload["minutes"])?.GetValue<int>() ?? 0;
}
