using System.Reflection;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Options;
using QTNSHRM.Common;
using QTNSHRM.Controllers;
using QTNSHRM.Data;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Tests;

public class TaxPayrollAuthorizationAndEngineTests
{
    private static TaxPolicyService CreateTaxPolicyService(QTNSHRM.Context.QTNSHRMDbContext ctx, FakeCurrentUserProvider user)
        => new(ctx, user);

    private static PayrollService CreatePayrollService(QTNSHRM.Context.QTNSHRMDbContext ctx, FakeCurrentUserProvider user)
        => new(ctx, user, Options.Create(new PayrollSettings()));

    private static TaxInsurancePolicy SeedDefaultPolicy(QTNSHRM.Context.QTNSHRMDbContext ctx)
    {
        var policy = new TaxInsurancePolicy
        {
            VersionName = "TT111-Test",
            EffectiveFrom = new DateOnly(2025, 1, 1),
            IsActive = true,
            PersonalDeduction = 11_000_000m,
            DependentDeduction = 4_400_000m,
            TaxBracketsJson = JsonSerializer.Serialize(TaxCalculationEngine.DefaultBrackets()),
            FlatTaxThreshold = 2_000_000m,
            FlatTaxRate = 10m,
            LunchAllowanceTaxFreeCap = 730_000m,
            PhoneAllowanceTaxFreeCap = 500_000m,
            SocialInsuranceCap = 46_800_000m,
            UnemploymentInsuranceCap = 99_200_000m,
            EmployeeRatesJson = JsonSerializer.Serialize(new EmployeeInsuranceRates(0.08m, 0.015m, 0.01m)),
            EmployerRatesJson = JsonSerializer.Serialize(new EmployerInsuranceRates(0.175m, 0.03m, 0.01m, 0.02m))
        };
        ctx.TaxInsurancePolicies.Add(policy);
        ctx.SaveChanges();
        return policy;
    }

    [Fact]
    public async Task Accountant_CannotCreatePolicy_ApproveReject_OrEmergencyUnlock_ThrowsForbidden()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var accountant = new FakeCurrentUserProvider
        {
            UserId = 4,
            EmployeeId = 4,
            Role = "Accountant",
            Permissions = Permissions.Resolve("Accountant", null)
        };

        var taxSvc = CreateTaxPolicyService(ctx, accountant);
        var paySvc = CreatePayrollService(ctx, accountant);

        await Assert.ThrowsAsync<ForbiddenException>(() => taxSvc.CreatePolicyAsync(new CreateTaxPolicyRequest(
            "V2", new DateOnly(2026, 1, 1), 11_000_000m, 4_400_000m, "[]", 2_000_000m, 10m,
            730_000m, 500_000m, 46_800_000m, 99_200_000m, "{}", "{}")));

        var period = await paySvc.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 5, 22m));
        await paySvc.CalculatePeriodAsync(period.Id);
        await paySvc.SubmitPeriodAsync(period.Id);

        await Assert.ThrowsAsync<ForbiddenException>(() => paySvc.ApprovePeriodAsync(period.Id, "OK"));
        await Assert.ThrowsAsync<ForbiddenException>(() => paySvc.RejectPeriodAsync(period.Id, "Return"));
        await Assert.ThrowsAsync<ForbiddenException>(() => taxSvc.EmergencyUnlockAsync(period.Id, "Unlocking period for test"));
    }

    [Fact]
    public async Task Hr_IsBlockedFromPayrollEndpoints_And_EmployeeCannotAccessOthersPayslip()
    {
        var hrPerms = Permissions.Resolve("HR", null);
        Assert.DoesNotContain(Permissions.PayrollManage, hrPerms);
        Assert.DoesNotContain(Permissions.PayrollApprove, hrPerms);

        // Verify Approve/Reject/EmergencyUnlock require SuperAdmin role on controller
        var approveAttr = typeof(PayrollController).GetMethod(nameof(PayrollController.Approve))!
            .GetCustomAttribute<AuthorizeAttribute>();
        Assert.Equal("SuperAdmin", approveAttr?.Roles);

        var unlockAttr = typeof(PayrollController).GetMethod(nameof(PayrollController.EmergencyUnlock))!
            .GetCustomAttribute<AuthorizeAttribute>();
        Assert.Equal("SuperAdmin", unlockAttr?.Roles);

        using var ctx = TestDbFactory.CreateInMemoryContext();
        var cbSvc = CreatePayrollService(ctx, new FakeCurrentUserProvider
        {
            UserId = 4, EmployeeId = 4, Role = "CB", Permissions = Permissions.Resolve("CB", null)
        });
        var period = await cbSvc.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 5, 22m));
        var slips = await cbSvc.CalculatePeriodAsync(period.Id);
        var managerSlip = slips.First(s => s.EmployeeId == 2);

        var empSvc = CreatePayrollService(ctx, new FakeCurrentUserProvider
        {
            UserId = 3, EmployeeId = 3, Role = "Employee", Permissions = Permissions.Resolve("Employee", null)
        });
        await Assert.ThrowsAsync<ForbiddenException>(() => empSvc.GetPayslipByIdAsync(managerSlip.Id));
    }

    [Fact]
    public async Task SuperAdmin_EmergencyUnlock_RequiresMinReason_AndLogsAdminOverride()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var admin = new FakeCurrentUserProvider
        {
            UserId = 5, EmployeeId = 5, Role = "SuperAdmin", Permissions = Permissions.Resolve("SuperAdmin", null)
        };
        var paySvc = CreatePayrollService(ctx, admin);
        var taxSvc = CreateTaxPolicyService(ctx, admin);

        var period = await paySvc.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 5, 22m));
        await paySvc.CalculatePeriodAsync(period.Id);
        await paySvc.SubmitPeriodAsync(period.Id);
        await paySvc.ApprovePeriodAsync(period.Id, "SuperAdmin self-approval override reason >= 10 chars");
        await taxSvc.MarkTaxFiledAsync(period.Id, "TXN-123");

        // Reason < 10 chars -> 400 BusinessValidationException
        await Assert.ThrowsAsync<BusinessValidationException>(() => taxSvc.EmergencyUnlockAsync(period.Id, "Too short"));

        // Valid reason -> unlocks & writes AuditLog with IsAdminOverride = true
        var unlocked = await taxSvc.EmergencyUnlockAsync(period.Id, "Khai bổ sung tờ khai thuế TNCN tháng 05/2026");
        Assert.Equal("Calculated", unlocked.Status);
        Assert.False(unlocked.IsTaxFiled);

        var audit = ctx.AuditLogs.FirstOrDefault(a => a.Action == "PayrollEmergencyUnlock" && a.EntityId == period.Id.ToString());
        Assert.NotNull(audit);
        Assert.True(audit!.IsAdminOverride);
    }

    [Fact]
    public async Task Policy_ReferencedByPayrollPeriod_CannotBeModifiedOrDeleted()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var policy = SeedDefaultPolicy(ctx);
        var admin = new FakeCurrentUserProvider
        {
            UserId = 5, EmployeeId = 5, Role = "SuperAdmin", Permissions = Permissions.Resolve("SuperAdmin", null)
        };
        var paySvc = CreatePayrollService(ctx, admin);
        var taxSvc = CreateTaxPolicyService(ctx, admin);

        var period = await paySvc.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 5, 22m));
        await paySvc.CalculatePeriodAsync(period.Id);

        await Assert.ThrowsAsync<BusinessValidationException>(() => taxSvc.UpdatePolicyAsync(policy.Id, new CreateTaxPolicyRequest(
            "Edited", new DateOnly(2025, 1, 1), 11_000_000m, 4_400_000m, "[]", 2_000_000m, 10m,
            730_000m, 500_000m, 46_800_000m, 99_200_000m, "{}", "{}")));

        await Assert.ThrowsAsync<BusinessValidationException>(() => taxSvc.DeletePolicyAsync(policy.Id));
    }

    [Fact]
    public void TaxCalculationEngine_ComputesOtExempt_Commitment08_And_ZeroErrorNetToGross()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var policy = SeedDefaultPolicy(ctx);
        var snapshot = TaxCalculationEngine.ToSnapshot(policy);

        // 1. OT Tax-Exempt (1.5x OT: 3,000,000 total vs 2,000,000 at 100% => 1,000,000 exempt)
        var otRes = TaxCalculationEngine.Calculate(new TaxEngineInput(
            EmploymentType: "Official",
            SalaryType: "Gross",
            BaseSalaryOrTargetNet: 20_000_000m,
            StandardWorkDays: 22m,
            EffectiveWorkedDays: 22m,
            OvertimePayTotal: 3_000_000m,
            OvertimePay100Percent: 2_000_000m,
            LunchAllowance: 730_000m,
            PhoneAllowance: 500_000m,
            OtherAllowances: 0m,
            TaxableAdjustments: 0m,
            NonTaxableAdjustments: 0m,
            OtherDeductions: 0m,
            InsuranceSalaryBase: 20_000_000m,
            IsInsuranceEligible: true,
            VerifiedDependentsCount: 1,
            HasVerifiedCommitment08: false
        ), snapshot);

        Assert.Equal(1_000_000m, otRes.OtTaxExemptAmount);
        Assert.Equal(2_230_000m, otRes.TaxExemptIncome); // 1M OT + 730k lunch + 500k phone
        Assert.Equal("Progressive", otRes.TaxMethod);
        Assert.True(otRes.TotalEmployerCost > otRes.GrossSalary);

        // 2. Probation Commitment 08: Verified => 0 PIT; Pending/Unverified => 10% Flat PIT
        var c08Verified = TaxCalculationEngine.Calculate(new TaxEngineInput(
            "Probation", "Gross", 10_000_000m, 22m, 22m, 0m, 0m, 0m, 0m, 0m, 0m, 0m, 0m, 0m, false, 0, true), snapshot);
        Assert.Equal("Commitment08Exempt", c08Verified.TaxMethod);
        Assert.Equal(0m, c08Verified.PitTax);

        var c08Pending = TaxCalculationEngine.Calculate(new TaxEngineInput(
            "Probation", "Gross", 10_000_000m, 22m, 22m, 0m, 0m, 0m, 0m, 0m, 0m, 0m, 0m, 0m, false, 0, false), snapshot);
        Assert.Equal("Flat10Percent", c08Pending.TaxMethod);
        Assert.Equal(1_000_000m, c08Pending.PitTax);

        // 3. Net -> Gross exact 0 VND error
        decimal targetNet = 25_000_000m;
        var netRes = TaxCalculationEngine.Calculate(new TaxEngineInput(
            "Official", "Net", targetNet, 22m, 22m, 0m, 0m, 0m, 0m, 0m, 0m, 0m, 0m, 20_000_000m, true, 0, false), snapshot);
        Assert.Equal(targetNet, netRes.NetSalary);
        decimal empIns = netRes.BhxhEmployee + netRes.BhytEmployee + netRes.BhtnEmployee;
        Assert.Equal(targetNet, netRes.GrossSalary - empIns - netRes.PitTax);
    }
}

