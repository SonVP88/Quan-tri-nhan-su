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

        // Gia hạn thử việc đã được Nhân sự duyệt thì hạn mới được ưu tiên.
        var extended = (await db.ProbationReviews.AsNoTracking()
                .Where(r => ids.Contains(r.EmployeeId) && r.Status == "Approved" && r.Result == "Extend")
                .Select(r => new { r.EmployeeId, r.ProbationEndDate })
                .ToListAsync(ct))
            .GroupBy(r => r.EmployeeId)
            .ToDictionary(g => g.Key, g => g.Max(r => r.ProbationEndDate));

        return employees.ToDictionary(e => e.Id, e =>
        {
            var baseEnd = contractEnds.TryGetValue(e.Id, out var end) && end > e.HireDate
                ? end
                : e.HireDate.AddDays(rules.GetProbationDays(e.PositionId));
            return extended.TryGetValue(e.Id, out var newEnd) && newEnd > baseEnd ? newEnd : baseEnd;
        });
    }

    /// <summary>Người đang thử việc còn chờ kết luận: bỏ qua người đã có ngày nghỉ hoặc đã chốt Không đạt.</summary>
    public static IQueryable<Employee> AwaitingDecision(QTNSHRMDbContext db) => db.Employees
        .Where(e => e.Status == "Probation" && e.TerminationDate == null &&
                    !db.ProbationReviews.Any(r => r.EmployeeId == e.Id && r.Status == "Approved" && r.Result == "Fail" && r.ProbationEndDate >= e.HireDate));
}
