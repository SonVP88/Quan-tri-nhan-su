using Microsoft.EntityFrameworkCore;
using QTNSHRM.Context;
using QTNSHRM.Common;
using QTNSHRM.Data;
using QTNSHRM.Models;

namespace QTNSHRM.Services;

public record TriggerLifecycleRequest(int EmployeeId, string WorkflowType = "Onboarding");
public record ToggleLifecycleTaskRequest(bool IsCompleted);
public record CreateOkrKeyResultDto(string Title, decimal TargetValue, decimal CurrentValue, string Unit = "%", int? LinkedTaskId = null);
public record CreateOkrRequest(string Title, string? Description, int? OwnerUserId, int? DepartmentId, string? Cycle, int? ProbationReviewId, List<CreateOkrKeyResultDto>? KeyResults);
public record UpdateKeyResultProgressRequest(decimal CurrentValue);

public interface IOnboardingOkrService
{
    Task EnsureSchemaAsync();
    Task<object> TriggerLifecycleWorkflowAsync(int employeeId, string workflowType, int triggeredByUserId);
    Task<int> CreateChecklistAsync(int employeeId, string workflowType, int? triggeredByUserId, DateOnly anchorDate, string? note = null, CancellationToken ct = default);
    Task<int> StartOnboardingForNewHireAsync(int employeeId, int? triggeredByUserId, CancellationToken ct = default);
    Task<int> CountOpenAsync(int employeeId, string workflowType, CancellationToken ct = default);
    Task CancelOpenChecklistAsync(int employeeId, string workflowType, CancellationToken ct = default);
    Task<List<object>> GetLifecycleTasksAsync(int? employeeId, string? workflowType);
    Task<object> ToggleLifecycleTaskAsync(int id, bool isCompleted);
    Task<List<object>> GetOkrsAsync(string? cycle, int? ownerUserId, int? probationReviewId);
    Task<object> CreateOkrAsync(CreateOkrRequest req, int currentUserId);
    Task<object> UpdateKeyResultProgressAsync(int keyResultId, decimal currentValue);
    Task DeleteOkrAsync(int objectiveId);
    Task<object> GetProbationLinkedSummaryAsync(int probationReviewId);
}

public class OnboardingOkrService : IOnboardingOkrService
{
    private readonly QTNSHRMDbContext _db;
    private readonly ISystemSettingService? _settings;

    public OnboardingOkrService(QTNSHRMDbContext db, ISystemSettingService? settings = null)
    {
        _db = db;
        _settings = settings;
    }

    public async Task EnsureSchemaAsync()
    {
        await _db.Database.ExecuteSqlRawAsync(@"
IF OBJECT_ID('dbo.LifecycleChecklistTasks', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.LifecycleChecklistTasks (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        EmployeeId INT NOT NULL,
        WorkflowType NVARCHAR(20) NOT NULL DEFAULT 'Onboarding',
        Title NVARCHAR(300) NOT NULL,
        Category NVARCHAR(50) NOT NULL DEFAULT 'HR',
        AssigneeUserId INT NULL,
        WorkTaskId INT NULL,
        IsCompleted BIT NOT NULL DEFAULT 0,
        CompletedAt DATETIME2 NULL,
        DueDate DATETIME2 NULL,
        CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
    );
    CREATE INDEX IX_LifecycleChecklistTasks_Employee ON dbo.LifecycleChecklistTasks(EmployeeId, WorkflowType);
END

IF OBJECT_ID('dbo.OkrObjectives', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.OkrObjectives (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        Title NVARCHAR(300) NOT NULL,
        Description NVARCHAR(MAX) NULL,
        OwnerUserId INT NOT NULL,
        DepartmentId INT NULL,
        Cycle NVARCHAR(50) NOT NULL DEFAULT 'Q4-2026',
        Progress DECIMAL(5,2) NOT NULL DEFAULT 0,
        Status NVARCHAR(30) NOT NULL DEFAULT 'Active',
        ProbationReviewId INT NULL,
        CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
    );
    CREATE INDEX IX_OkrObjectives_Owner ON dbo.OkrObjectives(OwnerUserId, Cycle);
END

IF OBJECT_ID('dbo.OkrKeyResults', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.OkrKeyResults (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        ObjectiveId INT NOT NULL,
        Title NVARCHAR(300) NOT NULL,
        TargetValue DECIMAL(18,2) NOT NULL DEFAULT 100,
        CurrentValue DECIMAL(18,2) NOT NULL DEFAULT 0,
        Unit NVARCHAR(30) NOT NULL DEFAULT '%',
        LinkedTaskId INT NULL,
        UpdatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_OkrKeyResults_Objective FOREIGN KEY (ObjectiveId) REFERENCES dbo.OkrObjectives(Id) ON DELETE CASCADE
    );
END
");

        await SeedHistory.RunOnceAsync(_db, "SampleOkr", SeedSampleOkrAsync);
    }

    private async Task SeedSampleOkrAsync()
    {
        if (!await _db.OkrObjectives.AnyAsync())
        {
            var firstUser = await _db.Users.OrderBy(u => u.Id).FirstOrDefaultAsync();
            var firstProbation = await _db.ProbationReviews.OrderBy(p => p.Id).FirstOrDefaultAsync();
            if (firstUser != null)
            {
                var obj = new OkrObjective
                {
                    Title = "Hoàn thành mục tiêu thử việc & bàn giao hệ thống HRM",
                    Description = "Mục tiêu trọng tâm gắn kết giữa đánh giá thử việc, công việc hàng ngày và mục tiêu quý.",
                    OwnerUserId = firstUser.Id,
                    Cycle = "Q4-2026",
                    Progress = 50m,
                    Status = "Active",
                    ProbationReviewId = firstProbation?.Id,
                    KeyResults = new List<OkrKeyResult>
                    {
                        new() { Title = "Hoàn thành 100% tài liệu quy trình nghiệp vụ", TargetValue = 100, CurrentValue = 60, Unit = "%" },
                        new() { Title = "Đạt điểm đánh giá thử việc >= 8.0/10", TargetValue = 10, CurrentValue = 4, Unit = "điểm" }
                    }
                };
                _db.OkrObjectives.Add(obj);
                await _db.SaveChangesAsync();
            }
        }
    }

    public async Task<object> TriggerLifecycleWorkflowAsync(int employeeId, string workflowType, int triggeredByUserId)
    {
        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == employeeId)
            ?? throw new NotFoundException("Không tìm thấy nhân viên.");
        var type = NormalizeType(workflowType);
        var open = await CountOpenAsync(emp.Id, type);
        if (open > 0)
            throw new AppException($"{emp.FullName} đang có {open} việc {(type == "Onboarding" ? "nhận việc" : "nghỉ việc")} chưa xong. Hãy hoàn thành trước khi tạo lại.", 409);

        var today = DateOnly.FromDateTime(VietnamTimeHelper.Now());
        var anchor = type == "Onboarding" ? (emp.HireDate > today ? emp.HireDate : today) : emp.TerminationDate ?? today;
        var created = await CreateChecklistAsync(emp.Id, type, triggeredByUserId, anchor);
        return new { employeeId = emp.Id, employeeName = emp.FullName, workflowType = type, createdCount = created };
    }

    private static string NormalizeType(string? workflowType) =>
        string.Equals(workflowType, "Offboarding", StringComparison.OrdinalIgnoreCase) ? "Offboarding" : "Onboarding";

    private IQueryable<LifecycleChecklistTask> OpenTasks(int employeeId, string workflowType) =>
        _db.LifecycleChecklistTasks.Where(t => t.EmployeeId == employeeId && t.WorkflowType == workflowType && !t.IsCompleted
            && !_db.WorkTasks.Any(w => w.Id == t.WorkTaskId && (w.Status == "Done" || w.Status == "Cancelled")));

    public Task<int> CountOpenAsync(int employeeId, string workflowType, CancellationToken ct = default) =>
        OpenTasks(employeeId, workflowType).CountAsync(ct);

    public async Task CancelOpenChecklistAsync(int employeeId, string workflowType, CancellationToken ct = default)
    {
        var items = await OpenTasks(employeeId, workflowType).ToListAsync(ct);
        var taskIds = items.Where(i => i.WorkTaskId.HasValue).Select(i => i.WorkTaskId!.Value).ToList();
        foreach (var task in await _db.WorkTasks.Where(w => taskIds.Contains(w.Id)).ToListAsync(ct))
        {
            task.Status = "Cancelled";
            task.UpdatedAt = DateTime.UtcNow;
        }
        _db.LifecycleChecklistTasks.RemoveRange(items);
        await _db.SaveChangesAsync(ct);
    }

    /// <summary>
    /// Tạo việc nhận việc khi thêm hồ sơ mới. Bỏ qua người đã vào làm quá 30 ngày (nhập lại hồ sơ cũ).
    /// </summary>
    public async Task<int> StartOnboardingForNewHireAsync(int employeeId, int? triggeredByUserId, CancellationToken ct = default)
    {
        var rules = await GetRulesAsync(ct);
        if (!rules.AutoOnboardingChecklist) return 0;
        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == employeeId, ct);
        var today = DateOnly.FromDateTime(VietnamTimeHelper.Now());
        if (emp is null || emp.Status == "Resigned" || emp.HireDate < today.AddDays(-30)) return 0;
        return await CreateChecklistAsync(employeeId, "Onboarding", triggeredByUserId, emp.HireDate, null, ct);
    }

    private async Task<AutomationRulesSettings> GetRulesAsync(CancellationToken ct) => _settings is null
        ? new AutomationRulesSettings()
        : await _settings.GetAsync<AutomationRulesSettings>(SettingKeys.AutomationRules, ct);

    /// <summary>
    /// Tạo việc theo mẫu trong cấu hình và giao đúng người. Trả về 0 nếu nhân viên đã có danh sách chưa xong.
    /// </summary>
    public async Task<int> CreateChecklistAsync(int employeeId, string workflowType, int? triggeredByUserId, DateOnly anchorDate, string? note = null, CancellationToken ct = default)
    {
        var type = NormalizeType(workflowType);
        if (await CountOpenAsync(employeeId, type, ct) > 0) return 0;

        var emp = await _db.Employees.AsNoTracking().Include(e => e.Department).FirstOrDefaultAsync(e => e.Id == employeeId, ct)
            ?? throw new NotFoundException("Không tìm thấy nhân viên.");
        var rules = await GetRulesAsync(ct);
        var templates = rules.LifecycleTemplates.Where(t => t.WorkflowType == type && !string.IsNullOrWhiteSpace(t.Title)).ToList();
        if (templates.Count == 0) return 0;

        var users = await _db.Users.AsNoTracking()
            .Where(u => u.IsActive)
            .Select(u => new { u.Id, u.EmployeeId, u.Role.RoleCode, Extra = u.ExtraRoles.Where(x => x.Role.IsActive).Select(x => x.Role.RoleCode).ToList() })
            .OrderBy(u => u.Id)
            .ToListAsync(ct);
        var ownUserId = users.FirstOrDefault(u => u.EmployeeId == emp.Id)?.Id;
        int? ByRole(params string[] codes) => codes
            .Select(c => users.FirstOrDefault(u => (u.RoleCode == c || u.Extra.Contains(c)) && u.EmployeeId != emp.Id)?.Id)
            .FirstOrDefault(id => id.HasValue);
        int? ByEmployee(int? id) => id.HasValue && id != emp.Id ? users.FirstOrDefault(u => u.EmployeeId == id)?.Id : null;

        var hrUserId = ByRole("HR", "SuperAdmin");
        var managerUserId = ByEmployee(emp.ManagerId) ?? ByEmployee(emp.Department?.ManagerId) ?? hrUserId;
        int? Resolve(string role) => role switch
        {
            "Employee" => ownUserId ?? managerUserId,
            "Manager" => managerUserId,
            "IT" => ByRole("ITAdmin", "SuperAdmin") ?? hrUserId,
            "CB" => ByRole("CB", "Accountant") ?? hrUserId,
            _ => hrUserId
        };

        var createdBy = users.Any(u => u.Id == triggeredByUserId) ? triggeredByUserId!.Value : hrUserId ?? ownUserId;
        if (createdBy is null) return 0;

        var tomorrow = DateOnly.FromDateTime(VietnamTimeHelper.Now()).AddDays(1);
        var label = type == "Onboarding" ? "Nhận việc" : "Nghỉ việc";
        var now = DateTime.UtcNow;
        var pairs = new List<(LifecycleChecklistTask Item, WorkTask Task)>();
        foreach (var tpl in templates)
        {
            var dueDate = anchorDate.AddDays(tpl.DueDays);
            if (dueDate < tomorrow) dueDate = tomorrow;
            // 17:30 giờ Việt Nam
            var dueUtc = DateTime.SpecifyKind(dueDate.ToDateTime(new TimeOnly(10, 30)), DateTimeKind.Utc);
            var assignee = Resolve(tpl.AssigneeRole);
            var title = $"[{label}] {tpl.Title} - {emp.FullName}";
            var description = $"Tự động tạo từ quy trình {label.ToLowerInvariant()} của {emp.EmployeeCode} - {emp.FullName}.";
            if (!string.IsNullOrWhiteSpace(note) && tpl.AssigneeRole is ("Employee" or "Manager"))
                description += $" Nội dung bàn giao: {note.Trim()}";

            var task = new WorkTask
            {
                Title = title.Length > 300 ? title[..300] : title,
                Description = description,
                AssigneeId = assignee,
                CreatedBy = createdBy.Value,
                Status = "Todo",
                TaskType = "Task",
                Priority = "High",
                Source = type,
                DueDate = dueUtc,
                CreatedAt = now,
                UpdatedAt = now
            };
            _db.WorkTasks.Add(task);
            pairs.Add((new LifecycleChecklistTask
            {
                EmployeeId = emp.Id,
                WorkflowType = type,
                Title = task.Title,
                Category = tpl.AssigneeRole,
                AssigneeUserId = assignee,
                DueDate = dueUtc,
                CreatedAt = now
            }, task));
        }
        await _db.SaveChangesAsync(ct);

        foreach (var (item, task) in pairs)
        {
            item.WorkTaskId = task.Id;
            _db.LifecycleChecklistTasks.Add(item);
        }
        foreach (var group in pairs.Where(p => p.Task.AssigneeId.HasValue && p.Task.AssigneeId != triggeredByUserId).GroupBy(p => p.Task.AssigneeId!.Value))
        {
            _db.Notifications.Add(new Notification
            {
                UserId = group.Key,
                Title = $"Việc mới: {label.ToLowerInvariant()} của {emp.FullName}",
                Message = $"Bạn được giao {group.Count()} việc trong quy trình {label.ToLowerInvariant()} của {emp.FullName}.",
                Type = "Task",
                ReferenceId = group.First().Task.Id,
                ActionUrl = "/tasks",
                CreatedAt = now
            });
        }
        await _db.SaveChangesAsync(ct);
        return pairs.Count;
    }

    public async Task<List<object>> GetLifecycleTasksAsync(int? employeeId, string? workflowType)
    {
        var query = _db.LifecycleChecklistTasks.AsNoTracking().AsQueryable();
        if (employeeId.HasValue) query = query.Where(t => t.EmployeeId == employeeId.Value);
        if (!string.IsNullOrWhiteSpace(workflowType)) query = query.Where(t => t.WorkflowType == workflowType);

        var rows = await query.OrderByDescending(t => t.Id).Take(100).ToListAsync();
        // Việc có thể được hoàn thành ở màn hình Công việc, nên lấy trạng thái từ đó.
        var taskIds = rows.Where(r => r.WorkTaskId.HasValue).Select(r => r.WorkTaskId!.Value).ToList();
        var taskMap = await _db.WorkTasks.AsNoTracking()
            .Where(w => taskIds.Contains(w.Id))
            .ToDictionaryAsync(w => w.Id, w => new { Done = w.Status == "Done", w.CompletedAt });
        foreach (var r in rows)
        {
            if (!r.WorkTaskId.HasValue || !taskMap.TryGetValue(r.WorkTaskId.Value, out var linked)) continue;
            r.IsCompleted = linked.Done;
            r.CompletedAt = linked.Done ? linked.CompletedAt ?? r.CompletedAt : null;
        }
        var empIds = rows.Select(r => r.EmployeeId).Distinct().ToList();
        var empMap = await _db.Employees.AsNoTracking()
            .Where(e => empIds.Contains(e.Id))
            .ToDictionaryAsync(e => e.Id, e => new { e.FullName, e.EmployeeCode });

        var userIds = rows.Where(r => r.AssigneeUserId.HasValue).Select(r => r.AssigneeUserId!.Value).Distinct().ToList();
        var userMap = await _db.Users.AsNoTracking()
            .Include(u => u.Employee)
            .Where(u => userIds.Contains(u.Id))
            .ToDictionaryAsync(u => u.Id, u => u.Employee != null ? u.Employee.FullName : u.Email);

        return rows.Select(r => (object)new
        {
            r.Id,
            r.EmployeeId,
            employeeName = empMap.TryGetValue(r.EmployeeId, out var emp) ? emp.FullName : $"NV#{r.EmployeeId}",
            employeeCode = empMap.TryGetValue(r.EmployeeId, out var emp2) ? emp2.EmployeeCode : "",
            r.WorkflowType,
            r.Title,
            r.Category,
            r.AssigneeUserId,
            assigneeName = r.AssigneeUserId.HasValue && userMap.TryGetValue(r.AssigneeUserId.Value, out var uName) ? uName : null,
            r.WorkTaskId,
            r.IsCompleted,
            r.CompletedAt,
            r.DueDate,
            r.CreatedAt
        }).ToList();
    }

    public async Task<object> ToggleLifecycleTaskAsync(int id, bool isCompleted)
    {
        var item = await _db.LifecycleChecklistTasks.FirstOrDefaultAsync(t => t.Id == id)
            ?? throw new NotFoundException("Không tìm thấy bước quy trình.");

        item.IsCompleted = isCompleted;
        item.CompletedAt = isCompleted ? DateTime.UtcNow : null;

        if (item.WorkTaskId.HasValue)
        {
            var wt = await _db.WorkTasks.FirstOrDefaultAsync(w => w.Id == item.WorkTaskId.Value);
            if (wt != null)
            {
                wt.Status = isCompleted ? "Done" : "Todo";
                wt.CompletedAt = isCompleted ? DateTime.UtcNow : null;
                wt.UpdatedAt = DateTime.UtcNow;
            }
        }

        await _db.SaveChangesAsync();
        return new { item.Id, item.IsCompleted, item.CompletedAt, item.WorkTaskId };
    }

    public async Task<List<object>> GetOkrsAsync(string? cycle, int? ownerUserId, int? probationReviewId)
    {
        var query = _db.OkrObjectives.AsNoTracking().Include(o => o.KeyResults).AsQueryable();
        if (!string.IsNullOrWhiteSpace(cycle)) query = query.Where(o => o.Cycle == cycle);
        if (ownerUserId.HasValue) query = query.Where(o => o.OwnerUserId == ownerUserId.Value);
        if (probationReviewId.HasValue) query = query.Where(o => o.ProbationReviewId == probationReviewId.Value);

        var objs = await query.OrderByDescending(o => o.Id).ToListAsync();
        var userIds = objs.Select(o => o.OwnerUserId).Distinct().ToList();
        var userMap = await _db.Users.AsNoTracking()
            .Include(u => u.Employee)
            .Where(u => userIds.Contains(u.Id))
            .ToDictionaryAsync(u => u.Id, u => u.Employee != null ? u.Employee.FullName : u.Email);

        var taskIds = objs.SelectMany(o => o.KeyResults).Where(kr => kr.LinkedTaskId.HasValue).Select(kr => kr.LinkedTaskId!.Value).Distinct().ToList();
        var taskMap = await _db.WorkTasks.AsNoTracking()
            .Where(t => taskIds.Contains(t.Id))
            .ToDictionaryAsync(t => t.Id, t => new { t.Title, t.Status });

        return objs.Select(o => (object)new
        {
            o.Id,
            o.Title,
            o.Description,
            o.OwnerUserId,
            ownerName = userMap.TryGetValue(o.OwnerUserId, out var uName) ? uName : $"User#{o.OwnerUserId}",
            o.DepartmentId,
            o.Cycle,
            o.Progress,
            o.Status,
            o.ProbationReviewId,
            o.CreatedAt,
            o.UpdatedAt,
            keyResults = o.KeyResults.Select(kr => new
            {
                kr.Id,
                kr.ObjectiveId,
                kr.Title,
                kr.TargetValue,
                kr.CurrentValue,
                kr.Unit,
                kr.LinkedTaskId,
                linkedTaskTitle = kr.LinkedTaskId.HasValue && taskMap.TryGetValue(kr.LinkedTaskId.Value, out var wt) ? wt.Title : null,
                linkedTaskStatus = kr.LinkedTaskId.HasValue && taskMap.TryGetValue(kr.LinkedTaskId.Value, out var wt2) ? wt2.Status : null,
                kr.UpdatedAt
            }).ToList()
        }).ToList();
    }

    public async Task<object> CreateOkrAsync(CreateOkrRequest req, int currentUserId)
    {
        if (string.IsNullOrWhiteSpace(req.Title))
            throw new ArgumentException("Tiêu đề mục tiêu không được để trống.");

        var obj = new OkrObjective
        {
            Title = req.Title.Trim(),
            Description = req.Description?.Trim(),
            OwnerUserId = req.OwnerUserId ?? currentUserId,
            DepartmentId = req.DepartmentId,
            Cycle = string.IsNullOrWhiteSpace(req.Cycle) ? "Q4-2026" : req.Cycle.Trim(),
            ProbationReviewId = req.ProbationReviewId,
            Status = "Active",
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        if (req.KeyResults != null)
        {
            foreach (var kr in req.KeyResults.Where(k => !string.IsNullOrWhiteSpace(k.Title)))
            {
                obj.KeyResults.Add(new OkrKeyResult
                {
                    Title = kr.Title.Trim(),
                    TargetValue = kr.TargetValue <= 0 ? 100 : kr.TargetValue,
                    CurrentValue = kr.CurrentValue < 0 ? 0 : kr.CurrentValue,
                    Unit = string.IsNullOrWhiteSpace(kr.Unit) ? "%" : kr.Unit.Trim(),
                    LinkedTaskId = kr.LinkedTaskId,
                    UpdatedAt = DateTime.UtcNow
                });
            }
        }

        RecalculateObjective(obj);
        _db.OkrObjectives.Add(obj);
        await _db.SaveChangesAsync();

        return new { obj.Id, obj.Title, obj.Progress, obj.Status, obj.Cycle, obj.ProbationReviewId };
    }

    public async Task<object> UpdateKeyResultProgressAsync(int keyResultId, decimal currentValue)
    {
        var kr = await _db.OkrKeyResults.FirstOrDefaultAsync(k => k.Id == keyResultId)
            ?? throw new KeyNotFoundException("Không tìm thấy kết quả then chốt.");

        kr.CurrentValue = currentValue < 0 ? 0 : currentValue;
        kr.UpdatedAt = DateTime.UtcNow;

        var obj = await _db.OkrObjectives.Include(o => o.KeyResults).FirstAsync(o => o.Id == kr.ObjectiveId);
        RecalculateObjective(obj);
        await _db.SaveChangesAsync();

        return new { kr.Id, kr.CurrentValue, objectiveId = obj.Id, objectiveProgress = obj.Progress, objectiveStatus = obj.Status };
    }

    public async Task DeleteOkrAsync(int objectiveId)
    {
        var obj = await _db.OkrObjectives.FirstOrDefaultAsync(o => o.Id == objectiveId)
            ?? throw new KeyNotFoundException("Không tìm thấy mục tiêu.");
        _db.OkrObjectives.Remove(obj);
        await _db.SaveChangesAsync();
    }

    public async Task<object> GetProbationLinkedSummaryAsync(int probationReviewId)
    {
        var review = await _db.ProbationReviews.AsNoTracking().FirstOrDefaultAsync(p => p.Id == probationReviewId)
            ?? throw new KeyNotFoundException("Không tìm thấy phiếu đánh giá thử việc.");

        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == review.EmployeeId);
        var empUserId = await _db.Users.AsNoTracking()
            .Where(u => u.EmployeeId == review.EmployeeId)
            .Select(u => (int?)u.Id)
            .FirstOrDefaultAsync();

        var lifecycleTasks = await _db.LifecycleChecklistTasks.AsNoTracking()
            .Where(t => t.EmployeeId == review.EmployeeId)
            .OrderByDescending(t => t.Id)
            .Select(t => new { t.Id, t.WorkflowType, t.Title, t.Category, t.IsCompleted, t.WorkTaskId, t.DueDate })
            .ToListAsync();

        var workTasks = empUserId.HasValue
            ? await _db.WorkTasks.AsNoTracking()
                .Where(w => w.AssigneeId == empUserId.Value || w.CreatedBy == empUserId.Value)
                .OrderByDescending(w => w.Id)
                .Take(20)
                .Select(w => new { w.Id, w.Title, w.Status, w.Priority, w.DueDate, w.Source })
                .ToListAsync()
            : [];

        var okrs = await _db.OkrObjectives.AsNoTracking()
            .Include(o => o.KeyResults)
            .Where(o => o.ProbationReviewId == probationReviewId || (empUserId.HasValue && o.OwnerUserId == empUserId.Value))
            .OrderByDescending(o => o.Id)
            .Select(o => new
            {
                o.Id,
                o.Title,
                o.Cycle,
                o.Progress,
                o.Status,
                o.ProbationReviewId,
                keyResults = o.KeyResults.Select(k => new { k.Id, k.Title, k.CurrentValue, k.TargetValue, k.Unit, k.LinkedTaskId }).ToList()
            })
            .ToListAsync();

        return new
        {
            probationReviewId = review.Id,
            employeeId = review.EmployeeId,
            employeeName = emp?.FullName ?? $"NV#{review.EmployeeId}",
            probationStatus = review.Status,
            overallScore = review.OverallScore,
            lifecycleTasks,
            workTasks,
            okrs
        };
    }

    private static void RecalculateObjective(OkrObjective obj)
    {
        if (obj.KeyResults.Count == 0)
        {
            obj.Progress = 0;
            obj.Status = "Active";
            obj.UpdatedAt = DateTime.UtcNow;
            return;
        }

        var avg = obj.KeyResults.Average(k =>
        {
            var target = k.TargetValue <= 0 ? 100m : k.TargetValue;
            return Math.Min(100m, Math.Max(0m, (k.CurrentValue / target) * 100m));
        });

        obj.Progress = Math.Round(avg, 2);
        obj.Status = obj.Progress >= 100m ? "Completed" : "Active";
        obj.UpdatedAt = DateTime.UtcNow;
    }
}
