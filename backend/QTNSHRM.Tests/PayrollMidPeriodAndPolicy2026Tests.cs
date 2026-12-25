using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Tests;

public class PayrollMidPeriodAndPolicy2026Tests
{
    private const int EmpId = 20;

    private static async Task<Payslip> CalculateNovemberAsync(QTNSHRMDbContext ctx)
    {
        await ctx.SaveChangesAsync();
        var service = new PayrollService(ctx, new FakeCurrentUserProvider { UserId = 1, Role = "CB" }, Options.Create(new PayrollSettings()));
        var period = await service.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 11, 22m));
        await service.CalculatePeriodAsync(period.Id);
        return ctx.Payslips.Single(p => p.EmployeeId == EmpId && p.PayrollPeriodId == period.Id);
    }

    private static Employee AddEmployee(QTNSHRMDbContext ctx, string status, DateOnly hireDate, decimal baseSalary, decimal probationRate)
    {
        var emp = new Employee
        {
            Id = EmpId, EmployeeCode = "NV020", FullName = "Mid Period", Email = "mid@qtnshrm.vn",
            DepartmentId = 1, PositionId = 1, DefaultShiftId = 1, HireDate = hireDate,
            Status = status, EmploymentType = status, SalaryType = "Gross",
            BaseSalary = baseSalary, InsuranceSalary = baseSalary, ProbationRate = probationRate
        };
        ctx.Employees.Add(emp);
        return emp;
    }

    private static void AddHistory(QTNSHRMDbContext ctx, DateOnly from, string status, decimal salary, decimal? rate = null)
        => ctx.EmployeeSalaryHistories.Add(new EmployeeSalaryHistory
        {
            EmployeeId = EmpId, EffectiveDate = from, EmploymentStatus = status,
            BaseSalary = salary, InsuranceSalary = salary, ProbationRate = rate
        });

    private static void AddWorkedDays(QTNSHRMDbContext ctx, int fromDay, int count)
    {
        for (var i = 0; i < count; i++)
            ctx.AttendanceLogs.Add(new AttendanceLog
            {
                EmployeeId = EmpId, WorkShiftId = 1, WorkDate = new DateOnly(2026, 11, fromDay + i),
                WorkHours = 8m, Status = "Present"
            });
    }

    [Fact]
    public async Task ProbationHiredMidPeriod_AppliesProbationRateAndNoInsurance()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var hireDate = new DateOnly(2026, 11, 5);
        AddEmployee(ctx, "Probation", hireDate, 16_000_000m, 85m);
        AddHistory(ctx, hireDate, "Probation", 16_000_000m);
        AddWorkedDays(ctx, 5, 18);

        var slip = await CalculateNovemberAsync(ctx);

        Assert.Equal(11_127_273m, slip.GrossSalary); // 16tr x 85% x 18/22
        Assert.Equal(0m, slip.BHXH_Employee + slip.BHYT_Employee + slip.BHTN_Employee);
        Assert.Equal("Flat10Percent", slip.TaxMethod);
        Assert.Equal(1_112_727m, slip.PIT_Tax);
        Assert.Equal(10_014_546m, slip.NetSalary);
    }

    [Theory]
    [InlineData(90, 2_045_455)] // tỷ lệ riêng được lưu trong lịch sử lương
    [InlineData(null, 1_931_818)] // dữ liệu cũ chưa có tỷ lệ: dùng mức mặc định 85%
    public async Task PassedProbationMidPeriod_UsesProbationRateForFirstSegment(int? historyRate, int expectedSegment1)
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        AddEmployee(ctx, "Official", new DateOnly(2026, 10, 1), 15_000_000m, 100m);
        AddHistory(ctx, new DateOnly(2026, 10, 1), "Probation", 10_000_000m, historyRate);
        AddHistory(ctx, new DateOnly(2026, 11, 10), "Official", 15_000_000m);
        AddWorkedDays(ctx, 2, 5);
        AddWorkedDays(ctx, 10, 15);

        var slip = await CalculateNovemberAsync(ctx);

        Assert.Equal(expectedSegment1 + 10_227_273m, slip.GrossSalary); // đoạn 2: 15tr x 15/22
        Assert.Equal(1_575_000m, slip.BHXH_Employee + slip.BHYT_Employee + slip.BHTN_Employee);
        Assert.Contains("\"isSplitMonth\":true", slip.CalculationBreakdownJson);
    }

    [Fact]
    public async Task SalaryChangeDuringProbation_StaysOnProbationRules()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        AddEmployee(ctx, "Probation", new DateOnly(2026, 10, 1), 12_000_000m, 85m);
        AddHistory(ctx, new DateOnly(2026, 10, 1), "Probation", 10_000_000m);
        AddHistory(ctx, new DateOnly(2026, 11, 10), "Probation", 12_000_000m);
        AddWorkedDays(ctx, 2, 5);
        AddWorkedDays(ctx, 10, 15);

        var slip = await CalculateNovemberAsync(ctx);

        Assert.Equal(1_931_818m + 6_954_545m, slip.GrossSalary);
        Assert.Equal(0m, slip.BHXH_Employee);
        Assert.Equal("Flat10Percent", slip.TaxMethod);
    }

    [Theory]
    [InlineData(13, 0)]
    [InlineData(14, 1_600_000)]
    public async Task OfficialHiredMidPeriod_InsuranceDependsOnMinimumWorkDays(int workedDays, int expectedBhxh)
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var hireDate = new DateOnly(2026, 11, 5);
        AddEmployee(ctx, "Official", hireDate, 20_000_000m, 100m);
        AddHistory(ctx, hireDate, "Official", 20_000_000m);
        AddWorkedDays(ctx, 5, workedDays);

        var slip = await CalculateNovemberAsync(ctx);

        Assert.Equal(expectedBhxh, slip.BHXH_Employee);
        Assert.Equal(Math.Round(20_000_000m * workedDays / 22m, 0), slip.GrossSalary);
    }

    [Fact]
    public async Task ConfiguredThresholds_AreUsedInsteadOfDefaults()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        ctx.SystemSettings.Add(new SystemSetting
        {
            SettingKey = SettingKeys.PayrollRules, Category = "Payroll",
            ValueJson = JsonSerializer.Serialize(
                new PayrollRulesSettings { InsuranceMinWorkDays = 10m, NetVarianceWarningPercent = 60m },
                new JsonSerializerOptions(JsonSerializerDefaults.Web))
        });
        AddEmployee(ctx, "Official", new DateOnly(2026, 10, 5), 20_000_000m, 100m);
        for (var day = 5; day < 17; day++)
            ctx.AttendanceLogs.Add(new AttendanceLog
            {
                EmployeeId = EmpId, WorkShiftId = 1, WorkDate = new DateOnly(2026, 10, day), WorkHours = 8m, Status = "Present"
            });
        await ctx.SaveChangesAsync();

        var user = new FakeCurrentUserProvider { UserId = 1, Role = "SuperAdmin" };
        var settings = new SystemSettingService(ctx, new MemoryCache(new MemoryCacheOptions()), new EphemeralDataProtectionProvider());
        var payroll = new PayrollService(ctx, user, Options.Create(new PayrollSettings()), settingService: settings);
        var october = await payroll.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 10, 22m));
        await payroll.CalculatePeriodAsync(october.Id);
        Assert.Equal(1_600_000m, ctx.Payslips.Single(p => p.EmployeeId == EmpId).BHXH_Employee); // 12 công, ngưỡng 10

        var november = await payroll.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 11, 22m));
        await payroll.CalculatePeriodAsync(november.Id);
        var slips = ctx.Payslips.Where(p => p.EmployeeId == EmpId).ToDictionary(p => p.PayrollPeriodId);
        slips[october.Id].NetSalary = 10_000_000m;
        slips[november.Id].NetSalary = 15_000_000m; // tăng 50%
        await ctx.SaveChangesAsync();

        var custom = await new TaxPolicyService(ctx, user, settingService: settings).PreFlightCheckAsync(november.Id);
        var fallback = await new TaxPolicyService(ctx, user).PreFlightCheckAsync(november.Id);
        Assert.DoesNotContain(custom.Warnings, w => w.StartsWith("NV020") && w.Contains("biến động"));
        Assert.Contains(fallback.Warnings, w => w.StartsWith("NV020") && w.Contains("biến động 50%"));
    }

    [Fact]
    public async Task Policies2026_AreSeededOnceAndAppliedByEffectiveDate()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var user = new FakeCurrentUserProvider { UserId = 1, Role = "SuperAdmin" };
        var policies = new TaxPolicyService(ctx, user);
        await policies.EnsurePolicies2026Async();
        await policies.EnsurePolicies2026Async();
        Assert.Equal(2, ctx.TaxInsurancePolicies.Count());

        var payroll = new PayrollService(ctx, user, Options.Create(new PayrollSettings()));
        var may = await payroll.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 5, 22m));
        var september = await payroll.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 9, 22m));
        await payroll.CalculatePeriodAsync(may.Id);
        await payroll.CalculatePeriodAsync(september.Id);

        Assert.Contains("Luat109-2026-H1", ctx.PayrollPeriods.Single(p => p.Id == may.Id).PolicySnapshotJson);
        Assert.Contains("Luat109-2026-H2", ctx.PayrollPeriods.Single(p => p.Id == september.Id).PolicySnapshotJson);
        var slip = ctx.Payslips.Single(p => p.EmployeeId == 3 && p.PayrollPeriodId == september.Id);
        Assert.Equal(15_500_000m, slip.PersonalDeduction);
        Assert.Equal(814_000m, slip.PIT_Tax); // (32tr - 3,36tr - 15,5tr) = 13,14tr -> 10% - 500.000
    }

    [Fact]
    public async Task Policies2026_DoNotOverrideAdministratorPolicy()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        ctx.TaxInsurancePolicies.Add(new TaxInsurancePolicy { VersionName = "Admin-2026", EffectiveFrom = new DateOnly(2026, 1, 1) });
        await ctx.SaveChangesAsync();

        await new TaxPolicyService(ctx, new FakeCurrentUserProvider { Role = "SuperAdmin" }).EnsurePolicies2026Async();

        Assert.Equal("Admin-2026", ctx.TaxInsurancePolicies.Single().VersionName);
    }

    [Theory]
    [InlineData(false, 500_000)]
    [InlineData(true, 1_500_000)]
    public void OvertimeExemption_FollowsPolicy(bool fullyExempt, int expectedExempt)
    {
        var policy = TaxCalculationEngine.ToSnapshot(new TaxInsurancePolicy { OvertimeFullyExempt = fullyExempt });
        var result = TaxCalculationEngine.Calculate(new TaxEngineInput(
            "Official", "Gross", 30_000_000m, 22m, 22m, 1_500_000m, 1_000_000m,
            0m, 0m, 0m, 0m, 0m, 0m, 0m, false, 0, false), policy);
        Assert.Equal(expectedExempt, result.OtTaxExemptAmount);
        Assert.Equal(31_500_000m - expectedExempt, result.TaxableIncome);
    }
}
