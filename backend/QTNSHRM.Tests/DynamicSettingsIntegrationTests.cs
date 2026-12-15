using System.Reflection;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Controllers;
using QTNSHRM.Data;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Tests;

public class DynamicSettingsIntegrationTests
{
    private static readonly JsonSerializerOptions WebJson = new(JsonSerializerDefaults.Web);

    private static SystemSettingService CreateSettingService(QTNSHRMDbContext ctx, IMemoryCache? cache = null)
    {
        cache ??= new MemoryCache(new MemoryCacheOptions());
        var protector = new EphemeralDataProtectionProvider();
        return new SystemSettingService(ctx, cache, protector);
    }

    private static async Task SeedDefaultSettingsAsync(QTNSHRMDbContext ctx)
    {
        ctx.SystemSettings.AddRange(
            new SystemSetting
            {
                SettingKey = SettingKeys.PayrollRules,
                Category = "Payroll",
                ValueJson = JsonSerializer.Serialize(new PayrollRulesSettings(), WebJson)
            },
            new SystemSetting
            {
                SettingKey = SettingKeys.AttendanceRules,
                Category = "Attendance",
                ValueJson = JsonSerializer.Serialize(new AttendanceRulesSettings(), WebJson)
            },
            new SystemSetting
            {
                SettingKey = SettingKeys.ApprovalWorkflowRules,
                Category = "Approval",
                ValueJson = JsonSerializer.Serialize(new ApprovalWorkflowRulesSettings(), WebJson)
            },
            new SystemSetting
            {
                SettingKey = SettingKeys.CompanyProfile,
                Category = "Company",
                ValueJson = JsonSerializer.Serialize(new CompanyProfileSettings(), WebJson)
            }
        );
        await ctx.SaveChangesAsync();
    }

    [Fact]
    public async Task Payroll_WhenPersonalDeductionUpdated_ImmediatelyRecalculatesNewPitAndInvalidatesCache()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        await SeedDefaultSettingsAsync(ctx);

        var cache = new MemoryCache(new MemoryCacheOptions());
        var settingService = CreateSettingService(ctx, cache);
        var cbUser = new FakeCurrentUserProvider { UserId = 4, EmployeeId = 4, Role = "CB" };
        var payrollService = new PayrollService(ctx, cbUser, Options.Create(new PayrollSettings()), settingService: settingService);

        // 1. Initial calculation with default PersonalDeduction = 11,000,000
        var period1 = await payrollService.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 11, 22m));
        var slips1 = await payrollService.CalculatePeriodAsync(period1.Id);
        var dev1 = slips1.Single(p => p.EmployeeId == 3);
        Assert.Equal(17_640_000m, dev1.TaxableIncome);
        Assert.Equal(1_896_000m, dev1.PIT_Tax);

        // 2. SuperAdmin updates PersonalDeduction to 15,500,000
        var updatedRules = new PayrollRulesSettings { PersonalDeduction = 15_500_000m };
        var jsonEl = JsonSerializer.SerializeToElement(updatedRules, WebJson);
        await settingService.UpdateAsync(SettingKeys.PayrollRules, jsonEl, userId: 5);

        // 3. Immediate next calculation must see new deduction (cache invalidated)
        var period2 = await payrollService.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 12, 22m));
        var slips2 = await payrollService.CalculatePeriodAsync(period2.Id);
        var dev2 = slips2.Single(p => p.EmployeeId == 3);

        // TaxableIncome = 32M - 3.36M (10.5% ins) - 15.5M = 13,140,000
        // PIT = 5M*5% (250k) + 5M*10% (500k) + 3.14M*15% (471k) = 1,221,000
        Assert.Equal(15_500_000m, dev2.PersonalDeduction);
        Assert.Equal(13_140_000m, dev2.TaxableIncome);
        Assert.Equal(1_221_000m, dev2.PIT_Tax);
    }

    [Fact]
    public async Task Payroll_WhenTaxBracketsUpdated_ImmediatelyUsesNewTaxRates()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        await SeedDefaultSettingsAsync(ctx);

        var cache = new MemoryCache(new MemoryCacheOptions());
        var settingService = CreateSettingService(ctx, cache);
        var cbUser = new FakeCurrentUserProvider { UserId = 4, EmployeeId = 4, Role = "CB" };
        var payrollService = new PayrollService(ctx, cbUser, Options.Create(new PayrollSettings()), settingService: settingService);

        var period = await payrollService.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 11, 22m));
        var slipsBefore = await payrollService.CalculatePeriodAsync(period.Id);
        Assert.Equal(1_896_000m, slipsBefore.Single(p => p.EmployeeId == 3).PIT_Tax);

        // Update TaxBrackets to single flat 10% bracket
        var updatedRules = new PayrollRulesSettings
        {
            TaxBrackets = new List<TaxBracketRule>
            {
                new() { From = 0m, To = null, Rate = 10m }
            }
        };
        await settingService.UpdateAsync(
            SettingKeys.PayrollRules,
            JsonSerializer.SerializeToElement(updatedRules, WebJson),
            userId: 5);

        // Recalculate same period immediately
        var slipsAfter = await payrollService.CalculatePeriodAsync(period.Id);
        var devAfter = slipsAfter.Single(p => p.EmployeeId == 3);
        Assert.Equal(17_640_000m, devAfter.TaxableIncome);
        Assert.Equal(1_764_000m, devAfter.PIT_Tax);
    }

    [Fact]
    public async Task Approval_WhenFinanceTierThresholdChanged_PreviewAndCreateBranchImmediately()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        await SeedDefaultSettingsAsync(ctx);

        var cache = new MemoryCache(new MemoryCacheOptions());
        var settingService = CreateSettingService(ctx, cache);
        var devUser = new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" };
        var leaveService = new LeaveService(ctx, devUser);
        var approvalService = new ApprovalService(ctx, devUser, leaveService, settingService: settingService);

        // 1. Default tier 1 MaxAmount is 5,000,000 -> 4,000,000 routes to [DirectManager, CB] (2 steps)
        var previewBefore = await approvalService.PreviewFlowAsync(new PreviewApprovalFlowRequest(
            RequestType: "Payment",
            TotalAmount: 4_000_000m));
        Assert.Equal(2, previewBefore.Steps.Count);
        Assert.Equal(new[] { "DirectManager", "CB" }, previewBefore.Steps.Select(s => s.StepRole).ToArray());

        // 2. SuperAdmin lowers tier 1 MaxAmount from 5,000,000 to 3,000,000
        var updatedRules = new ApprovalWorkflowRulesSettings
        {
            FinanceTiers = new List<FinanceTierRule>
            {
                new() { MaxAmount = 3_000_000m, Roles = new() { "DirectManager", "CB" } },
                new() { MaxAmount = 20_000_000m, Roles = new() { "DirectManager", "CB", "HR" } },
                new() { MaxAmount = null, Roles = new() { "DirectManager", "CB", "SuperAdmin" } }
            }
        };
        await settingService.UpdateAsync(
            SettingKeys.ApprovalWorkflowRules,
            JsonSerializer.SerializeToElement(updatedRules, WebJson),
            userId: 5);

        // 3. Immediately call preview-flow and create for 4,000,000 -> must now route to 3 steps [DirectManager, CB, HR]
        var previewAfter = await approvalService.PreviewFlowAsync(new PreviewApprovalFlowRequest(
            RequestType: "Payment",
            TotalAmount: 4_000_000m));
        Assert.Equal(3, previewAfter.Steps.Count);
        Assert.Equal(new[] { "DirectManager", "CB", "HR" }, previewAfter.Steps.Select(s => s.StepRole).ToArray());

        var created = await approvalService.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Payment",
            Title: "Thanh toán 4 triệu",
            Reason: "Mua dịch vụ",
            TotalAmount: 4_000_000m));
        Assert.Equal(3, created.Steps.Count);
        Assert.Equal(new[] { "DirectManager", "CB", "HR" }, created.Steps.Select(s => s.StepRole).ToArray());
    }

    [Fact]
    public async Task Approval_WhenTemplateDisabled_CreateThrows400AppException()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        await SeedDefaultSettingsAsync(ctx);

        var cache = new MemoryCache(new MemoryCacheOptions());
        var settingService = CreateSettingService(ctx, cache);
        var devUser = new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" };
        var leaveService = new LeaveService(ctx, devUser);
        var approvalService = new ApprovalService(ctx, devUser, leaveService, settingService: settingService);

        var rules = new ApprovalWorkflowRulesSettings();
        var otTemplate = rules.Templates.First(t => t.RequestType == "OT");
        otTemplate.IsEnabled = false;

        await settingService.UpdateAsync(
            SettingKeys.ApprovalWorkflowRules,
            JsonSerializer.SerializeToElement(rules, WebJson),
            userId: 5);

        var ex = await Assert.ThrowsAsync<AppException>(() => approvalService.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "OT",
            Title: "OT bị tắt",
            Reason: "Test",
            WorkDate: new DateOnly(2026, 12, 20),
            StartTime: "09:00",
            EndTime: "12:00",
            OtHours: 3m)));

        Assert.Equal(400, ex.StatusCode);
    }

    [Theory]
    [InlineData("HR", false)]
    [InlineData("CB", false)]
    [InlineData("Manager", false)]
    [InlineData("Employee", false)]
    [InlineData("SuperAdmin", true)]
    public async Task AdminSettingsPut_EnforcesSuperAdminOnly_Returns403ForOthers(string role, bool expectedAuthorized)
    {
        var controllerAuth = typeof(AdminSettingsController).GetCustomAttributes<AuthorizeAttribute>(inherit: true);
        var updateMethod = typeof(AdminSettingsController).GetMethod(nameof(AdminSettingsController.Update))!;
        var methodAuth = updateMethod.GetCustomAttributes<AuthorizeAttribute>(inherit: true);
        var allowAnon = updateMethod.GetCustomAttributes<AllowAnonymousAttribute>(inherit: true);

        Assert.Empty(allowAnon);

        var authorizeData = controllerAuth.Concat(methodAuth).ToList();
        Assert.NotEmpty(authorizeData);

        var services = new ServiceCollection();
        services.AddLogging();
        services.AddAuthorization();
        using var provider = services.BuildServiceProvider();

        var policyProvider = provider.GetRequiredService<IAuthorizationPolicyProvider>();
        var authService = provider.GetRequiredService<IAuthorizationService>();
        var policy = await AuthorizationPolicy.CombineAsync(policyProvider, authorizeData);
        Assert.NotNull(policy);

        var principal = new ClaimsPrincipal(new ClaimsIdentity(
            new[]
            {
                new Claim(ClaimTypes.NameIdentifier, "5"),
                new Claim(ClaimTypes.Role, role)
            },
            authenticationType: "TestJwt"));

        var result = await authService.AuthorizeAsync(principal, resource: null, policy!);
        Assert.Equal(expectedAuthorized, result.Succeeded);
    }
}
