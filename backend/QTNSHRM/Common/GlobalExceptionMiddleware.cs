using System.Net;
using System.Text.Json;
using FluentValidation;
using QTNSHRM.Services;

namespace QTNSHRM.Common;

public class GlobalExceptionMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<GlobalExceptionMiddleware> _logger;
    private readonly IHostEnvironment _env;

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    public GlobalExceptionMiddleware(
        RequestDelegate next,
        ILogger<GlobalExceptionMiddleware> logger,
        IHostEnvironment env)
    {
        _next = next;
        _logger = logger;
        _env = env;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await _next(context);
        }
        catch (Exception ex)
        {
            await HandleExceptionAsync(context, ex);
        }
    }

    private async Task HandleExceptionAsync(HttpContext context, Exception exception)
    {
        var localizer = context.RequestServices.GetService<IMessageLocalizer>();
        int statusCode;
        string message;
        object? errors = null;
        string? code = null;

        switch (exception)
        {
            case BusinessValidationException bve:
                statusCode = (int)HttpStatusCode.BadRequest;
                code = bve.Code;
                message = localizer?.Get("Validation.General") is { } genMsg && genMsg != "Validation.General"
                    ? genMsg
                    : bve.Message;
                errors = bve.FieldErrors;
                break;

            case ValidationException validationEx:
                statusCode = (int)HttpStatusCode.BadRequest;
                code = "VALIDATION_ERROR";
                message = localizer?.Get("Validation.General") is { } vMsg && vMsg != "Validation.General"
                    ? vMsg
                    : "Dữ liệu đầu vào không hợp lệ.";
                errors = validationEx.Errors
                    .GroupBy(e => string.IsNullOrWhiteSpace(e.PropertyName) ? "general" : e.PropertyName)
                    .ToDictionary(
                        g => g.Key,
                        g => g.Select(e => e.ErrorMessage).Distinct().ToArray()
                    );
                break;

            case AppException appEx:
                statusCode = appEx.StatusCode;
                message = appEx.Message;
                errors = appEx.Errors;
                break;

            default:
                statusCode = (int)HttpStatusCode.InternalServerError;
                message = "Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau.";
                if (_env.IsDevelopment())
                {
                    errors = new { detail = exception.Message, stackTrace = exception.StackTrace };
                }
                _logger.LogError(exception, "Unhandled exception occurred: {Message}", exception.Message);
                break;
        }

        context.Response.ContentType = "application/json";
        context.Response.StatusCode = statusCode;

        if (code == "VALIDATION_ERROR")
        {
            var payload = new
            {
                code,
                message,
                errors
            };
            await context.Response.WriteAsync(JsonSerializer.Serialize(payload, JsonOptions));
            return;
        }

        var response = ApiResponse<object>.Fail(message, errors);
        await context.Response.WriteAsync(JsonSerializer.Serialize(response, JsonOptions));
    }
}
