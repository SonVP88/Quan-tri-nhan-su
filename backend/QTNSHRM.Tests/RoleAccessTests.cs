using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Services;

namespace QTNSHRM.Tests;

/// <summary>Một người nhiều vai trò, quản lý theo sơ đồ tổ chức và các luật chống tự cấp quyền.</summary>
public class RoleAccessTests
{
    private static QTNSHRMDbContext NewContext()
    {
        var ctx = TestDbFactory.CreateInMemoryContext();
        ctx.Roles.AddRange(
            new Role { Id = 6, RoleCode = "Director", RoleName = "Giám đốc", DataScope = "All" },
            new Role { Id = 7, RoleCode = "Accountant", RoleName = "Kế toán", DataScope = "All" },
            new Role { Id = 9, RoleCode = "ITAdmin", RoleName = "Quản trị hệ thống", DataScope = "All" });
        ctx.Roles.Single(r => r.RoleCode == "HR").DataScope = "All";
        ctx.Roles.Single(r => r.RoleCode == "Manager").DataScope = "DepartmentSubtree";
        ctx.SaveChanges();
        return ctx;
    }

    private static async Task<UserAccess> AccessOf(QTNSHRMDbContext ctx, int userId) =>
        await UserAccessResolver.ResolveAsync(ctx, await ctx.Users.AsNoTracking().Include(u => u.Role).SingleAsync(u => u.Id == userId));

    private static AccountRoleService As(QTNSHRMDbContext ctx, int userId, string role) =>
        new(ctx, new FakeCurrentUserProvider { UserId = userId, EmployeeId = userId, Role = role });

    [Fact]
    public async Task ManagerRights_FollowOrgChart_NotTheAssignedRole()
    {
        using var ctx = NewContext();
        await As(ctx, 5, "SuperAdmin").UpdateRolesAsync(2, new UpdateAccountRolesRequest([]));

        var manager = await AccessOf(ctx, 2);
        Assert.Equal("Employee", manager.PrimaryRole);
        Assert.True(manager.IsManager);
        Assert.Equal("DepartmentSubtree", manager.DataScope);
        Assert.Contains(Permissions.ApprovalsApprove, manager.Permissions);
        Assert.DoesNotContain(Permissions.PayrollManage, manager.Permissions);

        // Cấp dưới duy nhất nghỉ việc thì quyền quản lý tự mất
        ctx.Employees.Single(e => e.Id == 3).Status = "Resigned";
        await ctx.SaveChangesAsync();
        var former = await AccessOf(ctx, 2);
        Assert.False(former.IsManager);
        Assert.Equal("Self", former.DataScope);
        Assert.DoesNotContain(Permissions.ApprovalsApprove, former.Permissions);
    }

    [Fact]
    public async Task OnePerson_CanHoldSeveralRoles()
    {
        using var ctx = NewContext();
        var saved = await As(ctx, 5, "SuperAdmin").UpdateRolesAsync(1, new UpdateAccountRolesRequest([3, 2]));
        Assert.Equal(new[] { 2, 3 }, saved.RoleIds.OrderBy(x => x));

        var access = await AccessOf(ctx, 1);
        Assert.Equal("HR", access.PrimaryRole);
        Assert.Contains(Permissions.EmployeesManage, access.Permissions);
        Assert.Contains(Permissions.PayrollManage, access.Permissions);
        Assert.Equal(new[] { 1, 4 }, await ctx.Users.InRole("CB").OrderBy(u => u.Id).Select(u => u.Id).ToArrayAsync());

        await As(ctx, 5, "SuperAdmin").UpdateRolesAsync(1, new UpdateAccountRolesRequest([2]));
        Assert.DoesNotContain(Permissions.PayrollManage, (await AccessOf(ctx, 1)).Permissions);
        Assert.Equal(2, ctx.AuditLogs.Count(a => a.Action == "UserRolesChanged"));
    }

    [Fact]
    public async Task SystemAdmin_CannotGrantToSelf_NorTouchSuperAdmin_NorSeeSalary()
    {
        using var ctx = NewContext();
        ctx.Users.Single(u => u.Id == 4).RoleId = 9;
        await ctx.SaveChangesAsync();
        var admin = As(ctx, 4, "ITAdmin");

        await Assert.ThrowsAsync<ForbiddenException>(() => admin.UpdateRolesAsync(4, new UpdateAccountRolesRequest([9, 6])));
        await Assert.ThrowsAsync<ForbiddenException>(() => admin.UpdateRolesAsync(5, new UpdateAccountRolesRequest([])));
        await Assert.ThrowsAsync<BusinessValidationException>(() => admin.UpdateRolesAsync(3, new UpdateAccountRolesRequest([1])));

        // Không thêm quyền lương vào vai trò của mình, kể cả qua vai trò Nhân viên mà ai cũng có
        var own = ctx.Roles.Single(r => r.RoleCode == "ITAdmin");
        await Assert.ThrowsAsync<ForbiddenException>(() => admin.EnsureCanChangeRoleAsync(own, [Permissions.SystemRolesManage, Permissions.PayrollManage], "All"));
        var asEmployeeToo = new AccountRoleService(ctx, new FakeCurrentUserProvider { UserId = 4, Role = "ITAdmin", ExtraRoles = ["Employee"] });
        var everyone = ctx.Roles.Single(r => r.RoleCode == "Employee");
        await Assert.ThrowsAsync<ForbiddenException>(() => asEmployeeToo.EnsureCanChangeRoleAsync(everyone, [Permissions.PayrollApprove], "Self"));

        Assert.False(new FakeCurrentUserProvider { Role = "ITAdmin" }.CanSeeSalaries());
        Assert.False(new FakeCurrentUserProvider { Role = "Manager" }.CanSeeSalaries());
        Assert.True(new FakeCurrentUserProvider { Role = "HR" }.CanSeeSalaries());
    }

    [Fact]
    public async Task LastAdmin_CannotBeRemoved_UntilAnotherIsAssigned()
    {
        using var ctx = NewContext();
        var ceo = As(ctx, 5, "SuperAdmin");
        await Assert.ThrowsAsync<BusinessValidationException>(() => ceo.UpdateRolesAsync(5, new UpdateAccountRolesRequest([6])));

        await ceo.UpdateRolesAsync(3, new UpdateAccountRolesRequest([9]));
        await ceo.UpdateRolesAsync(5, new UpdateAccountRolesRequest([6]));
        var access = await AccessOf(ctx, 5);
        Assert.Equal("Director", access.PrimaryRole);
        Assert.Contains(Permissions.PayrollApprove, access.Permissions);
        Assert.DoesNotContain(Permissions.PayrollManage, access.Permissions);
        Assert.DoesNotContain(Permissions.SystemRolesManage, access.Permissions);
    }

    [Fact]
    public async Task PasswordReset_ByHr_IsBlockedForPayrollAndAdminAccounts()
    {
        using var ctx = NewContext();
        AuthService Auth(string role) => new(ctx, null!, Microsoft.Extensions.Options.Options.Create(new QTNSHRM.Provider.JwtSettings()),
            currentUser: new FakeCurrentUserProvider { UserId = 1, Role = role });

        await Assert.ThrowsAsync<ForbiddenException>(() => Auth("HR").AdminResetPasswordAsync(4));
        await Assert.ThrowsAsync<ForbiddenException>(() => Auth("HR").AdminResetPasswordAsync(5));
        await Assert.ThrowsAsync<ForbiddenException>(() => Auth("ITAdmin").AdminResetPasswordAsync(5));
        Assert.Equal(3, (await Auth("HR").AdminResetPasswordAsync(3)).UserId);
        Assert.Equal(4, (await Auth("ITAdmin").AdminResetPasswordAsync(4)).UserId);
    }
}
