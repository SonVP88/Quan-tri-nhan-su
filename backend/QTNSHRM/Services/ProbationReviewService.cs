using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Hubs;
using QTNSHRM.Models;
using QTNSHRM.Provider;

namespace QTNSHRM.Services;

public interface IProbationReviewService
{
    Task EnsureSchemaAsync(CancellationToken ct = default);
    Task<List<ProbationReviewDto>> GetReviewsAsync(string? status, string? result, int? departmentId, string? keyword, CancellationToken ct = default);
    Task<ProbationReviewDto> GetByIdAsync(int id, CancellationToken ct = default);
    Task<ProbationReviewDto> CreateManualAsync(CreateProbationReviewRequest request, CancellationToken ct = default);
    Task<ProbationReviewDto> SubmitSelfReviewAsync(int id, SubmitSelfReviewRequest request, CancellationToken ct = default);
    Task<ProbationReviewDto> SubmitManagerEvaluationAsync(int id, SubmitManagerEvaluationRequest request, CancellationToken ct = default);
    Task<ProbationReviewDto> HrFinalizeAsync(int id, HrFinalizeProbationRequest request, CancellationToken ct = default);
}

public class ProbationReviewService : IProbationReviewService
{
    private static readonly JsonSerializerOptions WebJson = new(JsonSerializerDefaults.Web);

    private readonly QTNSHRMDbContext _db;
    private readonly ICurrentUserProvider _currentUser;
    private readonly IHubContext<NotificationHub>? _notifHub;
    private readonly IOutboxService? _outbox;
    private readonly ISystemSettingService? _settings;
    private readonly IHrAutomationService? _hrAutomation;

    public ProbationReviewService(
        QTNSHRMDbContext db,
        ICurrentUserProvider currentUser,
        IHubContext<NotificationHub>? notifHub = null,
        IOutboxService? outbox = null,
        ISystemSettingService? settings = null,
        IHrAutomationService? hrAutomation = null)
    {
        _hrAutomation = hrAutomation;
        _settings = settings;
        _db = db;
        _currentUser = currentUser;
        _notifHub = notifHub;
        _outbox = outbox;
    }

    private int RequireUserId() => _currentUser.UserId ?? throw new UnauthorizedException();

    public async Task EnsureSchemaAsync(CancellationToken ct = default)
    {
        var statements = new[]
        {
            """
            IF OBJECT_ID('dbo.ProbationReviews', 'U') IS NULL
            CREATE TABLE dbo.ProbationReviews (
                Id                      INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
                EmployeeId              INT               NOT NULL REFERENCES dbo.Employees(Id),
                ReviewerUserId          INT               NOT NULL REFERENCES dbo.Users(Id),
                ProbationStartDate      DATE              NOT NULL,
                ProbationEndDate        DATE              NOT NULL,
                SelfReviewJson          NVARCHAR(MAX)     NULL,
                ManagerEvaluationJson   NVARCHAR(MAX)     NULL,
                OverallScore            DECIMAL(4,2)      NULL,
                Result                  NVARCHAR(30)      NULL,
                ProposedBaseSalary      DECIMAL(18,2)     NULL,
                ProposedInsuranceSalary DECIMAL(18,2)     NULL,
                ExtendDays              INT               NULL,
                Status                  NVARCHAR(30)      NOT NULL DEFAULT N'PendingSelfReview',
                ApprovedByUserId        INT               NULL REFERENCES dbo.Users(Id),
                ApprovedAt              DATETIME2         NULL,
                HrNote                  NVARCHAR(1000)    NULL,
                CreatedAt               DATETIME2         NOT NULL DEFAULT GETUTCDATE(),
                UpdatedAt               DATETIME2         NOT NULL DEFAULT GETUTCDATE()
            );
            """,
            """
            IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_ProbationReviews_Employee_Status' AND object_id = OBJECT_ID('dbo.ProbationReviews'))
            CREATE NONCLUSTERED INDEX IX_ProbationReviews_Employee_Status ON dbo.ProbationReviews(EmployeeId, Status);
            """,
            """
            IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_ProbationReviews_ReviewerUserId' AND object_id = OBJECT_ID('dbo.ProbationReviews'))
            CREATE NONCLUSTERED INDEX IX_ProbationReviews_ReviewerUserId ON dbo.ProbationReviews(ReviewerUserId);
            """,
            SeedHistory.OnceSql("SampleProbationReview", """
            IF NOT EXISTS (SELECT 1 FROM dbo.ProbationReviews)
               AND EXISTS (SELECT 1 FROM dbo.Employees WHERE Status = N'Probation')
            BEGIN
                INSERT INTO dbo.ProbationReviews (EmployeeId, ReviewerUserId, ProbationStartDate, ProbationEndDate, Status)
                SELECT TOP 1
                    e.Id,
                    COALESCE(
                        (SELECT TOP 1 uMgr.Id FROM dbo.Users uMgr WHERE uMgr.EmployeeId = COALESCE(e.ManagerId, d.ManagerId) AND uMgr.IsActive = 1),
                        1
                    ),
                    e.HireDate,
                    DATEADD(DAY, 60, e.HireDate),
                    N'PendingSelfReview'
                FROM dbo.Employees e
                JOIN dbo.Departments d ON e.DepartmentId = d.Id
                WHERE e.Status = N'Probation';
            END
            """)
        };

        foreach (var sql in statements)
        {
            await _db.Database.ExecuteSqlRawAsync(sql, ct);
        }
    }

    public async Task<List<ProbationReviewDto>> GetReviewsAsync(string? status, string? result, int? departmentId, string? keyword, CancellationToken ct = default)
    {
        var userId = RequireUserId();
        var empId = _currentUser.EmployeeId;

        var query = _db.ProbationReviews
            .AsNoTracking()
            .Include(r => r.Employee).ThenInclude(e => e.Department)
            .Include(r => r.Employee).ThenInclude(e => e.Position)
            .Include(r => r.ReviewerUser).ThenInclude(u => u.Employee)
            .Include(r => r.ApprovedByUser).ThenInclude(u => u!.Employee)
            .AsQueryable();

        var isHrOrAdmin = _currentUser.IsHr();

        if (!isHrOrAdmin)
        {
            if (_currentUser.IsManager() && empId.HasValue)
            {
                query = query.Where(r =>
                    r.ReviewerUserId == userId
                    || r.EmployeeId == empId.Value
                    || r.Employee.ManagerId == empId.Value
                    || r.Employee.Department.ManagerId == empId.Value);
            }
            else if (empId.HasValue)
            {
                query = query.Where(r => r.EmployeeId == empId.Value);
            }
            else
            {
                return [];
            }
        }

        if (!string.IsNullOrWhiteSpace(status))
            query = query.Where(r => r.Status == status.Trim());
        if (!string.IsNullOrWhiteSpace(result))
            query = query.Where(r => r.Result == result.Trim());
        if (departmentId.HasValue)
            query = query.Where(r => r.Employee.DepartmentId == departmentId.Value);
        if (!string.IsNullOrWhiteSpace(keyword))
        {
            var kw = keyword.Trim();
            query = query.Where(r =>
                r.Employee.FullName.Contains(kw) ||
                r.Employee.EmployeeCode.Contains(kw) ||
                r.Employee.Email.Contains(kw));
        }

        var list = await query.OrderByDescending(r => r.UpdatedAt).ToListAsync(ct);
        return list.Select(MapDto).ToList();
    }

    public async Task<ProbationReviewDto> GetByIdAsync(int id, CancellationToken ct = default)
    {
        var userId = RequireUserId();
        var empId = _currentUser.EmployeeId;

        var review = await LoadByIdAsync(id, ct);
        var isHrOrAdmin = _currentUser.IsHr();

        if (!isHrOrAdmin)
        {
            var isManagerScope = _currentUser.IsManager() && empId.HasValue && (
                review.ReviewerUserId == userId ||
                review.Employee.ManagerId == empId.Value ||
                review.Employee.Department.ManagerId == empId.Value);
            var isSelf = empId.HasValue && review.EmployeeId == empId.Value;

            if (!isManagerScope && !isSelf)
                throw new ForbiddenException("Bạn không có quyền xem phiếu đánh giá thử việc này.");
        }

        return MapDto(review);
    }

    public async Task<ProbationReviewDto> CreateManualAsync(CreateProbationReviewRequest request, CancellationToken ct = default)
    {
        RequireHrOrAdmin();

        var emp = await _db.Employees
            .Include(e => e.Department)
            .Include(e => e.User)
            .FirstOrDefaultAsync(e => e.Id == request.EmployeeId, ct)
            ?? throw new NotFoundException("Không tìm thấy nhân viên.");

        if (!emp.Status.Equals("Probation", StringComparison.OrdinalIgnoreCase))
            throw new BusinessValidationException("employeeId", "Nhân viên này không ở trạng thái Thử việc.");

        var hasOpen = await _db.ProbationReviews.AnyAsync(r =>
            r.EmployeeId == emp.Id && r.Status != "Approved" && r.Status != "Rejected", ct);
        if (hasOpen)
            throw new BusinessValidationException("employeeId", "Nhân viên này đang có một phiếu đánh giá thử việc chưa hoàn tất.");

        var reviewerUserId = request.ReviewerUserId ?? await ResolveReviewerUserIdAsync(emp, ct);
        var startDate = request.ProbationStartDate ?? emp.HireDate;
        var rules = _settings is null
            ? new AutomationRulesSettings()
            : await _settings.GetAsync<AutomationRulesSettings>(SettingKeys.AutomationRules, ct);
        var endDate = request.ProbationEndDate ?? (await ProbationPolicy.GetEndDatesAsync(_db, rules, new[] { emp }, ct))[emp.Id];

        var now = DateTime.UtcNow;
        var review = new ProbationReview
        {
            EmployeeId = emp.Id,
            ReviewerUserId = reviewerUserId,
            ProbationStartDate = startDate,
            ProbationEndDate = endDate,
            Status = "PendingSelfReview",
            CreatedAt = now,
            UpdatedAt = now
        };
        _db.ProbationReviews.Add(review);
        await _db.SaveChangesAsync(ct);

        if (emp.User is not null && emp.User.IsActive)
        {
            await SendNotificationAsync(
                emp.User.Id,
                "ProbationReview",
                "Yêu cầu tự đánh giá thử việc",
                $"Phiếu đánh giá thử việc của bạn (kết thúc {endDate:dd/MM/yyyy}) đã được khởi tạo. Vui lòng hoàn thành tự đánh giá.",
                $"/hr/probation-reviews/{review.Id}",
                review.Id,
                ct);
        }

        return MapDto(await LoadByIdAsync(review.Id, ct));
    }

    public async Task<ProbationReviewDto> SubmitSelfReviewAsync(int id, SubmitSelfReviewRequest request, CancellationToken ct = default)
    {
        var empId = _currentUser.EmployeeId ?? throw new ForbiddenException("Tài khoản của bạn chưa liên kết hồ sơ nhân viên.");
        var review = await _db.ProbationReviews
            .Include(r => r.Employee)
            .FirstOrDefaultAsync(r => r.Id == id, ct)
            ?? throw new NotFoundException("Không tìm thấy phiếu đánh giá thử việc.");

        if (review.EmployeeId != empId)
            throw new ForbiddenException("Chỉ nhân viên sở hữu phiếu mới được gửi tự đánh giá.");
        if (review.Status != "PendingSelfReview")
            throw new AppException("Phiếu đánh giá không ở trạng thái chờ nhân viên tự đánh giá.");
        if (string.IsNullOrWhiteSpace(request.Achievements))
            throw new AppException("Vui lòng nhập kết quả/thành tích đạt được trong thời gian thử việc.");

        var payload = new SelfReviewPayload(
            request.Achievements.Trim(),
            request.Challenges?.Trim() ?? string.Empty,
            request.Expectations?.Trim() ?? string.Empty);

        review.SelfReviewJson = JsonSerializer.Serialize(payload, WebJson);
        review.Status = "PendingManager";
        review.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);

        await SendNotificationAsync(
            review.ReviewerUserId,
            "ProbationReview",
            $"Chờ đánh giá thử việc: {review.Employee.FullName}",
            $"{review.Employee.FullName} đã hoàn thành tự đánh giá thử việc. Vui lòng đánh giá và đề xuất kết quả.",
            $"/hr/probation-reviews/{review.Id}",
            review.Id,
            ct);

        return MapDto(await LoadByIdAsync(review.Id, ct));
    }

    public async Task<ProbationReviewDto> SubmitManagerEvaluationAsync(int id, SubmitManagerEvaluationRequest request, CancellationToken ct = default)
    {
        var userId = RequireUserId();
        var isSuperAdmin = (_currentUser.Role ?? "").Equals("SuperAdmin", StringComparison.OrdinalIgnoreCase);

        var review = await _db.ProbationReviews
            .Include(r => r.Employee)
            .FirstOrDefaultAsync(r => r.Id == id, ct)
            ?? throw new NotFoundException("Không tìm thấy phiếu đánh giá thử việc.");

        if (review.ReviewerUserId != userId && !isSuperAdmin)
            throw new ForbiddenException("Chỉ quản lý trực tiếp được phân công (hoặc Quản trị viên cao nhất) mới có quyền đánh giá phiếu này.");
        if (review.Status != "PendingManager")
            throw new AppException("Phiếu đánh giá không ở trạng thái chờ Quản lý đánh giá.");

        var scores = new[] { request.Technical, request.Delivery, request.Proactivity, request.Teamwork, request.Compliance };
        if (scores.Any(s => s < 1 || s > 10))
            throw new BusinessValidationException("scores", "Điểm mỗi tiêu chí phải nằm trong thang từ 1 đến 10.");

        var result = (request.Result ?? "").Trim();
        if (result is not ("Pass" or "Extend" or "Fail"))
            throw new BusinessValidationException("result", "Kết quả đánh giá phải là Đạt, Gia hạn hoặc Không đạt.");

        if (result == "Pass")
        {
            if ((request.ProposedBaseSalary ?? 0) <= 0 || (request.ProposedInsuranceSalary ?? 0) <= 0)
                throw new BusinessValidationException("proposedBaseSalary", "Khi đề xuất Đạt, vui lòng nhập mức Lương cơ bản và Lương đóng BHXH đề xuất (> 0).");
        }
        else if (result == "Extend" && request.ExtendDays is < 1 or > 60)
        {
            throw new BusinessValidationException("extendDays", "Số ngày gia hạn thử việc phải nằm trong khoảng từ 1 đến 60 ngày.");
        }

        var evalPayload = new ManagerEvaluationPayload(
            request.Technical,
            request.Delivery,
            request.Proactivity,
            request.Teamwork,
            request.Compliance,
            request.Comment?.Trim() ?? string.Empty);

        review.ManagerEvaluationJson = JsonSerializer.Serialize(evalPayload, WebJson);
        review.OverallScore = Math.Round((decimal)scores.Average(), 2);
        review.Result = result;
        review.ProposedBaseSalary = result == "Pass" ? request.ProposedBaseSalary : null;
        review.ProposedInsuranceSalary = result == "Pass" ? request.ProposedInsuranceSalary : null;
        review.ExtendDays = result == "Extend" ? (request.ExtendDays is > 0 ? request.ExtendDays : 30) : null;
        review.Status = "PendingHRApproval";
        review.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);

        var hrUserIds = await _db.Users
            .AsNoTracking()
            .Where(u => u.IsActive).InRole("HR")
            .Select(u => u.Id)
            .ToListAsync(ct);

        foreach (var hrUid in hrUserIds)
        {
            await SendNotificationAsync(
                hrUid,
                "ProbationReview",
                $"Nhân sự duyệt kết quả thử việc: {review.Employee.FullName}",
                $"Quản lý đã đánh giá thử việc cho {review.Employee.FullName} (Kết quả: {result}, Điểm: {review.OverallScore}).",
                $"/hr/probation-reviews/{review.Id}",
                review.Id,
                ct);
        }

        return MapDto(await LoadByIdAsync(review.Id, ct));
    }

    public async Task<ProbationReviewDto> HrFinalizeAsync(int id, HrFinalizeProbationRequest request, CancellationToken ct = default)
    {
        RequireHrOrAdmin();
        var hrUserId = RequireUserId();

        await using var tx = _db.Database.IsRelational() ? await _db.Database.BeginTransactionAsync(ct) : null;

        var review = await _db.ProbationReviews
            .Include(r => r.Employee).ThenInclude(e => e.User)
            .FirstOrDefaultAsync(r => r.Id == id, ct)
            ?? throw new NotFoundException("Không tìm thấy phiếu đánh giá thử việc.");

        if (review.Status != "PendingHRApproval")
            throw new AppException("Phiếu đánh giá chưa ở trạng thái chờ Nhân sự phê duyệt.");

        var now = DateTime.UtcNow;
        review.HrNote = string.IsNullOrWhiteSpace(request.HrNote) ? null : request.HrNote.Trim();
        review.UpdatedAt = now;

        if (!request.Approved)
        {
            review.Status = "PendingManager";
            await _db.SaveChangesAsync(ct);
            if (tx is not null) await tx.CommitAsync(ct);

            await SendNotificationAsync(
                review.ReviewerUserId,
                "ProbationReview",
                $"Nhân sự trả lại phiếu thử việc: {review.Employee.FullName}",
                $"Nhân sự đã trả lại đánh giá thử việc của {review.Employee.FullName}. Lý do: {review.HrNote ?? "Vui lòng xem xét lại."}",
                $"/hr/probation-reviews/{review.Id}",
                review.Id,
                ct);

            return MapDto(await LoadByIdAsync(review.Id, ct));
        }

        var emp = review.Employee;
        var oldSnapshot = new
        {
            emp.Status,
            emp.EmploymentType,
            emp.BaseSalary,
            emp.InsuranceSalary,
            emp.ProbationRate,
            review.ProbationEndDate
        };

        review.Status = "Approved";
        review.ApprovedByUserId = hrUserId;
        review.ApprovedAt = now;

        if (review.Result == "Pass")
        {
            var finalBase = request.FinalBaseSalary ?? review.ProposedBaseSalary ?? emp.BaseSalary;
            var finalIns = request.FinalInsuranceSalary ?? review.ProposedInsuranceSalary ?? finalBase;
            if (finalBase <= 0 || finalIns <= 0)
                throw new AppException("Lương chính thức và Lương đóng BHXH chốt cuối cùng phải lớn hơn 0.");

            var effectiveDate = request.OfficialEffectiveDate ?? review.ProbationEndDate.AddDays(1);
            if (effectiveDate < review.ProbationStartDate)
                throw new BusinessValidationException("officialEffectiveDate", "Ngày hiệu lực chính thức không được nhỏ hơn ngày bắt đầu thử việc.");

            var hasInitialHistory = await _db.EmployeeSalaryHistories.AnyAsync(h => h.EmployeeId == emp.Id, ct);
            if (hasInitialHistory)
            {
                // Lưu lại tỷ lệ thử việc trước khi hồ sơ được đặt về 100%, để tính đúng lương tháng chuyển giao.
                var probationHistories = await _db.EmployeeSalaryHistories
                    .Where(h => h.EmployeeId == emp.Id && h.EmploymentStatus == "Probation" && h.ProbationRate == null)
                    .ToListAsync(ct);
                foreach (var history in probationHistories)
                    history.ProbationRate = emp.ProbationRate;
            }
            else
            {
                _db.EmployeeSalaryHistories.Add(new EmployeeSalaryHistory
                {
                    EmployeeId = emp.Id,
                    EffectiveDate = emp.HireDate,
                    EmploymentStatus = "Probation",
                    BaseSalary = emp.BaseSalary,
                    InsuranceSalary = emp.InsuranceSalary ?? emp.BaseSalary,
                    ProbationRate = emp.ProbationRate,
                    Reason = "Khởi tạo khi nhận việc thử việc",
                    CreatedAt = now
                });
            }

            _db.EmployeeSalaryHistories.Add(new EmployeeSalaryHistory
            {
                EmployeeId = emp.Id,
                EffectiveDate = effectiveDate,
                EmploymentStatus = "Official",
                BaseSalary = finalBase,
                InsuranceSalary = finalIns,
                Reason = "Chuyển chính thức sau thử việc",
                SourceProbationReviewId = review.Id,
                CreatedAt = now
            });

            emp.Status = "Official";
            emp.EmploymentType = "Official";
            emp.OfficialDate = effectiveDate;
            emp.BaseSalary = finalBase;
            emp.InsuranceSalary = finalIns;
            emp.ProbationRate = 100.00m;
            emp.UpdatedAt = now;

            _db.AuditLogs.Add(new AuditLog
            {
                UserId = hrUserId,
                Action = "ProbationPassConverted",
                EntityName = "Employees",
                EntityId = emp.Id.ToString(),
                OldValues = JsonSerializer.Serialize(oldSnapshot, WebJson),
                NewValues = JsonSerializer.Serialize(new { emp.Status, emp.EmploymentType, emp.BaseSalary, emp.InsuranceSalary, emp.ProbationRate, emp.OfficialDate }, WebJson),
                CreatedAt = now
            });

            await _db.SaveChangesAsync(ct);
            if (tx is not null) await tx.CommitAsync(ct);

            if (emp.User is not null && emp.User.IsActive)
            {
                await SendNotificationAsync(
                    emp.User.Id,
                    "ProbationReview",
                    "Chúc mừng bạn chính thức gia nhập!",
                    $"Bạn đã vượt qua kỳ thử việc và chính thức chuyển sang trạng thái Nhân viên chính thức (Lương cơ bản: {finalBase:N0} ₫).",
                    "/profile",
                    review.Id,
                    ct);
            }
            await SendNotificationAsync(
                review.ReviewerUserId,
                "ProbationReview",
                $"Đã chuyển chính thức: {emp.FullName}",
                $"Nhân sự đã phê duyệt chuyển chính thức cho {emp.FullName}.",
                $"/hr/employees/{emp.Id}",
                review.Id,
                ct);
        }
        else if (review.Result == "Extend")
        {
            var days = review.ExtendDays is > 0 ? review.ExtendDays.Value : 30;
            review.ProbationEndDate = review.ProbationEndDate.AddDays(days);

            _db.AuditLogs.Add(new AuditLog
            {
                UserId = hrUserId,
                Action = "ProbationExtended",
                EntityName = "ProbationReviews",
                EntityId = review.Id.ToString(),
                OldValues = JsonSerializer.Serialize(oldSnapshot, WebJson),
                NewValues = JsonSerializer.Serialize(new { review.ProbationEndDate, ExtendDays = days }, WebJson),
                CreatedAt = now
            });

            await _db.SaveChangesAsync(ct);
            if (tx is not null) await tx.CommitAsync(ct);

            if (emp.User is not null && emp.User.IsActive)
            {
                await SendNotificationAsync(
                    emp.User.Id,
                    "ProbationReview",
                    "Thông báo gia hạn thời gian thử việc",
                    $"Thời gian thử việc của bạn được gia hạn thêm {days} ngày (đến {review.ProbationEndDate:dd/MM/yyyy}).",
                    $"/hr/probation-reviews/{review.Id}",
                    review.Id,
                    ct);
            }
        }
        else // Fail
        {
            var today = DateOnly.FromDateTime(VietnamTimeHelper.Now());
            var lastDay = request.LastWorkingDate ?? (review.ProbationEndDate > today ? review.ProbationEndDate : today);
            if (lastDay < today)
                throw new BusinessValidationException("lastWorkingDate", "Ngày làm việc cuối không được ở quá khứ.");

            _db.AuditLogs.Add(new AuditLog
            {
                UserId = hrUserId,
                Action = "ProbationFailed",
                EntityName = "ProbationReviews",
                EntityId = review.Id.ToString(),
                OldValues = JsonSerializer.Serialize(oldSnapshot, WebJson),
                NewValues = JsonSerializer.Serialize(new { review.Result, review.Status, review.HrNote, LastWorkingDate = lastDay }, WebJson),
                CreatedAt = now
            });

            await _db.SaveChangesAsync(ct);
            if (_hrAutomation is not null)
                await _hrAutomation.StartOffboardingAsync(emp.Id, lastDay, "ProbationFailed",
                    $"Không đạt thử việc, ngày làm việc cuối {lastDay:dd/MM/yyyy}", hrUserId, review.HrNote, ct);
            if (tx is not null) await tx.CommitAsync(ct);

            if (emp.User is not null && emp.User.IsActive)
            {
                await SendNotificationAsync(
                    emp.User.Id,
                    "ProbationReview",
                    "Kết quả đánh giá thử việc",
                    $"Phiếu đánh giá thử việc của bạn đã được Nhân sự chốt kết quả. Ngày làm việc cuối là {lastDay:dd/MM/yyyy}. Bộ phận Nhân sự sẽ liên hệ trao đổi trực tiếp.",
                    $"/hr/probation-reviews/{review.Id}",
                    review.Id,
                    ct);
            }
        }

        return MapDto(await LoadByIdAsync(review.Id, ct));
    }

    private void RequireHrOrAdmin()
    {
        var role = _currentUser.Role ?? "";
        if (!role.Equals("SuperAdmin", StringComparison.OrdinalIgnoreCase)
            && !_currentUser.Permissions.Contains(Permissions.EmployeesManage, StringComparer.OrdinalIgnoreCase))
        {
            throw new ForbiddenException("Chỉ người có quyền quản lý nhân sự mới có quyền thực hiện thao tác này.");
        }
    }

    private async Task<int> ResolveReviewerUserIdAsync(Employee emp, CancellationToken ct)
    {
        var mgrEmpId = emp.ManagerId ?? emp.Department?.ManagerId;
        if (mgrEmpId.HasValue)
        {
            var mgrUid = await _db.Users.AsNoTracking()
                .Where(u => u.EmployeeId == mgrEmpId.Value && u.IsActive)
                .Select(u => (int?)u.Id)
                .FirstOrDefaultAsync(ct);
            if (mgrUid.HasValue) return mgrUid.Value;
        }
        return await _db.Users.AsNoTracking()
            .Where(u => u.IsActive)
            .OrderBy(u => u.Id)
            .Select(u => u.Id)
            .FirstAsync(ct);
    }

    private async Task<ProbationReview> LoadByIdAsync(int id, CancellationToken ct)
    {
        return await _db.ProbationReviews
            .AsNoTracking()
            .Include(r => r.Employee).ThenInclude(e => e.Department)
            .Include(r => r.Employee).ThenInclude(e => e.Position)
            .Include(r => r.ReviewerUser).ThenInclude(u => u.Employee)
            .Include(r => r.ApprovedByUser).ThenInclude(u => u!.Employee)
            .FirstOrDefaultAsync(r => r.Id == id, ct)
            ?? throw new NotFoundException("Không tìm thấy phiếu đánh giá thử việc.");
    }

    private async Task SendNotificationAsync(int userId, string type, string title, string message, string actionUrl, int refId, CancellationToken ct)
    {
        var notif = new Notification
        {
            UserId = userId,
            Title = title,
            Message = message,
            Type = type,
            ReferenceId = refId,
            ActionUrl = actionUrl,
            IsRead = false,
            CreatedAt = DateTime.UtcNow
        };
        _db.Notifications.Add(notif);
        await _db.SaveChangesAsync(ct);

        if (_outbox is not null)
        {
            await _outbox.EnqueueNotificationAsync(userId, new NotificationDto(
                notif.Id, notif.Title, notif.Message, notif.Type, notif.ReferenceId, notif.ActionUrl, notif.IsRead, notif.CreatedAt), ct);
            await _db.SaveChangesAsync(ct);
        }
        else if (_notifHub is not null)
        {
            await _notifHub.Clients.Group($"user_{userId}").SendAsync("ReceiveNotification", new
            {
                id = notif.Id,
                title = notif.Title,
                message = notif.Message,
                type = notif.Type,
                referenceId = notif.ReferenceId,
                actionUrl = notif.ActionUrl,
                isRead = false,
                createdAt = notif.CreatedAt
            }, ct);
        }
    }

    private static ProbationReviewDto MapDto(ProbationReview r)
    {
        SelfReviewPayload? selfReview = null;
        if (!string.IsNullOrWhiteSpace(r.SelfReviewJson))
        {
            try { selfReview = JsonSerializer.Deserialize<SelfReviewPayload>(r.SelfReviewJson, WebJson); } catch { }
        }

        ManagerEvaluationPayload? mgrEval = null;
        if (!string.IsNullOrWhiteSpace(r.ManagerEvaluationJson))
        {
            try { mgrEval = JsonSerializer.Deserialize<ManagerEvaluationPayload>(r.ManagerEvaluationJson, WebJson); } catch { }
        }

        return new ProbationReviewDto(
            r.Id,
            r.EmployeeId,
            r.Employee.EmployeeCode,
            r.Employee.FullName,
            r.Employee.Email,
            r.Employee.AvatarUrl,
            r.Employee.Department.DepartmentName,
            r.Employee.Position.PositionName,
            r.Employee.BaseSalary,
            r.Employee.InsuranceSalary,
            r.ReviewerUserId,
            r.ReviewerUser.Employee?.FullName ?? r.ReviewerUser.Email,
            r.ProbationStartDate,
            r.ProbationEndDate,
            selfReview,
            mgrEval,
            r.OverallScore,
            r.Result,
            r.ProposedBaseSalary,
            r.ProposedInsuranceSalary,
            r.ExtendDays,
            r.Status,
            r.ApprovedByUserId,
            r.ApprovedByUser?.Employee?.FullName ?? r.ApprovedByUser?.Email,
            r.ApprovedAt,
            r.HrNote,
            r.CreatedAt,
            r.UpdatedAt
        );
    }
}
