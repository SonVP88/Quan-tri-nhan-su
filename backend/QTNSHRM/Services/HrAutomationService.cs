using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Models;

namespace QTNSHRM.Services;

/// <summary>
/// Các bước tự động của vòng đời nhân sự: sau khi duyệt nghỉ việc, đến ngày nghỉ và khi hợp đồng quá hạn.
/// </summary>
public interface IHrAutomationService
{
    Task ApplyApprovedResignationAsync(ApprovalRequest request, int? actorUserId, CancellationToken ct = default);
    Task StartOffboardingAsync(int employeeId, DateOnly lastDay, string eventType, string historyNote, int? actorUserId, string? handoverNote = null, CancellationToken ct = default);
    Task CancelResignationAsync(ApprovalRequest request, int? actorUserId, CancellationToken ct = default);
    Task<int> ProcessDueResignationsAsync(CancellationToken ct = default);
    Task<int> CloseOverdueContractsAsync(CancellationToken ct = default);
}

public class HrAutomationService : IHrAutomationService
{
    private readonly QTNSHRMDbContext _db;
    private readonly IOnboardingOkrService _checklists;
    private readonly ISystemSettingService? _settings;
    private readonly IOutboxService? _outbox;

    public HrAutomationService(
        QTNSHRMDbContext db,
        IOnboardingOkrService checklists,
        ISystemSettingService? settings = null,
        IOutboxService? outbox = null)
    {
        _db = db;
        _checklists = checklists;
        _settings = settings;
        _outbox = outbox;
    }

    private async Task<AutomationRulesSettings> GetRulesAsync(CancellationToken ct) => _settings is null
        ? new AutomationRulesSettings()
        : await _settings.GetAsync<AutomationRulesSettings>(SettingKeys.AutomationRules, ct);

    private static DateOnly Today() => DateOnly.FromDateTime(VietnamTimeHelper.Now());

    public static bool TryGetLastWorkingDate(ApprovalRequest request, out DateOnly date, out string? handoverNote)
    {
        date = default;
        handoverNote = null;
        if (string.IsNullOrWhiteSpace(request.PayloadJson)) return false;
        using var doc = JsonDocument.Parse(request.PayloadJson);
        if (doc.RootElement.TryGetProperty("handoverNote", out var note) && note.ValueKind == JsonValueKind.String)
            handoverNote = note.GetString();
        return doc.RootElement.TryGetProperty("lastWorkingDate", out var el)
            && el.ValueKind == JsonValueKind.String
            && DateOnly.TryParse(el.GetString(), out date);
    }

    public async Task ApplyApprovedResignationAsync(ApprovalRequest request, int? actorUserId, CancellationToken ct = default)
    {
        if (!TryGetLastWorkingDate(request, out var lastDay, out var handoverNote)) return;
        await StartOffboardingAsync(request.RequesterId, lastDay, "ResignationApproved",
            $"Đơn nghỉ việc {request.RequestCode} được duyệt, ngày làm việc cuối {lastDay:dd/MM/yyyy}", actorUserId, handoverNote, ct);
    }

    /// <summary>Ghi ngày làm việc cuối, tạo việc bàn giao và báo Nhân sự, Lương. Dùng chung cho đơn nghỉ việc và thử việc không đạt.</summary>
    public async Task StartOffboardingAsync(int employeeId, DateOnly lastDay, string eventType, string historyNote, int? actorUserId, string? handoverNote = null, CancellationToken ct = default)
    {
        var emp = await _db.Employees.FirstAsync(e => e.Id == employeeId, ct);
        if (emp.Status == "Resigned") return;

        var previous = emp.TerminationDate;
        emp.TerminationDate = lastDay;
        emp.UpdatedAt = DateTime.UtcNow;
        _db.EmployeeHistories.Add(new EmployeeHistory
        {
            EmployeeId = emp.Id,
            EventType = eventType,
            EffectiveDate = lastDay,
            OldValueJson = JsonSerializer.Serialize(new { TerminationDate = previous }),
            NewValueJson = JsonSerializer.Serialize(new { emp.TerminationDate }),
            Note = historyNote,
            CreatedBy = actorUserId,
            CreatedAt = DateTime.UtcNow
        });
        await _db.SaveChangesAsync(ct);

        var rules = await GetRulesAsync(ct);
        var created = rules.AutoOffboardingOnResign
            ? await _checklists.CreateChecklistAsync(emp.Id, "Offboarding", actorUserId, lastDay, handoverNote, ct)
            : 0;

        var leave = await _db.LeaveBalances.AsNoTracking()
            .Where(b => b.EmployeeId == emp.Id && b.Year <= lastDay.Year && b.LeaveType.LeaveTypeCode == "ANNUAL")
            .OrderByDescending(b => b.Year)
            .FirstOrDefaultAsync(ct);
        var leaveLeft = 0m;
        if (leave is not null)
        {
            // Phép năm cuối tính theo số tháng làm việc; tháng cuối làm từ nửa số ngày công trở lên thì tính cả tháng.
            var throughMonth = leave.Year < lastDay.Year ? 12 : LeaveMath.CoversHalfMonth(new DateOnly(lastDay.Year, lastDay.Month, 1), lastDay) ? lastDay.Month : lastDay.Month - 1;
            var carried = (await LeaveMath.CountedCarryAsync(_db, new[] { leave }, lastDay, ct))[leave.Id];
            leaveLeft = Math.Max(0m, LeaveMath.Accrued(leave.TotalDays, emp.HireDate, leave.Year, throughMonth) + carried - leave.UsedDays);
        }
        var assets = await _db.EmployeeAssets.AsNoTracking().CountAsync(a => a.EmployeeId == emp.Id && a.Status == "Assigned", ct);
        var reports = await _db.Employees.AsNoTracking().CountAsync(e => e.ManagerId == emp.Id && e.Status != "Resigned", ct);
        var waitingApprovals = await _db.ApprovalSteps.AsNoTracking()
            .CountAsync(s => s.ApproverId == emp.Id && (s.Status == "Pending" || s.Status == "Waiting") && s.ApprovalRequest.Status == "Pending", ct);

        var parts = new List<string>
        {
            $"{emp.FullName} ({emp.EmployeeCode}) làm việc đến hết {lastDay:dd/MM/yyyy}.",
            $"Phép năm {leave?.Year ?? lastDay.Year} còn {leaveLeft:0.##} ngày, cần tính vào lần trả lương cuối."
        };
        if (created > 0) parts.Add($"Đã tạo {created} việc bàn giao.");
        if (assets > 0) parts.Add($"Còn {assets} tài sản chưa trả.");
        if (reports > 0) parts.Add($"Đang quản lý trực tiếp {reports} người, cần đổi người quản lý.");
        if (waitingApprovals > 0) parts.Add($"Còn {waitingApprovals} bước duyệt đơn, cần bàn giao.");

        foreach (var userId in await GetUserIdsByRoleAsync(new[] { "HR", "CB" }, ct))
            await NotifyAsync(userId, $"Chuẩn bị thủ tục nghỉ việc: {emp.FullName}", string.Join(" ", parts), "Offboarding", emp.Id, $"/hr/employees/{emp.Id}", ct);
    }

    public async Task CancelResignationAsync(ApprovalRequest request, int? actorUserId, CancellationToken ct = default)
    {
        if (!TryGetLastWorkingDate(request, out var lastDay, out _)) return;
        var emp = await _db.Employees.FirstAsync(e => e.Id == request.RequesterId, ct);
        if (emp.Status == "Resigned")
            throw new AppException("Nhân viên đã chuyển sang trạng thái nghỉ việc, không thể hủy đơn. Nhân sự cần khôi phục hồ sơ trước.");

        if (emp.TerminationDate == lastDay)
        {
            emp.TerminationDate = null;
            emp.UpdatedAt = DateTime.UtcNow;
            _db.EmployeeHistories.Add(new EmployeeHistory
            {
                EmployeeId = emp.Id,
                EventType = "ResignationCancelled",
                EffectiveDate = Today(),
                OldValueJson = JsonSerializer.Serialize(new { TerminationDate = lastDay }),
                NewValueJson = JsonSerializer.Serialize(new { emp.TerminationDate }),
                Note = $"Hủy đơn nghỉ việc {request.RequestCode}, tiếp tục làm việc",
                CreatedBy = actorUserId,
                CreatedAt = DateTime.UtcNow
            });
        }
        await _checklists.CancelOpenChecklistAsync(emp.Id, "Offboarding", ct);
        await _db.SaveChangesAsync(ct);
    }

    /// <summary>Qua ngày làm việc cuối: chuyển hồ sơ sang nghỉ việc và khóa tài khoản.</summary>
    public async Task<int> ProcessDueResignationsAsync(CancellationToken ct = default)
    {
        var today = Today();
        var due = await _db.Employees
            .Include(e => e.User).ThenInclude(u => u!.Role)
            .Where(e => e.Status != "Resigned" && e.TerminationDate != null && e.TerminationDate < today)
            .ToListAsync(ct);
        if (due.Count == 0) return 0;

        var rules = await GetRulesAsync(ct);
        var hrUserIds = await GetUserIdsByRoleAsync(new[] { "HR" }, ct);

        foreach (var emp in due)
        {
            var oldStatus = emp.Status;
            emp.Status = "Resigned";
            emp.UpdatedAt = DateTime.UtcNow;

            var accountNote = "Tài khoản chưa bị khóa vì cấu hình đang tắt tự động khóa.";
            if (emp.User is null || !emp.User.IsActive)
            {
                accountNote = "Không có tài khoản đang hoạt động.";
            }
            else if (rules.AutoDisableAccountOnResign)
            {
                var userId = emp.User.Id;
                var access = await UserAccessResolver.ResolveAsync(_db, emp.User, ct);
                var isLastAdmin = (access.PrimaryRole == UserAccessResolver.SuperAdmin || access.Permissions.Contains(Permissions.SystemRolesManage))
                    && !await UserAccessResolver.HasAnotherAdminAsync(_db, userId, ct);
                if (isLastAdmin)
                {
                    accountNote = "Chưa khóa tài khoản vì đây là quản trị viên duy nhất. Hãy cấp quyền cho người khác rồi khóa thủ công.";
                }
                else
                {
                    emp.User.IsActive = false;
                    emp.User.TokenVersion++;
                    emp.User.RefreshToken = null;
                    emp.User.RefreshTokenExpiry = null;
                    emp.User.UpdatedAt = DateTime.UtcNow;
                    accountNote = "Đã khóa tài khoản đăng nhập.";
                }
            }

            _db.EmployeeHistories.Add(new EmployeeHistory
            {
                EmployeeId = emp.Id,
                EventType = "Resigned",
                EffectiveDate = emp.TerminationDate!.Value,
                OldValueJson = JsonSerializer.Serialize(new { Status = oldStatus }),
                NewValueJson = JsonSerializer.Serialize(new { emp.Status, emp.TerminationDate }),
                Note = $"Tự động chuyển nghỉ việc sau ngày làm việc cuối. {accountNote}",
                CreatedAt = DateTime.UtcNow
            });
            await _db.SaveChangesAsync(ct);

            var openItems = await _checklists.CountOpenAsync(emp.Id, "Offboarding", ct);
            var message = $"{emp.FullName} ({emp.EmployeeCode}) đã chuyển sang nghỉ việc. {accountNote}"
                + (openItems > 0 ? $" Còn {openItems} việc bàn giao chưa xong." : "");
            foreach (var userId in hrUserIds)
                await NotifyAsync(userId, $"Đã nghỉ việc: {emp.FullName}", message, "Offboarding", emp.Id, $"/hr/employees/{emp.Id}", ct);
        }
        return due.Count;
    }

    /// <summary>Hợp đồng quá ngày kết thúc chuyển "Hết hạn"; hợp đồng của người đã nghỉ chuyển "Đã thanh lý".</summary>
    public async Task<int> CloseOverdueContractsAsync(CancellationToken ct = default)
    {
        var rules = await GetRulesAsync(ct);
        if (!rules.AutoExpireContracts) return 0;

        var today = Today();
        var rows = await _db.Contracts
            .Include(c => c.Employee)
            .Where(c => c.Status == "Active" &&
                        ((c.EndDate != null && c.EndDate < today) ||
                         (c.Employee.Status == "Resigned" && c.Employee.TerminationDate != null && c.Employee.TerminationDate < today)))
            .ToListAsync(ct);
        if (rows.Count == 0) return 0;

        var needRenewal = new List<Contract>();
        foreach (var c in rows)
        {
            var leftOn = c.Employee.Status == "Resigned" ? c.Employee.TerminationDate : null;
            if (leftOn.HasValue && (c.EndDate is null || c.EndDate > leftOn))
            {
                c.Status = "Terminated";
                if (leftOn > c.StartDate) c.EndDate = leftOn;
            }
            else
            {
                c.Status = "Expired";
                var hasNext = await _db.Contracts.AnyAsync(x => x.EmployeeId == c.EmployeeId && x.Id != c.Id
                    && x.StartDate > c.StartDate && (x.Status == "Active" || x.Status == "Draft"), ct);
                if (!hasNext && c.Employee.Status != "Resigned") needRenewal.Add(c);
            }
            c.UpdatedAt = DateTime.UtcNow;
        }
        await _db.SaveChangesAsync(ct);

        if (needRenewal.Count > 0)
        {
            foreach (var userId in await GetUserIdsByRoleAsync(new[] { "HR" }, ct))
                foreach (var c in needRenewal)
                    await NotifyAsync(userId, $"Hợp đồng {c.ContractNumber} đã hết hạn",
                        $"Hợp đồng của {c.Employee.FullName} ({c.Employee.EmployeeCode}) hết hạn ngày {c.EndDate:dd/MM/yyyy} và chưa có hợp đồng mới. Vui lòng gia hạn hoặc làm thủ tục nghỉ việc.",
                        "ContractAlert", c.Id, "/hr/contracts", ct);
        }
        return rows.Count;
    }

    private Task<List<int>> GetUserIdsByRoleAsync(string[] roles, CancellationToken ct) => _db.Users.AsNoTracking()
        .Where(u => u.IsActive).InRole(roles)
        .Select(u => u.Id)
        .ToListAsync(ct);

    private async Task NotifyAsync(int userId, string title, string message, string type, int referenceId, string url, CancellationToken ct)
    {
        var n = new Notification
        {
            UserId = userId,
            Title = title.Length > 200 ? title[..200] : title,
            Message = message.Length > 1000 ? message[..1000] : message,
            Type = type,
            ReferenceId = referenceId,
            ActionUrl = url,
            CreatedAt = DateTime.UtcNow
        };
        _db.Notifications.Add(n);
        await _db.SaveChangesAsync(ct);
        if (_outbox is null) return;
        await _outbox.EnqueueNotificationAsync(userId, new NotificationDto(
            n.Id, n.Title, n.Message, n.Type, n.ReferenceId, n.ActionUrl, n.IsRead, n.CreatedAt), ct);
        await _db.SaveChangesAsync(ct);
    }
}
