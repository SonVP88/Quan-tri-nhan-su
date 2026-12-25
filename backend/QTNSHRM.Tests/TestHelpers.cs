using Microsoft.EntityFrameworkCore;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Models;
using QTNSHRM.Provider;
using QTNSHRM.Services;

namespace QTNSHRM.Tests;

public class FakeCurrentUserProvider : ICurrentUserProvider
{
    public int? UserId { get; set; } = 1;
    public int? EmployeeId { get; set; } = 1;
    public string? Email { get; set; } = "test@qtnshrm.vn";
    public string? Role { get; set; } = "Employee";
    public string? DataScope { get; set; } = "All";
    public string? IpAddress { get; set; } = "127.0.0.1";
    public string? UserAgent { get; set; } = "xUnit";
    public IReadOnlyList<string>? ExtraRoles { get; set; }
    public IReadOnlyList<string> Roles => [Role ?? "Employee", .. ExtraRoles ?? []];
    private IReadOnlyList<string>? _permissions;
    /// <summary>Không đặt thì dùng quyền mặc định của các vai trò.</summary>
    public IReadOnlyList<string> Permissions
    {
        get => _permissions ?? Roles.SelectMany(QTNSHRM.Common.Permissions.GetByRole).Distinct().ToList();
        set => _permissions = value;
    }

    public void SetScopeOverride(int userId, int? employeeId, string role, IReadOnlyList<string> permissions, string? dataScope = null, IReadOnlyList<string>? roles = null)
    {
        UserId = userId;
        EmployeeId = employeeId;
        Role = role;
        Permissions = permissions;
        DataScope = dataScope;
    }
}

public static class TestDbFactory
{
    public static QTNSHRMDbContext CreateInMemoryContext()
    {
        var options = new DbContextOptionsBuilder<QTNSHRMDbContext>()
            .UseInMemoryDatabase(databaseName: Guid.NewGuid().ToString())
            .Options;

        var ctx = new QTNSHRMDbContext(options);
        ctx.Database.EnsureCreated();
        SeedBaseData(ctx);
        return ctx;
    }

    private static void SeedBaseData(QTNSHRMDbContext ctx)
    {
        ctx.Roles.AddRange(
            new Role { Id = 1, RoleCode = "SuperAdmin", RoleName = "Admin" },
            new Role { Id = 2, RoleCode = "HR", RoleName = "HR" },
            new Role { Id = 3, RoleCode = "CB", RoleName = "C&B" },
            new Role { Id = 4, RoleCode = "Manager", RoleName = "Manager" },
            new Role { Id = 5, RoleCode = "Employee", RoleName = "Employee" }
        );

        ctx.Departments.Add(new Department { Id = 1, DepartmentCode = "TECH", DepartmentName = "Khối Công nghệ", Level = 1 });
        ctx.Positions.Add(new Position { Id = 1, PositionCode = "DEV", PositionName = "Developer", DepartmentId = 1, JobLevel = 5 });
        ctx.WorkShifts.Add(new WorkShift
        {
            Id = 1,
            ShiftCode = "HC",
            ShiftName = "Ca Hành chính",
            StartTime = new TimeOnly(8, 30),
            EndTime = new TimeOnly(17, 30),
            BreakStartTime = new TimeOnly(12, 0),
            BreakEndTime = new TimeOnly(13, 0),
            WorkingHours = 8m,
            GraceMinutes = 15
        });

        ctx.LeaveTypes.AddRange(
            new LeaveType { Id = 1, LeaveTypeCode = "ANNUAL", LeaveTypeName = "Phép năm", DefaultDaysPerYear = 12m, IsPaid = true },
            new LeaveType { Id = 2, LeaveTypeCode = "UNPAID", LeaveTypeName = "Nghỉ không lương", DefaultDaysPerYear = 0m, IsPaid = false }
        );

        // Emp 1: HR, Emp 2: Manager, Emp 3: Employee reporting to Emp 2
        ctx.Employees.AddRange(
            new Employee
            {
                Id = 1, EmployeeCode = "NV001", FullName = "HR Lead", Email = "hr@qtnshrm.vn",
                DepartmentId = 1, PositionId = 1, DefaultShiftId = 1, HireDate = new DateOnly(2023, 1, 1),
                Status = "Official", BaseSalary = 30_000_000m, DependentCount = 0
            },
            new Employee
            {
                Id = 2, EmployeeCode = "NV002", FullName = "Tech Manager", Email = "mgr@qtnshrm.vn",
                DepartmentId = 1, PositionId = 1, DefaultShiftId = 1, HireDate = new DateOnly(2023, 1, 1),
                Status = "Official", BaseSalary = 45_000_000m, DependentCount = 1
            },
            new Employee
            {
                Id = 3, EmployeeCode = "NV003", FullName = "Dev Employee", Email = "dev@qtnshrm.vn",
                DepartmentId = 1, PositionId = 1, ManagerId = 2, DefaultShiftId = 1, HireDate = new DateOnly(2024, 1, 1),
                Status = "Official", BaseSalary = 32_000_000m, DependentCount = 0
            },
            new Employee
            {
                Id = 4, EmployeeCode = "NV004", FullName = "CB Accountant", Email = "cb@qtnshrm.vn",
                DepartmentId = 1, PositionId = 1, DefaultShiftId = 1, HireDate = new DateOnly(2023, 1, 1),
                Status = "Official", BaseSalary = 25_000_000m, DependentCount = 0
            },
            new Employee
            {
                Id = 5, EmployeeCode = "NV005", FullName = "Super Director", Email = "admin@qtnshrm.vn",
                DepartmentId = 1, PositionId = 1, DefaultShiftId = 1, HireDate = new DateOnly(2022, 1, 1),
                Status = "Official", BaseSalary = 60_000_000m, DependentCount = 0
            }
        );

        ctx.Users.AddRange(
            new User { Id = 1, EmployeeId = 1, RoleId = 2, Email = "hr@qtnshrm.vn", PasswordHash = "x" },
            new User { Id = 2, EmployeeId = 2, RoleId = 4, Email = "mgr@qtnshrm.vn", PasswordHash = "x" },
            new User { Id = 3, EmployeeId = 3, RoleId = 5, Email = "dev@qtnshrm.vn", PasswordHash = "x" },
            new User { Id = 4, EmployeeId = 4, RoleId = 3, Email = "cb@qtnshrm.vn", PasswordHash = "x" },
            new User { Id = 5, EmployeeId = 5, RoleId = 1, Email = "admin@qtnshrm.vn", PasswordHash = "x" }
        );

        ctx.LeaveBalances.Add(new LeaveBalance
        {
            Id = 1, EmployeeId = 3, LeaveTypeId = 1, Year = 2026, TotalDays = 12m, UsedDays = 0m, PendingDays = 0m
        });

        foreach (int m in new[] { 4, 5, 8, 9, 10, 11 })
        {
            ctx.AttendancePeriods.Add(new AttendancePeriod
            {
                Month = m,
                Year = 2026,
                Status = "Locked",
                LockedAt = DateTime.UtcNow,
                LockedByUserId = 4,
                CreatedAt = DateTime.UtcNow
            });
        }

        ctx.SaveChanges();
    }
}

public sealed class FakeSystemSettingService : ISystemSettingService
{
    public AttendanceRulesSettings AttendanceRules { get; set; } = new();
    public PayrollRulesSettings PayrollRules { get; set; } = new();
    public AutomationRulesSettings AutomationRules { get; set; } = new();
    public ApprovalWorkflowRulesSettings WorkflowRules { get; set; } = new();

    public Task<T> GetAsync<T>(string key, CancellationToken cancellationToken = default) where T : class, new()
    {
        if (typeof(T) == typeof(AttendanceRulesSettings))
            return Task.FromResult((T)(object)AttendanceRules);
        if (typeof(T) == typeof(PayrollRulesSettings))
            return Task.FromResult((T)(object)PayrollRules);
        if (typeof(T) == typeof(AutomationRulesSettings))
            return Task.FromResult((T)(object)AutomationRules);
        if (typeof(T) == typeof(ApprovalWorkflowRulesSettings))
            return Task.FromResult((T)(object)WorkflowRules);
        return Task.FromResult(new T());
    }

    public Task<CompanySmtpSettings> GetSmtpDecryptedAsync(CancellationToken cancellationToken = default)
        => throw new NotImplementedException();

    public Task<IReadOnlyList<SystemSettingItemDto>> GetAllMaskedAsync(CancellationToken cancellationToken = default)
        => throw new NotImplementedException();

    public Task<PublicSystemSettingsDto> GetPublicAsync(CancellationToken cancellationToken = default)
        => throw new NotImplementedException();

    public Task<SystemSettingItemDto> UpdateAsync(string key, System.Text.Json.JsonElement value, int? userId, CancellationToken cancellationToken = default)
        => throw new NotImplementedException();
}
