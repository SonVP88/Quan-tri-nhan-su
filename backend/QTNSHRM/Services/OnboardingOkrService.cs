using Microsoft.EntityFrameworkCore;
using QTNSHRM.Context;
using QTNSHRM.Data;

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

    public OnboardingOkrService(QTNSHRMDbContext db)
    {
        _db = db;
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

        if (!await _db.OkrObjectives.AnyAsync())
        {
            var firstUser = await _db.Users.OrderBy(u => u.Id).FirstOrDefaultAsync();
            var firstProbation = await _db.ProbationReviews.OrderBy(p => p.Id).FirstOrDefaultAsync();
            if (firstUser != null)
            {
                var obj = new OkrObjective
                {
                    Title = "Hoàn thành mục tiêu thử việc & bàn giao hệ thống HRM",
                    Description = "Mục tiêu trọng tâm gắn kết giữa đánh giá thử việc, công việc hàng ngày và OKR quý.",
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
        var emp = await _db.Employees.FirstOrDefaultAsync(e => e.Id == employeeId)
            ?? throw new KeyNotFoundException("Không tìm thấy nhân viên.");

        var normalizedType = string.Equals(workflowType, "Offboarding", StringComparison.OrdinalIgnoreCase)
            ? "Offboarding"
            : "Onboarding";

        var hrUserId = await _db.Users
            .Where(u => u.IsActive && (u.Role.RoleCode == "HR" || u.Role.RoleCode == "SuperAdmin"))
            .Select(u => (int?)u.Id)
            .FirstOrDefaultAsync() ?? triggeredByUserId;

        var empUserId = await _db.Users
            .Where(u => u.EmployeeId == emp.Id)
            .Select(u => (int?)u.Id)
            .FirstOrDefaultAsync() ?? triggeredByUserId;
        var templates = normalizedType == "Onboarding"
            ? new (string Title, string Category, int? Assignee, int DaysOffset)[]
            {
                ($"[Onboarding] Cấp phát laptop & tài khoản email cho {emp.FullName}", "IT", hrUserId, 1),
                ($"[Onboarding] Hoàn thiện hồ sơ nhân sự & hợp đồng - {emp.FullName}", "HR", hrUserId, 3),
                ($"[Onboarding] Đào tạo hội nhập văn hóa & nội quy - {emp.FullName}", "HR", empUserId, 5),
                ($"[Onboarding] Thiết lập mục tiêu thử việc & OKR 60 ngày - {emp.FullName}", "Manager", empUserId, 7)
            }
            : new (string Title, string Category, int? Assignee, int DaysOffset)[]
            {
                ($"[Offboarding] Bàn giao công việc, mã nguồn & tài liệu - {emp.FullName}", "Manager", empUserId, 3),
                ($"[Offboarding] Thu hồi thiết bị, thẻ từ & khóa tài khoản IT - {emp.FullName}", "IT", hrUserId, 5),
                ($"[Offboarding] Chốt công, phép tồn & quyết toán lương - {emp.FullName}", "HR", hrUserId, 6),
                ($"[Offboarding] Thực hiện Exit Interview - {emp.FullName}", "HR", hrUserId, 7)
            };

        var createdTasks = new List<LifecycleChecklistTask>();
        foreach (var tpl in templates)
        {
            var workTask = new WorkTask
            {
                Title = tpl.Title,
                Description = $"Tự động tạo từ quy trình {normalizedType} cho nhân viên {emp.EmployeeCode} - {emp.FullName}",
                AssigneeId = tpl.Assignee,
                CreatedBy = triggeredByUserId,
                Status = "Todo",
                TaskType = "Task",
                Priority = "High",
                Source = normalizedType,
                DueDate = DateTime.UtcNow.AddDays(tpl.DaysOffset),
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };
            _db.WorkTasks.Add(workTask);
            await _db.SaveChangesAsync();

            var item = new LifecycleChecklistTask
            {
                EmployeeId = emp.Id,
                WorkflowType = normalizedType,
                Title = tpl.Title,
                Category = tpl.Category,
                AssigneeUserId = tpl.Assignee,
                WorkTaskId = workTask.Id,
                IsCompleted = false,
                DueDate = workTask.DueDate,
                CreatedAt = DateTime.UtcNow
            };
            _db.LifecycleChecklistTasks.Add(item);
            createdTasks.Add(item);
        }

        await _db.SaveChangesAsync();
        return new
        {
            employeeId = emp.Id,
            employeeName = emp.FullName,
            workflowType = normalizedType,
            createdCount = createdTasks.Count
        };
    }

    public async Task<List<object>> GetLifecycleTasksAsync(int? employeeId, string? workflowType)
    {
        var query = _db.LifecycleChecklistTasks.AsNoTracking().AsQueryable();
        if (employeeId.HasValue) query = query.Where(t => t.EmployeeId == employeeId.Value);
        if (!string.IsNullOrWhiteSpace(workflowType)) query = query.Where(t => t.WorkflowType == workflowType);

        var rows = await query.OrderByDescending(t => t.Id).Take(100).ToListAsync();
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
            ?? throw new KeyNotFoundException("Không tìm thấy bước quy trình.");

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
            throw new ArgumentException("Tiêu đề OKR không được để trống.");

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
            ?? throw new KeyNotFoundException("Không tìm thấy Key Result.");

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
            ?? throw new KeyNotFoundException("Không tìm thấy OKR.");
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
