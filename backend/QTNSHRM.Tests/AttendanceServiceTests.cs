using System.Text.Json;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Tests;

public class AttendanceServiceTests
{
    private sealed class FakeSettingService : ISystemSettingService
    {
        public AttendanceRulesSettings AttendanceRules { get; set; } = new();

        public Task<T> GetAsync<T>(string key, CancellationToken cancellationToken = default) where T : class, new()
        {
            if (key == SettingKeys.AttendanceRules && typeof(T) == typeof(AttendanceRulesSettings))
                return Task.FromResult((T)(object)AttendanceRules);

            return Task.FromResult(new T());
        }

        public Task<CompanySmtpSettings> GetSmtpDecryptedAsync(CancellationToken cancellationToken = default)
            => Task.FromResult(new CompanySmtpSettings());

        public Task<IReadOnlyList<SystemSettingItemDto>> GetAllMaskedAsync(CancellationToken cancellationToken = default)
            => Task.FromResult<IReadOnlyList<SystemSettingItemDto>>(Array.Empty<SystemSettingItemDto>());

        public Task<PublicSystemSettingsDto> GetPublicAsync(CancellationToken cancellationToken = default)
            => throw new NotSupportedException();

        public Task<SystemSettingItemDto> UpdateAsync(string key, JsonElement value, int? userId, CancellationToken cancellationToken = default)
            => throw new NotSupportedException();
    }

    private static AttendanceService CreateService(
        QTNSHRMDbContext ctx,
        FakeCurrentUserProvider user,
        AttendanceRulesSettings? rules = null)
    {
        var settingService = new FakeSettingService
        {
            AttendanceRules = rules ?? new AttendanceRulesSettings()
        };
        return new AttendanceService(ctx, user, null, settingService);
    }

    private static void AddOffice(QTNSHRMDbContext ctx, bool officeRequireFace)
    {
        ctx.OfficeLocations.Add(new OfficeLocation
        {
            Name = "HQ",
            WifiLabel = "Office_WiFi",
            AllowedIpsJson = "[\"127.0.0.1\"]",
            RequireFaceMatch = officeRequireFace,
            FaceMatchThreshold = officeRequireFace ? 80m : 60m,
            IsActive = true
        });
        ctx.SaveChanges();
    }

    [Fact]
    public async Task CheckIn_WhenGlobalFaceRequiredAndNoFaceRegistered_Throws()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        // Cấu hình khuôn mặt riêng của văn phòng không còn được dùng; rule toàn hệ thống quyết định.
        AddOffice(ctx, officeRequireFace: false);
        var user = new FakeCurrentUserProvider
        {
            UserId = 3,
            EmployeeId = 3,
            Role = "Employee",
            IpAddress = "127.0.0.1"
        };
        var service = CreateService(ctx, user, new AttendanceRulesSettings { RequireFaceMatch = true });

        var ex = await Assert.ThrowsAsync<AppException>(() => service.CheckInAsync(new CheckInRequest()));

        Assert.Contains("chưa đăng ký khuôn mặt", ex.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task CheckIn_WhenGlobalFaceDisabled_IgnoresOfficeFaceSetting()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        AddOffice(ctx, officeRequireFace: true);
        var user = new FakeCurrentUserProvider
        {
            UserId = 3,
            EmployeeId = 3,
            Role = "Employee",
            IpAddress = "127.0.0.1"
        };
        var service = CreateService(ctx, user, new AttendanceRulesSettings { RequireFaceMatch = false });

        var log = await service.CheckInAsync(new CheckInRequest());
        Assert.NotNull(log);
        Assert.Null(log.FaceMatchScore);

        var network = await service.GetNetworkStatusAsync();
        Assert.False(network.RequireFaceMatch);
    }

    [Fact]
    public async Task GetMyTimesheet_UsesScheduleAndHolidays_AndMarksMissingAndPendingExplanation()
    {
        using var ctx = TestDbFactory.CreateInMemoryContext();
        var now = VietnamTimeHelper.Now();
        var target = new DateOnly(now.Year, now.Month, 1).AddMonths(-1);
        var month = target.Month;
        var year = target.Year;

        var group = new AttendanceGroup { Id = 77, GroupCode = "OFFICE", GroupName = "Office", IsActive = true };
        for (var day = 1; day <= 5; day++)
            group.Schedule.Add(new AttendanceGroupScheduleDay { DayOfWeek = day, IsWorkingDay = true });
        group.Schedule.Add(new AttendanceGroupScheduleDay { DayOfWeek = 0, IsWorkingDay = false });
        group.Schedule.Add(new AttendanceGroupScheduleDay { DayOfWeek = 6, IsWorkingDay = false });
        group.Members.Add(new AttendanceGroupMember { EmployeeId = 3 });
        ctx.AttendanceGroups.Add(group);

        var holidayDate = Enumerable.Range(1, DateTime.DaysInMonth(year, month))
            .Select((day) => new DateOnly(year, month, day))
            .First((date) => date.DayOfWeek == DayOfWeek.Tuesday);
        var workDays = Enumerable.Range(1, DateTime.DaysInMonth(year, month))
            .Select((day) => new DateOnly(year, month, day))
            .Where((date) => date.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday) && date != holidayDate)
            .ToList();
        var presentDay = workDays[0];
        var leaveDay = workDays[1];
        var pendingDay = workDays[2];

        ctx.AttendanceLogs.AddRange(
            new AttendanceLog
            {
                EmployeeId = 3,
                WorkShiftId = 1,
                WorkDate = presentDay,
                CheckInTime = presentDay.ToDateTime(new TimeOnly(8, 30)),
                CheckOutTime = presentDay.ToDateTime(new TimeOnly(17, 30)),
                WorkHours = 8m,
                Status = "Present"
            },
            new AttendanceLog
            {
                EmployeeId = 3,
                WorkShiftId = 1,
                WorkDate = leaveDay,
                WorkHours = 0m,
                Status = "OnLeave"
            });
        ctx.ApprovalRequests.Add(new ApprovalRequest
        {
            RequestCode = "AF-TEST-1",
            RequesterId = 3,
            RequestType = "AttendanceFix",
            Category = "Attendance",
            Title = "Giải trình công",
            PayloadJson = JsonSerializer.Serialize(new { workDate = pendingDay.ToString("yyyy-MM-dd") }),
            Status = "Pending"
        });
        await ctx.SaveChangesAsync();

        var rules = new AttendanceRulesSettings
        {
            Holidays = [new HolidayRuleItem { Date = holidayDate.ToString("yyyy-MM-dd"), Name = "Ngày lễ kiểm thử" }]
        };
        var service = CreateService(ctx, new FakeCurrentUserProvider
        {
            UserId = 3,
            EmployeeId = 3,
            Role = "Employee"
        }, rules);

        var result = await service.GetMyTimesheetAsync(month, year);

        Assert.Equal(month, result.Month);
        Assert.Equal(year, result.Year);
        Assert.Equal(DateOnly.FromDateTime(now), result.Today);
        Assert.Equal(workDays.Count, result.StandardWorkDays);
        Assert.Equal(workDays.Count - 2, result.MissingDays);

        var holiday = result.Days.Single((day) => day.WorkDate == holidayDate);
        Assert.True(holiday.IsHoliday);
        Assert.False(holiday.IsWorkingDay);
        Assert.Equal("Ngày lễ kiểm thử", holiday.HolidayName);

        var pending = result.Days.Single((day) => day.WorkDate == pendingDay);
        Assert.True(pending.IsWorkingDay);
        Assert.True(pending.HasPendingExplanation);

        var present = result.Days.Single((day) => day.WorkDate == presentDay);
        Assert.True(present.IsWorkingDay);
        Assert.False(present.HasPendingExplanation);
    }
}
