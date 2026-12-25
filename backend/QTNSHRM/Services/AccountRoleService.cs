using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Provider;

namespace QTNSHRM.Services;

public record AccountDto(int UserId, string Email, string FullName, string? EmployeeCode, string? DepartmentName, string? PositionName,
    bool IsActive, IReadOnlyList<int> RoleIds, IReadOnlyList<string> RoleNames, bool IsManager, bool IsSuperAdmin, bool CanEdit);
public record AssignableRoleDto(int Id, string RoleCode, string RoleName, string? Description);
public record AccountListDto(IReadOnlyList<AccountDto> Accounts, IReadOnlyList<AssignableRoleDto> Roles);
public record UpdateAccountRolesRequest(IReadOnlyList<int> RoleIds);

public interface IAccountRoleService
{
    Task EnsureSchemaAsync(CancellationToken ct = default);
    Task<AccountListDto> GetAccountsAsync(CancellationToken ct = default);
    Task<AccountDto> UpdateRolesAsync(int userId, UpdateAccountRolesRequest request, CancellationToken ct = default);
    Task EnsureCanChangeRoleAsync(Role role, IReadOnlyList<string> newPermissions, string? newDataScope, CancellationToken ct = default);
}

public class AccountRoleService : IAccountRoleService
{
    // Vai trò đầu tiên trong danh sách này được dùng làm vai trò chính để hiển thị
    private static readonly string[] Priority = { "Director", "HR", "CB", "Accountant", "ITAdmin" };

    private readonly QTNSHRMDbContext _db;
    private readonly ICurrentUserProvider _user;

    public AccountRoleService(QTNSHRMDbContext db, ICurrentUserProvider user)
    {
        _db = db;
        _user = user;
    }

    public async Task EnsureSchemaAsync(CancellationToken ct = default)
    {
        if (!_db.Database.IsRelational()) return;
        await _db.Database.ExecuteSqlRawAsync("""
            IF OBJECT_ID('dbo.UserRoles', 'U') IS NULL
            CREATE TABLE dbo.UserRoles (
                UserId           INT       NOT NULL REFERENCES dbo.Users(Id) ON DELETE CASCADE,
                RoleId           INT       NOT NULL REFERENCES dbo.Roles(Id),
                AssignedByUserId INT       NULL,
                AssignedAt       DATETIME2 NOT NULL CONSTRAINT DF_UserRoles_AssignedAt DEFAULT (SYSUTCDATETIME()),
                CONSTRAINT PK_UserRoles PRIMARY KEY (UserId, RoleId)
            );
            """, ct);
        // Chỉ đổi tên và mô tả mặc định; vai trò đã được quản trị viên đặt lại tên thì giữ nguyên
        await _db.Database.ExecuteSqlRawAsync(SeedHistory.OnceSql("RoleNames2026", """
            UPDATE dbo.Roles SET RoleName = N'Lương & Phúc lợi (C&B)', Description = N'Chốt công, tính lương, bảo hiểm và thuế; không duyệt lương'
            WHERE RoleCode = N'CB' AND RoleName IN (N'Chuyên viên C&B', N'C&B');
            UPDATE dbo.Roles SET RoleName = N'Kế toán', Description = N'Đối chiếu, xác nhận chi trả và xuất file ngân hàng; không sửa lương'
            WHERE RoleCode = N'Accountant' AND RoleName IN (N'Kế toán trưởng', N'Kế toán tiền lương');
            UPDATE dbo.Roles SET RoleName = N'Quản trị hệ thống', Description = N'Tài khoản, vai trò, cấu hình và nhật ký; không xem lương'
            WHERE RoleCode = N'ITAdmin' AND RoleName = N'IT / Quản trị hệ thống';
            """), ct);
        await _db.Database.ExecuteSqlRawAsync(SeedHistory.OnceSql("RoleNamesVi2026", """
            UPDATE dbo.Roles SET RoleName = N'Quản trị viên cao nhất' WHERE RoleCode = N'SuperAdmin' AND RoleName IN (N'Quản trị viên hệ thống', N'SuperAdmin');
            UPDATE dbo.Roles SET RoleName = N'Nhân sự' WHERE RoleCode = N'HR' AND RoleName IN (N'Nhân sự (HR)', N'HR');
            UPDATE dbo.Roles SET RoleName = N'Lương & Phúc lợi' WHERE RoleCode = N'CB' AND RoleName IN (N'Lương & Phúc lợi (C&B)', N'Chuyên viên C&B', N'C&B');
            UPDATE dbo.Roles SET Description = REPLACE(Description, N'xuất file ngân hàng', N'xuất tệp ngân hàng') WHERE RoleCode = N'Accountant';
            UPDATE dbo.Positions SET PositionName = N'Chuyên viên Lương & Phúc lợi' WHERE PositionName = N'Chuyên viên C&B';
            UPDATE dbo.Departments SET DepartmentName = N'Nhóm Nhân sự' WHERE DepartmentCode = N'HR' AND DepartmentName = N'Team HR';
            UPDATE dbo.Departments SET DepartmentName = N'Nhóm Backend' WHERE DepartmentCode = N'BE' AND DepartmentName = N'Team Backend';
            UPDATE dbo.Departments SET DepartmentName = N'Nhóm Frontend' WHERE DepartmentCode = N'FE' AND DepartmentName = N'Team Frontend';
            IF OBJECT_ID('dbo.ChatRooms', 'U') IS NOT NULL
                EXEC(N'UPDATE r SET Name = d.DepartmentName FROM dbo.ChatRooms r JOIN dbo.Departments d ON d.Id = r.DepartmentId
                       WHERE r.RoomType = N''Department'' AND r.Name IN (N''Team HR'', N''Team Backend'', N''Team Frontend'')');
            IF OBJECT_ID('dbo.KnowledgeDocuments', 'U') IS NOT NULL
                EXEC(N'UPDATE dbo.KnowledgeDocuments SET Title = N''Quy chế Lương, Thưởng & Định biên nội bộ (Nhân sự & Quản lý)'' WHERE Title = N''Quy chế Lương, Thưởng & Định biên nội bộ (HR/Manager)''');
            IF OBJECT_ID('dbo.WorkTaskAutomations', 'U') IS NOT NULL
                EXEC(N'UPDATE dbo.WorkTaskAutomations SET Name = N''Tự thông báo khi công việc chuyển sang Chờ duyệt'' WHERE Name = N''Tự thông báo khi công việc chuyển sang Review''');
            """), ct);
    }

    public async Task<AccountListDto> GetAccountsAsync(CancellationToken ct = default)
    {
        var users = await LoadUsersAsync(null, ct);
        var managerIds = await GetManagerEmployeeIdsAsync(ct);
        var roles = await _db.Roles.AsNoTracking()
            .Where(r => r.IsActive && !UserAccessResolver.NotAssignable.Contains(r.RoleCode))
            .OrderBy(r => r.Id)
            .Select(r => new AssignableRoleDto(r.Id, r.RoleCode, r.RoleName, r.Description))
            .ToListAsync(ct);
        return new AccountListDto(users.Select(u => Map(u, managerIds)).ToList(), roles);
    }

    public async Task<AccountDto> UpdateRolesAsync(int userId, UpdateAccountRolesRequest request, CancellationToken ct = default)
    {
        var user = await _db.Users.Include(u => u.Role).Include(u => u.ExtraRoles).ThenInclude(x => x.Role)
            .FirstOrDefaultAsync(u => u.Id == userId, ct)
            ?? throw new NotFoundException("Không tìm thấy tài khoản.");
        if (!CanEdit(user))
            throw new ForbiddenException(user.Id == _user.UserId
                ? "Bạn không được tự đổi vai trò của mình. Hãy nhờ một quản trị viên khác."
                : "Chỉ Quản trị viên cao nhất mới được đổi vai trò của tài khoản Quản trị viên cao nhất.");

        var ids = (request.RoleIds ?? Array.Empty<int>()).Distinct().ToList();
        var roles = await _db.Roles.Where(r => ids.Contains(r.Id)).ToListAsync(ct);
        if (roles.Count != ids.Count || roles.Any(r => !r.IsActive || UserAccessResolver.NotAssignable.Contains(r.RoleCode)))
            throw new BusinessValidationException("roleIds", "Danh sách có vai trò không tồn tại hoặc không được gán tay.");
        roles = roles.OrderBy(r => Array.IndexOf(Priority, r.RoleCode) is var i && i < 0 ? int.MaxValue : i).ThenBy(r => r.Id).ToList();

        var keepsAdmin = roles.Any(r => Permissions.Resolve(r.RoleCode, r.PermissionsJson).Contains(Permissions.SystemRolesManage));
        if (!keepsAdmin && !await UserAccessResolver.HasAnotherAdminAsync(_db, user.Id, ct))
            throw new BusinessValidationException("roleIds", "Đây là quản trị viên duy nhất. Hãy gán Quản trị hệ thống cho một người khác trước.");

        var before = AssignedCodes(user);
        user.Role = roles.FirstOrDefault()
            ?? await _db.Roles.FirstAsync(r => r.RoleCode == UserAccessResolver.Employee, ct);
        user.RoleId = user.Role.Id;
        var extraIds = roles.Skip(1).Select(r => r.Id).ToHashSet();
        foreach (var old in user.ExtraRoles.Where(x => !extraIds.Contains(x.RoleId)).ToList())
            _db.UserRoles.Remove(old);
        foreach (var role in roles.Skip(1).Where(r => user.ExtraRoles.All(x => x.RoleId != r.Id)))
            _db.UserRoles.Add(new UserRole { UserId = user.Id, RoleId = role.Id, AssignedByUserId = _user.UserId });
        user.UpdatedAt = DateTime.UtcNow;
        AddAudit("UserRolesChanged", "Users", user.Id, before, roles.Select(r => r.RoleCode));
        await _db.SaveChangesAsync(ct);

        return Map((await LoadUsersAsync(userId, ct)).Single(), await GetManagerEmployeeIdsAsync(ct));
    }

    /// <summary>Quản trị viên không được thêm quyền hoặc mở rộng phạm vi cho vai trò mà chính mình đang giữ.</summary>
    public async Task EnsureCanChangeRoleAsync(Role role, IReadOnlyList<string> newPermissions, string? newDataScope, CancellationToken ct = default)
    {
        var old = Permissions.Resolve(role.RoleCode, role.PermissionsJson);
        if (!_user.IsSuperAdmin() && _user.Roles.Contains(role.RoleCode, StringComparer.OrdinalIgnoreCase))
        {
            var added = newPermissions.Except(old, StringComparer.OrdinalIgnoreCase).Where(p => !_user.Has(p)).ToList();
            var widened = newDataScope is not null && UserAccessResolver.ScopeRank(newDataScope) > UserAccessResolver.ScopeRank(_user.DataScope);
            var unhide = old.Contains(Permissions.EmployeesHideSalary) && !newPermissions.Contains(Permissions.EmployeesHideSalary);
            if (added.Count > 0 || widened || unhide)
                throw new ForbiddenException("Bạn đang giữ vai trò này nên không được tự thêm quyền cho nó.");
        }
        if (old.Contains(Permissions.SystemRolesManage) && !newPermissions.Contains(Permissions.SystemRolesManage)
            && !await HasAdminOutsideRoleAsync(role.RoleCode, ct))
            throw new BusinessValidationException("permissions", "Không thể bỏ quyền quản trị vì sẽ không còn ai quản trị hệ thống.");
        AddAudit("RolePermissionsChanged", "Roles", role.Id, old, newPermissions);
    }

    private async Task<bool> HasAdminOutsideRoleAsync(string roleCode, CancellationToken ct)
    {
        var roles = await _db.Roles.AsNoTracking().Where(r => r.IsActive && r.RoleCode != roleCode).ToListAsync(ct);
        var codes = roles.Where(r => r.RoleCode == UserAccessResolver.SuperAdmin
                || Permissions.Resolve(r.RoleCode, r.PermissionsJson).Contains(Permissions.SystemRolesManage))
            .Select(r => r.RoleCode).ToArray();
        return await _db.Users.Where(u => u.IsActive).InRole(codes).AnyAsync(ct);
    }

    private Task<List<User>> LoadUsersAsync(int? userId, CancellationToken ct) => _db.Users.AsNoTracking()
        .Include(u => u.Role)
        .Include(u => u.ExtraRoles).ThenInclude(x => x.Role)
        .Include(u => u.Employee!).ThenInclude(e => e.Department)
        .Include(u => u.Employee!).ThenInclude(e => e.Position)
        .Where(u => userId == null || u.Id == userId)
        .OrderBy(u => u.Employee != null ? u.Employee.EmployeeCode : u.Email)
        .ToListAsync(ct);

    private async Task<HashSet<int>> GetManagerEmployeeIdsAsync(CancellationToken ct)
    {
        var direct = await _db.Employees.Where(e => e.ManagerId != null && e.ManagerId != e.Id && e.Status != "Resigned")
            .Select(e => e.ManagerId!.Value).Distinct().ToListAsync(ct);
        var heads = await _db.Departments.Where(d => d.ManagerId != null && d.IsActive).Select(d => d.ManagerId!.Value).ToListAsync(ct);
        return direct.Concat(heads).ToHashSet();
    }

    private bool CanEdit(User user) => _user.IsSuperAdmin()
        || (user.Id != _user.UserId && user.Role.RoleCode != UserAccessResolver.SuperAdmin);

    private static List<string> AssignedCodes(User user) =>
        user.ExtraRoles.Select(x => x.Role.RoleCode).Prepend(user.Role.RoleCode).Distinct().ToList();

    private AccountDto Map(User u, HashSet<int> managerIds)
    {
        var assigned = u.ExtraRoles.Select(x => x.Role).Prepend(u.Role).DistinctBy(r => r.Id)
            .Where(r => r.RoleCode is not (UserAccessResolver.Employee or UserAccessResolver.Manager or UserAccessResolver.Leader)).ToList();
        return new AccountDto(u.Id, u.Email, u.Employee?.FullName ?? u.Email, u.Employee?.EmployeeCode,
            u.Employee?.Department?.DepartmentName, u.Employee?.Position?.PositionName, u.IsActive,
            assigned.Where(r => r.RoleCode != UserAccessResolver.SuperAdmin).Select(r => r.Id).ToList(),
            assigned.Select(r => r.RoleName).ToList(),
            u.EmployeeId is int id && managerIds.Contains(id),
            u.Role.RoleCode == UserAccessResolver.SuperAdmin, CanEdit(u));
    }

    private void AddAudit(string action, string entity, int id, object before, object after) => _db.AuditLogs.Add(new AuditLog
    {
        UserId = _user.UserId,
        Action = action,
        EntityName = entity,
        EntityId = id.ToString(),
        OldValues = JsonSerializer.Serialize(before),
        NewValues = JsonSerializer.Serialize(after),
        IpAddress = _user.IpAddress,
        UserAgent = _user.UserAgent,
        CreatedAt = DateTime.UtcNow
    });
}
