using Microsoft.EntityFrameworkCore;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Models;

namespace QTNSHRM.Services;

/// <summary>
/// Ngày kết thúc thử việc: lấy theo hợp đồng thử việc nếu có, sau đó theo chức danh, cuối cùng theo thời hạn chung.
/// </summary>
public static class ProbationPolicy
{
    public static async Task<Dictionary<int, DateOnly>> GetEndDatesAsync(
        QTNSHRMDbContext db, AutomationRulesSettings rules, IReadOnlyCollection<Employee> employees, CancellationToken ct = default)
    {
        var ids = employees.Select(e => e.Id).ToList();
        var contractEnds = (await db.Contracts.AsNoTracking()
                .Where(c => ids.Contains(c.EmployeeId) && c.ContractType == "Probation" && c.Status != "Draft" && c.EndDate != null)
                .Select(c => new { c.EmployeeId, c.StartDate, End = c.EndDate!.Value })
                .ToListAsync(ct))
            .GroupBy(c => c.EmployeeId)
            .ToDictionary(g => g.Key, g => g.OrderByDescending(c => c.StartDate).First().End);

        return employees.ToDictionary(e => e.Id, e =>
            contractEnds.TryGetValue(e.Id, out var end) && end > e.HireDate
                ? end
                : e.HireDate.AddDays(rules.GetProbationDays(e.PositionId)));
    }
}
