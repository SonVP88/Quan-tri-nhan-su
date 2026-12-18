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

public interface IAttendancePeriodService
{
    Task EnsureSchemaAsync(CancellationToken ct = default);
    Task<AttendancePeriodSummaryDto> GetPeriodAsync(int year, int month, CancellationToken ct = default);
    Task<AttendancePeriodSummaryDto> OpenConfirmAsync(int year, int month, OpenAttendanceConfirmRequest? request, CancellationToken ct = default);
    Task<AttendancePeriodSummaryDto> SubmitMyConfirmAsync(int year, int month, MyAttendanceConfirmRequest request, CancellationToken ct = default);
    Task<AttendancePeriodSummaryDto> LockPeriodAsync(int year, int month, CancellationToken ct = default);
    Task<AttendancePeriodSummaryDto> UnlockPeriodAsync(int year, int month, UnlockAttendancePeriodRequest request, CancellationToken ct = default);
    Task<bool> IsLockedAsync(int year, int month, CancellationToken ct = default);
    Task EnsureDateNotLockedAsync(DateOnly date, CancellationToken ct = default);
}

public class AttendancePeriodService : IAttendancePeriodService
{
    private static readonly JsonSerializerOptions WebJson = new(JsonSerializerDefaults.Web);

    private readonly QTNSHRMDbContext _db;
    private readonly ICurrentUserProvider _currentUser;
    private readonly IHubContext<NotificationHub>? _notifHub;
    private readonly IOutboxService? _outbox;

    public AttendancePeriodService(
        QTNSHRMDbContext db,
        ICurrentUserProvider currentUser,
        IHubContext<NotificationHub>? notifHub = null,
        IOutboxService? outbox = null)
    {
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
            IF OBJECT_ID('dbo.AttendancePeriods', 'U') IS NULL
            CREATE TABLE dbo.AttendancePeriods (
                Id              INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
                [Month]         INT               NOT NULL,
                [Year]          INT               NOT NULL,
                Status          NVARCHAR(20)      NOT NULL DEFAULT N'Open',
                ConfirmDeadline DATETIME2         NULL,
                LockedAt        DATETIME2         NULL,
                LockedByUserId  INT               NULL REFERENCES dbo.Users(Id),
                CreatedAt       DATETIME2         NOT NULL DEFAULT GETUTCDATE(),
                CONSTRAINT UQ_AttendancePeriods_Month_Year UNIQUE ([Month], [Year])
            );
            """,
            """
            IF OBJECT_ID('dbo.EmployeeAttendanceConfirmations', 'U') IS NULL
            CREATE TABLE dbo.EmployeeAttendanceConfirmations (
                Id                 INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
                AttendancePeriodId INT               NOT NULL REFERENCES dbo.AttendancePeriods(Id) ON DELETE CASCADE,
                EmployeeId         INT               NOT NULL REFERENCES dbo.Employees(Id),
                Status             NVARCHAR(20)      NOT NULL DEFAULT N'Pending',
                DisputeNote        NVARCHAR(1000)    NULL,
                ConfirmedAt        DATETIME2         NULL,
                CONSTRAINT UQ_EmpAttendanceConfirm_Period_Emp UNIQUE (AttendancePeriodId, EmployeeId)
            );
            """,
            """
            IF OBJECT_ID('dbo.EmployeeSalaryHistories', 'U') IS NULL
            CREATE TABLE dbo.EmployeeSalaryHistories (
                Id                      INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
                EmployeeId              INT               NOT NULL REFERENCES dbo.Employees(Id) ON DELETE CASCADE,
                EffectiveDate           DATE              NOT NULL,
                EmploymentStatus        NVARCHAR(30)      NOT NULL,
                BaseSalary              DECIMAL(18,2)     NOT NULL,
                InsuranceSalary         DECIMAL(18,2)     NOT NULL,
                Reason                  NVARCHAR(255)     NULL,
                SourceProbationReviewId INT               NULL,
                CreatedAt               DATETIME2         NOT NULL DEFAULT GETUTCDATE()
            );
            """,
            """
            IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_EmployeeSalaryHistories_Emp_Date' AND object_id = OBJECT_ID('dbo.EmployeeSalaryHistories'))
            CREATE NONCLUSTERED INDEX IX_EmployeeSalaryHistories_Emp_Date ON dbo.EmployeeSalaryHistories(EmployeeId, EffectiveDate);
            """,
            """
            INSERT INTO dbo.EmployeeSalaryHistories (EmployeeId, EffectiveDate, EmploymentStatus, BaseSalary, InsuranceSalary, Reason)
            SELECT e.Id, e.HireDate, e.Status, e.BaseSalary, COALESCE(e.InsuranceSalary, e.BaseSalary), N'Khởi tạo từ hồ sơ nhân viên'
            FROM dbo.Employees e
            WHERE NOT EXISTS (SELECT 1 FROM dbo.EmployeeSalaryHistories h WHERE h.EmployeeId = e.Id);
            """,
            """
            IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_ApprovalRequests_Status' AND parent_object_id = OBJECT_ID('dbo.ApprovalRequests') AND [definition] LIKE '%Revoked%')
            BEGIN
                IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_ApprovalRequests_Status' AND parent_object_id = OBJECT_ID('dbo.ApprovalRequests'))
                    ALTER TABLE dbo.ApprovalRequests DROP CONSTRAINT CK_ApprovalRequests_Status;
                ALTER TABLE dbo.ApprovalRequests WITH CHECK ADD CONSTRAINT CK_ApprovalRequests_Status CHECK (Status IN (N'Pending', N'Approved', N'Rejected', N'Withdrawn', N'Cancelled', N'Revoked'));
            END
            IF COL_LENGTH('dbo.Users', 'PreferredLanguage') IS NULL
                ALTER TABLE dbo.Users ADD PreferredLanguage NVARCHAR(10) NOT NULL CONSTRAINT DF_Users_PreferredLanguage DEFAULT (N'vi');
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
            IF COL_LENGTH('dbo.ApprovalRequests', 'RevokeStatus') IS NULL
                ALTER TABLE dbo.ApprovalRequests ADD RevokeStatus NVARCHAR(30) NOT NULL CONSTRAINT DF_ApprovalRequests_RevokeStatus DEFAULT N'None';
            IF COL_LENGTH('dbo.ApprovalRequests', 'RevokeReason') IS NULL
                ALTER TABLE dbo.ApprovalRequests ADD RevokeReason NVARCHAR(1000) NULL;
            IF COL_LENGTH('dbo.ApprovalRequests', 'RevokeRequestedAt') IS NULL
                ALTER TABLE dbo.ApprovalRequests ADD RevokeRequestedAt DATETIME2 NULL;
            IF COL_LENGTH('dbo.ApprovalRequests', 'RevokeProcessedByUserId') IS NULL
                ALTER TABLE dbo.ApprovalRequests ADD RevokeProcessedByUserId INT NULL;
            IF COL_LENGTH('dbo.ApprovalRequests', 'RevokeProcessedAt') IS NULL
                ALTER TABLE dbo.ApprovalRequests ADD RevokeProcessedAt DATETIME2 NULL;
            IF COL_LENGTH('dbo.ApprovalRequests', 'RevokeProcessorNote') IS NULL
                ALTER TABLE dbo.ApprovalRequests ADD RevokeProcessorNote NVARCHAR(500) NULL;
            """
            ,
            """
            IF OBJECT_ID('dbo.AttendanceGroups', 'U') IS NULL
            CREATE TABLE dbo.AttendanceGroups (
                Id                     INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
                GroupCode              NVARCHAR(50)      NOT NULL,
                GroupName              NVARCHAR(150)     NOT NULL,
                Description            NVARCHAR(500)     NULL,
                Timezone               NVARCHAR(50)      NOT NULL CONSTRAINT DF_AttendanceGroups_Timezone DEFAULT (N'Asia/Ho_Chi_Minh'),
                RequireFaceMatch       BIT               NULL,
                FaceMatchThreshold     DECIMAL(5,2)      NULL,
                RequireOfficeNetwork   BIT               NULL,
                AllowWfhBypassNetwork  BIT               NULL,
                AllowGps               BIT               NULL,
                AllowWifi              BIT               NULL,
                AllowMultiplePunches   BIT               NOT NULL CONSTRAINT DF_AttendanceGroups_AllowMultiplePunches DEFAULT (1),
                IsActive               BIT               NOT NULL CONSTRAINT DF_AttendanceGroups_IsActive DEFAULT (1),
                CreatedAt              DATETIME2         NOT NULL CONSTRAINT DF_AttendanceGroups_CreatedAt DEFAULT (SYSUTCDATETIME()),
                UpdatedAt              DATETIME2         NULL,
                CONSTRAINT UQ_AttendanceGroups_GroupCode UNIQUE (GroupCode)
            );
            IF OBJECT_ID('dbo.AttendanceGroupShifts', 'U') IS NULL
            CREATE TABLE dbo.AttendanceGroupShifts (
                Id                 INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
                AttendanceGroupId  INT               NOT NULL REFERENCES dbo.AttendanceGroups(Id) ON DELETE CASCADE,
                WorkShiftId        INT               NOT NULL REFERENCES dbo.WorkShifts(Id) ON DELETE NO ACTION,
                IsDefault          BIT               NOT NULL CONSTRAINT DF_AttendanceGroupShifts_IsDefault DEFAULT (0),
                CreatedAt          DATETIME2         NOT NULL CONSTRAINT DF_AttendanceGroupShifts_CreatedAt DEFAULT (SYSUTCDATETIME()),
                CONSTRAINT UQ_AttendanceGroupShifts_Group_Shift UNIQUE (AttendanceGroupId, WorkShiftId)
            );
            IF OBJECT_ID('dbo.AttendanceGroupMembers', 'U') IS NULL
            CREATE TABLE dbo.AttendanceGroupMembers (
                Id                 INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
                AttendanceGroupId  INT               NOT NULL REFERENCES dbo.AttendanceGroups(Id) ON DELETE CASCADE,
                EmployeeId         INT               NOT NULL REFERENCES dbo.Employees(Id) ON DELETE NO ACTION,
                AssignedAt         DATETIME2         NOT NULL CONSTRAINT DF_AttendanceGroupMembers_AssignedAt DEFAULT (SYSUTCDATETIME()),
                CONSTRAINT UQ_AttendanceGroupMembers_Employee UNIQUE (EmployeeId)
            );
            IF OBJECT_ID('dbo.AttendancePunches', 'U') IS NULL
            CREATE TABLE dbo.AttendancePunches (
                Id                 INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
                EmployeeId         INT               NOT NULL REFERENCES dbo.Employees(Id) ON DELETE NO ACTION,
                WorkShiftId        INT               NOT NULL REFERENCES dbo.WorkShifts(Id) ON DELETE NO ACTION,
                AttendanceGroupId  INT               NULL,
                WorkDate           DATE              NOT NULL,
                CheckInTime        DATETIME2         NOT NULL,
                CheckOutTime       DATETIME2         NULL,
                CheckInSource      NVARCHAR(80)      NULL,
                CheckOutSource     NVARCHAR(80)      NULL,
                CheckInPhotoUrl    NVARCHAR(500)     NULL,
                CheckOutPhotoUrl   NVARCHAR(500)     NULL,
                FaceMatchScore     DECIMAL(5,2)      NULL,
                CheckInIp          NVARCHAR(50)      NULL,
                OfficeLocationId   INT               NULL,
                IsWfh              BIT               NOT NULL CONSTRAINT DF_AttendancePunches_IsWfh DEFAULT (0),
                Notes              NVARCHAR(500)     NULL,
                CreatedAt          DATETIME2         NOT NULL CONSTRAINT DF_AttendancePunches_CreatedAt DEFAULT (SYSUTCDATETIME()),
                UpdatedAt          DATETIME2         NULL
            );
            IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_AttendancePunches_Emp_Date' AND object_id = OBJECT_ID('dbo.AttendancePunches'))
            CREATE NONCLUSTERED INDEX IX_AttendancePunches_Emp_Date ON dbo.AttendancePunches(EmployeeId, WorkDate);
            IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_AttendancePunches_Open' AND object_id = OBJECT_ID('dbo.AttendancePunches'))
            CREATE NONCLUSTERED INDEX IX_AttendancePunches_Open ON dbo.AttendancePunches(EmployeeId, CheckOutTime);
            IF COL_LENGTH('dbo.OfficeLocations', 'WifiBssidsJson') IS NULL
                ALTER TABLE dbo.OfficeLocations ADD WifiBssidsJson NVARCHAR(MAX) NOT NULL CONSTRAINT DF_OfficeLocations_WifiBssidsJson DEFAULT (N'[]');
            IF COL_LENGTH('dbo.AttendanceGroups', 'RequireOvertimeApproval') IS NULL
                ALTER TABLE dbo.AttendanceGroups ADD RequireOvertimeApproval BIT NOT NULL CONSTRAINT DF_AttendanceGroups_RequireOvertimeApproval DEFAULT (1);
            IF OBJECT_ID('dbo.AttendanceGroupScheduleDays', 'U') IS NULL
            CREATE TABLE dbo.AttendanceGroupScheduleDays (
                Id                 INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
                AttendanceGroupId  INT               NOT NULL REFERENCES dbo.AttendanceGroups(Id) ON DELETE CASCADE,
                DayOfWeek          INT               NOT NULL,
                IsWorkingDay       BIT               NOT NULL CONSTRAINT DF_AttendanceGroupScheduleDays_IsWorkingDay DEFAULT (1),
                WorkShiftId        INT               NULL REFERENCES dbo.WorkShifts(Id) ON DELETE NO ACTION,
                CreatedAt          DATETIME2         NOT NULL CONSTRAINT DF_AttendanceGroupScheduleDays_CreatedAt DEFAULT (SYSUTCDATETIME()),
                CONSTRAINT UQ_AttendanceGroupScheduleDays_Group_Day UNIQUE (AttendanceGroupId, DayOfWeek),
                CONSTRAINT CK_AttendanceGroupScheduleDays_Day CHECK (DayOfWeek BETWEEN 0 AND 6)
            );
            """
        };

        foreach (var sql in statements)
        {
            await _db.Database.ExecuteSqlRawAsync(sql, ct);
        }
    }

    public async Task<AttendancePeriodSummaryDto> GetPeriodAsync(int year, int month, CancellationToken ct = default)
    {
        var period = await GetOrCreatePeriodEntityAsync(year, month, ct);
        return await BuildSummaryDtoAsync(period, ct);
    }

    public async Task<AttendancePeriodSummaryDto> OpenConfirmAsync(int year, int month, OpenAttendanceConfirmRequest? request, CancellationToken ct = default)
    {
        RequireHrCbOrAdmin();
        var nowVn = VietnamTimeHelper.Now();
        if (new DateOnly(year, month, 1) > new DateOnly(nowVn.Year, nowVn.Month, 1))
            throw new BusinessValidationException("month", "Không thể mở đối soát bảng công cho tháng ở tương lai.");

        var period = await GetOrCreatePeriodEntityAsync(year, month, ct);
        if (period.Status == "Locked")
            throw new AppException($"Bảng công tháng {month:00}/{year} đã chốt khóa, không thể mở đối soát.");

        period.Status = "Confirming";
        period.ConfirmDeadline = request?.ConfirmDeadline ?? DateTime.UtcNow.AddDays(2);

        var activeEmployees = await _db.Employees
            .AsNoTracking()
            .Include(e => e.User)
            .Where(e => e.Status != "Resigned")
            .ToListAsync(ct);

        var existingEmpIds = await _db.EmployeeAttendanceConfirmations
            .Where(c => c.AttendancePeriodId == period.Id)
            .Select(c => c.EmployeeId)
            .ToListAsync(ct);
        var existingSet = existingEmpIds.ToHashSet();

        var notifyUserIds = new List<int>();
        foreach (var emp in activeEmployees)
        {
            if (!existingSet.Contains(emp.Id))
            {
                _db.EmployeeAttendanceConfirmations.Add(new EmployeeAttendanceConfirmation
                {
                    AttendancePeriodId = period.Id,
                    EmployeeId = emp.Id,
                    Status = "Pending"
                });
            }
            if (emp.User is not null && emp.User.IsActive)
                notifyUserIds.Add(emp.User.Id);
        }

        await _db.SaveChangesAsync(ct);

        foreach (var uid in notifyUserIds)
        {
            await SendNotificationAsync(
                uid,
                "AttendanceConfirm",
                $"Đối soát bảng công tháng {month:00}/{year}",
                $"Bộ phận Nhân sự/C&B đã mở đối soát công tháng {month:00}/{year}. Vui lòng kiểm tra và xác nhận.",
                "/attendance/my-timesheet",
                period.Id,
                ct);
        }

        return await BuildSummaryDtoAsync(period, ct);
    }

    public async Task<AttendancePeriodSummaryDto> SubmitMyConfirmAsync(int year, int month, MyAttendanceConfirmRequest request, CancellationToken ct = default)
    {
        var empId = _currentUser.EmployeeId ?? throw new ForbiddenException("Tài khoản chưa liên kết hồ sơ nhân viên.");
        var period = await GetOrCreatePeriodEntityAsync(year, month, ct);
        if (period.Status == "Locked")
            throw new AppException($"Bảng công tháng {month:00}/{year} đã chốt khóa.");
        if (!request.Confirmed && string.IsNullOrWhiteSpace(request.DisputeNote))
            throw new BusinessValidationException("disputeNote", "Vui lòng nhập nội dung sai lệch khi báo khiếu nại công.");

        var confirm = await _db.EmployeeAttendanceConfirmations
            .FirstOrDefaultAsync(c => c.AttendancePeriodId == period.Id && c.EmployeeId == empId, ct);

        if (confirm is null)
        {
            confirm = new EmployeeAttendanceConfirmation
            {
                AttendancePeriodId = period.Id,
                EmployeeId = empId
            };
            _db.EmployeeAttendanceConfirmations.Add(confirm);
        }

        confirm.Status = request.Confirmed ? "Confirmed" : "Disputed";
        confirm.DisputeNote = request.Confirmed ? null : request.DisputeNote?.Trim();
        confirm.ConfirmedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);

        if (!request.Confirmed)
        {
            var empName = await _db.Employees.AsNoTracking().Where(e => e.Id == empId).Select(e => e.FullName).FirstOrDefaultAsync(ct) ?? $"NV #{empId}";
            var hrCbUserIds = await _db.Users
                .AsNoTracking()
                .Include(u => u.Role)
                .Where(u => u.IsActive && (u.Role.RoleCode == "HR" || u.Role.RoleCode == "CB"))
                .Select(u => u.Id)
                .ToListAsync(ct);

            foreach (var uid in hrCbUserIds)
            {
                await SendNotificationAsync(
                    uid,
                    "AttendanceDispute",
                    $"Khiếu nại công tháng {month:00}/{year}: {empName}",
                    $"{empName} báo sai lệch bảng công: {confirm.DisputeNote}",
                    "/attendance/summary",
                    period.Id,
                    ct);
            }
        }

        return await BuildSummaryDtoAsync(period, ct);
    }

    public async Task<AttendancePeriodSummaryDto> LockPeriodAsync(int year, int month, CancellationToken ct = default)
    {
        RequireHrCbOrAdmin();
        var nowVn = VietnamTimeHelper.Now();
        if (new DateOnly(year, month, 1) > new DateOnly(nowVn.Year, nowVn.Month, 1))
            throw new BusinessValidationException("month", "Không thể chốt bảng công cho tháng ở tương lai.");

        var userId = RequireUserId();
        var period = await GetOrCreatePeriodEntityAsync(year, month, ct);
        if (period.Status == "Locked")
            return await BuildSummaryDtoAsync(period, ct);

        var oldStatus = period.Status;
        period.Status = "Locked";
        period.LockedAt = DateTime.UtcNow;
        period.LockedByUserId = userId;

        _db.AuditLogs.Add(new AuditLog
        {
            UserId = userId,
            Action = "AttendancePeriodLocked",
            EntityName = "AttendancePeriods",
            EntityId = period.Id.ToString(),
            OldValues = JsonSerializer.Serialize(new { Status = oldStatus, period.Month, period.Year }, WebJson),
            NewValues = JsonSerializer.Serialize(new { period.Status, period.LockedAt }, WebJson),
            CreatedAt = DateTime.UtcNow
        });

        await _db.SaveChangesAsync(ct);
        return await BuildSummaryDtoAsync(period, ct);
    }

    public async Task<AttendancePeriodSummaryDto> UnlockPeriodAsync(int year, int month, UnlockAttendancePeriodRequest request, CancellationToken ct = default)
    {
        if (!HasPermission(Permissions.SystemRolesManage))
            throw new ForbiddenException("Chỉ người có quyền quản trị hệ thống mới có quyền mở khóa kỳ công đã chốt.");

        if (string.IsNullOrWhiteSpace(request.Reason))
            throw new AppException("Vui lòng nhập lý do mở khóa kỳ công.");

        var period = await GetOrCreatePeriodEntityAsync(year, month, ct);
        if (period.Status != "Locked")
            throw new AppException($"Bảng công tháng {month:00}/{year} hiện không ở trạng thái Đã khóa.");

        var payrollApprovedOrPaid = await _db.PayrollPeriods
            .AsNoTracking()
            .AnyAsync(p => p.Year == year && p.Month == month && (p.Status == "Approved" || p.Status == "Locked" || p.Status == "Closed" || p.Status == "Paid"), ct);
        if (payrollApprovedOrPaid)
            throw new AppException($"Kỳ lương tháng {month:00}/{year} đã được duyệt hoặc phát hành, không thể mở khóa bảng công.");

        var userId = RequireUserId();
        period.Status = "Confirming";
        period.LockedAt = null;
        period.LockedByUserId = null;

        _db.AuditLogs.Add(new AuditLog
        {
            UserId = userId,
            Action = "AttendancePeriodUnlocked",
            EntityName = "AttendancePeriods",
            EntityId = period.Id.ToString(),
            OldValues = JsonSerializer.Serialize(new { Status = "Locked", period.Month, period.Year }, WebJson),
            NewValues = JsonSerializer.Serialize(new { period.Status, Reason = request.Reason.Trim() }, WebJson),
            CreatedAt = DateTime.UtcNow
        });

        await _db.SaveChangesAsync(ct);
        return await BuildSummaryDtoAsync(period, ct);
    }

    public async Task<bool> IsLockedAsync(int year, int month, CancellationToken ct = default)
    {
        return await _db.AttendancePeriods
            .AsNoTracking()
            .AnyAsync(p => p.Year == year && p.Month == month && p.Status == "Locked", ct);
    }

    public async Task EnsureDateNotLockedAsync(DateOnly date, CancellationToken ct = default)
    {
        if (await IsLockedAsync(date.Year, date.Month, ct))
            throw new AppException($"Bảng công tháng {date.Month:00}/{date.Year} đã chốt (Locked), không thể chỉnh sửa chấm công hoặc đơn từ phát sinh trong tháng này.");
    }

    private void RequireHrCbOrAdmin()
    {
        if (!HasPermission(Permissions.AttendanceManage))
        {
            throw new ForbiddenException("Chỉ người có quyền quản lý chấm công mới có quyền thao tác kỳ công.");
        }
    }

    private bool HasPermission(string permission) =>
        string.Equals(_currentUser.Role, "SuperAdmin", StringComparison.OrdinalIgnoreCase)
        || _currentUser.Permissions.Contains(permission, StringComparer.OrdinalIgnoreCase);

    private async Task<AttendancePeriod> GetOrCreatePeriodEntityAsync(int year, int month, CancellationToken ct)
    {
        if (month < 1 || month > 12 || year < 2000 || year > 2100)
            throw new AppException("Tháng/năm không hợp lệ.");

        var period = await _db.AttendancePeriods
            .Include(p => p.LockedByUser).ThenInclude(u => u!.Employee)
            .FirstOrDefaultAsync(p => p.Year == year && p.Month == month, ct);

        if (period is not null) return period;

        period = new AttendancePeriod
        {
            Month = month,
            Year = year,
            Status = "Open",
            CreatedAt = DateTime.UtcNow
        };
        _db.AttendancePeriods.Add(period);
        await _db.SaveChangesAsync(ct);
        return period;
    }

    private async Task<AttendancePeriodSummaryDto> BuildSummaryDtoAsync(AttendancePeriod period, CancellationToken ct)
    {
        var totalActive = await _db.Employees.CountAsync(e => e.Status != "Resigned", ct);
        var confirmations = await _db.EmployeeAttendanceConfirmations
            .AsNoTracking()
            .Where(c => c.AttendancePeriodId == period.Id)
            .ToListAsync(ct);

        var myEmpId = _currentUser.EmployeeId;
        var mine = myEmpId.HasValue ? confirmations.FirstOrDefault(c => c.EmployeeId == myEmpId.Value) : null;

        return new AttendancePeriodSummaryDto(
            period.Id,
            period.Month,
            period.Year,
            period.Status,
            period.ConfirmDeadline,
            period.LockedAt,
            period.LockedByUser?.Employee?.FullName ?? period.LockedByUser?.Email,
            totalActive,
            confirmations.Count(c => c.Status == "Confirmed"),
            confirmations.Count(c => c.Status == "Disputed"),
            Math.Max(0, totalActive - confirmations.Count(c => c.Status is "Confirmed" or "Disputed")),
            mine?.Status,
            mine?.DisputeNote
        );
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
}
