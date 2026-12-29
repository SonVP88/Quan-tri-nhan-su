using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Google.GenAI.Types;
using QTNSHRM.Common;
using QTNSHRM.Models;

namespace QTNSHRM.Services;

public record LlmTurnOutcome(
    string Content,
    IReadOnlyList<AiThinkingStepDto> ThinkingSteps,
    AiActionCardDto? ActionCard,
    string ModelUsed
);

public interface ILlmRouterService
{
    Task<LlmTurnOutcome> ExecuteTurnAsync(
        string systemPrompt,
        IReadOnlyList<(string Role, string Content)> recentMessages,
        string? imageBase64,
        string? skillCode,
        string? mode,
        Func<AiThinkingStepDto, Task> onThinkingStep,
        Func<string, Task> onChunk,
        CancellationToken cancellationToken = default,
        bool isPublicGroup = false,
        Guid? preferredProviderId = null,
        string? preferredModel = null);
}

public class LlmRouterService : ILlmRouterService
{
    private static readonly JsonSerializerOptions WebJson = new(JsonSerializerDefaults.Web);

    private readonly ILlmClientFactory _clientFactory;
    private readonly IHrmAgentToolRegistry _toolRegistry;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IMessageLocalizer? _localizer;

    public LlmRouterService(
        ILlmClientFactory clientFactory,
        IHrmAgentToolRegistry toolRegistry,
        IHttpClientFactory httpClientFactory,
        IMessageLocalizer? localizer = null)
    {
        _clientFactory = clientFactory;
        _toolRegistry = toolRegistry;
        _httpClientFactory = httpClientFactory;
        _localizer = localizer;
    }

    public async Task<LlmTurnOutcome> ExecuteTurnAsync(
        string systemPrompt,
        IReadOnlyList<(string Role, string Content)> recentMessages,
        string? imageBase64,
        string? skillCode,
        string? mode,
        Func<AiThinkingStepDto, Task> onThinkingStep,
        Func<string, Task> onChunk,
        CancellationToken cancellationToken = default,
        bool isPublicGroup = false,
        Guid? preferredProviderId = null,
        string? preferredModel = null)
    {
        var settings = await _clientFactory.GetSettingsAsync(cancellationToken);
        var providers = (await _clientFactory.GetActiveProvidersAsync(cancellationToken)).ToList();
        if (providers.Count == 0)
            throw new AppException("Hệ thống chưa cấu hình khóa API cho Trợ lý AI. Vui lòng liên hệ Quản trị viên cao nhất.", 503);

        if (preferredProviderId.HasValue)
        {
            var idx = providers.FindIndex(p => p.Id == preferredProviderId.Value);
            if (idx > 0)
            {
                var chosen = providers[idx];
                providers.RemoveAt(idx);
                providers.Insert(0, chosen);
            }
        }

        var useAgentModel =
            !string.IsNullOrWhiteSpace(imageBase64) ||
            string.Equals(mode, "Agent", StringComparison.OrdinalIgnoreCase) ||
            skillCode is "soat-luong" or "hoan-ung";

        var trimmedHistory = recentMessages.TakeLast(20).ToList();
        var allowedDecls = _toolRegistry.GetAllowedFunctionDeclarations(settings.ExecutionMode, isPublicGroup);

        Exception? lastException = null;
        for (int pIdx = 0; pIdx < providers.Count; pIdx++)
        {
            var provider = providers[pIdx];
            var isPreferredProvider = !preferredProviderId.HasValue
                ? pIdx == 0
                : provider.Id == preferredProviderId.Value;

            var primaryModel = isPreferredProvider && !string.IsNullOrWhiteSpace(preferredModel)
                ? preferredModel.Trim()
                : (useAgentModel ? provider.AgentModel : provider.ChatModel);

            var modelsToTry = new List<string> { primaryModel };
            if (!string.IsNullOrWhiteSpace(provider.FallbackModel) && !modelsToTry.Contains(provider.FallbackModel, StringComparer.OrdinalIgnoreCase))
                modelsToTry.Add(provider.FallbackModel);
            if (!string.IsNullOrWhiteSpace(provider.ChatModel) && !modelsToTry.Contains(provider.ChatModel, StringComparer.OrdinalIgnoreCase))
                modelsToTry.Add(provider.ChatModel);

            foreach (var modelName in modelsToTry)
            {
                for (int attempt = 0; attempt < 2; attempt++)
                {
                    using var attemptCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
                    attemptCts.CancelAfter(TimeSpan.FromSeconds(25));
                    try
                    {
                        if (provider.ProviderType == "Gemini")
                        {
                            return await ExecuteGeminiAsync(
                                provider,
                                modelName,
                                useAgentModel,
                                systemPrompt,
                                trimmedHistory,
                                imageBase64,
                                settings.ExecutionMode,
                                allowedDecls,
                                onThinkingStep,
                                onChunk,
                                attemptCts.Token,
                                isPublicGroup);
                        }
                        else
                        {
                            return await ExecuteOpenAiCompatibleAsync(
                                provider,
                                modelName,
                                systemPrompt,
                                trimmedHistory,
                                settings.ExecutionMode,
                                allowedDecls,
                                onThinkingStep,
                                onChunk,
                                attemptCts.Token,
                                isPublicGroup);
                        }
                    }
                    catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
                    {
                        lastException = new TimeoutException($"Mô hình {modelName} phản hồi quá 25 giây.");
                        break; // try fallback model immediately
                    }
                    catch (Exception ex) when (IsRateLimitError(ex))
                    {
                        lastException = ex;
                        if (attempt == 0)
                        {
                            await Task.Delay(1000, cancellationToken);
                            continue;
                        }
                        await _clientFactory.MarkProviderStatusAsync(provider.Id, "RateLimited", cancellationToken);
                        break; // try fallback model or next provider
                    }
                    catch (Exception ex) when (IsAuthOrPermissionError(ex))
                    {
                        lastException = ex;
                        await _clientFactory.MarkProviderStatusAsync(provider.Id, "Invalid", cancellationToken);
                        goto NextProvider;
                    }
                    catch (Exception ex)
                    {
                        lastException = ex;
                        break; // try fallback model
                    }
                }
            }

        NextProvider:
            if (!settings.EnableAutoFailover)
                break;
        }

        var detail = lastException?.Message ?? "Tất cả khóa API AI đều đang quá tải hoặc không hợp lệ.";
        if (lastException is not null && IsRateLimitError(lastException))
            throw new AppException(_localizer?.Get("Ai.RateLimited") ?? detail, 429);
        if (lastException is not null && IsAuthOrPermissionError(lastException))
            throw new AppException(_localizer?.Get("Ai.InvalidApiKey") ?? detail, 503);
        if (detail.Contains("FREE_TIER_VERIFICATION_REQUIRED", StringComparison.OrdinalIgnoreCase))
            throw new AppException(_localizer?.Get("Ai.InvalidApiKey") ?? "Khóa API Gemini hiện tại cần xác minh gói miễn phí hoặc đã bị vô hiệu hóa.", 503);

        throw new AppException($"Không thể kết nối Trợ lý AI sau khi thử dự phòng: {detail}", 503);
    }

    private async Task<LlmTurnOutcome> ExecuteGeminiAsync(
        DecryptedAiProvider provider,
        string modelName,
        bool useAgentModel,
        string systemPrompt,
        IReadOnlyList<(string Role, string Content)> history,
        string? imageBase64,
        string executionMode,
        IReadOnlyList<FunctionDeclaration> allowedDecls,
        Func<AiThinkingStepDto, Task> onThinkingStep,
        Func<string, Task> onChunk,
        CancellationToken cancellationToken,
        bool isPublicGroup = false)
    {
        var client = _clientFactory.CreateGeminiClient(provider.ApiKey);
        var contents = new List<Content>();

        for (int i = 0; i < history.Count; i++)
        {
            var (role, text) = history[i];
            var parts = new List<Part> { new() { Text = text } };
            if (i == history.Count - 1 && role == "user" && !string.IsNullOrWhiteSpace(imageBase64))
            {
                var (mime, bytes) = DecodeBase64Image(imageBase64);
                if (bytes.Length > 0)
                {
                    parts.Add(new Part { InlineData = new Blob { MimeType = mime, Data = bytes } });
                }
            }

            contents.Add(new Content
            {
                Role = role == "assistant" ? "model" : "user",
                Parts = parts
            });
        }

        var config = new GenerateContentConfig
        {
            SystemInstruction = new Content { Parts = new List<Part> { new() { Text = systemPrompt } } },
            Tools = allowedDecls.Count > 0
                ? new List<Tool> { new() { FunctionDeclarations = allowedDecls.ToList() } }
                : null
        };

        if (useAgentModel)
        {
            config.ThinkingConfig = new ThinkingConfig
            {
                ThinkingLevel = MapThinkingLevel(provider.ThinkingLevel)
            };
        }

        var thinkingSteps = new List<AiThinkingStepDto>();
        AiActionCardDto? actionCard = null;
        var finalText = new StringBuilder();
        var streamedAnyText = false;

        for (int round = 0; round < 5; round++)
        {
            var mergedParts = new List<Part>();
            var functionCalls = new List<FunctionCall>();

            await foreach (var chunkResp in client.Models.GenerateContentStreamAsync(modelName, contents, config, cancellationToken))
            {
                var parts = chunkResp?.Candidates?.FirstOrDefault()?.Content?.Parts;
                if (parts is null || parts.Count == 0) continue;

                foreach (var p in parts)
                {
                    mergedParts.Add(p);
                    if (p.FunctionCall is not null)
                    {
                        functionCalls.Add(p.FunctionCall);
                    }
                    else if (!string.IsNullOrEmpty(p.Text) && p.Thought != true)
                    {
                        finalText.Append(p.Text);
                        streamedAnyText = true;
                        await onChunk(p.Text);
                    }
                }
            }

            if (mergedParts.Count == 0)
                break;

            contents.Add(new Content { Role = "model", Parts = mergedParts });

            if (functionCalls.Count == 0)
                break;

            var toolResponseParts = new List<Part>();
            foreach (var fc in functionCalls)
            {
                IDictionary<string, object?> args = fc.Args is null
                    ? new Dictionary<string, object?>()
                    : fc.Args.ToDictionary(kv => kv.Key, kv => (object?)kv.Value);
                var result = await _toolRegistry.ExecuteToolAsync(fc.Name ?? "", args, executionMode, cancellationToken, isPublicGroup);

                var step = new AiThinkingStepDto(result.ThinkingType, result.ThinkingLabel);
                thinkingSteps.Add(step);
                await onThinkingStep(step);

                if (result.ActionCard is not null)
                    actionCard = result.ActionCard;

                var resultDict = JsonSerializer.Deserialize<Dictionary<string, object>>(
                    JsonSerializer.Serialize(result.ResultPayload, WebJson), WebJson)
                    ?? new Dictionary<string, object>();

                toolResponseParts.Add(new Part
                {
                    FunctionResponse = new FunctionResponse
                    {
                        Name = fc.Name,
                        Id = fc.Id,
                        Response = resultDict
                    }
                });
            }

            contents.Add(new Content
            {
                Role = "user",
                Parts = toolResponseParts
            });
        }

        var fullText = finalText.ToString().Trim();
        if (string.IsNullOrWhiteSpace(fullText) && actionCard is not null)
        {
            fullText = $"Tôi đã chuẩn bị thẻ xác nhận **{actionCard.Title}**. Vui lòng kiểm tra thông tin bên dưới và bấm Xác nhận để thực hiện.";
            await onChunk(fullText);
        }
        else if (!streamedAnyText && !string.IsNullOrEmpty(fullText))
        {
            await StreamChunksAsync(fullText, onChunk, cancellationToken);
        }
        return new LlmTurnOutcome(fullText, thinkingSteps, actionCard, modelName);
    }

    private async Task<LlmTurnOutcome> ExecuteOpenAiCompatibleAsync(
        DecryptedAiProvider provider,
        string modelName,
        string systemPrompt,
        IReadOnlyList<(string Role, string Content)> history,
        string executionMode,
        IReadOnlyList<FunctionDeclaration> allowedDecls,
        Func<AiThinkingStepDto, Task> onThinkingStep,
        Func<string, Task> onChunk,
        CancellationToken cancellationToken,
        bool isPublicGroup = false)
    {
        var http = _httpClientFactory.CreateClient();
        var url = $"{provider.BaseUrl?.TrimEnd('/')}/chat/completions";

        var messages = new List<object> { new { role = "system", content = systemPrompt } };
        foreach (var (role, text) in history)
        {
            messages.Add(new { role = role == "assistant" ? "assistant" : "user", content = text });
        }

        var tools = allowedDecls.Select(d => new
        {
            type = "function",
            function = new
            {
                name = d.Name,
                description = d.Description,
                parameters = d.Parameters
            }
        }).ToList();

        var thinkingSteps = new List<AiThinkingStepDto>();
        AiActionCardDto? actionCard = null;
        string finalText = string.Empty;

        for (int round = 0; round < 5; round++)
        {
            using var req = new HttpRequestMessage(HttpMethod.Post, url);
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", provider.ApiKey);
            req.Content = new StringContent(JsonSerializer.Serialize(new
            {
                model = modelName,
                messages,
                tools = tools.Count > 0 ? tools : null
            }, WebJson), Encoding.UTF8, "application/json");

            using var res = await http.SendAsync(req, cancellationToken);
            var body = await res.Content.ReadAsStringAsync(cancellationToken);
            if (!res.IsSuccessStatusCode)
                throw new HttpRequestException($"HTTP {(int)res.StatusCode}: {body}", null, res.StatusCode);

            using var doc = JsonDocument.Parse(body);
            var msgEl = doc.RootElement.GetProperty("choices")[0].GetProperty("message");
            if (msgEl.TryGetProperty("content", out var contentEl) && contentEl.ValueKind == JsonValueKind.String)
            {
                finalText = contentEl.GetString() ?? "";
            }

            if (!msgEl.TryGetProperty("tool_calls", out var tcEl) || tcEl.ValueKind != JsonValueKind.Array || tcEl.GetArrayLength() == 0)
                break;

            messages.Add(JsonSerializer.Deserialize<object>(msgEl.GetRawText(), WebJson)!);

            foreach (var tc in tcEl.EnumerateArray())
            {
                var tcId = tc.GetProperty("id").GetString() ?? Guid.NewGuid().ToString("N");
                var fn = tc.GetProperty("function");
                var fnName = fn.GetProperty("name").GetString() ?? "";
                var fnArgsStr = fn.GetProperty("arguments").GetString() ?? "{}";
                var args = JsonSerializer.Deserialize<Dictionary<string, object?>>(fnArgsStr, WebJson)
                    ?? new Dictionary<string, object?>();

                var result = await _toolRegistry.ExecuteToolAsync(fnName, args, executionMode, cancellationToken, isPublicGroup);
                var step = new AiThinkingStepDto(result.ThinkingType, result.ThinkingLabel);
                thinkingSteps.Add(step);
                await onThinkingStep(step);
                if (result.ActionCard is not null) actionCard = result.ActionCard;

                messages.Add(new
                {
                    role = "tool",
                    tool_call_id = tcId,
                    content = JsonSerializer.Serialize(result.ResultPayload, WebJson)
                });
            }
        }

        if (string.IsNullOrWhiteSpace(finalText) && actionCard is not null)
            finalText = $"Tôi đã chuẩn bị thẻ xác nhận **{actionCard.Title}**. Vui lòng kiểm tra và bấm Xác nhận.";

        await StreamChunksAsync(finalText, onChunk, cancellationToken);
        return new LlmTurnOutcome(finalText, thinkingSteps, actionCard, modelName);
    }

    private static async Task StreamChunksAsync(string text, Func<string, Task> onChunk, CancellationToken cancellationToken)
    {
        if (string.IsNullOrEmpty(text)) return;
        const int chunkSize = 24;
        for (int i = 0; i < text.Length; i += chunkSize)
        {
            var len = Math.Min(chunkSize, text.Length - i);
            await onChunk(text.Substring(i, len));
            await Task.Delay(12, cancellationToken);
        }
    }

    private static ThinkingLevel MapThinkingLevel(string level) => level.ToLowerInvariant() switch
    {
        "minimal" => ThinkingLevel.Minimal,
        "medium" => ThinkingLevel.Medium,
        "high" => ThinkingLevel.High,
        _ => ThinkingLevel.Low
    };

    private static (string MimeType, byte[] Bytes) DecodeBase64Image(string raw)
    {
        var mime = "image/jpeg";
        var data = raw.Trim();
        var commaIdx = data.IndexOf(',');
        if (data.StartsWith("data:", StringComparison.OrdinalIgnoreCase) && commaIdx > 0)
        {
            var header = data[5..commaIdx];
            var semi = header.IndexOf(';');
            if (semi > 0) mime = header[..semi];
            data = data[(commaIdx + 1)..];
        }
        try { return (mime, Convert.FromBase64String(data)); }
        catch { return (mime, Array.Empty<byte>()); }
    }

    private static bool IsRateLimitError(Exception ex)
        => (ex is HttpRequestException h && h.StatusCode == HttpStatusCode.TooManyRequests) ||
           ex.Message.Contains("429", StringComparison.OrdinalIgnoreCase) ||
           ex.Message.Contains("RESOURCE_EXHAUSTED", StringComparison.OrdinalIgnoreCase);

    private static bool IsAuthOrPermissionError(Exception ex)
        => (ex is HttpRequestException h && h.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden) ||
           ex.Message.Contains("401", StringComparison.OrdinalIgnoreCase) ||
           ex.Message.Contains("403", StringComparison.OrdinalIgnoreCase) ||
           ex.Message.Contains("API_KEY_INVALID", StringComparison.OrdinalIgnoreCase) ||
           ex.Message.Contains("FREE_TIER_VERIFICATION_REQUIRED", StringComparison.OrdinalIgnoreCase);
}
