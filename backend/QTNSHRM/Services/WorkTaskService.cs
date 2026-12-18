using System.Data;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Hubs;
using QTNSHRM.Models;
using QTNSHRM.Provider;

namespace QTNSHRM.Services;

public interface IWorkTaskService
{
    Task EnsureSchemaAsync(CancellationToken ct = default);
    Task<WorkHubLookupsDto> GetLookupsAsync(CancellationToken ct = default);

    // Projects & Phases
    Task<List<WorkProjectDto>> GetProjectsAsync(bool includeInactive = false, CancellationToken ct = default);
    Task<WorkProjectDto> CreateProjectAsync(WorkProjectRequest r, CancellationToken ct = default);
    Task<WorkProjectDto> UpdateProjectAsync(int id, WorkProjectRequest r, CancellationToken ct = default);
    Task DeleteProjectAsync(int id, CancellationToken ct = default);
    Task<WorkPhaseDto> AddPhaseAsync(int projectId, WorkPhaseRequest r, CancellationToken ct = default);
    Task<WorkPhaseDto> UpdatePhaseAsync(int projectId, int phaseId, WorkPhaseRequest r, CancellationToken ct = default);
    Task DeletePhaseAsync(int projectId, int phaseId, CancellationToken ct = default);

    // Tasks
    Task<List<WorkTaskDto>> GetTasksAsync(WorkTaskFilter filter, CancellationToken ct = default);
    Task<WorkTaskDetailDto> GetTaskDetailAsync(int id, CancellationToken ct = default);
    Task<WorkTaskDto> CreateTaskAsync(WorkTaskRequest r, CancellationToken ct = default);
    Task<WorkTaskDto> UpdateTaskAsync(int id, WorkTaskRequest r, CancellationToken ct = default);
    Task<WorkTaskDto> ChangeStatusAsync(int id, WorkTaskStatusRequest r, CancellationToken ct = default);
    Task DeleteTaskAsync(int id, CancellationToken ct = default);

    // Comments & Checklist
    Task<WorkTaskCommentDto> AddCommentAsync(int taskId, WorkTaskCommentRequest r, CancellationToken ct = default);
    Task DeleteCommentAsync(int taskId, int commentId, CancellationToken ct = default);
    Task<WorkTaskChecklistItemDto> AddChecklistItemAsync(int taskId, WorkTaskChecklistRequest r, CancellationToken ct = default);
    Task<WorkTaskChecklistItemDto> UpdateChecklistItemAsync(int taskId, int itemId, WorkTaskChecklistRequest r, CancellationToken ct = default);
    Task DeleteChecklistItemAsync(int taskId, int itemId, CancellationToken ct = default);

    // P2.1: Dashboard, Recurring, Automations
    Task<WorkHubDashboardDto> GetDashboardAsync(CancellationToken ct = default);
    Task<WorkTaskDto> TriggerRecurrenceAsync(int id, CancellationToken ct = default);
    Task<List<WorkTaskAutomationDto>> GetAutomationsAsync(CancellationToken ct = default);
    Task<WorkTaskAutomationDto> CreateAutomationAsync(CreateWorkTaskAutomationRequest r, CancellationToken ct = default);
    Task<WorkTaskAutomationDto> ToggleAutomationAsync(int id, CancellationToken ct = default);
    Task DeleteAutomationAsync(int id, CancellationToken ct = default);
}

public class WorkTaskService : IWorkTaskService
{
    private readonly QTNSHRMDbContext _db;
    private readonly ICurrentUserProvider _currentUser;
    private readonly IHubContext<NotificationHub>? _hubContext;

    public WorkTaskService(QTNSHRMDbContext db, ICurrentUserProvider currentUser, IHubContext<NotificationHub>? hubContext = null)
    {
        _db = db;
        _currentUser = currentUser;
        _hubContext = hubContext;
    }

    private int RequireUserId() => _currentUser.UserId ?? throw new UnauthorizedException();

    private bool CanManage()
    {
        var role = _currentUser.Role ?? "";
        return _currentUser.Permissions.Contains(Permissions.TasksManage, StringComparer.OrdinalIgnoreCase)
            || role.Equals("SuperAdmin", StringComparison.OrdinalIgnoreCase);
    }

    public async Task EnsureSchemaAsync(CancellationToken ct = default)
    {
        await EnsureBaseHrmSchemaAsync(ct);

        var statements = new List<string>
        {
            // 1. Create tables if missing
            """
            IF OBJECT_ID('dbo.WorkProjects', 'U') IS NULL
            CREATE TABLE dbo.WorkProjects (
                Id INT IDENTITY(1,1) PRIMARY KEY,
                ProjectCode NVARCHAR(50) NOT NULL UNIQUE,
                Name NVARCHAR(200) NOT NULL,
                Description NVARCHAR(MAX) NULL,
                Status NVARCHAR(30) NOT NULL DEFAULT 'Active',
                Active BIT NOT NULL DEFAULT 1,
                ManagerUserId INT NULL REFERENCES dbo.Users(Id),
                DepartmentId INT NULL REFERENCES dbo.Departments(Id),
                StartDate DATE NULL,
                EndDate DATE NULL,
                CreatedBy INT NULL REFERENCES dbo.Users(Id),
                CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
                UpdatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
            );
            """,
            """
            IF OBJECT_ID('dbo.WorkProjectMembers', 'U') IS NULL
            CREATE TABLE dbo.WorkProjectMembers (
                Id INT IDENTITY(1,1) PRIMARY KEY,
                ProjectId INT NOT NULL REFERENCES dbo.WorkProjects(Id) ON DELETE CASCADE,
                UserId INT NOT NULL REFERENCES dbo.Users(Id),
                Role NVARCHAR(50) NOT NULL DEFAULT 'Member',
                JoinedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
                CONSTRAINT UQ_WorkProjectMembers UNIQUE (ProjectId, UserId)
            );
            """,
            """
            IF OBJECT_ID('dbo.WorkProjectPhases', 'U') IS NULL
            CREATE TABLE dbo.WorkProjectPhases (
                Id INT IDENTITY(1,1) PRIMARY KEY,
                ProjectId INT NOT NULL REFERENCES dbo.WorkProjects(Id) ON DELETE CASCADE,
                Name NVARCHAR(150) NOT NULL,
                SortOrder INT NOT NULL DEFAULT 1,
                Status NVARCHAR(30) NOT NULL DEFAULT 'Active',
                StartDate DATE NULL,
                EndDate DATE NULL,
                CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
            );
            """,
            """
            IF OBJECT_ID('dbo.WorkTasks', 'U') IS NULL
            CREATE TABLE dbo.WorkTasks (
                Id INT IDENTITY(1,1) PRIMARY KEY,
                Title NVARCHAR(300) NOT NULL,
                Description NVARCHAR(MAX) NULL,
                AssigneeId INT NULL REFERENCES dbo.Users(Id),
                CreatedBy INT NOT NULL REFERENCES dbo.Users(Id),
                Status NVARCHAR(30) NOT NULL DEFAULT 'Todo',
                TaskType NVARCHAR(30) NOT NULL DEFAULT 'Task',
                Priority NVARCHAR(20) NOT NULL DEFAULT 'Medium',
                StartDate DATE NULL,
                EndDate DATE NULL,
                Deadline DATE NULL,
                EstimatedHours DECIMAL(6,2) NOT NULL DEFAULT 0,
                ActualHours DECIMAL(6,2) NOT NULL DEFAULT 0,
                ParentTaskId INT NULL REFERENCES dbo.WorkTasks(Id),
                ProjectId INT NULL REFERENCES dbo.WorkProjects(Id),
                PhaseId INT NULL REFERENCES dbo.WorkProjectPhases(Id),
                Source NVARCHAR(50) NOT NULL DEFAULT 'Internal',
                CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
                UpdatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
                CompletedAt DATETIME2 NULL
            );
            """,
            """
            IF OBJECT_ID('dbo.WorkTaskAssignees', 'U') IS NULL
            CREATE TABLE dbo.WorkTaskAssignees (
                Id INT IDENTITY(1,1) PRIMARY KEY,
                TaskId INT NOT NULL REFERENCES dbo.WorkTasks(Id) ON DELETE CASCADE,
                UserId INT NOT NULL REFERENCES dbo.Users(Id),
                Kind NVARCHAR(10) NOT NULL DEFAULT 'Co',
                CONSTRAINT UQ_WorkTaskAssignees UNIQUE (TaskId, UserId, Kind)
            );
            """,
            """
            IF OBJECT_ID('dbo.WorkTaskComments', 'U') IS NULL
            CREATE TABLE dbo.WorkTaskComments (
                Id INT IDENTITY(1,1) PRIMARY KEY,
                TaskId INT NOT NULL REFERENCES dbo.WorkTasks(Id) ON DELETE CASCADE,
                UserId INT NOT NULL REFERENCES dbo.Users(Id),
                Content NVARCHAR(MAX) NOT NULL,
                CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
            );
            """,
            """
            IF OBJECT_ID('dbo.WorkTaskChecklistItems', 'U') IS NULL
            CREATE TABLE dbo.WorkTaskChecklistItems (
                Id INT IDENTITY(1,1) PRIMARY KEY,
                TaskId INT NOT NULL REFERENCES dbo.WorkTasks(Id) ON DELETE CASCADE,
                Title NVARCHAR(300) NOT NULL,
                IsDone BIT NOT NULL DEFAULT 0,
                SortOrder INT NOT NULL DEFAULT 0,
                CreatedBy INT NULL REFERENCES dbo.Users(Id),
                CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
            );
            """,
            """
            IF OBJECT_ID('dbo.WorkTaskHistories', 'U') IS NULL
            CREATE TABLE dbo.WorkTaskHistories (
                Id INT IDENTITY(1,1) PRIMARY KEY,
                TaskId INT NOT NULL REFERENCES dbo.WorkTasks(Id) ON DELETE CASCADE,
                Action NVARCHAR(50) NOT NULL,
                OldValue NVARCHAR(500) NULL,
                NewValue NVARCHAR(500) NULL,
                ChangedBy INT NOT NULL REFERENCES dbo.Users(Id),
                CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
            );
            """,

            // 2. Auto-add missing columns on existing tables (safe idempotent migrations)
            EnsureColumnSql("Positions", "PermissionsJson", "NVARCHAR(MAX) NULL"),
            EnsureColumnSql("Positions", "DataScope", "NVARCHAR(30) NOT NULL DEFAULT 'Self'"),

            EnsureColumnSql("WorkProjects", "Description", "NVARCHAR(MAX) NULL"),
            EnsureColumnSql("WorkProjects", "Status", "NVARCHAR(30) NOT NULL DEFAULT 'Active'"),
            EnsureColumnSql("WorkProjects", "Active", "BIT NOT NULL DEFAULT 1"),
            EnsureColumnSql("WorkProjects", "ManagerUserId", "INT NULL REFERENCES dbo.Users(Id)"),
            EnsureColumnSql("WorkProjects", "DepartmentId", "INT NULL REFERENCES dbo.Departments(Id)"),
            EnsureColumnSql("WorkProjects", "StartDate", "DATE NULL"),
            EnsureColumnSql("WorkProjects", "EndDate", "DATE NULL"),
            EnsureColumnSql("WorkProjects", "CreatedBy", "INT NULL REFERENCES dbo.Users(Id)"),
            EnsureColumnSql("WorkProjects", "UpdatedAt", "DATETIME2 NOT NULL DEFAULT GETUTCDATE()"),

            EnsureColumnSql("WorkProjectMembers", "Role", "NVARCHAR(50) NOT NULL DEFAULT 'Member'"),
            EnsureColumnSql("WorkProjectMembers", "JoinedAt", "DATETIME2 NOT NULL DEFAULT GETUTCDATE()"),

            EnsureColumnSql("WorkProjectPhases", "SortOrder", "INT NOT NULL DEFAULT 1"),
            EnsureColumnSql("WorkProjectPhases", "Status", "NVARCHAR(30) NOT NULL DEFAULT 'Active'"),
            EnsureColumnSql("WorkProjectPhases", "StartDate", "DATE NULL"),
            EnsureColumnSql("WorkProjectPhases", "EndDate", "DATE NULL"),

            EnsureColumnSql("WorkTasks", "Description", "NVARCHAR(MAX) NULL"),
            EnsureColumnSql("WorkTasks", "AssigneeId", "INT NULL REFERENCES dbo.Users(Id)"),
            EnsureColumnSql("WorkTasks", "Status", "NVARCHAR(30) NOT NULL DEFAULT 'Todo'"),
            EnsureColumnSql("WorkTasks", "TaskType", "NVARCHAR(30) NOT NULL DEFAULT 'Task'"),
            EnsureColumnSql("WorkTasks", "Priority", "NVARCHAR(20) NOT NULL DEFAULT 'Medium'"),
            EnsureColumnSql("WorkTasks", "StartDate", "DATE NULL"),
            EnsureColumnSql("WorkTasks", "EndDate", "DATE NULL"),
            EnsureColumnSql("WorkTasks", "Deadline", "DATE NULL"),
            EnsureColumnSql("WorkTasks", "EstimatedHours", "DECIMAL(6,2) NOT NULL DEFAULT 0"),
            EnsureColumnSql("WorkTasks", "ActualHours", "DECIMAL(6,2) NOT NULL DEFAULT 0"),
            EnsureColumnSql("WorkTasks", "ParentTaskId", "INT NULL REFERENCES dbo.WorkTasks(Id)"),
            EnsureColumnSql("WorkTasks", "ProjectId", "INT NULL REFERENCES dbo.WorkProjects(Id)"),
            EnsureColumnSql("WorkTasks", "PhaseId", "INT NULL REFERENCES dbo.WorkProjectPhases(Id)"),
            EnsureColumnSql("WorkTasks", "Source", "NVARCHAR(50) NOT NULL DEFAULT 'Internal'"),
            EnsureColumnSql("WorkTasks", "FollowerUserIdsJson", "NVARCHAR(MAX) NULL"),
            EnsureColumnSql("WorkTasks", "SourceRoomId", "INT NULL"),
            EnsureColumnSql("WorkTasks", "SourceMessageId", "INT NULL"),
            EnsureColumnSql("WorkTasks", "DueDate", "DATETIME2 NULL"),
            EnsureColumnSql("WorkTasks", "ReminderSentAt", "DATETIME2 NULL"),
            EnsureColumnSql("WorkTasks", "UpdatedAt", "DATETIME2 NOT NULL DEFAULT GETUTCDATE()"),
            EnsureColumnSql("WorkTasks", "CompletedAt", "DATETIME2 NULL"),
            EnsureColumnSql("WorkTasks", "RecurrenceRule", "NVARCHAR(50) NULL"),
            EnsureColumnSql("WorkTasks", "RecurrenceInterval", "INT NOT NULL DEFAULT 1"),
            EnsureColumnSql("WorkTasks", "NextRecurrenceAt", "DATETIME2 NULL"),
            EnsureColumnSql("WorkTasks", "CustomFieldsJson", "NVARCHAR(MAX) NULL"),
            """
            IF OBJECT_ID('dbo.WorkTaskAutomations', 'U') IS NULL
            BEGIN
                CREATE TABLE dbo.WorkTaskAutomations (
                    Id INT IDENTITY(1,1) PRIMARY KEY,
                    Name NVARCHAR(200) NOT NULL,
                    TriggerEvent NVARCHAR(50) NOT NULL DEFAULT 'StatusChanged',
                    ConditionStatus NVARCHAR(30) NULL,
                    ActionType NVARCHAR(50) NOT NULL DEFAULT 'NotifyAssignee',
                    ActionPayloadJson NVARCHAR(MAX) NULL,
                    IsActive BIT NOT NULL DEFAULT 1,
                    CreatedByUserId INT NULL,
                    CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
                );
                INSERT INTO dbo.WorkTaskAutomations (Name, TriggerEvent, ConditionStatus, ActionType, IsActive)
                VALUES (N'Tự thông báo khi công việc chuyển sang Review', N'StatusChanged', N'Review', N'NotifyCreator', 1);
            END
            """,
            """
            IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_WorkTasks_Assignee_Status_DueDate' AND object_id = OBJECT_ID('dbo.WorkTasks'))
            CREATE NONCLUSTERED INDEX IX_WorkTasks_Assignee_Status_DueDate ON dbo.WorkTasks(AssigneeId, Status, DueDate);
            """,
            """
            IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_WorkTasks_SourceMessageId' AND object_id = OBJECT_ID('dbo.WorkTasks'))
            CREATE NONCLUSTERED INDEX IX_WorkTasks_SourceMessageId ON dbo.WorkTasks(SourceMessageId) WHERE SourceMessageId IS NOT NULL;
            """,
            """
            IF NOT EXISTS (SELECT 1 FROM dbo.WorkTasks)
               AND EXISTS (SELECT 1 FROM dbo.Users WHERE Id = 1)
            BEGIN
                DECLARE @empUid INT = COALESCE((SELECT TOP 1 Id FROM dbo.Users WHERE Id > 1 AND IsActive = 1 ORDER BY Id), 1);
                INSERT INTO dbo.WorkTasks (Title, Description, AssigneeId, CreatedBy, Status, Priority, DueDate, Deadline, Source, CreatedAt, UpdatedAt)
                VALUES
                (N'Hoàn thiện báo cáo nhân sự tuần', N'Tổng hợp số liệu biến động nhân sự và chuyên cần tuần này', @empUid, 1, N'Todo', N'High', DATEADD(MINUTE, 90, GETUTCDATE()), CAST(GETUTCDATE() AS DATE), N'Chat', GETUTCDATE(), GETUTCDATE()),
                (N'Rà soát hồ sơ thử việc tháng 12', N'Kiểm tra đánh giá thử việc cho nhân viên mới', @empUid, 1, N'InProgress', N'Medium', DATEADD(DAY, 2, GETUTCDATE()), DATEADD(DAY, 2, CAST(GETUTCDATE() AS DATE)), N'Internal', GETUTCDATE(), GETUTCDATE()),
                (N'Cập nhật nội quy làm việc từ xa', N'Ban hành quy chế WFH mới trên cổng nội bộ', 1, 1, N'Done', N'Low', DATEADD(DAY, -1, GETUTCDATE()), DATEADD(DAY, -1, CAST(GETUTCDATE() AS DATE)), N'Internal', DATEADD(DAY, -3, GETUTCDATE()), GETUTCDATE());
            END
            """,

            EnsureColumnSql("WorkTaskAssignees", "Kind", "NVARCHAR(10) NOT NULL DEFAULT 'Co'"),

            EnsureColumnSql("WorkTaskChecklistItems", "IsDone", "BIT NOT NULL DEFAULT 0"),
            EnsureColumnSql("WorkTaskChecklistItems", "SortOrder", "INT NOT NULL DEFAULT 0"),
            EnsureColumnSql("WorkTaskChecklistItems", "CreatedBy", "INT NULL REFERENCES dbo.Users(Id)"),

            // 1b. Bảo mật phiên & DataScope mặc định (chạy sớm trước các EnsureSchema khác)
            """
            IF OBJECT_ID('dbo.OutboxMessages', 'U') IS NULL
            CREATE TABLE dbo.OutboxMessages (
                Id              BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY,
                Type            NVARCHAR(50)      NOT NULL,
                PayloadJson     NVARCHAR(MAX)     NOT NULL,
                Status          NVARCHAR(20)      NOT NULL CONSTRAINT DF_OutboxMessages_Status DEFAULT (N'Pending'),
                Attempts        INT               NOT NULL CONSTRAINT DF_OutboxMessages_Attempts DEFAULT (0),
                NextAttemptAt   DATETIME2         NULL,
                CreatedAt       DATETIME2         NOT NULL CONSTRAINT DF_OutboxMessages_CreatedAt DEFAULT (SYSUTCDATETIME()),
                ProcessedAt     DATETIME2         NULL,
                LastError       NVARCHAR(1000)    NULL
            );
            IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_OutboxMessages_Status_NextAttemptAt' AND object_id = OBJECT_ID('dbo.OutboxMessages'))
            CREATE NONCLUSTERED INDEX IX_OutboxMessages_Status_NextAttemptAt ON dbo.OutboxMessages(Status, NextAttemptAt, Id);
            IF EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = 'UQ_ApprovalSteps_Request_Order' AND parent_object_id = OBJECT_ID('dbo.ApprovalSteps'))
                ALTER TABLE dbo.ApprovalSteps DROP CONSTRAINT UQ_ApprovalSteps_Request_Order;
            IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_ApprovalSteps_Request_Order' AND object_id = OBJECT_ID('dbo.ApprovalSteps'))
                CREATE NONCLUSTERED INDEX IX_ApprovalSteps_Request_Order ON dbo.ApprovalSteps(ApprovalRequestId, StepOrder);
            IF COL_LENGTH('dbo.Users', 'TokenVersion') IS NULL
                ALTER TABLE dbo.Users ADD TokenVersion INT NOT NULL CONSTRAINT DF_Users_TokenVersion DEFAULT (0);
            UPDATE dbo.Roles
            SET DataScope = CASE RoleCode
                WHEN N'SuperAdmin' THEN N'All'
                WHEN N'HR' THEN N'All'
                WHEN N'CB' THEN N'All'
                WHEN N'Manager' THEN N'DepartmentSubtree'
                WHEN N'Employee' THEN N'Self'
                WHEN N'Director' THEN N'All'
                WHEN N'Accountant' THEN N'All'
                WHEN N'Leader' THEN N'DepartmentSubtree'
                WHEN N'ITAdmin' THEN N'All'
                ELSE DataScope
            END
            WHERE PermissionsJson IS NULL AND DataScope = N'Self'
              AND RoleCode IN (N'SuperAdmin', N'HR', N'CB', N'Manager', N'Employee', N'Director', N'Accountant', N'Leader', N'ITAdmin');
            """,

            // 2b. Ensure additional default roles exist (custom roles can be added in Admin Console)
            """
            IF NOT EXISTS (SELECT 1 FROM dbo.Roles WHERE RoleCode = N'Director')
            INSERT INTO dbo.Roles (RoleCode, RoleName, Description, DataScope, IsActive, CreatedAt)
            VALUES (N'Director', N'Giám đốc', N'Phê duyệt đơn từ, xem phân tích và phê duyệt bảng lương', N'All', 1, SYSUTCDATETIME());
            """,
            """
            IF NOT EXISTS (SELECT 1 FROM dbo.Roles WHERE RoleCode = N'Accountant')
            INSERT INTO dbo.Roles (RoleCode, RoleName, Description, DataScope, IsActive, CreatedAt)
            VALUES (N'Accountant', N'Kế toán trưởng', N'Quản lý và phê duyệt bảng lương, chấm công, xác nhận chi tiền', N'All', 1, SYSUTCDATETIME());
            """,
            """
            IF NOT EXISTS (SELECT 1 FROM dbo.Roles WHERE RoleCode = N'Leader')
            INSERT INTO dbo.Roles (RoleCode, RoleName, Description, DataScope, IsActive, CreatedAt)
            VALUES (N'Leader', N'Trưởng nhóm', N'Duyệt đơn từ, quản lý công việc nhóm', N'DepartmentSubtree', 1, SYSUTCDATETIME());
            """,
            """
            IF NOT EXISTS (SELECT 1 FROM dbo.Roles WHERE RoleCode = N'ITAdmin')
            INSERT INTO dbo.Roles (RoleCode, RoleName, Description, DataScope, IsActive, CreatedAt)
            VALUES (N'ITAdmin', N'IT / Quản trị hệ thống', N'Cấu hình hệ thống, phân quyền và nhật ký', N'All', 1, SYSUTCDATETIME());
            """,

            // 3. Auto-create missing indexes
            EnsureIndexSql("WorkTasks", "IX_WorkTasks_ProjectId", "ProjectId"),
            EnsureIndexSql("WorkTasks", "IX_WorkTasks_AssigneeId", "AssigneeId"),
            EnsureIndexSql("WorkTasks", "IX_WorkTasks_ParentTaskId", "ParentTaskId"),
            EnsureIndexSql("WorkTasks", "IX_WorkTasks_Status", "Status")
        };

        foreach (var sql in statements)
        {
            await _db.Database.ExecuteSqlRawAsync(sql, ct);
        }
    }

    private async Task EnsureBaseHrmSchemaAsync(CancellationToken ct)
    {
        var conn = _db.Database.GetDbConnection();
        var shouldClose = conn.State != ConnectionState.Open;
        if (shouldClose) await conn.OpenAsync(ct);

        try
        {
            await using (var checkCmd = conn.CreateCommand())
            {
                checkCmd.CommandText = "SELECT CASE WHEN OBJECT_ID('dbo.Users', 'U') IS NULL THEN 0 ELSE 1 END";
                var exists = Convert.ToInt32(await checkCmd.ExecuteScalarAsync(ct)) == 1;
                if (exists) return;
            }

            var candidates = new[]
            {
                Path.Combine(AppContext.BaseDirectory, "database", "init_lark_hrm.sql"),
                Path.GetFullPath(Path.Combine(Directory.GetCurrentDirectory(), "..", "..", "database", "init_lark_hrm.sql")),
                Path.GetFullPath(Path.Combine(Directory.GetCurrentDirectory(), "database", "init_lark_hrm.sql"))
            };
            var scriptPath = candidates.FirstOrDefault(File.Exists)
                ?? throw new FileNotFoundException("Không tìm thấy file database/init_lark_hrm.sql để khởi tạo database.");

            var sql = await File.ReadAllTextAsync(scriptPath, ct);

            // Strip USE master / CREATE DATABASE LarkHRM / USE LarkHRM so it executes in the configured DB (e.g. QLNS)
            var markerIdx = sql.IndexOf("SET NOCOUNT ON;", StringComparison.OrdinalIgnoreCase);
            if (markerIdx > 0)
                sql = sql[markerIdx..];

            // Ensure default seed password hash matches 'Admin@123'
            var adminHash = BCrypt.Net.BCrypt.HashPassword("Admin@123", workFactor: 11);
            sql = Regex.Replace(
                sql,
                @"DECLARE\s+@DefaultPasswordHash\s+NVARCHAR\(255\)\s*=\s*N'[^']*';",
                $"DECLARE @DefaultPasswordHash NVARCHAR(255) = N'{adminHash}';",
                RegexOptions.IgnoreCase);

            var batches = Regex.Split(sql, @"^\s*GO\s*$", RegexOptions.Multiline | RegexOptions.IgnoreCase);
            foreach (var batch in batches)
            {
                var trimmed = batch.Trim();
                if (string.IsNullOrWhiteSpace(trimmed)) continue;

                await using var cmd = conn.CreateCommand();
                cmd.CommandText = trimmed;
                cmd.CommandTimeout = 120;
                await cmd.ExecuteNonQueryAsync(ct);
            }
        }
        finally
        {
            if (shouldClose && conn.State == ConnectionState.Open)
                await conn.CloseAsync();
        }
    }

    private static string EnsureColumnSql(string table, string column, string definition) =>
        $"IF COL_LENGTH('dbo.{table}', '{column}') IS NULL ALTER TABLE dbo.{table} ADD {column} {definition};";

    private static string EnsureIndexSql(string table, string indexName, string columns) =>
        $"IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = '{indexName}' AND object_id = OBJECT_ID('dbo.{table}')) CREATE INDEX {indexName} ON dbo.{table}({columns});";

    public async Task<WorkHubLookupsDto> GetLookupsAsync(CancellationToken ct = default)
    {
        var userId = RequireUserId();
        var users = await LoadUserDtosAsync(ct);
        var projects = await GetProjectsAsync(includeInactive: false, ct);
        var departments = await _db.Departments
            .AsNoTracking()
            .Where(d => d.IsActive)
            .OrderBy(d => d.DepartmentName)
            .Select(d => (object)new { d.Id, d.DepartmentCode, d.DepartmentName })
            .ToListAsync(ct);

        return new WorkHubLookupsDto
        {
            Users = users,
            Projects = projects,
            Departments = departments,
            CanManage = CanManage(),
            CurrentUserId = userId
        };
    }

    // =========================================================================
    // Projects & Phases
    // =========================================================================

    public async Task<List<WorkProjectDto>> GetProjectsAsync(bool includeInactive = false, CancellationToken ct = default)
    {
        RequireUserId();
        var query = _db.WorkProjects
            .AsNoTracking()
            .Include(p => p.Department)
            .Include(p => p.Members)
            .Include(p => p.Phases)
            .AsQueryable();

        if (!includeInactive)
            query = query.Where(p => p.Active);

        var projects = await query.OrderByDescending(p => p.CreatedAt).ToListAsync(ct);
        var userMap = (await LoadUserDtosAsync(ct)).ToDictionary(u => u.Id);

        var taskStats = await _db.WorkTasks
            .AsNoTracking()
            .Where(t => t.ProjectId != null)
            .GroupBy(t => new { t.ProjectId, t.PhaseId })
            .Select(g => new PhaseTaskStat(
                g.Key.ProjectId,
                g.Key.PhaseId,
                g.Count(),
                g.Count(x => x.Status == "Done")))
            .ToListAsync(ct);

        return projects.Select(p => MapProject(p, userMap, taskStats.Where(s => s.ProjectId == p.Id).ToList())).ToList();
    }

    public async Task<WorkProjectDto> CreateProjectAsync(WorkProjectRequest r, CancellationToken ct = default)
    {
        var userId = RequireUserId();
        if (!CanManage())
            throw new ForbiddenException("Chỉ Quản lý, HR hoặc Admin mới được tạo dự án.");

        var code = (r.ProjectCode ?? "").Trim().ToUpperInvariant();
        var name = (r.Name ?? "").Trim(); 
        if (string.IsNullOrWhiteSpace(code)) throw new AppException("Vui lòng nhập mã dự án.");
        if (string.IsNullOrWhiteSpace(name)) throw new AppException("Vui lòng nhập tên dự án.");

        if (await _db.WorkProjects.AnyAsync(p => p.ProjectCode == code, ct))
            throw new AppException($"Mã dự án \"{code}\" đã tồn tại.");

        var status = string.IsNullOrWhiteSpace(r.Status) ? "Active" : r.Status.Trim();
        if (!WorkTaskConst.ProjectStatuses.Contains(status))
            throw new AppException("Trạng thái dự án không hợp lệ.");

        var now = DateTime.UtcNow;
        var project = new WorkProject
        {
            ProjectCode = code,
            Name = name,
            Description = r.Description?.Trim(),
            Status = status,
            Active = r.Active ?? true,
            ManagerUserId = r.ManagerUserId ?? userId,
            DepartmentId = r.DepartmentId,
            StartDate = r.StartDate,
            EndDate = r.EndDate,
            CreatedBy = userId,
            CreatedAt = now,
            UpdatedAt = now
        };

        var memberIds = (r.MemberUserIds ?? []).Where(id => id > 0).Distinct().ToList();
        if (project.ManagerUserId is int mgrId && !memberIds.Contains(mgrId))
            memberIds.Insert(0, mgrId);

        foreach (var uid in memberIds)
        {
            project.Members.Add(new WorkProjectMember
            {
                UserId = uid,
                Role = uid == project.ManagerUserId ? "Manager" : "Member",
                JoinedAt = now
            });
        }

        if (r.InitialPhases is { Count: > 0 })
        {
            var order = 1;
            foreach (var phaseName in r.InitialPhases.Select(x => x.Trim()).Where(x => x.Length > 0))
            {
                project.Phases.Add(new WorkProjectPhase
                {
                    Name = phaseName,
                    SortOrder = order++,
                    Status = "Active",
                    CreatedAt = now
                });
            }
        }

        _db.WorkProjects.Add(project);
        await _db.SaveChangesAsync(ct);

        return (await GetProjectsAsync(includeInactive: true, ct)).First(p => p.Id == project.Id);
    }

    public async Task<WorkProjectDto> UpdateProjectAsync(int id, WorkProjectRequest r, CancellationToken ct = default)
    {
        var userId = RequireUserId();
        var project = await _db.WorkProjects
            .Include(p => p.Members)
            .Include(p => p.Phases)
            .FirstOrDefaultAsync(p => p.Id == id, ct)
            ?? throw new NotFoundException("Không tìm thấy dự án.");

        if (!CanManage() && project.ManagerUserId != userId)
            throw new ForbiddenException("Bạn không có quyền sửa dự án này.");

        var code = (r.ProjectCode ?? "").Trim().ToUpperInvariant();
        var name = (r.Name ?? "").Trim();
        if (string.IsNullOrWhiteSpace(code)) throw new AppException("Vui lòng nhập mã dự án.");
        if (string.IsNullOrWhiteSpace(name)) throw new AppException("Vui lòng nhập tên dự án.");

        if (await _db.WorkProjects.AnyAsync(p => p.Id != id && p.ProjectCode == code, ct))
            throw new AppException($"Mã dự án \"{code}\" đã tồn tại.");

        if (!string.IsNullOrWhiteSpace(r.Status) && !WorkTaskConst.ProjectStatuses.Contains(r.Status.Trim()))
            throw new AppException("Trạng thái dự án không hợp lệ.");

        project.ProjectCode = code;
        project.Name = name;
        project.Description = r.Description?.Trim();
        if (!string.IsNullOrWhiteSpace(r.Status)) project.Status = r.Status.Trim();
        if (r.Active.HasValue) project.Active = r.Active.Value;
        project.ManagerUserId = r.ManagerUserId ?? project.ManagerUserId;
        project.DepartmentId = r.DepartmentId;
        project.StartDate = r.StartDate;
        project.EndDate = r.EndDate;
        project.UpdatedAt = DateTime.UtcNow;

        if (r.MemberUserIds != null)
        {
            var nextIds = r.MemberUserIds.Where(uid => uid > 0).Distinct().ToList();
            if (project.ManagerUserId is int mgrId && !nextIds.Contains(mgrId))
                nextIds.Add(mgrId);

            var toRemove = project.Members.Where(m => !nextIds.Contains(m.UserId)).ToList();
            foreach (var rem in toRemove) _db.WorkProjectMembers.Remove(rem);

            var existingIds = project.Members.Select(m => m.UserId).ToHashSet();
            foreach (var uid in nextIds)
            {
                if (!existingIds.Contains(uid))
                {
                    project.Members.Add(new WorkProjectMember
                    {
                        ProjectId = project.Id,
                        UserId = uid,
                        Role = uid == project.ManagerUserId ? "Manager" : "Member",
                        JoinedAt = DateTime.UtcNow
                    });
                }
            }
        }

        await _db.SaveChangesAsync(ct);
        return (await GetProjectsAsync(includeInactive: true, ct)).First(p => p.Id == project.Id);
    }

    public async Task DeleteProjectAsync(int id, CancellationToken ct = default)
    {
        RequireUserId();
        if (!CanManage())
            throw new ForbiddenException("Chỉ Quản lý, HR hoặc Admin mới được xoá dự án.");

        var project = await _db.WorkProjects.FirstOrDefaultAsync(p => p.Id == id, ct)
            ?? throw new NotFoundException("Không tìm thấy dự án.");

        var hasTasks = await _db.WorkTasks.AnyAsync(t => t.ProjectId == id, ct);
        if (hasTasks)
        {
            project.Active = false;
            project.UpdatedAt = DateTime.UtcNow;
        }
        else
        {
            _db.WorkProjects.Remove(project);
        }

        await _db.SaveChangesAsync(ct);
    }

    public async Task<WorkPhaseDto> AddPhaseAsync(int projectId, WorkPhaseRequest r, CancellationToken ct = default)
    {
        var userId = RequireUserId();
        var project = await _db.WorkProjects.Include(p => p.Phases).FirstOrDefaultAsync(p => p.Id == projectId, ct)
            ?? throw new NotFoundException("Không tìm thấy dự án.");

        if (!CanManage() && project.ManagerUserId != userId)
            throw new ForbiddenException("Bạn không có quyền thêm giai đoạn cho dự án này.");

        var name = (r.Name ?? "").Trim();
        if (string.IsNullOrWhiteSpace(name)) throw new AppException("Vui lòng nhập tên giai đoạn.");

        var maxOrder = project.Phases.Any() ? project.Phases.Max(p => p.SortOrder) : 0;
        var phase = new WorkProjectPhase
        {
            ProjectId = projectId,
            Name = name,
            SortOrder = r.SortOrder ?? (maxOrder + 1),
            Status = string.IsNullOrWhiteSpace(r.Status) ? "Active" : r.Status.Trim(),
            StartDate = r.StartDate,
            EndDate = r.EndDate,
            CreatedAt = DateTime.UtcNow
        };

        _db.WorkProjectPhases.Add(phase);
        await _db.SaveChangesAsync(ct);

        return new WorkPhaseDto
        {
            Id = phase.Id,
            ProjectId = phase.ProjectId,
            Name = phase.Name,
            SortOrder = phase.SortOrder,
            Status = phase.Status,
            StartDate = phase.StartDate,
            EndDate = phase.EndDate
        };
    }

    public async Task<WorkPhaseDto> UpdatePhaseAsync(int projectId, int phaseId, WorkPhaseRequest r, CancellationToken ct = default)
    {
        var userId = RequireUserId();
        var project = await _db.WorkProjects.FirstOrDefaultAsync(p => p.Id == projectId, ct)
            ?? throw new NotFoundException("Không tìm thấy dự án.");

        if (!CanManage() && project.ManagerUserId != userId)
            throw new ForbiddenException("Bạn không có quyền sửa giai đoạn này.");

        var phase = await _db.WorkProjectPhases.FirstOrDefaultAsync(p => p.Id == phaseId && p.ProjectId == projectId, ct)
            ?? throw new NotFoundException("Không tìm thấy giai đoạn.");

        if (!string.IsNullOrWhiteSpace(r.Name)) phase.Name = r.Name.Trim();
        if (r.SortOrder.HasValue) phase.SortOrder = r.SortOrder.Value;
        if (!string.IsNullOrWhiteSpace(r.Status)) phase.Status = r.Status.Trim();
        phase.StartDate = r.StartDate;
        phase.EndDate = r.EndDate;

        await _db.SaveChangesAsync(ct);

        return new WorkPhaseDto
        {
            Id = phase.Id,
            ProjectId = phase.ProjectId,
            Name = phase.Name,
            SortOrder = phase.SortOrder,
            Status = phase.Status,
            StartDate = phase.StartDate,
            EndDate = phase.EndDate
        };
    }

    public async Task DeletePhaseAsync(int projectId, int phaseId, CancellationToken ct = default)
    {
        var userId = RequireUserId();
        var project = await _db.WorkProjects.FirstOrDefaultAsync(p => p.Id == projectId, ct)
            ?? throw new NotFoundException("Không tìm thấy dự án.");

        if (!CanManage() && project.ManagerUserId != userId)
            throw new ForbiddenException("Bạn không có quyền xoá giai đoạn này.");

        var phase = await _db.WorkProjectPhases.FirstOrDefaultAsync(p => p.Id == phaseId && p.ProjectId == projectId, ct)
            ?? throw new NotFoundException("Không tìm thấy giai đoạn.");

        var hasTasks = await _db.WorkTasks.AnyAsync(t => t.PhaseId == phaseId, ct);
        if (hasTasks)
            throw new AppException("Giai đoạn đang có task, hãy chuyển task sang giai đoạn khác trước khi xoá.");

        _db.WorkProjectPhases.Remove(phase);
        await _db.SaveChangesAsync(ct);
    }

    // =========================================================================
    // Tasks
    // =========================================================================

    public async Task<List<WorkTaskDto>> GetTasksAsync(WorkTaskFilter filter, CancellationToken ct = default)
    {
        var userId = RequireUserId();

        var query = _db.WorkTasks
            .AsNoTracking()
            .Include(t => t.Project)
            .Include(t => t.Phase)
            .Include(t => t.ParentTask)
            .Include(t => t.TaskAssignees)
            .Include(t => t.SubTasks)
            .Include(t => t.Comments)
            .Include(t => t.ChecklistItems)
            .AsQueryable();

        if (string.Equals(filter.Scope, "mine", StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(t => t.AssigneeId == userId || t.TaskAssignees.Any(a => a.UserId == userId));
        }
        else if (string.Equals(filter.Scope, "created", StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(t => t.CreatedBy == userId);
        }

        if (filter.ProjectId.HasValue) query = query.Where(t => t.ProjectId == filter.ProjectId.Value);
        if (filter.PhaseId.HasValue) query = query.Where(t => t.PhaseId == filter.PhaseId.Value);
        if (filter.AssigneeId.HasValue)
            query = query.Where(t => t.AssigneeId == filter.AssigneeId.Value || t.TaskAssignees.Any(a => a.UserId == filter.AssigneeId.Value && a.Kind == "Co"));
        if (!string.IsNullOrWhiteSpace(filter.Status)) query = query.Where(t => t.Status == filter.Status);
        if (!string.IsNullOrWhiteSpace(filter.TaskType)) query = query.Where(t => t.TaskType == filter.TaskType);
        if (!string.IsNullOrWhiteSpace(filter.Priority)) query = query.Where(t => t.Priority == filter.Priority);
        if (!string.IsNullOrWhiteSpace(filter.Q))
        {
            var q = filter.Q.Trim();
            query = query.Where(t => t.Title.Contains(q) || (t.Description != null && t.Description.Contains(q)));
        }

        var tasks = await query.OrderByDescending(t => t.UpdatedAt).ToListAsync(ct);
        var userMap = (await LoadUserDtosAsync(ct)).ToDictionary(u => u.Id);
        var today = DateOnly.FromDateTime(VietnamTimeHelper.Now());

        return tasks.Select(t => MapTask(t, userMap, today)).ToList();
    }

    public async Task<WorkTaskDetailDto> GetTaskDetailAsync(int id, CancellationToken ct = default)
    {
        RequireUserId();
        var task = await _db.WorkTasks
            .AsNoTracking()
            .Include(t => t.Project)
            .Include(t => t.Phase)
            .Include(t => t.ParentTask)
            .Include(t => t.TaskAssignees)
            .Include(t => t.SubTasks).ThenInclude(s => s.TaskAssignees)
            .Include(t => t.SubTasks).ThenInclude(s => s.SubTasks)
            .Include(t => t.SubTasks).ThenInclude(s => s.Comments)
            .Include(t => t.SubTasks).ThenInclude(s => s.ChecklistItems)
            .Include(t => t.Comments)
            .Include(t => t.ChecklistItems)
            .Include(t => t.Histories)
            .FirstOrDefaultAsync(t => t.Id == id, ct)
            ?? throw new NotFoundException("Không tìm thấy task.");

        var userMap = (await LoadUserDtosAsync(ct)).ToDictionary(u => u.Id);
        var today = DateOnly.FromDateTime(VietnamTimeHelper.Now());

        return new WorkTaskDetailDto
        {
            Task = MapTask(task, userMap, today),
            SubTasks = task.SubTasks.OrderBy(s => s.Id).Select(s => MapTask(s, userMap, today)).ToList(),
            Comments = task.Comments.OrderBy(c => c.CreatedAt).Select(c => new WorkTaskCommentDto
            {
                Id = c.Id,
                TaskId = c.TaskId,
                UserId = c.UserId,
                UserName = userMap.TryGetValue(c.UserId, out var u) ? u.FullName : $"User #{c.UserId}",
                AvatarUrl = u?.AvatarUrl,
                Content = c.Content,
                CreatedAt = c.CreatedAt
            }).ToList(),
            Checklist = task.ChecklistItems.OrderBy(i => i.SortOrder).ThenBy(i => i.Id).Select(i => new WorkTaskChecklistItemDto
            {
                Id = i.Id,
                TaskId = i.TaskId,
                Title = i.Title,
                IsDone = i.IsDone,
                SortOrder = i.SortOrder,
                CreatedAt = i.CreatedAt
            }).ToList(),
            History = task.Histories.OrderByDescending(h => h.CreatedAt).Select(h => new WorkTaskHistoryDto
            {
                Id = h.Id,
                TaskId = h.TaskId,
                Action = h.Action,
                OldValue = h.OldValue,
                NewValue = h.NewValue,
                ChangedBy = h.ChangedBy,
                ChangedByName = userMap.TryGetValue(h.ChangedBy, out var u) ? u.FullName : $"User #{h.ChangedBy}",
                CreatedAt = h.CreatedAt
            }).ToList()
        };
    }

    public async Task<WorkTaskDto> CreateTaskAsync(WorkTaskRequest r, CancellationToken ct = default)
    {
        var userId = RequireUserId();
        var canManage = CanManage();

        if (string.IsNullOrWhiteSpace(r.Title))
            throw new AppException("Vui lòng nhập tiêu đề task.");

        var taskType = WorkTaskConst.NormalizeType(r.TaskType);
        if (!WorkTaskConst.TaskTypes.Contains(taskType))
            throw new AppException("Loại task không hợp lệ.");

        var status = string.IsNullOrWhiteSpace(r.Status) ? "Todo" : r.Status.Trim();
        if (!WorkTaskConst.StatusesFor(taskType).Contains(status))
            throw new AppException("Trạng thái này không dùng cho loại task đã chọn.");

        var priority = string.IsNullOrWhiteSpace(r.Priority) ? "Medium" : r.Priority.Trim();
        if (!WorkTaskConst.Priorities.Contains(priority))
            throw new AppException("Độ ưu tiên không hợp lệ.");

        if ((r.EstimatedHours ?? 0) < 0 || (r.ActualHours ?? 0) < 0)
            throw new AppException("Số giờ không được âm.");

        int? projectId = r.ProjectId;
        int? phaseId = r.PhaseId;

        if (r.ParentTaskId.HasValue)
        {
            var parent = await _db.WorkTasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == r.ParentTaskId.Value, ct)
                ?? throw new AppException("Task cha không tồn tại.");

            var depth = await GetTaskDepthAsync(parent.Id, ct) + 1;
            if (depth > 3)
                throw new AppException("Chỉ được phân cấp tối đa 3 cấp con dưới task gốc.");

            // Subtask inherits parent project & phase
            projectId = parent.ProjectId;
            phaseId ??= parent.PhaseId;
        }

        // Parse assignees (first = primary, rest = Co)
        var assigneeIds = ParseAssigneeIds(r);
        if (assigneeIds.Count == 0 && !canManage)
            assigneeIds.Add(userId);

        await ValidateActiveUsersAsync(assigneeIds, ct);
        var ccIds = (r.CcUserIds ?? []).Where(id => id > 0 && !assigneeIds.Contains(id)).Distinct().ToList();
        await ValidateActiveUsersAsync(ccIds, ct);

        int? primaryAssigneeId = assigneeIds.Count > 0 ? assigneeIds[0] : null;
        var coAssigneeIds = assigneeIds.Skip(1).ToList();

        // Validate project, membership, and phase
        if (projectId.HasValue)
        {
            await EnsureProjectValidAsync(projectId.Value, userId, canManage, assigneeIds, ct);
            phaseId = await ResolvePhaseAsync(projectId.Value, phaseId, required: true, ct);
        }
        else
        {
            phaseId = null;
        }

        if (r.Deadline.HasValue && r.Deadline.Value < DateOnly.FromDateTime(VietnamTimeHelper.Now()))
            throw new BusinessValidationException("deadline", "Hạn chót công việc không được nhỏ hơn ngày hiện tại.");

        // Dates & Estimated hours
        var startDate = r.StartDate;
        var endDate = r.EndDate;
        if (startDate.HasValue && endDate.HasValue && endDate.Value < startDate.Value)
            throw new AppException("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");

        decimal estimatedHours;
        if (r.EstimatedHours.HasValue)
        {
            estimatedHours = r.EstimatedHours.Value;
        }
        else if (startDate.HasValue && endDate.HasValue)
        {
            estimatedHours = CalculateWorkingHours(startDate.Value, endDate.Value);
        }
        else
        {
            estimatedHours = 0;
        }

        var deadline = r.Deadline ?? endDate;
        var createdBy = (r.CreatedBy.HasValue && canManage) ? r.CreatedBy.Value : userId;
        if (createdBy != userId)
            await ValidateActiveUsersAsync([createdBy], ct);

        var now = DateTime.UtcNow;
        var task = new WorkTask
        {
            Title = r.Title.Trim(),
            Description = r.Description?.Trim() ?? "",
            AssigneeId = primaryAssigneeId,
            CreatedBy = createdBy,
            Status = status,
            TaskType = taskType,
            Priority = priority,
            StartDate = startDate,
            EndDate = endDate,
            Deadline = deadline,
            EstimatedHours = estimatedHours,
            ActualHours = r.ActualHours ?? 0,
            ParentTaskId = r.ParentTaskId,
            ProjectId = projectId,
            PhaseId = phaseId,
            Source = string.IsNullOrWhiteSpace(r.Source) ? "Internal" : r.Source.Trim(),
            CreatedAt = now,
            UpdatedAt = now,
            CompletedAt = status == "Done" ? now : null,
            RecurrenceRule = string.IsNullOrWhiteSpace(r.RecurrenceRule) ? null : r.RecurrenceRule.Trim(),
            RecurrenceInterval = Math.Max(1, r.RecurrenceInterval ?? 1),
            CustomFieldsJson = r.CustomFieldsJson
        };

        foreach (var uid in coAssigneeIds)
            task.TaskAssignees.Add(new WorkTaskAssignee { UserId = uid, Kind = "Co" });
        foreach (var uid in ccIds)
            task.TaskAssignees.Add(new WorkTaskAssignee { UserId = uid, Kind = "Cc" });

        task.Histories.Add(new WorkTaskHistory
        {
            Action = "created",
            OldValue = "",
            NewValue = "Tạo task mới",
            ChangedBy = userId,
            CreatedAt = now
        });

        _db.WorkTasks.Add(task);
        await _db.SaveChangesAsync(ct);

        // Send notifications to assignees & CC
        var creatorName = await GetUserDisplayNameAsync(userId, ct);
        var notifyIds = new HashSet<int>();
        var createdNotifs = new List<Notification>();
        if (primaryAssigneeId.HasValue && primaryAssigneeId.Value != userId)
        {
            notifyIds.Add(primaryAssigneeId.Value);
            createdNotifs.Add(new Notification
            {
                UserId = primaryAssigneeId.Value,
                Title = "Bạn được giao công việc mới",
                Message = $"{creatorName} giao cho bạn task \"{task.Title}\"" + (task.Deadline.HasValue ? $" (hạn {task.Deadline:dd/MM/yyyy})" : ""),
                Type = "Task",
                ReferenceId = task.Id,
                ActionUrl = "/work-hub",
                CreatedAt = now
            });
        }

        foreach (var uid in coAssigneeIds.Where(id => id != userId && notifyIds.Add(id)))
        {
            createdNotifs.Add(new Notification
            {
                UserId = uid,
                Title = "Đồng phụ trách công việc",
                Message = $"{creatorName} thêm bạn làm đồng phụ trách task \"{task.Title}\".",
                Type = "Task",
                ReferenceId = task.Id,
                ActionUrl = "/work-hub",
                CreatedAt = now
            });
        }

        foreach (var uid in ccIds.Where(id => id != userId && notifyIds.Add(id)))
        {
            createdNotifs.Add(new Notification
            {
                UserId = uid,
                Title = "CC công việc",
                Message = $"{creatorName} CC bạn vào task \"{task.Title}\".",
                Type = "Task",
                ReferenceId = task.Id,
                ActionUrl = "/work-hub",
                CreatedAt = now
            });
        }

        if (createdNotifs.Count > 0)
        {
            _db.Notifications.AddRange(createdNotifs);
            await _db.SaveChangesAsync(ct);

            if (_hubContext is not null)
            {
                foreach (var n in createdNotifs)
                {
                    await _hubContext.Clients.Group($"user_{n.UserId}").SendAsync("ReceiveNotification", new NotificationDto(
                        n.Id, n.Title, n.Message, n.Type, n.ReferenceId, n.ActionUrl, n.IsRead, n.CreatedAt), ct);
                }
            }
        }

        return (await GetTaskDetailAsync(task.Id, ct)).Task;
    }

    public async Task<WorkTaskDto> UpdateTaskAsync(int id, WorkTaskRequest r, CancellationToken ct = default)
    {
        var userId = RequireUserId();
        var canManage = CanManage();

        var task = await _db.WorkTasks
            .Include(t => t.TaskAssignees)
            .FirstOrDefaultAsync(t => t.Id == id, ct)
            ?? throw new NotFoundException("Không tìm thấy task.");

        var isCoAssignee = task.TaskAssignees.Any(a => a.UserId == userId && a.Kind == "Co");
        if (!canManage && task.AssigneeId != userId && task.CreatedBy != userId && !isCoAssignee)
            throw new ForbiddenException("Bạn không có quyền sửa task này.");

        if (string.IsNullOrWhiteSpace(r.Title))
            throw new AppException("Vui lòng nhập tiêu đề task.");

        var taskType = string.IsNullOrWhiteSpace(r.TaskType) ? task.TaskType : WorkTaskConst.NormalizeType(r.TaskType);
        if (!WorkTaskConst.TaskTypes.Contains(taskType))
            throw new AppException("Loại task không hợp lệ.");

        var status = string.IsNullOrWhiteSpace(r.Status) ? task.Status : r.Status.Trim();
        if (!WorkTaskConst.StatusesFor(taskType).Contains(status))
            throw new AppException("Trạng thái này không dùng cho loại task đã chọn.");

        var priority = string.IsNullOrWhiteSpace(r.Priority) ? task.Priority : r.Priority.Trim();
        if (!WorkTaskConst.Priorities.Contains(priority))
            throw new AppException("Độ ưu tiên không hợp lệ.");

        if ((r.EstimatedHours ?? 0) < 0 || (r.ActualHours ?? 0) < 0)
            throw new AppException("Số giờ không được âm.");

        if (r.StartDate.HasValue && r.EndDate.HasValue && r.EndDate.Value < r.StartDate.Value)
            throw new AppException("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");

        var assigneeIds = ParseAssigneeIds(r);
        await ValidateActiveUsersAsync(assigneeIds, ct);
        var ccIds = (r.CcUserIds ?? []).Where(uid => uid > 0 && !assigneeIds.Contains(uid)).Distinct().ToList();
        await ValidateActiveUsersAsync(ccIds, ct);

        int? projectId = task.ParentTaskId.HasValue ? task.ProjectId : r.ProjectId;
        int? phaseId = r.PhaseId;

        if (projectId.HasValue)
        {
            if (projectId != task.ProjectId)
                await EnsureProjectValidAsync(projectId.Value, userId, canManage, assigneeIds, ct);
            phaseId = await ResolvePhaseAsync(projectId.Value, phaseId, required: projectId != task.ProjectId, ct);
        }
        else
        {
            phaseId = null;
        }

        var now = DateTime.UtcNow;
        var histories = new List<WorkTaskHistory>();
        void LogChange(string action, string? oldVal, string? newVal)
        {
            if (oldVal == newVal) return;
            histories.Add(new WorkTaskHistory
            {
                TaskId = task.Id,
                Action = action,
                OldValue = oldVal,
                NewValue = newVal,
                ChangedBy = userId,
                CreatedAt = now
            });
        }

        LogChange("title", task.Title, r.Title.Trim());
        LogChange("status", task.Status, status);
        LogChange("priority", task.Priority, priority);
        LogChange("deadline", task.Deadline?.ToString("dd/MM/yyyy"), (r.Deadline ?? r.EndDate)?.ToString("dd/MM/yyyy"));

        task.Title = r.Title.Trim();
        task.Description = r.Description?.Trim() ?? "";
        task.AssigneeId = assigneeIds.Count > 0 ? assigneeIds[0] : null;
        task.TaskType = taskType;
        task.Status = status;
        task.Priority = priority;
        task.StartDate = r.StartDate;
        task.EndDate = r.EndDate;
        task.Deadline = r.Deadline ?? r.EndDate;
        task.ProjectId = projectId;
        task.PhaseId = phaseId;
        if (r.EstimatedHours.HasValue) task.EstimatedHours = r.EstimatedHours.Value;
        else if (r.StartDate.HasValue && r.EndDate.HasValue) task.EstimatedHours = CalculateWorkingHours(r.StartDate.Value, r.EndDate.Value);
        if (r.ActualHours.HasValue) task.ActualHours = r.ActualHours.Value;
        if (r.CreatedBy.HasValue && canManage) task.CreatedBy = r.CreatedBy.Value;
        task.UpdatedAt = now;
        if (status == "Done" && task.CompletedAt == null) task.CompletedAt = now;
        else if (status != "Done") task.CompletedAt = null;
        if (r.RecurrenceRule is not null)
            task.RecurrenceRule = string.IsNullOrWhiteSpace(r.RecurrenceRule) ? null : r.RecurrenceRule.Trim();
        if (r.RecurrenceInterval.HasValue)
            task.RecurrenceInterval = Math.Max(1, r.RecurrenceInterval.Value);
        if (r.CustomFieldsJson is not null)
            task.CustomFieldsJson = r.CustomFieldsJson;

        // Sync Co & CC
        _db.WorkTaskAssignees.RemoveRange(task.TaskAssignees);
        foreach (var uid in assigneeIds.Skip(1))
            _db.WorkTaskAssignees.Add(new WorkTaskAssignee { TaskId = task.Id, UserId = uid, Kind = "Co" });
        foreach (var uid in ccIds)
            _db.WorkTaskAssignees.Add(new WorkTaskAssignee { TaskId = task.Id, UserId = uid, Kind = "Cc" });

        if (histories.Count > 0)
            _db.WorkTaskHistories.AddRange(histories);

        await _db.SaveChangesAsync(ct);
        return (await GetTaskDetailAsync(task.Id, ct)).Task;
    }

    public async Task<WorkTaskDto> ChangeStatusAsync(int id, WorkTaskStatusRequest r, CancellationToken ct = default)
    {
        var userId = RequireUserId();
        var task = await _db.WorkTasks
            .Include(t => t.TaskAssignees)
            .FirstOrDefaultAsync(t => t.Id == id, ct)
            ?? throw new NotFoundException("Không tìm thấy task.");

        if (!await CanViewTaskAsync(userId, task, ct))
            throw new ForbiddenException("Bạn không có quyền đổi trạng thái task này.");

        var nextStatus = (r.Status ?? "").Trim();
        if (!WorkTaskConst.StatusesFor(task.TaskType).Contains(nextStatus))
            throw new AppException($"Trạng thái \"{nextStatus}\" không hợp lệ cho loại task {task.TaskType}.");

        var prev = task.Status;
        if (prev != nextStatus)
        {
            var now = DateTime.UtcNow;
            task.Status = nextStatus;
            task.UpdatedAt = now;
            if (nextStatus == "Done")
            {
                task.CompletedAt = now;
                if (r.ActualHours.HasValue && r.ActualHours.Value >= 0)
                    task.ActualHours = r.ActualHours.Value;
                else if (task.ActualHours == 0 && task.EstimatedHours > 0)
                    task.ActualHours = task.EstimatedHours;
            }
            else
            {
                task.CompletedAt = null;
            }

            _db.WorkTaskHistories.Add(new WorkTaskHistory
            {
                TaskId = task.Id,
                Action = "status",
                OldValue = prev,
                NewValue = nextStatus,
                ChangedBy = userId,
                CreatedAt = now
            });

            await _db.SaveChangesAsync(ct);

            await ExecuteTaskAutomationsAsync(task, "StatusChanged", nextStatus, ct);

            if (nextStatus == "Done" && !string.IsNullOrWhiteSpace(task.RecurrenceRule) && task.RecurrenceRule != "None")
            {
                await CreateNextRecurrenceInternalAsync(task, userId, ct);
            }
        }

        return (await GetTaskDetailAsync(task.Id, ct)).Task;
    }

    public async Task DeleteTaskAsync(int id, CancellationToken ct = default)
    {
        var userId = RequireUserId();
        var task = await _db.WorkTasks.FirstOrDefaultAsync(t => t.Id == id, ct)
            ?? throw new NotFoundException("Không tìm thấy task.");

        if (!CanManage() && task.CreatedBy != userId)
            throw new ForbiddenException("Chỉ Quản lý hoặc người tạo mới được xoá task này.");

        // Delete subtree safely: detach ParentTaskId first to avoid SQL Server self-FK violation
        var toDelete = await CollectSubtreeIdsAsync(id, ct);
        await _db.WorkTasks
            .Where(t => toDelete.Contains(t.Id))
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.ParentTaskId, (int?)null), ct);

        await _db.WorkTasks
            .Where(t => toDelete.Contains(t.Id))
            .ExecuteDeleteAsync(ct);
    }

    // =========================================================================
    // Comments & Checklist
    // =========================================================================

    public async Task<WorkTaskCommentDto> AddCommentAsync(int taskId, WorkTaskCommentRequest r, CancellationToken ct = default)
    {
        var userId = RequireUserId();
        var task = await _db.WorkTasks.Include(t => t.TaskAssignees).FirstOrDefaultAsync(t => t.Id == taskId, ct)
            ?? throw new NotFoundException("Không tìm thấy task.");

        var content = (r.Content ?? "").Trim();
        if (string.IsNullOrWhiteSpace(content))
            throw new AppException("Vui lòng nhập nội dung bình luận.");

        var comment = new WorkTaskComment
        {
            TaskId = taskId,
            UserId = userId,
            Content = content,
            CreatedAt = DateTime.UtcNow
        };

        var userList = await LoadUserDtosAsync(ct);
        var user = userList.FirstOrDefault(u => u.Id == userId);
        var commenterName = user?.FullName ?? $"User #{userId}";

        var mentionedIds = (r.MentionedUserIds ?? new List<int>())
            .Where(id => id != userId && userList.Any(u => u.Id == id))
            .Distinct()
            .ToList();

        var assigneeIds = new HashSet<int>();
        if (task.AssigneeId.HasValue) assigneeIds.Add(task.AssigneeId.Value);
        foreach (var co in task.TaskAssignees.Where(a => a.Kind == "Co"))
            assigneeIds.Add(co.UserId);

        var notifications = new List<Notification>();
        var notifiedIds = new HashSet<int>();
        foreach (var uid in mentionedIds)
        {
            notifiedIds.Add(uid);
            notifications.Add(new Notification
            {
                UserId = uid,
                Title = "Bạn được nhắc đến trong bình luận",
                Message = $"{commenterName} đã nhắc đến bạn trong task \"{task.Title}\".",
                Type = "Task",
                ReferenceId = task.Id,
                ActionUrl = "/work-hub",
                CreatedAt = DateTime.UtcNow
            });
        }
        foreach (var uid in assigneeIds)
        {
            if (uid == userId || !notifiedIds.Add(uid)) continue;
            notifications.Add(new Notification
            {
                UserId = uid,
                Title = "Bình luận mới trong công việc của bạn",
                Message = $"{commenterName} đã bình luận trong task \"{task.Title}\".",
                Type = "Task",
                ReferenceId = task.Id,
                ActionUrl = "/work-hub",
                CreatedAt = DateTime.UtcNow
            });
        }

        _db.WorkTaskComments.Add(comment);
        _db.Notifications.AddRange(notifications);
        await _db.SaveChangesAsync(ct);

        if (_hubContext is not null)
        {
            foreach (var n in notifications)
            {
                await _hubContext.Clients.Group($"user_{n.UserId}").SendAsync("ReceiveNotification", new NotificationDto(
                    n.Id, n.Title, n.Message, n.Type, n.ReferenceId, n.ActionUrl, n.IsRead, n.CreatedAt), ct);
            }
        }

        return new WorkTaskCommentDto
        {
            Id = comment.Id,
            TaskId = comment.TaskId,
            UserId = comment.UserId,
            UserName = user?.FullName ?? $"User #{userId}",
            AvatarUrl = user?.AvatarUrl,
            Content = comment.Content,
            CreatedAt = comment.CreatedAt
        };
    }

    public async Task DeleteCommentAsync(int taskId, int commentId, CancellationToken ct = default)
    {
        var userId = RequireUserId();
        var comment = await _db.WorkTaskComments.FirstOrDefaultAsync(c => c.Id == commentId && c.TaskId == taskId, ct)
            ?? throw new NotFoundException("Không tìm thấy bình luận.");

        if (!CanManage() && comment.UserId != userId)
            throw new ForbiddenException("Bạn không có quyền xoá bình luận này.");

        _db.WorkTaskComments.Remove(comment);
        await _db.SaveChangesAsync(ct);
    }

    public async Task<WorkTaskChecklistItemDto> AddChecklistItemAsync(int taskId, WorkTaskChecklistRequest r, CancellationToken ct = default)
    {
        var userId = RequireUserId();
        var task = await _db.WorkTasks.Include(t => t.TaskAssignees).FirstOrDefaultAsync(t => t.Id == taskId, ct)
            ?? throw new NotFoundException("Không tìm thấy task.");

        if (!await CanViewTaskAsync(userId, task, ct))
            throw new ForbiddenException("Bạn không có quyền chỉnh sửa checklist.");

        var title = (r.Title ?? "").Trim();
        if (string.IsNullOrWhiteSpace(title))
            throw new AppException("Vui lòng nhập nội dung mục checklist.");

        var maxOrder = await _db.WorkTaskChecklistItems.Where(i => i.TaskId == taskId).Select(i => (int?)i.SortOrder).MaxAsync(ct) ?? 0;
        var item = new WorkTaskChecklistItem
        {
            TaskId = taskId,
            Title = title,
            IsDone = false,
            SortOrder = maxOrder + 1,
            CreatedBy = userId,
            CreatedAt = DateTime.UtcNow
        };
        _db.WorkTaskChecklistItems.Add(item);
        await _db.SaveChangesAsync(ct);

        return new WorkTaskChecklistItemDto
        {
            Id = item.Id,
            TaskId = item.TaskId,
            Title = item.Title,
            IsDone = item.IsDone,
            SortOrder = item.SortOrder,
            CreatedAt = item.CreatedAt
        };
    }

    public async Task<WorkTaskChecklistItemDto> UpdateChecklistItemAsync(int taskId, int itemId, WorkTaskChecklistRequest r, CancellationToken ct = default)
    {
        var userId = RequireUserId();
        var task = await _db.WorkTasks.Include(t => t.TaskAssignees).FirstOrDefaultAsync(t => t.Id == taskId, ct)
            ?? throw new NotFoundException("Không tìm thấy task.");

        if (!await CanViewTaskAsync(userId, task, ct))
            throw new ForbiddenException("Bạn không có quyền chỉnh sửa checklist.");

        var item = await _db.WorkTaskChecklistItems.FirstOrDefaultAsync(i => i.Id == itemId && i.TaskId == taskId, ct)
            ?? throw new NotFoundException("Không tìm thấy mục checklist.");

        if (!string.IsNullOrWhiteSpace(r.Title)) item.Title = r.Title.Trim();
        if (r.IsDone.HasValue) item.IsDone = r.IsDone.Value;

        await _db.SaveChangesAsync(ct);
        return new WorkTaskChecklistItemDto
        {
            Id = item.Id,
            TaskId = item.TaskId,
            Title = item.Title,
            IsDone = item.IsDone,
            SortOrder = item.SortOrder,
            CreatedAt = item.CreatedAt
        };
    }

    public async Task DeleteChecklistItemAsync(int taskId, int itemId, CancellationToken ct = default)
    {
        var userId = RequireUserId();
        var task = await _db.WorkTasks.Include(t => t.TaskAssignees).FirstOrDefaultAsync(t => t.Id == taskId, ct)
            ?? throw new NotFoundException("Không tìm thấy task.");

        if (!await CanViewTaskAsync(userId, task, ct))
            throw new ForbiddenException("Bạn không có quyền chỉnh sửa checklist.");

        var item = await _db.WorkTaskChecklistItems.FirstOrDefaultAsync(i => i.Id == itemId && i.TaskId == taskId, ct)
            ?? throw new NotFoundException("Không tìm thấy mục checklist.");

        _db.WorkTaskChecklistItems.Remove(item);
        await _db.SaveChangesAsync(ct);
    }

    // =========================================================================
    // Helpers
    // =========================================================================

    private async Task<List<WorkUserDto>> LoadUserDtosAsync(CancellationToken ct)
    {
        return await _db.Users
            .AsNoTracking()
            .Include(u => u.Role)
            .Include(u => u.Employee).ThenInclude(e => e!.Department)
            .Include(u => u.Employee).ThenInclude(e => e!.Position)
            .Where(u => u.IsActive)
            .OrderBy(u => u.Employee != null ? u.Employee.FullName : u.Email)
            .Select(u => new WorkUserDto
            {
                Id = u.Id,
                EmployeeId = u.EmployeeId,
                FullName = u.Employee != null ? u.Employee.FullName : u.Email,
                Email = u.Email,
                RoleCode = u.Role.RoleCode,
                DepartmentName = u.Employee != null && u.Employee.Department != null ? u.Employee.Department.DepartmentName : null,
                PositionName = u.Employee != null && u.Employee.Position != null ? u.Employee.Position.PositionName : null,
                AvatarUrl = u.Employee != null ? u.Employee.AvatarUrl : null
            })
            .ToListAsync(ct);
    }

    private async Task<string> GetUserDisplayNameAsync(int userId, CancellationToken ct)
    {
        var u = await _db.Users.AsNoTracking().Include(x => x.Employee).FirstOrDefaultAsync(x => x.Id == userId, ct);
        return u?.Employee?.FullName ?? u?.Email ?? $"User #{userId}";
    }

    private async Task ValidateActiveUsersAsync(IEnumerable<int> userIds, CancellationToken ct)
    {
        var ids = userIds.Distinct().ToList();
        if (ids.Count == 0) return;
        var count = await _db.Users.CountAsync(u => ids.Contains(u.Id) && u.IsActive, ct);
        if (count != ids.Count)
            throw new AppException("Người dùng không tồn tại hoặc đã bị vô hiệu hóa.");
    }

    private async Task EnsureProjectValidAsync(int projectId, int currentUserId, bool canManage, List<int> assigneeIds, CancellationToken ct)
    {
        var p = await _db.WorkProjects.Include(x => x.Members).FirstOrDefaultAsync(x => x.Id == projectId, ct)
            ?? throw new AppException("Dự án không tồn tại.");

        if (!p.Active)
            throw new AppException("Dự án đã ngừng sử dụng — không thể thêm task.");
        if (string.Equals(p.Status, "On Hold", StringComparison.OrdinalIgnoreCase))
            throw new AppException("Dự án đang tạm dừng — hãy kích hoạt lại trước khi thêm task.");
        if (string.Equals(p.Status, "Completed", StringComparison.OrdinalIgnoreCase))
            throw new AppException("Dự án đã hoàn thành — không thể thêm task mới.");

        if (p.Members.Count > 0)
        {
            var memberIds = p.Members.Select(m => m.UserId).ToHashSet();
            if (!canManage && !memberIds.Contains(currentUserId))
                throw new ForbiddenException("Bạn chưa là thành viên dự án này nên không thể tạo task trong dự án.");

            var nonMember = assigneeIds.FirstOrDefault(uid => !memberIds.Contains(uid));
            if (nonMember > 0)
                throw new AppException("Người phụ trách phải là thành viên của dự án đã chọn.");
        }
    }

    private async Task<int?> ResolvePhaseAsync(int projectId, int? phaseId, bool required, CancellationToken ct)
    {
        var phases = await _db.WorkProjectPhases.AsNoTracking().Where(p => p.ProjectId == projectId).ToListAsync(ct);
        if (phases.Count == 0) return null;
        if (!phaseId.HasValue)
        {
            if (required) throw new AppException("Dự án này đã có chu trình. Vui lòng chọn giai đoạn cho task.");
            return null;
        }
        if (phases.All(p => p.Id != phaseId.Value))
            throw new AppException("Giai đoạn không thuộc dự án đã chọn.");
        return phaseId.Value;
    }

    private async Task<bool> CanViewTaskAsync(int userId, WorkTask task, CancellationToken ct)
    {
        if (CanManage()) return true;
        if (task.AssigneeId == userId || task.CreatedBy == userId) return true;
        if (task.TaskAssignees.Any(a => a.UserId == userId)) return true;
        if (TaskAccessRules.IsFollower(task.FollowerUserIdsJson, userId)) return true;
        if (task.ProjectId.HasValue)
        {
            return await _db.WorkProjectMembers.AnyAsync(m => m.ProjectId == task.ProjectId.Value && m.UserId == userId, ct);
        }
        return false;
    }

    private async Task<int> GetTaskDepthAsync(int taskId, CancellationToken ct)
    {
        var depth = 0;
        var currentId = (int?)taskId;
        while (currentId.HasValue && depth < 10)
        {
            var parentId = await _db.WorkTasks.AsNoTracking()
                .Where(t => t.Id == currentId.Value)
                .Select(t => t.ParentTaskId)
                .FirstOrDefaultAsync(ct);
            if (!parentId.HasValue) break;
            depth++;
            currentId = parentId;
        }
        return depth;
    }

    private async Task<List<int>> CollectSubtreeIdsAsync(int rootId, CancellationToken ct)
    {
        var result = new List<int> { rootId };
        var queue = new Queue<int>();
        queue.Enqueue(rootId);
        while (queue.Count > 0)
        {
            var curr = queue.Dequeue();
            var children = await _db.WorkTasks.AsNoTracking()
                .Where(t => t.ParentTaskId == curr)
                .Select(t => t.Id)
                .ToListAsync(ct);
            foreach (var c in children)
            {
                result.Add(c);
                queue.Enqueue(c);
            }
        }
        return result;
    }

    private static List<int> ParseAssigneeIds(WorkTaskRequest r)
    {
        if (r.AssigneeIds is { Count: > 0 })
            return r.AssigneeIds.Where(id => id > 0).Distinct().ToList();
        return r.AssigneeId.HasValue && r.AssigneeId.Value > 0 ? [r.AssigneeId.Value] : [];
    }

    private static decimal CalculateWorkingHours(DateOnly start, DateOnly end)
    {
        var days = 0;
        for (var d = start; d <= end; d = d.AddDays(1))
        {
            if (d.DayOfWeek != DayOfWeek.Saturday && d.DayOfWeek != DayOfWeek.Sunday)
                days++;
        }
        return days * 8m;
    }

    private static string ComputeDeadlineState(WorkTask t, DateOnly today)
    {
        if (t.Status == "Done" || t.Status == "Cancelled") return "done";
        if (!t.Deadline.HasValue) return "none";
        if (t.Deadline.Value < today) return "overdue";
        if (t.Deadline.Value <= today.AddDays(2)) return "soon";
        return "ok";
    }

    private sealed record PhaseTaskStat(int? ProjectId, int? PhaseId, int Total, int Done);

    private static WorkProjectDto MapProject(WorkProject p, Dictionary<int, WorkUserDto> userMap, List<PhaseTaskStat> statList)
    {
        var memberIds = p.Members.Select(m => m.UserId).Distinct().ToList();
        return new WorkProjectDto
        {
            Id = p.Id,
            ProjectCode = p.ProjectCode,
            Name = p.Name,
            Description = p.Description,
            Status = p.Status,
            Active = p.Active,
            ManagerUserId = p.ManagerUserId,
            ManagerName = p.ManagerUserId.HasValue && userMap.TryGetValue(p.ManagerUserId.Value, out var mgr) ? mgr.FullName : null,
            DepartmentId = p.DepartmentId,
            DepartmentName = p.Department?.DepartmentName,
            StartDate = p.StartDate,
            EndDate = p.EndDate,
            MemberUserIds = memberIds,
            Members = memberIds.Where(id => userMap.ContainsKey(id)).Select(id => userMap[id]).ToList(),
            Phases = p.Phases.OrderBy(ph => ph.SortOrder).ThenBy(ph => ph.Id).Select(ph =>
            {
                var st = statList.FirstOrDefault(s => s.PhaseId == ph.Id);
                return new WorkPhaseDto
                {
                    Id = ph.Id,
                    ProjectId = ph.ProjectId,
                    Name = ph.Name,
                    SortOrder = ph.SortOrder,
                    Status = ph.Status,
                    StartDate = ph.StartDate,
                    EndDate = ph.EndDate,
                    TaskCount = st?.Total ?? 0,
                    DoneCount = st?.Done ?? 0
                };
            }).ToList(),
            TaskCount = statList.Sum(s => s.Total),
            DoneTaskCount = statList.Sum(s => s.Done),
            CreatedAt = p.CreatedAt
        };
    }

    private static WorkTaskDto MapTask(WorkTask t, Dictionary<int, WorkUserDto> userMap, DateOnly today)
    {
        var assignees = new List<WorkUserDto>();
        if (t.AssigneeId.HasValue && userMap.TryGetValue(t.AssigneeId.Value, out var primary))
            assignees.Add(primary);
        foreach (var co in t.TaskAssignees.Where(a => a.Kind == "Co"))
        {
            if (userMap.TryGetValue(co.UserId, out var u) && assignees.All(x => x.Id != u.Id))
                assignees.Add(u);
        }

        var ccUsers = t.TaskAssignees
            .Where(a => a.Kind == "Cc" && userMap.ContainsKey(a.UserId))
            .Select(a => userMap[a.UserId])
            .ToList();

        return new WorkTaskDto
        {
            Id = t.Id,
            Title = t.Title,
            Description = t.Description ?? "",
            AssigneeId = t.AssigneeId,
            AssigneeName = t.AssigneeId.HasValue && userMap.TryGetValue(t.AssigneeId.Value, out var a) ? a.FullName : null,
            Assignees = assignees,
            CcUsers = ccUsers,
            CreatedBy = t.CreatedBy,
            CreatedByName = userMap.TryGetValue(t.CreatedBy, out var c) ? c.FullName : $"User #{t.CreatedBy}",
            Status = t.Status,
            TaskType = t.TaskType,
            Priority = t.Priority,
            StartDate = t.StartDate,
            EndDate = t.EndDate,
            Deadline = t.Deadline,
            DeadlineState = ComputeDeadlineState(t, today),
            EstimatedHours = t.EstimatedHours,
            ActualHours = t.ActualHours,
            ParentTaskId = t.ParentTaskId,
            ParentTaskTitle = t.ParentTask?.Title,
            ProjectId = t.ProjectId,
            ProjectCode = t.Project?.ProjectCode,
            ProjectName = t.Project?.Name,
            PhaseId = t.PhaseId,
            PhaseName = t.Phase?.Name,
            Source = t.Source,
            SubTaskCount = t.SubTasks.Count,
            SubTaskDoneCount = t.SubTasks.Count(s => s.Status == "Done"),
            CommentCount = t.Comments.Count,
            ChecklistCount = t.ChecklistItems.Count,
            ChecklistDoneCount = t.ChecklistItems.Count(i => i.IsDone),
            CreatedAt = t.CreatedAt,
            UpdatedAt = t.UpdatedAt,
            CompletedAt = t.CompletedAt,
            RecurrenceRule = t.RecurrenceRule,
            RecurrenceInterval = t.RecurrenceInterval,
            CustomFieldsJson = t.CustomFieldsJson
        };
    }

    public async Task<WorkHubDashboardDto> GetDashboardAsync(CancellationToken ct = default)
    {
        var tasks = await GetTasksAsync(new WorkTaskFilter { Scope = "all" }, ct);
        var total = tasks.Count;
        var todo = tasks.Count(t => t.Status == "Todo");
        var inProg = tasks.Count(t => t.Status == "InProgress");
        var review = tasks.Count(t => t.Status == "Review");
        var done = tasks.Count(t => t.Status == "Done");
        var overdue = tasks.Count(t => t.DeadlineState == "overdue");
        var rate = total > 0 ? Math.Round(done * 100.0 / total, 1) : 0;

        var byPriority = tasks
            .GroupBy(t => t.Priority)
            .ToDictionary(g => g.Key, g => g.Count());

        var projectProgress = tasks
            .Where(t => t.ProjectId.HasValue && !string.IsNullOrWhiteSpace(t.ProjectName))
            .GroupBy(t => new { Id = t.ProjectId!.Value, Name = t.ProjectName! })
            .Select(g => new WorkHubProjectProgressDto(g.Key.Id, g.Key.Name, g.Count(), g.Count(x => x.Status == "Done")))
            .OrderByDescending(p => p.Total)
            .Take(8)
            .ToList();

        return new WorkHubDashboardDto(total, todo, inProg, review, done, overdue, rate, byPriority, projectProgress);
    }

    public async Task<WorkTaskDto> TriggerRecurrenceAsync(int id, CancellationToken ct = default)
    {
        var userId = RequireUserId();
        var task = await _db.WorkTasks.FirstOrDefaultAsync(t => t.Id == id, ct)
            ?? throw new NotFoundException("Không tìm thấy task.");
        if (string.IsNullOrWhiteSpace(task.RecurrenceRule) || task.RecurrenceRule == "None")
            throw new AppException("Công việc này chưa cấu hình chu kỳ lặp lại.");

        var next = await CreateNextRecurrenceInternalAsync(task, userId, ct);
        return (await GetTaskDetailAsync(next.Id, ct)).Task;
    }

    private async Task<WorkTask> CreateNextRecurrenceInternalAsync(WorkTask source, int actorUserId, CancellationToken ct)
    {
        var interval = Math.Max(1, source.RecurrenceInterval);
        DateOnly? ShiftDate(DateOnly? d)
        {
            if (!d.HasValue) return null;
            return source.RecurrenceRule switch
            {
                "Daily" => d.Value.AddDays(interval),
                "Weekly" => d.Value.AddDays(7 * interval),
                "Monthly" => d.Value.AddMonths(interval),
                _ => d.Value.AddDays(7 * interval)
            };
        }

        var now = DateTime.UtcNow;
        var next = new WorkTask
        {
            Title = source.Title,
            Description = source.Description,
            AssigneeId = source.AssigneeId,
            CreatedBy = source.CreatedBy > 0 ? source.CreatedBy : actorUserId,
            Status = "Todo",
            TaskType = source.TaskType,
            Priority = source.Priority,
            StartDate = ShiftDate(source.StartDate),
            EndDate = ShiftDate(source.EndDate),
            Deadline = ShiftDate(source.Deadline),
            EstimatedHours = source.EstimatedHours,
            ProjectId = source.ProjectId,
            PhaseId = source.PhaseId,
            Source = "Recurring",
            RecurrenceRule = source.RecurrenceRule,
            RecurrenceInterval = source.RecurrenceInterval,
            CustomFieldsJson = source.CustomFieldsJson,
            CreatedAt = now,
            UpdatedAt = now
        };
        _db.WorkTasks.Add(next);
        await _db.SaveChangesAsync(ct);
        return next;
    }

    private async Task ExecuteTaskAutomationsAsync(WorkTask task, string triggerEvent, string? newStatus, CancellationToken ct)
    {
        var rules = await _db.WorkTaskAutomations
            .AsNoTracking()
            .Where(a => a.IsActive && a.TriggerEvent == triggerEvent)
            .ToListAsync(ct);

        foreach (var rule in rules)
        {
            if (!string.IsNullOrWhiteSpace(rule.ConditionStatus) &&
                !string.Equals(rule.ConditionStatus, newStatus, StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            var targetUid = rule.ActionType == "NotifyCreator" ? task.CreatedBy : (task.AssigneeId ?? task.CreatedBy);
            if (targetUid > 0)
            {
                _db.Notifications.Add(new Notification
                {
                    UserId = targetUid,
                    Title = $"Automation: {rule.Name}",
                    Message = $"Công việc \"{task.Title}\" vừa chuyển sang trạng thái {newStatus}.",
                    Type = "WorkHubAutomation",
                    ReferenceId = task.Id,
                    ActionUrl = "/work-hub",
                    IsRead = false,
                    CreatedAt = DateTime.UtcNow
                });
            }
        }
        await _db.SaveChangesAsync(ct);
    }

    public async Task<List<WorkTaskAutomationDto>> GetAutomationsAsync(CancellationToken ct = default)
    {
        return await _db.WorkTaskAutomations
            .AsNoTracking()
            .OrderByDescending(a => a.Id)
            .Select(a => new WorkTaskAutomationDto(
                a.Id, a.Name, a.TriggerEvent, a.ConditionStatus, a.ActionType, a.ActionPayloadJson, a.IsActive, a.CreatedAt))
            .ToListAsync(ct);
    }

    public async Task<WorkTaskAutomationDto> CreateAutomationAsync(CreateWorkTaskAutomationRequest r, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(r.Name))
            throw new AppException("Tên quy tắc tự động hóa không được để trống.");

        var entity = new WorkTaskAutomation
        {
            Name = r.Name.Trim(),
            TriggerEvent = string.IsNullOrWhiteSpace(r.TriggerEvent) ? "StatusChanged" : r.TriggerEvent.Trim(),
            ConditionStatus = string.IsNullOrWhiteSpace(r.ConditionStatus) ? null : r.ConditionStatus.Trim(),
            ActionType = string.IsNullOrWhiteSpace(r.ActionType) ? "NotifyAssignee" : r.ActionType.Trim(),
            ActionPayloadJson = r.ActionPayloadJson,
            IsActive = true,
            CreatedByUserId = _currentUser.UserId,
            CreatedAt = DateTime.UtcNow
        };
        _db.WorkTaskAutomations.Add(entity);
        await _db.SaveChangesAsync(ct);
        return new WorkTaskAutomationDto(entity.Id, entity.Name, entity.TriggerEvent, entity.ConditionStatus, entity.ActionType, entity.ActionPayloadJson, entity.IsActive, entity.CreatedAt);
    }

    public async Task<WorkTaskAutomationDto> ToggleAutomationAsync(int id, CancellationToken ct = default)
    {
        var entity = await _db.WorkTaskAutomations.FirstOrDefaultAsync(a => a.Id == id, ct)
            ?? throw new NotFoundException("Không tìm thấy quy tắc tự động hóa.");
        entity.IsActive = !entity.IsActive;
        await _db.SaveChangesAsync(ct);
        return new WorkTaskAutomationDto(entity.Id, entity.Name, entity.TriggerEvent, entity.ConditionStatus, entity.ActionType, entity.ActionPayloadJson, entity.IsActive, entity.CreatedAt);
    }

    public async Task DeleteAutomationAsync(int id, CancellationToken ct = default)
    {
        var entity = await _db.WorkTaskAutomations.FirstOrDefaultAsync(a => a.Id == id, ct)
            ?? throw new NotFoundException("Không tìm thấy quy tắc tự động hóa.");
        _db.WorkTaskAutomations.Remove(entity);
        await _db.SaveChangesAsync(ct);
    }
}
