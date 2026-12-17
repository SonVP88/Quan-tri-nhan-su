using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Provider;

namespace QTNSHRM.Services;

public record KnowledgeDocDto(
    int Id,
    string Title,
    string Content,
    string Category,
    List<string> AllowedRoles,
    List<int> AllowedDepartmentIds,
    bool IsActive,
    DateTime CreatedAt
);

public record CreateKnowledgeDocRequest(
    string Title,
    string Content,
    string Category = "Policy",
    List<string>? AllowedRoles = null,
    List<int>? AllowedDepartmentIds = null
);

public record KnowledgeSearchRequest(string Query);

public record UpsertAiMemoryRequest(string MemoryKey, string MemoryValue);

public record AiQuotaDto(int DailyLimit, int UsedToday, int RemainingToday, int TotalCreditsUsed);

public record WorkflowAiEvaluateRequest(
    int? RequestId,
    string RequestType,
    string Title,
    string? Reason,
    decimal? Amount = null
);

public record WorkflowAiEvaluateResponse(
    string Recommendation, // Approve | Review | Flagged
    int Confidence,
    string Rationale,
    List<string> PolicyChecks
);

public interface IAiKnowledgeService
{
    Task EnsureSchemaAsync(CancellationToken ct = default);
    Task<List<KnowledgeDocDto>> GetAccessibleKnowledgeAsync(CancellationToken ct = default);
    Task<KnowledgeDocDto> CreateKnowledgeAsync(CreateKnowledgeDocRequest request, CancellationToken ct = default);
    Task DeleteKnowledgeAsync(int id, CancellationToken ct = default);
    Task<List<KnowledgeDocDto>> SearchAccessibleKnowledgeAsync(string query, CancellationToken ct = default);
    Task<List<AiUserMemory>> GetMyMemoriesAsync(CancellationToken ct = default);
    Task<AiUserMemory> UpsertMyMemoryAsync(UpsertAiMemoryRequest request, CancellationToken ct = default);
    Task DeleteMyMemoryAsync(string key, CancellationToken ct = default);
    Task<object> GetMcpContextAsync(CancellationToken ct = default);
    Task<AiQuotaDto> GetMyQuotaAsync(CancellationToken ct = default);
    Task<List<AiAuditLog>> GetAuditLogsAsync(CancellationToken ct = default);
    Task<WorkflowAiEvaluateResponse> EvaluateWorkflowNodeAsync(WorkflowAiEvaluateRequest request, CancellationToken ct = default);
    Task RecordAuditAsync(int userId, string actionType, string promptSummary, int credits = 1, string status = "Success", CancellationToken ct = default);
}

public class AiKnowledgeService : IAiKnowledgeService
{
    private static readonly JsonSerializerOptions WebJson = new(JsonSerializerDefaults.Web);
    private readonly QTNSHRMDbContext _db;
    private readonly ICurrentUserProvider _currentUser;
    private readonly ILlmClientFactory _clientFactory;
    private readonly ILlmRouterService? _llmRouter;

    public AiKnowledgeService(
        QTNSHRMDbContext db,
        ICurrentUserProvider currentUser,
        ILlmClientFactory clientFactory,
        ILlmRouterService? llmRouter = null)
    {
        _db = db;
        _currentUser = currentUser;
        _clientFactory = clientFactory;
        _llmRouter = llmRouter;
    }

    public async Task EnsureSchemaAsync(CancellationToken ct = default)
    {
        const string sql = """
            IF OBJECT_ID('dbo.KnowledgeDocuments', 'U') IS NULL
            BEGIN
                CREATE TABLE dbo.KnowledgeDocuments (
                    Id INT IDENTITY(1,1) PRIMARY KEY,
                    Title NVARCHAR(250) NOT NULL,
                    Content NVARCHAR(MAX) NOT NULL,
                    Category NVARCHAR(50) NOT NULL DEFAULT N'Policy',
                    AllowedRolesJson NVARCHAR(MAX) NOT NULL DEFAULT N'["All"]',
                    AllowedDepartmentIdsJson NVARCHAR(MAX) NULL,
                    IsActive BIT NOT NULL DEFAULT 1,
                    CreatedByUserId INT NULL,
                    CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
                );
                INSERT INTO dbo.KnowledgeDocuments (Title, Content, Category, AllowedRolesJson)
                VALUES
                    (N'Quy chế Nghỉ phép & Chấm công 2026', N'Nhân viên chính thức được hưởng 12 ngày phép năm, cộng dồn tối đa 5 ngày sang quý I năm sau (hết hạn 31/03). Check-in qua Face Match & Wi-Fi văn phòng trước 08:30.', N'Policy', N'["All"]'),
                    (N'Quy chế Lương, Thưởng & Định biên nội bộ (HR/Manager)', N'Tài liệu nội bộ dành cho Quản lý và HR về nguyên tắc xét thưởng KPI, điều chỉnh lương định kỳ và hạn mức phê duyệt ngân sách phòng ban.', N'HR_Confidential', N'["SuperAdmin","HR","Manager"]');
            END

            IF OBJECT_ID('dbo.AiUserMemories', 'U') IS NULL
            BEGIN
                CREATE TABLE dbo.AiUserMemories (
                    Id INT IDENTITY(1,1) PRIMARY KEY,
                    UserId INT NOT NULL REFERENCES dbo.Users(Id),
                    MemoryKey NVARCHAR(100) NOT NULL,
                    MemoryValue NVARCHAR(1000) NOT NULL,
                    UpdatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
                    CONSTRAINT UQ_AiUserMemories_User_Key UNIQUE (UserId, MemoryKey)
                );
            END

            IF OBJECT_ID('dbo.AiAuditLogs', 'U') IS NULL
            BEGIN
                CREATE TABLE dbo.AiAuditLogs (
                    Id INT IDENTITY(1,1) PRIMARY KEY,
                    UserId INT NOT NULL,
                    ActionType NVARCHAR(50) NOT NULL,
                    PromptSummary NVARCHAR(500) NOT NULL,
                    ToolsInvokedJson NVARCHAR(MAX) NULL,
                    CreditsUsed INT NOT NULL DEFAULT 1,
                    Status NVARCHAR(30) NOT NULL DEFAULT N'Success',
                    CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
                );
                CREATE NONCLUSTERED INDEX IX_AiAuditLogs_CreatedAt ON dbo.AiAuditLogs(CreatedAt DESC);
            END
            """;
        await _db.Database.ExecuteSqlRawAsync(sql, ct);
    }

    private async Task<int?> GetCurrentDeptIdAsync(CancellationToken ct)
    {
        if (!_currentUser.EmployeeId.HasValue) return null;
        return await _db.Employees.AsNoTracking()
            .Where(e => e.Id == _currentUser.EmployeeId.Value)
            .Select(e => (int?)e.DepartmentId)
            .FirstOrDefaultAsync(ct);
    }

    private static List<string> ParseRoles(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return ["All"];
        try { return JsonSerializer.Deserialize<List<string>>(json, WebJson) ?? ["All"]; }
        catch { return ["All"]; }
    }

    private static List<int> ParseDeptIds(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return [];
        try { return JsonSerializer.Deserialize<List<int>>(json, WebJson) ?? []; }
        catch { return []; }
    }

    private bool IsAllowed(KnowledgeDocument doc, string role, int? deptId)
    {
        if (string.Equals(role, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
            return true;

        var roles = ParseRoles(doc.AllowedRolesJson);
        var roleMatch = roles.Any(r =>
            string.Equals(r, "All", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(r, role, StringComparison.OrdinalIgnoreCase));
        if (!roleMatch) return false;

        var depts = ParseDeptIds(doc.AllowedDepartmentIdsJson);
        if (depts.Count > 0 && (!deptId.HasValue || !depts.Contains(deptId.Value)))
            return false;

        return true;
    }

    private static KnowledgeDocDto ToDto(KnowledgeDocument d) => new(
        d.Id, d.Title, d.Content, d.Category,
        ParseRoles(d.AllowedRolesJson),
        ParseDeptIds(d.AllowedDepartmentIdsJson),
        d.IsActive, d.CreatedAt);

    public async Task<List<KnowledgeDocDto>> GetAccessibleKnowledgeAsync(CancellationToken ct = default)
    {
        var role = _currentUser.Role ?? "Employee";
        var deptId = await GetCurrentDeptIdAsync(ct);
        var docs = await _db.KnowledgeDocuments.AsNoTracking()
            .Where(d => d.IsActive)
            .OrderByDescending(d => d.Id)
            .ToListAsync(ct);

        return docs.Where(d => IsAllowed(d, role, deptId)).Select(ToDto).ToList();
    }

    public async Task<KnowledgeDocDto> CreateKnowledgeAsync(CreateKnowledgeDocRequest request, CancellationToken ct = default)
    {
        if (_currentUser.Role is not ("SuperAdmin" or "HR"))
            throw new ForbiddenException("Chỉ HR hoặc SuperAdmin mới được thêm tài liệu tri thức.");
        if (string.IsNullOrWhiteSpace(request.Title) || string.IsNullOrWhiteSpace(request.Content))
            throw new AppException("Tiêu đề và nội dung tài liệu không được để trống.");

        var doc = new KnowledgeDocument
        {
            Title = request.Title.Trim(),
            Content = request.Content.Trim(),
            Category = string.IsNullOrWhiteSpace(request.Category) ? "Policy" : request.Category.Trim(),
            AllowedRolesJson = JsonSerializer.Serialize(request.AllowedRoles is { Count: > 0 } ? request.AllowedRoles : ["All"], WebJson),
            AllowedDepartmentIdsJson = request.AllowedDepartmentIds is { Count: > 0 } ? JsonSerializer.Serialize(request.AllowedDepartmentIds, WebJson) : null,
            IsActive = true,
            CreatedByUserId = _currentUser.UserId,
            CreatedAt = DateTime.UtcNow
        };
        _db.KnowledgeDocuments.Add(doc);
        await _db.SaveChangesAsync(ct);
        return ToDto(doc);
    }

    public async Task DeleteKnowledgeAsync(int id, CancellationToken ct = default)
    {
        if (_currentUser.Role is not ("SuperAdmin" or "HR"))
            throw new ForbiddenException("Chỉ HR hoặc SuperAdmin mới được xóa tài liệu tri thức.");
        var doc = await _db.KnowledgeDocuments.FirstOrDefaultAsync(d => d.Id == id, ct)
            ?? throw new NotFoundException("Không tìm thấy tài liệu tri thức.");
        _db.KnowledgeDocuments.Remove(doc);
        await _db.SaveChangesAsync(ct);
    }

    public async Task<List<KnowledgeDocDto>> SearchAccessibleKnowledgeAsync(string query, CancellationToken ct = default)
    {
        var userId = _currentUser.UserId ?? throw new UnauthorizedException();
        var accessible = await GetAccessibleKnowledgeAsync(ct);
        var q = (query ?? string.Empty).Trim();
        var matched = string.IsNullOrWhiteSpace(q)
            ? accessible
            : accessible.Where(d =>
                d.Title.Contains(q, StringComparison.OrdinalIgnoreCase) ||
                d.Content.Contains(q, StringComparison.OrdinalIgnoreCase)).ToList();

        await RecordAuditAsync(userId, "KnowledgeQuery", q.Length > 200 ? q[..200] : q, 1, "Success", ct);
        return matched;
    }

    public async Task<List<AiUserMemory>> GetMyMemoriesAsync(CancellationToken ct = default)
    {
        var userId = _currentUser.UserId ?? throw new UnauthorizedException();
        return await _db.AiUserMemories.AsNoTracking()
            .Where(m => m.UserId == userId)
            .OrderBy(m => m.MemoryKey)
            .ToListAsync(ct);
    }

    public async Task<AiUserMemory> UpsertMyMemoryAsync(UpsertAiMemoryRequest request, CancellationToken ct = default)
    {
        var userId = _currentUser.UserId ?? throw new UnauthorizedException();
        if (string.IsNullOrWhiteSpace(request.MemoryKey) || string.IsNullOrWhiteSpace(request.MemoryValue))
            throw new AppException("MemoryKey và MemoryValue không được để trống.");

        var key = request.MemoryKey.Trim();
        var existing = await _db.AiUserMemories.FirstOrDefaultAsync(m => m.UserId == userId && m.MemoryKey == key, ct);
        if (existing is null)
        {
            existing = new AiUserMemory
            {
                UserId = userId,
                MemoryKey = key,
                MemoryValue = request.MemoryValue.Trim(),
                UpdatedAt = DateTime.UtcNow
            };
            _db.AiUserMemories.Add(existing);
        }
        else
        {
            existing.MemoryValue = request.MemoryValue.Trim();
            existing.UpdatedAt = DateTime.UtcNow;
        }
        await _db.SaveChangesAsync(ct);
        return existing;
    }

    public async Task DeleteMyMemoryAsync(string key, CancellationToken ct = default)
    {
        var userId = _currentUser.UserId ?? throw new UnauthorizedException();
        var existing = await _db.AiUserMemories.FirstOrDefaultAsync(m => m.UserId == userId && m.MemoryKey == key, ct);
        if (existing is not null)
        {
            _db.AiUserMemories.Remove(existing);
            await _db.SaveChangesAsync(ct);
        }
    }

    public async Task<object> GetMcpContextAsync(CancellationToken ct = default)
    {
        var userId = _currentUser.UserId ?? throw new UnauthorizedException();
        var memories = await GetMyMemoriesAsync(ct);
        var docs = await GetAccessibleKnowledgeAsync(ct);
        var quota = await GetMyQuotaAsync(ct);
        await RecordAuditAsync(userId, "McpContext", "Fetch MCP context", 0, "Success", ct);
        return new
        {
            protocol = "mcp-hrm-v1",
            userId,
            role = _currentUser.Role,
            quota,
            memories = memories.Select(m => new { m.MemoryKey, m.MemoryValue, m.UpdatedAt }),
            accessibleKnowledgeCount = docs.Count,
            accessibleKnowledgeTitles = docs.Select(d => d.Title).Take(10)
        };
    }

    public async Task<AiQuotaDto> GetMyQuotaAsync(CancellationToken ct = default)
    {
        var userId = _currentUser.UserId ?? throw new UnauthorizedException();
        var settings = await _clientFactory.GetSettingsAsync(ct);
        var todayUtc = DateTime.UtcNow.Date;
        var usedToday = await _db.AiMessages.AsNoTracking()
            .CountAsync(m => m.Conversation.UserId == userId && m.Role == "user" && m.CreatedAt >= todayUtc, ct);
        var totalCredits = await _db.AiAuditLogs.AsNoTracking()
            .Where(a => a.UserId == userId)
            .SumAsync(a => (int?)a.CreditsUsed, ct) ?? 0;

        return new AiQuotaDto(
            settings.DailyLimitPerUser,
            usedToday,
            Math.Max(0, settings.DailyLimitPerUser - usedToday),
            totalCredits);
    }

    public async Task<List<AiAuditLog>> GetAuditLogsAsync(CancellationToken ct = default)
    {
        if (_currentUser.Role is not ("SuperAdmin" or "HR"))
            throw new ForbiddenException("Chỉ SuperAdmin hoặc HR mới được xem AI Audit Logs.");

        return await _db.AiAuditLogs.AsNoTracking()
            .OrderByDescending(a => a.Id)
            .Take(100)
            .ToListAsync(ct);
    }

    public async Task<WorkflowAiEvaluateResponse> EvaluateWorkflowNodeAsync(WorkflowAiEvaluateRequest request, CancellationToken ct = default)
    {
        var userId = _currentUser.UserId ?? throw new UnauthorizedException();
        var checks = new List<string>();
        var recommendation = "Approve";
        var confidence = 90;

        if (request.Amount.HasValue && request.Amount.Value > 20_000_000m)
        {
            recommendation = "Review";
            confidence = 82;
            checks.Add("Số tiền vượt ngưỡng 20,000,000 VNĐ — cần Giám đốc thẩm định.");
        }
        else
        {
            checks.Add("Hạn mức tài chính nằm trong ngưỡng cho phép.");
        }

        if (string.IsNullOrWhiteSpace(request.Reason) || request.Reason.Trim().Length < 5)
        {
            recommendation = "Flagged";
            confidence = 95;
            checks.Add("Lý do giải trình quá ngắn, đề nghị bổ sung thông tin.");
        }
        else
        {
            checks.Add("Lý do đề xuất rõ ràng.");
        }

        var rationale = $"AI Workflow Node đánh giá đơn {request.RequestType} (\"{request.Title}\"): {recommendation}.";
        if (_llmRouter is not null)
        {
            try
            {
                var outcome = await _llmRouter.ExecuteTurnAsync(
                    "Bạn là AI Workflow Node thẩm định đơn từ ngắn gọn (1-2 câu tiếng Việt).",
                    [("user", $"Loại đơn: {request.RequestType}, Tiêu đề: {request.Title}, Lý do: {request.Reason}, Số tiền: {request.Amount ?? 0}")],
                    null, null, "Chat", _ => Task.CompletedTask, _ => Task.CompletedTask, ct, true);
                if (!string.IsNullOrWhiteSpace(outcome.Content))
                    rationale = outcome.Content.Trim();
            }
            catch { /* deterministic fallback already populated */ }
        }

        await RecordAuditAsync(userId, "WorkflowAiNode", $"{request.RequestType}: {request.Title}", 1, "Success", ct);
        return new WorkflowAiEvaluateResponse(recommendation, confidence, rationale, checks);
    }

    public async Task RecordAuditAsync(int userId, string actionType, string promptSummary, int credits = 1, string status = "Success", CancellationToken ct = default)
    {
        _db.AiAuditLogs.Add(new AiAuditLog
        {
            UserId = userId,
            ActionType = actionType,
            PromptSummary = string.IsNullOrWhiteSpace(promptSummary) ? "-" : (promptSummary.Length > 480 ? promptSummary[..480] : promptSummary),
            CreditsUsed = credits,
            Status = status,
            CreatedAt = DateTime.UtcNow
        });
        await _db.SaveChangesAsync(ct);
    }
}

