using Microsoft.Extensions.Options;
using QTNSHRM.Common;
using QTNSHRM.Data;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Tests;

public class PayrollServiceTests
{
    private static PayrollService CreateService(Context.QTNSHRMDbContext ctx, FakeCurrentUserProvider user)
    {
        return new PayrollService(ctx, user, Options.Create(new PayrollSettings()));
    }

    [Fact]
    public async Task CalculatePeriod_OfficialEmployee_NoDependents_ComputesInsuranceAndProgressivePit()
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
        // PIT: 5M*5% (250k) + 5M*10% (500k) + 7.64M*15% (1,146k) = 1,896,000
        Assert.Equal(1_896_000m, devSlip.PIT_Tax);
        Assert.Equal(26_744_000m, devSlip.NetSalary);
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
        // PIT: 5M*5% (250k) + 3.84M*10% (384k) = 634,000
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
        Assert.True(devSlip.PIT_Tax > 18_150_000m); // Above bracket 6 cumulative tax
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
        Assert.Equal(0m, devSlip.BHXH_Employee);
        Assert.Equal(0m, devSlip.BHYT_Employee);
        Assert.Equal(0m, devSlip.BHTN_Employee);
    }

    [Fact]
    public async Task CalculatePeriod_WithOvertime_Adds150PercentOtPay()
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
        // 8h * 125,000 * 1.5 = 1,500,000
        Assert.Equal(1_500_000m, devSlip.OvertimePay);
        Assert.Equal(23_500_000m, devSlip.GrossSalary);
    }

    [Fact]
    public async Task LockPeriod_BlocksSubsequentCalculationAndAdjustment()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var service = CreateService(ctx, new FakeCurrentUserProvider { UserId = 1, Role = "CB", Permissions = Permissions.Resolve("CB", null) });
        var hrService = CreateService(ctx, new FakeCurrentUserProvider { UserId = 4, Role = "SuperAdmin", Permissions = Permissions.Resolve("SuperAdmin", null) });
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
}

