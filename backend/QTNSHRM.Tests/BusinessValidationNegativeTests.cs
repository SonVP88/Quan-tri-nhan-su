using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using QTNSHRM.Common;
using QTNSHRM.Data;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Tests;

public class BusinessValidationNegativeTests
{
    private static EmployeeService CreateEmployeeService(QTNSHRM.Context.QTNSHRMDbContext ctx, FakeCurrentUserProvider user)
        => new(ctx, user);

    private static DepartmentService CreateDepartmentService(QTNSHRM.Context.QTNSHRMDbContext ctx)
        => new(ctx);

    private static ContractService CreateContractService(QTNSHRM.Context.QTNSHRMDbContext ctx)
        => new(ctx);

    private static ApprovalService CreateApprovalService(QTNSHRM.Context.QTNSHRMDbContext ctx, FakeCurrentUserProvider user)
    {
        var leaveService = new LeaveService(ctx, user);
        return new ApprovalService(ctx, user, leaveService);
    }

    private static AttendanceService CreateAttendanceService(QTNSHRM.Context.QTNSHRMDbContext ctx, FakeCurrentUserProvider user)
        => new(ctx, user);

    private static AttendancePeriodService CreateAttendancePeriodService(QTNSHRM.Context.QTNSHRMDbContext ctx, FakeCurrentUserProvider user)
        => new(ctx, user);

    private static ProbationReviewService CreateProbationService(QTNSHRM.Context.QTNSHRMDbContext ctx, FakeCurrentUserProvider user)
        => new(ctx, user);

    private static PayrollService CreatePayrollService(QTNSHRM.Context.QTNSHRMDbContext ctx, FakeCurrentUserProvider user)
        => new(ctx, user, Options.Create(new PayrollSettings()));

    [Fact]
    public async Task CreateEmployee_Under18YearsOld_ThrowsBusinessValidationException()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var svc = CreateEmployeeService(ctx, new FakeCurrentUserProvider { UserId = 1, Role = "HR" });

        var ex = await Assert.ThrowsAsync<BusinessValidationException>(() => svc.CreateAsync(new CreateEmployeeRequest(
            EmployeeCode: "NV901",
            FullName: "Underage User",
            Email: "underage@qtnshrm.vn",
            PhoneNumber: "0912345678",
            DateOfBirth: DateOnly.FromDateTime(DateTime.Today.AddYears(-17)),
            Gender: "Male",
            IdentityCardNumber: null,
            IdentityNumber: "012345678901",
            IdentityIssueDate: null,
            IdentityIssuePlace: null,
            EmergencyContactJson: null,
            DependentsJson: null,
            OnboardingChecklistJson: null,
            TaxCode: null,
            SocialInsuranceNo: null,
            DependentCount: 0,
            Address: null,
            DepartmentId: 1,
            PositionId: 1,
            ManagerId: null,
            DefaultShiftId: 1,
            HireDate: DateOnly.FromDateTime(DateTime.Today),
            OfficialDate: null,
            Status: "Probation",
            BaseSalary: 10_000_000m,
            BankAccountNo: null,
            BankName: null,
            InsuranceSalary: 8_000_000m
        )));

        Assert.Equal("VALIDATION_ERROR", ex.Code);
        Assert.True(ex.FieldErrors.ContainsKey("dateOfBirth"));
    }

    [Fact]
    public async Task CreateEmployee_InsuranceSalaryExceedsBaseSalary_ThrowsBusinessValidationException()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var svc = CreateEmployeeService(ctx, new FakeCurrentUserProvider { UserId = 1, Role = "HR" });

        var ex = await Assert.ThrowsAsync<BusinessValidationException>(() => svc.CreateAsync(new CreateEmployeeRequest(
            EmployeeCode: "NV902",
            FullName: "Salary Mismatch",
            Email: "mismatch@qtnshrm.vn",
            PhoneNumber: "0912345679",
            DateOfBirth: new DateOnly(1995, 5, 1),
            Gender: "Female",
            IdentityCardNumber: null,
            IdentityNumber: "012345678902",
            IdentityIssueDate: null,
            IdentityIssuePlace: null,
            EmergencyContactJson: null,
            DependentsJson: null,
            OnboardingChecklistJson: null,
            TaxCode: null,
            SocialInsuranceNo: null,
            DependentCount: 0,
            Address: null,
            DepartmentId: 1,
            PositionId: 1,
            ManagerId: null,
            DefaultShiftId: 1,
            HireDate: new DateOnly(2026, 1, 1),
            OfficialDate: null,
            Status: "Probation",
            BaseSalary: 10_000_000m,
            BankAccountNo: null,
            BankName: null,
            InsuranceSalary: 15_000_000m
        )));

        Assert.True(ex.FieldErrors.ContainsKey("insuranceSalary"));
    }

    [Fact]
    public async Task UpdateDepartment_ParentCycle_ThrowsBusinessValidationException()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var child = new Department { Id = 2, DepartmentCode = "SUB", DepartmentName = "Sub Tech", ParentId = 1, Level = 2, IsActive = true };
        ctx.Departments.Add(child);
        await ctx.SaveChangesAsync();

        var svc = CreateDepartmentService(ctx);
        var ex = await Assert.ThrowsAsync<BusinessValidationException>(() =>
            svc.UpdateAsync(1, new UpdateDepartmentRequest("Khối Công nghệ", 2, null, 1, true)));

        Assert.True(ex.FieldErrors.ContainsKey("parentId"));
    }

    [Fact]
    public async Task CreateContract_OverlappingActiveContract_ThrowsBusinessValidationException()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var svc = CreateContractService(ctx);

        await svc.CreateAsync(new CreateContractRequest(
            "HD-001", 3, "Official", new DateOnly(2026, 1, 1), new DateOnly(2026, 12, 31),
            30_000_000m, 0m, new DateOnly(2026, 1, 1), "Active", null));

        var ex = await Assert.ThrowsAsync<BusinessValidationException>(() => svc.CreateAsync(new CreateContractRequest(
            "HD-002", 3, "Official", new DateOnly(2026, 6, 1), new DateOnly(2027, 5, 31),
            32_000_000m, 0m, new DateOnly(2026, 6, 1), "Active", null)));

        Assert.True(ex.FieldErrors.ContainsKey("startDate"));
    }

    [Fact]
    public async Task CreateLeave_MorningSessionAcrossMultipleDays_ThrowsBusinessValidationException()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var devSvc = CreateApprovalService(ctx, new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" });

        var ex = await Assert.ThrowsAsync<BusinessValidationException>(() => devSvc.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Leave",
            Title: "Nghỉ sáng nhiều ngày",
            Reason: "Việc riêng",
            LeaveTypeId: 1,
            StartDate: new DateOnly(2026, 6, 10),
            EndDate: new DateOnly(2026, 6, 11),
            Session: "Morning"
        )));

        Assert.True(ex.FieldErrors.ContainsKey("endDate"));
    }

    [Fact]
    public async Task CreateLeave_OverlappingPendingLeave_ThrowsBusinessValidationException()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var devSvc = CreateApprovalService(ctx, new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" });

        await devSvc.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Leave",
            Title: "Nghỉ phép lần 1",
            Reason: "Du lịch",
            LeaveTypeId: 1,
            StartDate: new DateOnly(2026, 6, 15),
            EndDate: new DateOnly(2026, 6, 16),
            Session: "FullDay"
        ));

        var ex = await Assert.ThrowsAsync<BusinessValidationException>(() => devSvc.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Leave",
            Title: "Nghỉ phép trùng",
            Reason: "Trùng lịch",
            LeaveTypeId: 1,
            StartDate: new DateOnly(2026, 6, 16),
            EndDate: new DateOnly(2026, 6, 17),
            Session: "FullDay"
        )));

        Assert.True(ex.FieldErrors.ContainsKey("startDate"));
    }

    [Fact]
    public async Task CreateLeave_BypassingBalanceWithPendingRequests_ThrowsBusinessValidationException()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var devSvc = CreateApprovalService(ctx, new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" });

        // Employee 3 has 6 accrued days by June 2026. Create a 4-day Pending leave first (2026-06-01 to 2026-06-04 = 4 weekdays)
        await devSvc.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Leave",
            Title: "Nghỉ 4 ngày",
            Reason: "Nghỉ phép",
            LeaveTypeId: 1,
            StartDate: new DateOnly(2026, 6, 1),
            EndDate: new DateOnly(2026, 6, 4),
            Session: "FullDay"
        ));

        // Now requesting 4 more days (2026-06-08 to 2026-06-11) exceeds Remaining (6) - Pending (4) = 2
        var ex = await Assert.ThrowsAsync<BusinessValidationException>(() => devSvc.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Leave",
            Title: "Lách quỹ phép",
            Reason: "Nghỉ thêm",
            LeaveTypeId: 1,
            StartDate: new DateOnly(2026, 6, 8),
            EndDate: new DateOnly(2026, 6, 11),
            Session: "FullDay"
        )));

        Assert.True(ex.FieldErrors.ContainsKey("totalDays"));
    }

    [Fact]
    public async Task ApproveOwnRequest_ThrowsForbiddenException()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var devSvc = CreateApprovalService(ctx, new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" });

        var created = await devSvc.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Leave",
            Title: "Tự duyệt test",
            Reason: "Việc riêng",
            LeaveTypeId: 1,
            StartDate: new DateOnly(2026, 7, 1),
            EndDate: new DateOnly(2026, 7, 1)
        ));

        await Assert.ThrowsAsync<ForbiddenException>(() => devSvc.ApproveAsync(created.Id, "Tự duyệt"));
    }

    [Fact]
    public async Task RejectRequest_ReasonShorterThan5Chars_ThrowsBusinessValidationException()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var devSvc = CreateApprovalService(ctx, new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" });
        var mgrSvc = CreateApprovalService(ctx, new FakeCurrentUserProvider { UserId = 2, EmployeeId = 2, Role = "Manager" });

        var created = await devSvc.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Leave",
            Title: "Test reject",
            Reason: "Việc riêng",
            LeaveTypeId: 1,
            StartDate: new DateOnly(2026, 7, 2),
            EndDate: new DateOnly(2026, 7, 2)
        ));

        var ex = await Assert.ThrowsAsync<BusinessValidationException>(() => mgrSvc.RejectAsync(created.Id, "No"));
        Assert.True(ex.FieldErrors.ContainsKey("comment"));
    }

    [Fact]
    public async Task CreateReimbursement_WithoutAttachment_ThrowsBusinessValidationException()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var devSvc = CreateApprovalService(ctx, new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" });

        var ex = await Assert.ThrowsAsync<BusinessValidationException>(() => devSvc.CreateAsync(new CreateApprovalRequestDto(
            RequestType: "Reimbursement",
            Title: "Hoàn ứng thiếu chứng từ",
            Reason: "Tiếp khách",
            Items: new[] { new ExpenseLineItemDto("Ăn trưa", 1, 500_000m, 500_000m) },
            Attachments: null
        )));

        Assert.True(ex.FieldErrors.ContainsKey("attachments"));
    }

    [Fact]
    public async Task Attendance_DoubleCheckInSameDay_ThrowsBusinessValidationException()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var today = DateOnly.FromDateTime(VietnamTimeHelper.Now());
        // Unlock today's month so CheckIn reaches the double check-in guard
        var ap = await ctx.AttendancePeriods.FirstOrDefaultAsync(p => p.Year == today.Year && p.Month == today.Month);
        if (ap != null)
        {
            ap.Status = "Open";
            await ctx.SaveChangesAsync();
        }
        ctx.AttendanceLogs.Add(new AttendanceLog
        {
            EmployeeId = 3, WorkShiftId = 1, WorkDate = today,
            CheckInTime = VietnamTimeHelper.Now().AddHours(-1), Status = "Present"
        });
        await ctx.SaveChangesAsync();

        var svc = CreateAttendanceService(ctx, new FakeCurrentUserProvider { UserId = 3, EmployeeId = 3, Role = "Employee" });
        var ex = await Assert.ThrowsAsync<BusinessValidationException>(() => svc.CheckInAsync(new CheckInRequest(IsWfh: true)));
        Assert.True(ex.FieldErrors.ContainsKey("workDate"));
    }

    [Fact]
    public async Task CreateProbationReview_ForOfficialEmployee_ThrowsBusinessValidationException()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var svc = CreateProbationService(ctx, new FakeCurrentUserProvider { UserId = 1, EmployeeId = 1, Role = "HR", Permissions = new[] { Permissions.EmployeesManage } });

        var ex = await Assert.ThrowsAsync<BusinessValidationException>(() =>
            svc.CreateManualAsync(new CreateProbationReviewRequest(EmployeeId: 3)));

        Assert.True(ex.FieldErrors.ContainsKey("employeeId"));
    }

    [Fact]
    public async Task CreatePayrollPeriod_FutureMonth_ThrowsBusinessValidationException()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var svc = CreatePayrollService(ctx, new FakeCurrentUserProvider { UserId = 4, EmployeeId = 4, Role = "CB" });
        var future = VietnamTimeHelper.Now().AddMonths(2);

        var ex = await Assert.ThrowsAsync<BusinessValidationException>(() =>
            svc.CreatePeriodAsync(new CreatePayrollPeriodRequest(future.Year, future.Month, 22m)));

        Assert.True(ex.FieldErrors.ContainsKey("month"));
    }

    [Fact]
    public async Task UpdatePayslipAdjustment_NegativeNetSalary_ThrowsBusinessValidationException()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var svc = CreatePayrollService(ctx, new FakeCurrentUserProvider { UserId = 4, EmployeeId = 4, Role = "CB" });
        var period = await svc.CreatePeriodAsync(new CreatePayrollPeriodRequest(2026, 4, 22m));
        var payslips = await svc.CalculatePeriodAsync(period.Id);
        var slip = payslips.First();

        var ex = await Assert.ThrowsAsync<BusinessValidationException>(() =>
            svc.UpdatePayslipAdjustmentAsync(slip.Id, new UpdatePayslipAdjustmentRequest(0m, 0m, 999_999_999m, "Phạt test")));

        Assert.True(ex.FieldErrors.ContainsKey("otherDeductions"));
    }
}
