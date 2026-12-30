using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Models;

namespace QTNSHRM.Services;

public static class SettingKeys
{
    public const string CompanyProfile = "Company.Profile";
    public const string CompanySmtp = "Company.Smtp";
    public const string AttendanceRules = "Attendance.Rules";
    public const string ApprovalWorkflowRules = "Approval.WorkflowRules";
    public const string PayrollRules = "Payroll.Rules";
    public const string AutomationRules = "Automation.Rules";
    public const string AiSettings = "AI.Settings";
}

public interface ISystemSettingService
{
    Task<T> GetAsync<T>(string key, CancellationToken cancellationToken = default) where T : class, new();
    Task<CompanySmtpSettings> GetSmtpDecryptedAsync(CancellationToken cancellationToken = default);
    Task<IReadOnlyList<SystemSettingItemDto>> GetAllMaskedAsync(CancellationToken cancellationToken = default);
    Task<PublicSystemSettingsDto> GetPublicAsync(CancellationToken cancellationToken = default);
    Task<SystemSettingItemDto> UpdateAsync(string key, JsonElement value, int? userId, CancellationToken cancellationToken = default);
}

public class SystemSettingService : ISystemSettingService
{
    private const string PasswordMask = "********";
    private static readonly string[] ApprovalStepRoles = { "DirectManager", "DepartmentHead", "HR", "CB", "SuperAdmin", "Director" };
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private readonly QTNSHRMDbContext _dbContext;
    private readonly IMemoryCache _cache;
    private readonly IDataProtector _protector;

    public SystemSettingService(
        QTNSHRMDbContext dbContext,
        IMemoryCache cache,
        IDataProtectionProvider dataProtectionProvider)
    {
        _dbContext = dbContext;
        _cache = cache;
        _protector = dataProtectionProvider.CreateProtector("QTNSHRM.SystemSettings.SmtpPassword");
    }

    public async Task<T> GetAsync<T>(string key, CancellationToken cancellationToken = default) where T : class, new()
    {
        var cacheKey = GetCacheKey(key);
        if (_cache.TryGetValue(cacheKey, out T? cached) && cached is not null)
            return cached;

        var entity = await _dbContext.SystemSettings
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.SettingKey == key, cancellationToken);

        T result;
        if (entity is null || string.IsNullOrWhiteSpace(entity.ValueJson))
        {
            result = new T();
        }
        else
        {
            result = JsonSerializer.Deserialize<T>(entity.ValueJson, JsonOptions) ?? new T();
        }

        _cache.Set(cacheKey, result, TimeSpan.FromMinutes(30));
        return result;
    }

    public async Task<CompanySmtpSettings> GetSmtpDecryptedAsync(CancellationToken cancellationToken = default)
    {
        var raw = await GetAsync<CompanySmtpSettings>(SettingKeys.CompanySmtp, cancellationToken);
        var clone = new CompanySmtpSettings
        {
            Host = raw.Host,
            Port = raw.Port,
            EnableSsl = raw.EnableSsl,
            Username = raw.Username,
            Password = UnprotectPassword(raw.Password),
            FromEmail = raw.FromEmail,
            FromName = raw.FromName,
            EnableEmail = raw.EnableEmail,
            NotifyOnPayslip = raw.NotifyOnPayslip,
            NotifyOnContractExpiry = raw.NotifyOnContractExpiry,
            NotifyOnApproval = raw.NotifyOnApproval
        };
        return clone;
    }

    public async Task<IReadOnlyList<SystemSettingItemDto>> GetAllMaskedAsync(CancellationToken cancellationToken = default)
    {
        var list = await _dbContext.SystemSettings
            .AsNoTracking()
            .OrderBy(s => s.Id)
            .ToListAsync(cancellationToken);

        var result = new List<SystemSettingItemDto>(list.Count);
        foreach (var item in list)
        {
            var json = item.ValueJson;
            if (item.SettingKey == SettingKeys.CompanySmtp)
            {
                var smtp = JsonSerializer.Deserialize<CompanySmtpSettings>(json, JsonOptions) ?? new CompanySmtpSettings();
                if (!string.IsNullOrEmpty(smtp.Password))
                    smtp.Password = PasswordMask;
                json = JsonSerializer.Serialize(smtp, JsonOptions);
            }
            else if (item.SettingKey == SettingKeys.AiSettings)
            {
                var ai = JsonSerializer.Deserialize<AiSettingsData>(json, JsonOptions) ?? new AiSettingsData();
                foreach (var p in ai.Providers)
                {
                    if (!string.IsNullOrEmpty(p.EncryptedApiKey))
                        p.EncryptedApiKey = "[REDACTED]";
                }
                json = JsonSerializer.Serialize(ai, JsonOptions);
            }
            else if (item.SettingKey == SettingKeys.AutomationRules)
            {
                // Bản ghi cũ chưa có các mục mới: trả về kèm giá trị mặc định để màn hình hiển thị đúng.
                json = JsonSerializer.Serialize(JsonSerializer.Deserialize<AutomationRulesSettings>(json, JsonOptions) ?? new(), JsonOptions);
            }
            else if (item.SettingKey == SettingKeys.ApprovalWorkflowRules)
            {
                json = JsonSerializer.Serialize(ApprovalFlow.Expand(JsonSerializer.Deserialize<ApprovalWorkflowRulesSettings>(json, JsonOptions) ?? new()), JsonOptions);
            }
            using var doc = JsonDocument.Parse(json);
            result.Add(new SystemSettingItemDto(
                item.SettingKey,
                item.Category,
                doc.RootElement.Clone(),
                item.Description,
                item.UpdatedAt));
        }

        return result;
    }

    public async Task<PublicSystemSettingsDto> GetPublicAsync(CancellationToken cancellationToken = default)
    {
        var company = await GetAsync<CompanyProfileSettings>(SettingKeys.CompanyProfile, cancellationToken);
        var attendance = await GetAsync<AttendanceRulesSettings>(SettingKeys.AttendanceRules, cancellationToken);
        var approval = await GetAsync<ApprovalWorkflowRulesSettings>(SettingKeys.ApprovalWorkflowRules, cancellationToken);
        var ai = await GetAsync<AiSettingsData>(SettingKeys.AiSettings, cancellationToken);

        return new PublicSystemSettingsDto(
            company,
            attendance.RequireFaceMatch,
            attendance.RequireLivenessCheck,
            attendance.FaceMatchThreshold,
            // Người duyệt và phạm vi gửi là cấu hình nội bộ, không đưa ra cho mọi tài khoản
            approval.Templates.Select(t => new ApprovalTemplateRuleItem { RequestType = t.RequestType, IsEnabled = t.IsEnabled, FormFields = t.FormFields }).ToList(),
            ai.EnabledSkills,
            AiBot.NameOrDefault(ai.BotName));
    }

    public async Task<SystemSettingItemDto> UpdateAsync(
        string key,
        JsonElement value,
        int? userId,
        CancellationToken cancellationToken = default)
    {
        var entity = await _dbContext.SystemSettings
            .FirstOrDefaultAsync(s => s.SettingKey == key, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy cấu hình '{key}'.");

        var oldJson = entity.ValueJson;
        string normalizedNewJson = ValidateAndNormalize(key, value, oldJson);

        entity.ValueJson = normalizedNewJson;
        entity.UpdatedBy = userId;
        entity.UpdatedAt = DateTime.UtcNow;

        _dbContext.AuditLogs.Add(new AuditLog
        {
            UserId = userId,
            Action = "Update",
            EntityName = "SystemSettings",
            EntityId = key,
            OldValues = key == SettingKeys.CompanySmtp ? "{\"masked\":true}" : (key == SettingKeys.AiSettings ? RedactAiSettingsJson(oldJson) : oldJson),
            NewValues = key == SettingKeys.CompanySmtp ? "{\"masked\":true}" : (key == SettingKeys.AiSettings ? RedactAiSettingsJson(normalizedNewJson) : normalizedNewJson),
            CreatedAt = DateTime.UtcNow
        });

        await _dbContext.SaveChangesAsync(cancellationToken);
        _cache.Remove(GetCacheKey(key));

        var responseJson = normalizedNewJson;
        if (key == SettingKeys.CompanySmtp)
        {
            var smtp = JsonSerializer.Deserialize<CompanySmtpSettings>(responseJson, JsonOptions) ?? new CompanySmtpSettings();
            if (!string.IsNullOrEmpty(smtp.Password))
                smtp.Password = PasswordMask;
            responseJson = JsonSerializer.Serialize(smtp, JsonOptions);
        }

        using var doc = JsonDocument.Parse(responseJson);
        return new SystemSettingItemDto(
            entity.SettingKey,
            entity.Category,
            doc.RootElement.Clone(),
            entity.Description,
            entity.UpdatedAt);
    }

    private string ValidateAndNormalize(string key, JsonElement value, string existingJson)
    {
        switch (key)
        {
            case SettingKeys.CompanyProfile:
            {
                var model = value.Deserialize<CompanyProfileSettings>(JsonOptions)
                    ?? throw new AppException("Dữ liệu thông tin công ty không hợp lệ.");
                if (string.IsNullOrWhiteSpace(model.CompanyName))
                    throw new AppException("Tên công ty không được để trống.");
                return JsonSerializer.Serialize(model, JsonOptions);
            }
            case SettingKeys.CompanySmtp:
            {
                var incoming = value.Deserialize<CompanySmtpSettings>(JsonOptions)
                    ?? throw new AppException("Dữ liệu cấu hình email không hợp lệ.");
                var existing = JsonSerializer.Deserialize<CompanySmtpSettings>(existingJson, JsonOptions) ?? new CompanySmtpSettings();

                if (incoming.Port is <= 0 or > 65535)
                    throw new AppException("Cổng SMTP phải trong khoảng 1 - 65535.");

                if (incoming.Password == PasswordMask)
                    incoming.Password = existing.Password;
                else if (!string.IsNullOrEmpty(incoming.Password))
                    incoming.Password = _protector.Protect(incoming.Password);

                return JsonSerializer.Serialize(incoming, JsonOptions);
            }
            case SettingKeys.AttendanceRules:
            {
                var model = value.Deserialize<AttendanceRulesSettings>(JsonOptions)
                    ?? throw new AppException("Dữ liệu quy tắc chấm công không hợp lệ.");
                if (model.FaceMatchThreshold is < 40m or > 99m)
                    throw new AppException("Ngưỡng khớp khuôn mặt phải từ 40% đến 99%.");
                if (model.StandardHoursPerDay is <= 0m or > 24m)
                    throw new AppException("Số giờ làm chuẩn phải trong khoảng (0, 24].");
                if (model.LeaveCarryOverMode is not ("All" or "Limited" or "None"))
                    throw new AppException("Cách chuyển phép dư không hợp lệ.");
                if (model.LeaveCarryOverMode == "Limited" && (model.MaxLeaveCarryOverDays is <= 0m or > 60m))
                    throw new AppException("Số ngày phép chuyển tối đa phải lớn hơn 0 và không quá 60.");
                if (model.CarryOverExpiry is not ("Never" or "Date"))
                    throw new AppException("Hạn dùng phép chuyển không hợp lệ.");
                if (model.CarryOverExpiry == "Date" && !DateOnly.TryParseExact($"2024-{model.CarryOverExpireMonthDay}", "yyyy-MM-dd", out _))
                    throw new AppException("Hạn dùng phép chuyển phải là một ngày có thật trong năm.");
                return JsonSerializer.Serialize(model, JsonOptions);
            }
            case SettingKeys.ApprovalWorkflowRules:
            {
                var model = value.Deserialize<ApprovalWorkflowRulesSettings>(JsonOptions)
                    ?? throw new AppException("Dữ liệu quy trình phê duyệt không hợp lệ.");
                if (model.LeaveManagerMaxDays < 0 || model.OtManagerMaxHours < 0)
                    throw new AppException("Ngưỡng duyệt không được âm.");
                if (model.EscalateAfterDays is < 0 or > 30)
                    throw new AppException("Số ngày chuyển cấp phải từ 0 đến 30.");
                foreach (var steps in model.Templates.Select(t => t.Steps).Append(model.FinanceTiers.SelectMany(t => t.Roles)))
                    if (steps is not null && steps.Any(s => string.IsNullOrWhiteSpace(s)
                            || s.Split('|').Any(r => !ApprovalStepRoles.Contains(r.Trim(), StringComparer.OrdinalIgnoreCase))))
                        throw new AppException("Mỗi bước duyệt phải có ít nhất một người duyệt hợp lệ.");
                if (model.FinanceTiers.Any(t => t.Roles.Count == 0))
                    throw new AppException("Mỗi mốc tiền phải có ít nhất một bước duyệt.");
                if (model.FinanceTiers.GroupBy(t => t.MaxAmount).Any(g => g.Count() > 1))
                    throw new AppException("Các mốc tiền không được trùng nhau.");
                ApprovalFlow.Validate(model);
                return JsonSerializer.Serialize(model, JsonOptions);
            }
            case SettingKeys.PayrollRules:
            {
                var model = value.Deserialize<PayrollRulesSettings>(JsonOptions)
                    ?? throw new AppException("Dữ liệu cấu hình lương không hợp lệ.");
                if (model.SocialInsuranceRate < 0 || model.HealthInsuranceRate < 0 || model.UnemploymentInsuranceRate < 0)
                    throw new AppException("Tỷ lệ bảo hiểm không được âm.");
                if (model.ProbationDefaultRate is <= 0 or > 100)
                    throw new AppException("Tỷ lệ lương thử việc mặc định phải từ 1% đến 100%.");
                if (model.InsuranceMinWorkDays is < 0 or > 31)
                    throw new AppException("Số công tối thiểu để đóng bảo hiểm phải từ 0 đến 31.");
                if (model.NetVarianceWarningPercent is <= 0 or > 1000)
                    throw new AppException("Ngưỡng cảnh báo biến động thực lĩnh phải lớn hơn 0% và không quá 1000%.");
                if (model.TaxBrackets.Count == 0)
                    throw new AppException("Biểu thuế TNCN phải có ít nhất 1 bậc.");
                return JsonSerializer.Serialize(model, JsonOptions);
            }
            case SettingKeys.AutomationRules:
            {
                var model = value.Deserialize<AutomationRulesSettings>(JsonOptions)
                    ?? throw new AppException("Dữ liệu tự động hóa không hợp lệ.");
                if (model.DailyJobHour is < 0 or > 23)
                    throw new AppException("Giờ chạy tác vụ tự động phải từ 0 đến 23.");
                if (model.ProbationDays is < 1 or > 180 || model.ProbationDaysByPosition.Any(r => r.Days is < 1 or > 180))
                    throw new AppException("Thời hạn thử việc phải từ 1 đến 180 ngày.");
                if (model.ProbationDaysByPosition.GroupBy(r => r.PositionId).Any(g => g.Key <= 0 || g.Count() > 1))
                    throw new AppException("Mỗi chức danh chỉ được khai báo một thời hạn thử việc.");
                foreach (var item in model.LifecycleTemplates)
                {
                    item.Title = item.Title?.Trim() ?? "";
                    if (item.Title.Length is < 1 or > 180)
                        throw new AppException("Tên việc mẫu phải có từ 1 đến 180 ký tự.");
                    if (!LifecycleTemplateItem.WorkflowTypes.Contains(item.WorkflowType) || !LifecycleTemplateItem.AssigneeRoles.Contains(item.AssigneeRole))
                        throw new AppException($"Việc mẫu '{item.Title}' có quy trình hoặc người phụ trách không hợp lệ.");
                    if (item.DueDays is < -90 or > 180)
                        throw new AppException($"Hạn của việc mẫu '{item.Title}' phải từ -90 đến 180 ngày.");
                }
                return JsonSerializer.Serialize(model, JsonOptions);
            }
            case SettingKeys.AiSettings:
            {
                var model = value.Deserialize<AiSettingsData>(JsonOptions)
                    ?? throw new AppException("Dữ liệu cấu hình Trợ lý AI không hợp lệ.");
                if (model.DailyLimitPerUser <= 0)
                    model.DailyLimitPerUser = 50;
                model.BotName = AiBot.Validate(model.BotName);
                return JsonSerializer.Serialize(model, JsonOptions);
            }
            default:
                throw new AppException($"Mục cấu hình '{key}' không được hỗ trợ.");
        }
    }

    private string UnprotectPassword(string stored)
    {
        if (string.IsNullOrWhiteSpace(stored)) return string.Empty;
        try
        {
            return _protector.Unprotect(stored);
        }
        catch
        {
            return stored;
        }
    }

    private static string RedactAiSettingsJson(string json)
    {
        try
        {
            var data = JsonSerializer.Deserialize<AiSettingsData>(json, JsonOptions);
            if (data is null) return "{\"redacted\":true}";
            foreach (var p in data.Providers)
            {
                if (!string.IsNullOrEmpty(p.EncryptedApiKey))
                    p.EncryptedApiKey = "[REDACTED]";
            }
            return JsonSerializer.Serialize(data, JsonOptions);
        }
        catch
        {
            return "{\"redacted\":true}";
        }
    }

    private static string GetCacheKey(string key) => $"SystemSetting:{key}";
}

