using Microsoft.EntityFrameworkCore;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Provider;

namespace QTNSHRM.Common;

/// <summary>Quyền thực tế của một tài khoản sau khi gộp mọi vai trò.</summary>
public sealed record UserAccess(
    string PrimaryRole,
    IReadOnlyList<string> Roles,
    IReadOnlyList<string> RoleNames,
    IReadOnlyList<string> Permissions,
    string DataScope,
    bool IsManager);

/// <summary>
/// Gộp quyền: ai cũng có quyền Nhân viên, cộng các vai trò được gán, cộng quyền Quản lý
/// khi sơ đồ tổ chức cho thấy người đó có cấp dưới hoặc đang là trưởng phòng ban.
/// </summary>
public static class UserAccessResolver
{
    public const string SuperAdmin = "SuperAdmin";
    public const string Employee = "Employee";
    public const string Manager = "Manager";
    public const string Leader = "Leader";
    public const string Director = "Director";

    /// <summary>Vai trò không gán tay: Nhân viên và Quản lý tự có, SuperAdmin chỉ còn cho tài khoản cũ.</summary>
    public static readonly string[] NotAssignable = { SuperAdmin, Employee, Manager, Leader };

    /// <summary>User phải được nạp kèm Role.</summary>
    public static async Task<UserAccess> ResolveAsync(QTNSHRMDbContext db, User user, CancellationToken ct = default)
    {
        var extras = await db.UserRoles.AsNoTracking()
            .Where(x => x.UserId == user.Id && x.Role.IsActive)
            .Select(x => x.Role)
            .ToListAsync(ct);
        var builtIn = await db.Roles.AsNoTracking()
            .Where(r => r.RoleCode == Employee || r.RoleCode == Manager)
            .ToListAsync(ct);
        var isManager = user.EmployeeId is int empId
            && (await db.Employees.AnyAsync(e => e.ManagerId == empId && e.Id != empId && e.Status != "Resigned", ct)
                || await db.Departments.AnyAsync(d => d.ManagerId == empId && d.IsActive, ct));

        var assigned = new List<Role> { user.Role };
        assigned.AddRange(extras.Where(r => r.Id != user.RoleId));
        var effective = new List<Role>(assigned);
        if (isManager && builtIn.FirstOrDefault(r => r.RoleCode == Manager && r.IsActive) is { } managerRole)
            effective.Add(managerRole);
        if (builtIn.FirstOrDefault(r => r.RoleCode == Employee) is { } employeeRole)
            effective.Add(employeeRole);
        effective = effective.DistinctBy(r => r.RoleCode).ToList();

        var names = effective.Where(r => r.RoleCode != Employee)
            .Select(r => r.RoleCode is Manager or Leader ? "Quản lý" : r.RoleName)
            .Distinct().ToList();
        if (names.Count == 0) names.Add(user.Role.RoleName);

        return new UserAccess(
            user.Role.RoleCode,
            effective.Select(r => r.RoleCode).ToList(),
            names,
            effective.SelectMany(r => Permissions.Resolve(r.RoleCode, r.PermissionsJson))
                .Distinct(StringComparer.OrdinalIgnoreCase).ToList(),
            effective.Select(r => r.DataScope).OrderByDescending(ScopeRank).First() is { Length: > 0 } scope ? scope : "Self",
            isManager || effective.Any(r => r.RoleCode is Manager or Leader));
    }

    public static int ScopeRank(string? scope) => scope switch { "All" => 2, "DepartmentSubtree" => 1, _ => 0 };

    /// <summary>Lọc tài khoản theo vai trò, tính cả vai trò gán thêm và quản lý theo sơ đồ tổ chức.</summary>
    public static IQueryable<User> InRole(this IQueryable<User> users, params string[] codes)
    {
        var wantsManager = codes.Contains(Manager);
        return users.Where(u => codes.Contains(u.Role.RoleCode)
            || u.ExtraRoles.Any(x => x.Role.IsActive && codes.Contains(x.Role.RoleCode))
            || (wantsManager && u.Employee != null && u.Employee.DirectReports.Any(e => e.Status != "Resigned")));
    }

    /// <summary>Còn người khác đang hoạt động giữ được quyền quản trị vai trò hay không.</summary>
    public static async Task<bool> HasAnotherAdminAsync(QTNSHRMDbContext db, int userId, CancellationToken ct = default)
    {
        var roles = await db.Roles.AsNoTracking().Where(r => r.IsActive).ToListAsync(ct);
        var adminCodes = roles
            .Where(r => r.RoleCode == SuperAdmin || Permissions.Resolve(r.RoleCode, r.PermissionsJson).Contains(Permissions.SystemRolesManage))
            .Select(r => r.RoleCode).ToArray();
        return await db.Users.Where(u => u.IsActive && u.Id != userId).InRole(adminCodes).AnyAsync(ct);
    }
}

public static class CurrentUserExtensions
{
    public static bool IsSuperAdmin(this ICurrentUserProvider user) =>
        string.Equals(user.Role, UserAccessResolver.SuperAdmin, StringComparison.OrdinalIgnoreCase);

    public static bool Has(this ICurrentUserProvider user, string permission) =>
        user.IsSuperAdmin() || user.Permissions.Contains(permission, StringComparer.OrdinalIgnoreCase);

    /// <summary>Người làm nhân sự: quản lý được hồ sơ của toàn công ty.</summary>
    public static bool IsHr(this ICurrentUserProvider user) => user.Has(Permissions.EmployeesManage);

    public static bool IsManager(this ICurrentUserProvider user) =>
        user.Roles.Any(r => r is UserAccessResolver.Manager or UserAccessResolver.Leader);

    public static bool CanSeeSalaries(this ICurrentUserProvider user) =>
        user.IsSuperAdmin()
        || (!user.Permissions.Contains(Permissions.EmployeesHideSalary)
            && (user.Has(Permissions.EmployeesManage) || user.Has(Permissions.ContractsView)
                || user.Has(Permissions.PayrollManage) || user.Has(Permissions.PayrollPay) || user.Has(Permissions.PayrollApprove)));
}
