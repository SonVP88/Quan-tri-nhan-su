using Microsoft.Extensions.Options;
using QTNSHRM.Common;
using QTNSHRM.Data;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Tests;

public class PayrollServiceTests
{
    private static PayrollService CreateService(Context.QTNSHRMDbContext ctx, FakeCurrentUserProvider user, ISystemSettingService? settingService = null)
    {
        return new PayrollService(ctx, user, Options.Create(new PayrollSettings()), settingService: settingService);
    }

    [Fact]
    public async Task CalculatePeriod_OfficialEmployee_ComputesInsuranceProgressivePitAndNet()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var user = new FakeCurrentUserProvider { UserId = 1, EmployeeId = 1, Role = "CB", Permissions = new[] { Permissions.PayrollManage, Permissions.PayrollApprove } };
        var service = CreateService(ctx, user);

        var period = await service.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 11, 22m));
        var payslips = await service.CalculatePeriodAsync(period.Id);

        var devSlip = payslips.Single(p => p.EmployeeId == 3); // Base 32,000,000, 0 dependents
        Assert.Equal(32_000_000m, devSlip.GrossSalary);
        Assert.Equal(2_560_000m, devSlip.BHXH_Employee); // 8%
        Assert.Equal(480_000m, devSlip.BHYT_Employee);   // 1.5%
        Assert.Equal(320_000m, devSlip.BHTN_Employee);   // 1%
        Assert.Equal(17_640_000m, devSlip.TaxableIncome);
        Assert.Equal(1_896_000m, devSlip.PIT_Tax);
        Assert.Equal(26_744_000m, devSlip.NetSalary);
        Assert.Equal(26_744_000m, devSlip.AutoNetSalary);
        Assert.Null(devSlip.NetSalaryOverride);
    }

    [Fact]
    public async Task CalculatePeriod_WithDependents_ReducesTaxableIncomeAndPit()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var dev = ctx.Employees.First(e => e.Id == 3);
        dev.DependentCount = 2; // 2 * 4.4M = 8.8M deduction
        await ctx.SaveChangesAsync();

        var service = CreateService(ctx, new FakeCurrentUserProvider { Role = "CB" });
        var period = await service.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 10, 22m));
        var payslips = await service.CalculatePeriodAsync(period.Id);

        var devSlip = payslips.Single(p => p.EmployeeId == 3);
        Assert.Equal(8_800_000m, devSlip.DependentDeduction);
        Assert.Equal(8_840_000m, devSlip.TaxableIncome); // 17.64M - 8.8M
        Assert.Equal(634_000m, devSlip.PIT_Tax);
    }

    [Fact]
    public async Task CalculatePeriod_HighSalary_AppliesInsuranceCapsAndTopPitBracket()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var dev = ctx.Employees.First(e => e.Id == 3);
        dev.BaseSalary = 120_000_000m; // Above 46.8M and 99.2M caps
        await ctx.SaveChangesAsync();

        var service = CreateService(ctx, new FakeCurrentUserProvider { Role = "CB" });
        var period = await service.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 9, 22m));
        var payslips = await service.CalculatePeriodAsync(period.Id);

        var devSlip = payslips.Single(p => p.EmployeeId == 3);
        Assert.Equal(3_744_000m, devSlip.BHXH_Employee); // 8% of 46.8M
        Assert.Equal(702_000m, devSlip.BHYT_Employee);   // 1.5% of 46.8M
        Assert.Equal(992_000m, devSlip.BHTN_Employee);   // 1% of 99.2M
        Assert.True(devSlip.TaxableIncome > 80_000_000m);
        Assert.True(devSlip.PIT_Tax > 18_150_000m);
    }

    [Fact]
    public async Task CalculatePeriod_ProbationEmployee_HasZeroInsurance()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var dev = ctx.Employees.First(e => e.Id == 3);
        dev.Status = "Probation";
        dev.BaseSalary = 15_000_000m;
        await ctx.SaveChangesAsync();

        var service = CreateService(ctx, new FakeCurrentUserProvider { Role = "CB" });
        var period = await service.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 8, 22m));
        var payslips = await service.CalculatePeriodAsync(period.Id);

        var devSlip = payslips.Single(p => p.EmployeeId == 3);
        Assert.Equal(12_750_000m, devSlip.GrossSalary);
        Assert.Equal(0m, devSlip.BHXH_Employee);
        Assert.Equal(0m, devSlip.BHYT_Employee);
        Assert.Equal(0m, devSlip.BHTN_Employee);
    }

    [Fact]
    public async Task CalculatePeriod_WithOvertime_AddsOtPayAndExemptsPremiumFromPit()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var dev = ctx.Employees.First(e => e.Id == 3);
        dev.BaseSalary = 22_000_000m; // 22M / (22 * 8) = 125,000 / hour

        for (int day = 1; day <= 22; day++)
        {
            ctx.AttendanceLogs.Add(new AttendanceLog
            {
                EmployeeId = 3,
                WorkShiftId = 1,
                WorkDate = new DateOnly(2026, 7, day),
                WorkHours = 8m,
                OvertimeHours = day == 1 ? 8m : 0m,
                Status = "Present"
            });
        }
        await ctx.SaveChangesAsync();

        var service = CreateService(ctx, new FakeCurrentUserProvider { Role = "CB" });
        var period = await service.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 7, 22m));
        ctx.AttendancePeriods.Add(new AttendancePeriod { Month = 7, Year = 2026, Status = "Locked", LockedAt = DateTime.UtcNow, LockedByUserId = 1, CreatedAt = DateTime.UtcNow });
        await ctx.SaveChangesAsync();
        var payslips = await service.CalculatePeriodAsync(period.Id);

        var devSlip = payslips.Single(p => p.EmployeeId == 3);
        // 8h * 125,000 * 1.5 = 1,500,000; OT premium 500k is tax-exempt
        Assert.Equal(1_500_000m, devSlip.OvertimePay);
        Assert.Equal(23_500_000m, devSlip.GrossSalary);
        Assert.Equal(500_000m, ctx.Payslips.Single(p => p.Id == devSlip.Id).OtTaxExemptAmount);
        Assert.Equal(9_690_000m, devSlip.TaxableIncome);
        Assert.Equal(719_000m, devSlip.PIT_Tax);

        var updated = await service.UpdatePayslipAdjustmentAsync(
            devSlip.Id,
            new UpdatePayslipAdjustmentRequest(1_000_000m, 0m, 0m, "Điều chỉnh test"));
        Assert.Equal(1_500_000m, updated.OvertimePay);
        Assert.Equal(24_500_000m, updated.GrossSalary);
        Assert.Equal(853_500m, updated.PIT_Tax);
    }

    [Fact]
    public async Task LockPeriod_BlocksSubsequentCalculationAndAdjustment()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var service = CreateService(ctx, new FakeCurrentUserProvider { UserId = 1, Role = "Accountant", Permissions = Permissions.Resolve("Accountant", null) });
        var hrService = CreateService(ctx, new FakeCurrentUserProvider { UserId = 4, Role = "Director", Permissions = Permissions.Resolve("Director", null) });
        var period = await service.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 6, 22m));
        ctx.AttendancePeriods.Add(new AttendancePeriod { Month = 6, Year = 2026, Status = "Locked", LockedAt = DateTime.UtcNow, LockedByUserId = 1, CreatedAt = DateTime.UtcNow });
        await ctx.SaveChangesAsync();
        var payslips = await service.CalculatePeriodAsync(period.Id);
        await service.SubmitPeriodAsync(period.Id);
        await hrService.ApprovePeriodAsync(period.Id, "OK");
        await service.LockPeriodAsync(period.Id);

        await Assert.ThrowsAnyAsync<AppException>(() => service.CalculatePeriodAsync(period.Id));
        await Assert.ThrowsAnyAsync<AppException>(() =>
            service.UpdatePayslipAdjustmentAsync(payslips[0].Id, new UpdatePayslipAdjustmentRequest(0m, 1_000_000m, 0m, "Test")));
    }

    [Fact]
    public async Task GetPayslipById_EmployeeAccessingOtherEmployee_ThrowsForbiddenException()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var cbService = CreateService(ctx, new FakeCurrentUserProvider { UserId = 1, EmployeeId = 1, Role = "CB" });
        var period = await cbService.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 5, 22m));
        var payslips = await cbService.CalculatePeriodAsync(period.Id);
        var managerSlip = payslips.Single(p => p.EmployeeId == 2);

        var devService = CreateService(ctx, new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" });
        await Assert.ThrowsAsync<ForbiddenException>(() => devService.GetPayslipByIdAsync(managerSlip.Id));
    }

    [Fact]
    public async Task CalculatePeriod_MultiTierModes_ProbationNetAndPartTime()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();

        // Emp 6: Probation 85% of 20M = 17M, no Commitment 08 -> 10% flat tax = 1.7M, Net = 15.3M
        ctx.Employees.Add(new Employee
        {
            Id = 6, EmployeeCode = "NV006", FullName = "Probation Emp", Email = "prob@qtnshrm.vn",
            DepartmentId = 1, PositionId = 1, DefaultShiftId = 1, HireDate = new DateOnly(2026, 4, 1),
            Status = "Probation", EmploymentType = "Probation", SalaryType = "Gross", ProbationRate = 85m,
            HasTaxCommitment08 = false, BaseSalary = 20_000_000m
        });

        // Emp 7: Official Net = 20M (0 dependents, InsuranceSalary = 10M)
        ctx.Employees.Add(new Employee
        {
            Id = 7, EmployeeCode = "NV007", FullName = "Net Emp", Email = "net@qtnshrm.vn",
            DepartmentId = 1, PositionId = 1, DefaultShiftId = 1, HireDate = new DateOnly(2025, 1, 1),
            Status = "Official", EmploymentType = "Official", SalaryType = "Net",
            BaseSalary = 20_000_000m, InsuranceSalary = 10_000_000m, DependentCount = 0
        });

        // Emp 8: PartTime 100k/h for 80 hours = 8M, Commitment 08 = true -> 0 tax, Net = 8M
        ctx.Employees.Add(new Employee
        {
            Id = 8, EmployeeCode = "NV008", FullName = "PartTime Emp", Email = "pt@qtnshrm.vn",
            DepartmentId = 1, PositionId = 1, DefaultShiftId = 1, HireDate = new DateOnly(2026, 1, 1),
            Status = "Official", EmploymentType = "PartTime", SalaryType = "Gross",
            HourlyRate = 100_000m, HasTaxCommitment08 = true, BaseSalary = 0m
        });

        for (int day = 1; day <= 10; day++)
        {
            ctx.AttendanceLogs.Add(new AttendanceLog
            {
                EmployeeId = 8, WorkShiftId = 1, WorkDate = new DateOnly(2026, 4, day),
                WorkHours = 8m, Status = "Present"
            });
        }
        await ctx.SaveChangesAsync();

        var service = CreateService(ctx, new FakeCurrentUserProvider { UserId = 1, Role = "CB" });
        var period = await service.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 4, 22m));
        var payslips = await service.CalculatePeriodAsync(period.Id);

        var probSlip = payslips.Single(p => p.EmployeeId == 6);
        Assert.Equal("Probation", probSlip.EmploymentTypeSnapshot);
        Assert.Equal("Flat10Percent", probSlip.TaxCalculationMethod);
        Assert.Equal(17_000_000m, probSlip.GrossSalary);
        Assert.Equal(1_700_000m, probSlip.PIT_Tax);
        Assert.Equal(15_300_000m, probSlip.NetSalary);
        Assert.Equal(0m, probSlip.BHXH_Employee);

        var netSlip = payslips.Single(p => p.EmployeeId == 7);
        Assert.Equal("Net", netSlip.SalaryTypeSnapshot);
        Assert.Equal("Progressive", netSlip.TaxCalculationMethod);
        Assert.Equal(20_000_000m, netSlip.NetSalary);
        Assert.Equal(1_050_000m, netSlip.BHXH_Employee + netSlip.BHYT_Employee + netSlip.BHTN_Employee);
        Assert.True(netSlip.GrossSalary > 21_050_000m);

        var ptSlip = payslips.Single(p => p.EmployeeId == 8);
        Assert.Equal("PartTime", ptSlip.EmploymentTypeSnapshot);
        Assert.Equal("Exempt", ptSlip.TaxCalculationMethod);
        Assert.Equal(8_000_000m, ptSlip.GrossSalary);
        Assert.Equal(0m, ptSlip.PIT_Tax);
        Assert.Equal(8_000_000m, ptSlip.NetSalary);
    }

    [Fact]
    public async Task CalculatePeriod_UsesActiveTaxPolicyAndSnapshotsIt()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var policy = new TaxInsurancePolicy
        {
            VersionName = "Custom-Policy-2026",
            EffectiveFrom = new DateOnly(2025, 1, 1),
            IsActive = true,
            PersonalDeduction = 15_000_000m,
            DependentDeduction = 5_000_000m,
            TaxBracketsJson = System.Text.Json.JsonSerializer.Serialize(TaxCalculationEngine.DefaultBrackets()),
            FlatTaxThreshold = 2_000_000m,
            FlatTaxRate = 10m,
            LunchAllowanceTaxFreeCap = 730_000m,
            PhoneAllowanceTaxFreeCap = 500_000m,
            SocialInsuranceCap = 46_800_000m,
            UnemploymentInsuranceCap = 99_200_000m,
            EmployeeRatesJson = "{\"bhxh\":0.08,\"bhyt\":0.015,\"bhtn\":0.01}",
            EmployerRatesJson = "{\"bhxh\":0.175,\"bhyt\":0.03,\"bhtn\":0.01,\"unionFee\":0.03}"
        };
        ctx.TaxInsurancePolicies.Add(policy);
        await ctx.SaveChangesAsync();

        var service = CreateService(ctx, new FakeCurrentUserProvider { Role = "CB" });
        var period = await service.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 11, 22m));
        var payslips = await service.CalculatePeriodAsync(period.Id);

        var devSlip = payslips.Single(p => p.EmployeeId == 3);
        Assert.Equal(15_000_000m, devSlip.PersonalDeduction);
        Assert.Equal(1_296_000m, devSlip.PIT_Tax); // 13.64M assessable: 250k + 500k + 546k
        Assert.Equal(27_344_000m, devSlip.NetSalary);
        var devEntity = ctx.Payslips.Single(p => p.EmployeeId == 3);
        Assert.Equal(960_000m, devEntity.EmployerUnionFee);

        var storedPeriod = ctx.PayrollPeriods.Single(p => p.Id == period.Id);
        Assert.Equal(policy.Id, storedPeriod.PolicyId);
        Assert.Contains("Custom-Policy-2026", storedPeriod.PolicySnapshotJson);
    }

    [Fact]
    public async Task CalculatePeriod_UsesVerifiedDependentsAndVerifiedCommitment08()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var dev = ctx.Employees.First(e => e.Id == 3);
        dev.DependentCount = 5; // legacy count must not override applicable verified records
        ctx.EmployeeDependents.AddRange(
            new EmployeeDependent
            {
                EmployeeId = 3, FullName = "Verified Child", Relationship = "Con",
                EffectiveFrom = new DateOnly(2026, 1, 1), VerificationStatus = "Verified"
            },
            new EmployeeDependent
            {
                EmployeeId = 3, FullName = "Rejected Child", Relationship = "Con",
                EffectiveFrom = new DateOnly(2026, 1, 1), VerificationStatus = "Rejected"
            });
        ctx.Employees.Add(new Employee
        {
            Id = 8, EmployeeCode = "NV008", FullName = "PartTime C08", Email = "c08@qtnshrm.vn",
            DepartmentId = 1, PositionId = 1, DefaultShiftId = 1, HireDate = new DateOnly(2026, 1, 1),
            Status = "Official", EmploymentType = "PartTime", SalaryType = "Gross",
            HourlyRate = 100_000m, BaseSalary = 0m, HasTaxCommitment08 = false
        });
        ctx.EmployeeTaxProfiles.Add(new EmployeeTaxProfile
        {
            EmployeeId = 8, TaxCode = "TAX008", HasCommitment08 = true,
            Commitment08Year = 2026, VerificationStatus = "Verified"
        });
        for (int day = 1; day <= 10; day++)
        {
            ctx.AttendanceLogs.Add(new AttendanceLog
            {
                EmployeeId = 8, WorkShiftId = 1, WorkDate = new DateOnly(2026, 4, day),
                WorkHours = 8m, Status = "Present"
            });
        }
        await ctx.SaveChangesAsync();

        var service = CreateService(ctx, new FakeCurrentUserProvider { Role = "CB" });
        var period = await service.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 4, 22m));
        var payslips = await service.CalculatePeriodAsync(period.Id);

        var devSlip = payslips.Single(p => p.EmployeeId == 3);
        Assert.Equal(4_400_000m, devSlip.DependentDeduction);
        Assert.Equal(1_236_000m, devSlip.PIT_Tax); // 13.24M assessable
        Assert.Equal(1, ctx.Payslips.Single(p => p.EmployeeId == 3).DependentsAppliedCount);

        var c08Slip = payslips.Single(p => p.EmployeeId == 8);
        Assert.Equal(0m, c08Slip.PIT_Tax);
        Assert.Equal("Exempt", c08Slip.TaxCalculationMethod);
        Assert.Equal("Commitment08Exempt", ctx.Payslips.Single(p => p.EmployeeId == 8).TaxMethod);
    }

    [Fact]
    public async Task CalculatePeriod_UsesGroupScheduleHolidaysAndHoursPerWorkDay()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        ctx.Employees.Add(new Employee
        {
            Id = 8, EmployeeCode = "NV008", FullName = "PartTime Hourly", Email = "pt8@qtnshrm.vn",
            DepartmentId = 1, PositionId = 1, DefaultShiftId = 1, HireDate = new DateOnly(2025, 1, 1),
            Status = "Official", EmploymentType = "PartTime", SalaryType = "Gross",
            HourlyRate = 100_000m, BaseSalary = 0m, HasTaxCommitment08 = false
        });
        var group = new AttendanceGroup
        {
            Id = 10, GroupCode = "PT-WEEKDAY", GroupName = "PartTime Weekday", IsActive = true
        };
        foreach (var day in new[] { 1, 2, 3, 4, 5, 6 })
            group.Schedule.Add(new AttendanceGroupScheduleDay { DayOfWeek = day, IsWorkingDay = true });
        group.Schedule.Add(new AttendanceGroupScheduleDay { DayOfWeek = 0, IsWorkingDay = false });
        group.Members.Add(new AttendanceGroupMember { EmployeeId = 8 });
        ctx.AttendanceGroups.Add(group);
        var settings = new FakeSystemSettingService
        {
            AttendanceRules = new AttendanceRulesSettings
            {
                HoursPerWorkDay = 7.5m,
                Holidays = [new HolidayRuleItem { Date = "2026-11-02", Name = "Test Holiday" }]
            },
            PayrollRules = new PayrollRulesSettings()
        };
        await ctx.SaveChangesAsync();

        var service = CreateService(ctx, new FakeCurrentUserProvider { Role = "CB" }, settings);
        var period = await service.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 11, 22m));
        var payslips = await service.CalculatePeriodAsync(period.Id);

        var slip = payslips.Single(p => p.EmployeeId == 8);
        // November 2026 has 25 Mon-Sat days; holiday 02/11 is working day for this group -> 24.
        Assert.Equal(24m, slip.StandardWorkDays);
        Assert.Equal(24m, slip.ActualWorkDays);
        Assert.Equal(24m * 7.5m * 100_000m, slip.GrossSalary);
        Assert.Equal(1_800_000m, slip.PIT_Tax);
        Assert.Equal(16_200_000m, slip.NetSalary);
    }

    [Fact]
    public async Task CalculatePeriod_IncludesResignedEmployeeInPeriodAndExcludesFutureHire()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var dev = ctx.Employees.First(e => e.Id == 3);
        dev.Status = "Resigned";
        dev.TerminationDate = new DateOnly(2026, 11, 10);
        ctx.Employees.Add(new Employee
        {
            Id = 9, EmployeeCode = "NV009", FullName = "Future Hire", Email = "future@qtnshrm.vn",
            DepartmentId = 1, PositionId = 1, DefaultShiftId = 1, HireDate = new DateOnly(2026, 12, 1),
            Status = "Official", BaseSalary = 20_000_000m
        });
        await ctx.SaveChangesAsync();

        var service = CreateService(ctx, new FakeCurrentUserProvider { Role = "CB" });
        var period = await service.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 11, 22m));
        var payslips = await service.CalculatePeriodAsync(period.Id);

        Assert.Contains(payslips, p => p.EmployeeId == 3);
        Assert.DoesNotContain(payslips, p => p.EmployeeId == 9);
        var devSlip = payslips.Single(p => p.EmployeeId == 3);
        Assert.True(devSlip.ActualWorkDays > 0m && devSlip.ActualWorkDays < devSlip.StandardWorkDays);
        Assert.True(devSlip.GrossSalary > 0m && devSlip.GrossSalary < 32_000_000m);
    }

    [Fact]
    public async Task UpdatePayslipAdjustment_NetOverrideIsUsedForPaymentAndPreservedOnRecalculate()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var service = CreateService(ctx, new FakeCurrentUserProvider { UserId = 1, EmployeeId = 1, Role = "CB" });
        var period = await service.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 11, 22m));
        var payslips = await service.CalculatePeriodAsync(period.Id);
        var devSlip = payslips.Single(p => p.EmployeeId == 3);
        var autoNet = devSlip.NetSalary;
        var totalBefore = (await service.GetPeriodsAsync()).Single(p => p.Id == period.Id).TotalNetSalary;

        var updated = await service.UpdatePayslipAdjustmentAsync(
            devSlip.Id,
            new UpdatePayslipAdjustmentRequest(
                devSlip.Allowances, devSlip.Bonus, devSlip.OtherDeductions,
                "Kế toán điều chỉnh theo bảng lương chốt",
                NetSalaryOverride: 25_000_000m,
                NetSalaryOverrideReason: "Làm tròn theo bảng lương kế toán"));

        Assert.Equal(25_000_000m, updated.NetSalary);
        Assert.Equal(autoNet, updated.AutoNetSalary);
        Assert.Equal(25_000_000m, updated.NetSalaryOverride);
        Assert.Equal("Làm tròn theo bảng lương kế toán", updated.NetSalaryOverrideReason);
        Assert.Equal(26_744_000m, autoNet);

        var totalAfter = (await service.GetPeriodsAsync()).Single(p => p.Id == period.Id).TotalNetSalary;
        Assert.Equal(totalBefore + (25_000_000m - autoNet), totalAfter);

        // Recalculate the period: the accountant override must survive.
        var recalculated = await service.CalculatePeriodAsync(period.Id);
        Assert.Equal(25_000_000m, recalculated.Single(p => p.EmployeeId == 3).NetSalary);

        // Clear the override: Net returns to the automatic calculation.
        var cleared = await service.UpdatePayslipAdjustmentAsync(
            devSlip.Id,
            new UpdatePayslipAdjustmentRequest(
                devSlip.Allowances, devSlip.Bonus, devSlip.OtherDeductions,
                "Bỏ điều chỉnh", NetSalaryOverride: null, NetSalaryOverrideReason: null));
        Assert.Equal(autoNet, cleared.NetSalary);
        Assert.Null(cleared.NetSalaryOverride);
    }

    [Fact]
    public async Task UpdatePayslipAdjustment_NetOverrideValidation()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var service = CreateService(ctx, new FakeCurrentUserProvider { Role = "CB" });
        var period = await service.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 11, 22m));
        var payslips = await service.CalculatePeriodAsync(period.Id);
        var devSlip = payslips.Single(p => p.EmployeeId == 3);

        var missingReason = await Assert.ThrowsAsync<BusinessValidationException>(() =>
            service.UpdatePayslipAdjustmentAsync(
                devSlip.Id,
                new UpdatePayslipAdjustmentRequest(0m, 0m, 0m, "Thiếu lý do", NetSalaryOverride: 20_000_000m, NetSalaryOverrideReason: null)));
        Assert.True(missingReason.FieldErrors.ContainsKey("netSalaryOverrideReason"));

        var aboveGross = await Assert.ThrowsAsync<BusinessValidationException>(() =>
            service.UpdatePayslipAdjustmentAsync(
                devSlip.Id,
                new UpdatePayslipAdjustmentRequest(0m, 0m, 0m, "Vượt Gross", NetSalaryOverride: 99_000_000m, NetSalaryOverrideReason: "Sai")));
        Assert.True(aboveGross.FieldErrors.ContainsKey("netSalaryOverride"));

        var negative = await Assert.ThrowsAsync<BusinessValidationException>(() =>
            service.UpdatePayslipAdjustmentAsync(
                devSlip.Id,
                new UpdatePayslipAdjustmentRequest(0m, 0m, 0m, "Âm", NetSalaryOverride: -1m, NetSalaryOverrideReason: "Sai")));
        Assert.True(negative.FieldErrors.ContainsKey("netSalaryOverride"));
    }
}
