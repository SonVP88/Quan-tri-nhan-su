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
}
