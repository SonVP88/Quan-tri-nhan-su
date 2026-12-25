using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Context;
using QTNSHRM.Data;

namespace QTNSHRM.Common;

/// <summary>Cách tính phép năm dùng chung cho màn quỹ phép, đơn nghỉ, chuyển năm và nghỉ việc.</summary>
public static class LeaveMath
{
    /// <summary>Số tháng được tính phép trong năm, đến hết <paramref name="throughMonth"/>. Tháng vào làm chỉ tính khi làm từ nửa số ngày công trở lên.</summary>
    public static int MonthsWorked(DateOnly hireDate, int year, int throughMonth)
    {
        if (hireDate.Year > year) return 0;
        var first = hireDate.Year < year ? 1 : hireDate.Month + (CoversHalfMonth(hireDate, EndOfMonth(hireDate)) ? 0 : 1);
        return Math.Clamp(throughMonth - first + 1, 0, 12);
    }

    /// <summary>Khoảng ngày trong một tháng có chiếm từ 50% số ngày công (thứ Hai đến thứ Sáu) của tháng đó không.</summary>
    public static bool CoversHalfMonth(DateOnly from, DateOnly to)
        => Weekdays(from, to) * 2 >= Weekdays(new DateOnly(from.Year, from.Month, 1), EndOfMonth(from));

    private static DateOnly EndOfMonth(DateOnly d) => new(d.Year, d.Month, DateTime.DaysInMonth(d.Year, d.Month));

    private static int Weekdays(DateOnly from, DateOnly to)
    {
        var count = 0;
        for (var d = from; d <= to; d = d.AddDays(1))
            if (d.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday)) count++;
        return count;
    }

    public static decimal Accrued(decimal yearQuota, DateOnly hireDate, int year, int throughMonth)
        => Math.Round(yearQuota / 12m * MonthsWorked(hireDate, year, throughMonth), 2, MidpointRounding.AwayFromZero);

    /// <summary>
    /// Số ngày phép năm trước được tính vào quỹ tại ngày <paramref name="onDate"/>, theo Id của quỹ phép.
    /// Còn hạn thì tính đủ. Hết hạn thì chỉ giữ phần đã nghỉ trước hạn, để phần đó không bị trừ sang phép của năm mới.
    /// </summary>
    public static async Task<Dictionary<int, decimal>> CountedCarryAsync(
        QTNSHRMDbContext db, IReadOnlyCollection<LeaveBalance> balances, DateOnly onDate, CancellationToken ct = default)
    {
        var result = balances.ToDictionary(b => b.Id, b => Math.Max(0m, b.CarriedOverDays));
        var expired = balances.Where(b => b.CarriedOverDays > 0m && b.CarriedOverExpireDate < onDate).ToList();
        if (expired.Count == 0) return result;

        var employeeIds = expired.Select(b => b.EmployeeId).Distinct().ToList();
        var requests = await db.ApprovalRequests.AsNoTracking()
            .Where(r => employeeIds.Contains(r.RequesterId)
                && (r.RequestType == "Leave" || r.RequestType == "LEAVE")
                && (r.Status == "Approved" || r.Status == "Pending"))
            .Select(r => new { r.RequesterId, r.PayloadJson })
            .ToListAsync(ct);
        var leaves = requests.Select(r => (r.RequesterId, Leave: Parse(r.PayloadJson))).Where(x => x.Leave is not null).ToList();

        foreach (var b in expired)
        {
            var usedAfterExpiry = leaves
                .Where(x => x.RequesterId == b.EmployeeId && x.Leave!.TypeId == b.LeaveTypeId
                    && x.Leave.Start.Year == b.Year && x.Leave.End > b.CarriedOverExpireDate)
                .Sum(x => x.Leave!.Days);
            result[b.Id] = Math.Clamp(b.UsedDays + b.PendingDays - usedAfterExpiry, 0m, b.CarriedOverDays);
        }
        return result;
    }

    private sealed record LeavePayload(int TypeId, DateOnly Start, DateOnly End, decimal Days);

    private static LeavePayload? Parse(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try
        {
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            return root.TryGetProperty("leaveTypeId", out var type) && type.TryGetInt32(out var typeId)
                && root.TryGetProperty("totalDays", out var total) && total.TryGetDecimal(out var days)
                && root.TryGetProperty("startDate", out var s) && DateOnly.TryParse(s.GetString(), out var start)
                && root.TryGetProperty("endDate", out var e) && DateOnly.TryParse(e.GetString(), out var end)
                ? new LeavePayload(typeId, start, end, days)
                : null;
        }
        catch (Exception ex) when (ex is JsonException or InvalidOperationException)
        {
            return null;
        }
    }
}
