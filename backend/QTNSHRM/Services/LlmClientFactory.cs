using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Google.GenAI;
using Microsoft.AspNetCore.DataProtection;
using QTNSHRM.Common;
using QTNSHRM.Models;
using QTNSHRM.Provider;

namespace QTNSHRM.Services;

public record DecryptedAiProvider(
    Guid Id,
    string Name,
    string ProviderType,
    string? BaseUrl,
    string ApiKey,
    string ChatModel,
    string AgentModel,
    string FallbackModel,
    string ThinkingLevel,
    int Priority,
    bool IsSyntheticEnvFallback = false
);

public interface ILlmClientFactory
{
    Task<AiSettingsData> GetSettingsAsync(CancellationToken cancellationToken = default);
    Task<IReadOnlyList<DecryptedAiProvider>> GetActiveProvidersAsync(CancellationToken cancellationToken = default);
    Client CreateGeminiClient(string apiKey);
    Task<AiGeneralSettingsDto> GetAdminOverviewAsync(CancellationToken cancellationToken = default);
    Task<AiProviderDto> AddProviderAsync(UpsertAiProviderRequest request, CancellationToken cancellationToken = default);
    Task<AiProviderDto> UpdateProviderAsync(Guid id, UpsertAiProviderRequest request, CancellationToken cancellationToken = default);
    Task DeleteProviderAsync(Guid id, CancellationToken cancellationToken = default);
    Task<AiGeneralSettingsDto> UpdateGeneralSettingsAsync(UpdateAiGeneralSettingsRequest request, CancellationToken cancellationToken = default);
    Task<TestAiProviderResultDto> TestProviderAsync(Guid id, CancellationToken cancellationToken = default);
    Task MarkProviderStatusAsync(Guid id, string status, CancellationToken cancellationToken = default);
}

public class LlmClientFactory : ILlmClientFactory
{
    private const string MaskPrefix = "••••••••";
    private static readonly JsonSerializerOptions WebJson = new(JsonSerializerDefaults.Web);

    private readonly ISystemSettingService _settingService;
    private readonly ICurrentUserProvider _currentUser;
    private readonly IDataProtector _protector;
    private readonly IHttpClientFactory _httpClientFactory;

    public LlmClientFactory(
        ISystemSettingService settingService,
        ICurrentUserProvider currentUser,
        IDataProtectionProvider dataProtectionProvider,
        IHttpClientFactory httpClientFactory)
    {
        _settingService = settingService;
        _currentUser = currentUser;
        _protector = dataProtectionProvider.CreateProtector("QTNSHRM.AiSettings.ApiKey");
        _httpClientFactory = httpClientFactory;
    }

    public Task<AiSettingsData> GetSettingsAsync(CancellationToken cancellationToken = default)
        => _settingService.GetAsync<AiSettingsData>(SettingKeys.AiSettings, cancellationToken);

    public async Task<IReadOnlyList<DecryptedAiProvider>> GetActiveProvidersAsync(CancellationToken cancellationToken = default)
    {
        var settings = await GetSettingsAsync(cancellationToken);
        var active = settings.Providers
            .Where(p => p.IsActive && !string.IsNullOrWhiteSpace(p.EncryptedApiKey))
            .OrderBy(p => p.Priority)
            .Select(p => new DecryptedAiProvider(
                p.Id,
                p.Name,
                p.ProviderType,
                p.BaseUrl,
                UnprotectKey(p.EncryptedApiKey),
                string.IsNullOrWhiteSpace(p.ChatModel) ? "gemini-3.5-flash-lite" : p.ChatModel,
                string.IsNullOrWhiteSpace(p.AgentModel) ? "gemini-3.5-flash-lite" : p.AgentModel,
                string.IsNullOrWhiteSpace(p.FallbackModel) ? "gemini-3.5-flash-lite" : p.FallbackModel,
                string.IsNullOrWhiteSpace(p.ThinkingLevel) ? "low" : p.ThinkingLevel,
                p.Priority))
            .Where(p => !string.IsNullOrWhiteSpace(p.ApiKey))
            .ToList();

        if (active.Count == 0)
        {
            var envKey = Environment.GetEnvironmentVariable("GEMINI_API_KEY");
            if (!string.IsNullOrWhiteSpace(envKey))
            {
                active.Add(new DecryptedAiProvider(
                    Guid.Empty,
                    "Environment GEMINI_API_KEY",
                    "Gemini",
                    null,
                    envKey.Trim(),
                    "gemini-3.5-flash-lite",
                    "gemini-3.5-flash-lite",
                    "gemini-3.5-flash-lite",
                    "low",
                    1,
                    IsSyntheticEnvFallback: true));
            }
        }

        return active;
    }

    public Client CreateGeminiClient(string apiKey) => new(apiKey: apiKey);

    public async Task<AiGeneralSettingsDto> GetAdminOverviewAsync(CancellationToken cancellationToken = default)
    {
        var settings = await GetSettingsAsync(cancellationToken);
        return ToOverviewDto(settings);
    }

    public async Task<AiProviderDto> AddProviderAsync(UpsertAiProviderRequest request, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.Name))
            throw new AppException("Tên nhà cung cấp không được để trống.");
        if (string.IsNullOrWhiteSpace(request.ApiKey) || request.ApiKey.StartsWith(MaskPrefix, StringComparison.Ordinal))
            throw new AppException("Vui lòng nhập khóa API hợp lệ.");
        if (request.ProviderType == "OpenAICompatible" && string.IsNullOrWhiteSpace(request.BaseUrl))
            throw new AppException("Nhà cung cấp tương thích OpenAI bắt buộc phải có địa chỉ dịch vụ.");

        var settings = await GetSettingsAsync(cancellationToken);
        var provider = new AiProviderConfig
        {
            Id = Guid.NewGuid(),
            Name = request.Name.Trim(),
            ProviderType = request.ProviderType == "OpenAICompatible" ? "OpenAICompatible" : "Gemini",
            BaseUrl = request.BaseUrl?.Trim().TrimEnd('/'),
            EncryptedApiKey = _protector.Protect(request.ApiKey.Trim()),
            ChatModel = string.IsNullOrWhiteSpace(request.ChatModel) ? "gemini-3.5-flash-lite" : request.ChatModel.Trim(),
            AgentModel = string.IsNullOrWhiteSpace(request.AgentModel) ? "gemini-4-hydrogen" : request.AgentModel.Trim(),
            FallbackModel = string.IsNullOrWhiteSpace(request.FallbackModel) ? "gemini-3.8-flash" : request.FallbackModel.Trim(),
            ThinkingLevel = string.IsNullOrWhiteSpace(request.ThinkingLevel) ? "low" : request.ThinkingLevel.Trim(),
            Priority = request.Priority,
            IsActive = request.IsActive,
            LastStatus = "Untested"
        };

        settings.Providers.Add(provider);
        await SaveSettingsAsync(settings, cancellationToken);
        return MapProviderDto(provider);
    }

    public async Task<AiProviderDto> UpdateProviderAsync(Guid id, UpsertAiProviderRequest request, CancellationToken cancellationToken = default)
    {
        var settings = await GetSettingsAsync(cancellationToken);
        var existing = settings.Providers.FirstOrDefault(p => p.Id == id)
            ?? throw new NotFoundException("Không tìm thấy cấu hình khóa API AI.");

        if (request.ProviderType == "OpenAICompatible" && string.IsNullOrWhiteSpace(request.BaseUrl))
            throw new AppException("Nhà cung cấp tương thích OpenAI bắt buộc phải có địa chỉ dịch vụ.");

        existing.Name = string.IsNullOrWhiteSpace(request.Name) ? existing.Name : request.Name.Trim();
        existing.ProviderType = request.ProviderType == "OpenAICompatible" ? "OpenAICompatible" : "Gemini";
        existing.BaseUrl = request.BaseUrl?.Trim().TrimEnd('/');
        existing.ChatModel = string.IsNullOrWhiteSpace(request.ChatModel) ? existing.ChatModel : request.ChatModel.Trim();
        existing.AgentModel = string.IsNullOrWhiteSpace(request.AgentModel) ? existing.AgentModel : request.AgentModel.Trim();
        existing.FallbackModel = string.IsNullOrWhiteSpace(request.FallbackModel) ? existing.FallbackModel : request.FallbackModel.Trim();
        existing.ThinkingLevel = string.IsNullOrWhiteSpace(request.ThinkingLevel) ? existing.ThinkingLevel : request.ThinkingLevel.Trim();
        existing.Priority = request.Priority;
        existing.IsActive = request.IsActive;

        // Keep old key if empty or masked
        if (!string.IsNullOrWhiteSpace(request.ApiKey)
            && !request.ApiKey.StartsWith(MaskPrefix, StringComparison.Ordinal)
            && !request.ApiKey.StartsWith("????????", StringComparison.Ordinal))
        {
            existing.EncryptedApiKey = _protector.Protect(request.ApiKey.Trim());
            existing.LastStatus = "Untested";
        }

        await SaveSettingsAsync(settings, cancellationToken);
        return MapProviderDto(existing);
    }

    public async Task DeleteProviderAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var settings = await GetSettingsAsync(cancellationToken);
        var removed = settings.Providers.RemoveAll(p => p.Id == id);
        if (removed == 0)
            throw new NotFoundException("Không tìm thấy cấu hình khóa API AI.");

        await SaveSettingsAsync(settings, cancellationToken);
    }

    public async Task<AiGeneralSettingsDto> UpdateGeneralSettingsAsync(UpdateAiGeneralSettingsRequest request, CancellationToken cancellationToken = default)
    {
        var settings = await GetSettingsAsync(cancellationToken);
        settings.ExecutionMode = request.ExecutionMode == "ReadOnly" ? "ReadOnly" : "AskBeforeWrite";
        settings.EnableAutoFailover = request.EnableAutoFailover;
        settings.EnabledSkills = request.EnabledSkills ?? new List<string>();
        settings.DailyLimitPerUser = request.DailyLimitPerUser > 0 ? request.DailyLimitPerUser : 50;
        if (request.BotName is not null) settings.BotName = AiBot.Validate(request.BotName);

        await SaveSettingsAsync(settings, cancellationToken);
        return ToOverviewDto(settings);
    }

    public async Task<TestAiProviderResultDto> TestProviderAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var settings = await GetSettingsAsync(cancellationToken);
        var provider = settings.Providers.FirstOrDefault(p => p.Id == id)
            ?? throw new NotFoundException("Không tìm thấy cấu hình khóa API AI.");

        var plainKey = UnprotectKey(provider.EncryptedApiKey);
        if (string.IsNullOrWhiteSpace(plainKey))
        {
            provider.LastStatus = "Invalid";
            provider.LastTestedAt = DateTime.UtcNow;
            await SaveSettingsAsync(settings, cancellationToken);
            return new TestAiProviderResultDto(id, "Invalid", 0, "Khóa API trống hoặc không thể giải mã.", provider.LastTestedAt.Value);
        }

        var sw = Stopwatch.StartNew();
        string status = "Healthy";
        string message = $"Kết nối thành công tới {provider.ChatModel}.";

        try
        {
            if (provider.ProviderType == "Gemini")
            {
                var client = CreateGeminiClient(plainKey);
                var resp = await client.Models.GenerateContentAsync(
                    provider.ChatModel,
                    "Trả lời đúng 1 từ: OK",
                    cancellationToken: cancellationToken);
                var text = resp?.Candidates?.FirstOrDefault()?.Content?.Parts?.FirstOrDefault()?.Text;
                if (string.IsNullOrWhiteSpace(text))
                    message = "Kết nối thành công (phản hồi rỗng).";
            }
            else
            {
                var http = _httpClientFactory.CreateClient();
                var url = $"{provider.BaseUrl?.TrimEnd('/')}/chat/completions";
                using var req = new HttpRequestMessage(HttpMethod.Post, url);
                req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", plainKey);
                req.Content = new StringContent(JsonSerializer.Serialize(new
                {
                    model = provider.ChatModel,
                    messages = new[] { new { role = "user", content = "Reply with OK" } },
                    max_tokens = 10
                }), Encoding.UTF8, "application/json");

                using var res = await http.SendAsync(req, cancellationToken);
                if (res.StatusCode == HttpStatusCode.TooManyRequests)
                {
                    status = "RateLimited";
                    message = "Khóa API đang bị giới hạn tốc độ (mã 429).";
                }
                else if (res.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
                {
                    status = "Invalid";
                    message = $"Khóa API không hợp lệ hoặc thiếu quyền ({(int)res.StatusCode}).";
                }
                else if (!res.IsSuccessStatusCode)
                {
                    status = "Invalid";
                    var errBody = await res.Content.ReadAsStringAsync(cancellationToken);
                    message = $"Lỗi HTTP {(int)res.StatusCode}: {errBody}";
                }
            }
        }
        catch (Exception ex)
        {
            var errMsg = ex.Message;
            if (errMsg.Contains("429", StringComparison.OrdinalIgnoreCase) || errMsg.Contains("RESOURCE_EXHAUSTED", StringComparison.OrdinalIgnoreCase))
            {
                status = "RateLimited";
                message = $"Rate limit (429): {errMsg}";
            }
            else
            {
                status = "Invalid";
                message = $"Lỗi kết nối: {errMsg}";
            }
        }

        sw.Stop();
        provider.LastStatus = status;
        provider.LastTestedAt = DateTime.UtcNow;
        await SaveSettingsAsync(settings, cancellationToken);

        return new TestAiProviderResultDto(id, status, sw.ElapsedMilliseconds, message, provider.LastTestedAt.Value);
    }

    public async Task MarkProviderStatusAsync(Guid id, string status, CancellationToken cancellationToken = default)
    {
        if (id == Guid.Empty) return;
        var settings = await GetSettingsAsync(cancellationToken);
        var provider = settings.Providers.FirstOrDefault(p => p.Id == id);
        if (provider is null) return;
        provider.LastStatus = status;
        provider.LastTestedAt = DateTime.UtcNow;
        await SaveSettingsAsync(settings, cancellationToken);
    }

    private async Task SaveSettingsAsync(AiSettingsData settings, CancellationToken cancellationToken)
    {
        var el = JsonSerializer.SerializeToElement(settings, WebJson);
        await _settingService.UpdateAsync(SettingKeys.AiSettings, el, _currentUser.UserId, cancellationToken);
    }

    private string UnprotectKey(string encrypted)
    {
        if (string.IsNullOrWhiteSpace(encrypted)) return string.Empty;
        try { return _protector.Unprotect(encrypted); }
        catch { return encrypted; }
    }

    private string MaskKey(string encrypted)
    {
        var plain = UnprotectKey(encrypted);
        if (string.IsNullOrWhiteSpace(plain)) return "";
        if (plain.Length <= 4) return MaskPrefix;
        return $"{MaskPrefix}{plain[^4..]}";
    }

    private AiProviderDto MapProviderDto(AiProviderConfig p) => new(
        p.Id,
        p.Name,
        p.ProviderType,
        p.BaseUrl,
        MaskKey(p.EncryptedApiKey),
        p.ChatModel,
        p.AgentModel,
        p.FallbackModel,
        p.ThinkingLevel,
        p.Priority,
        p.IsActive,
        p.LastTestedAt,
        p.LastStatus
    );

    private AiGeneralSettingsDto ToOverviewDto(AiSettingsData settings) => new(
        settings.ExecutionMode,
        settings.EnableAutoFailover,
        settings.EnabledSkills,
        settings.DailyLimitPerUser,
        settings.Providers.OrderBy(p => p.Priority).Select(MapProviderDto).ToList(),
        AiBot.NameOrDefault(settings.BotName)
    );
}

