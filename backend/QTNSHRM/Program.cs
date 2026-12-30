using System.Globalization;
using System.Reflection;
using System.Security.Claims;
using System.Text;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using FluentValidation;
using FluentValidation.AspNetCore;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Localization;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using QuestPDF.Infrastructure;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Hubs;
using QTNSHRM.Models;
using QTNSHRM.Provider;
using QTNSHRM.Services;

// Để thông báo tiếng Việt hiện đúng trên cửa sổ dòng lệnh Windows
try { Console.OutputEncoding = Encoding.UTF8; } catch (IOException) { /* chạy dạng dịch vụ, không có cửa sổ */ }
DatabaseInitializer.EnsureLocalSettings();

// Thư mục phải có trước khi khởi động, nếu không tệp tải lên sẽ không xem được cho tới lần chạy sau.
Directory.CreateDirectory(Path.Combine(Directory.GetCurrentDirectory(), "wwwroot"));

var builder = WebApplication.CreateBuilder(args);

QuestPDF.Settings.License = LicenseType.Community;

// HttpContext & Current User Provider
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ICurrentUserProvider, CurrentUserProvider>();
builder.Services.AddSingleton<IMessageLocalizer, MessageLocalizer>();
builder.Services.AddScoped<IOutboxService, OutboxService>();

// FluentValidation
var assembly = Assembly.GetExecutingAssembly();
builder.Services.AddValidatorsFromAssembly(assembly);
builder.Services.AddFluentValidationAutoValidation();

// EF Core & AuditLog Interceptor
builder.Services.AddScoped<AuditLogInterceptor>();
builder.Services.AddDbContext<QTNSHRMDbContext>((sp, options) =>
{
    var interceptor = sp.GetRequiredService<AuditLogInterceptor>();
    options.UseSqlServer(builder.Configuration.GetConnectionString("DefaultConnection"))
           .AddInterceptors(interceptor);
});

// JWT Settings & Provider
builder.Services.Configure<JwtSettings>(builder.Configuration.GetSection(JwtSettings.SectionName));
builder.Services.Configure<PayrollSettings>(builder.Configuration.GetSection(PayrollSettings.SectionName));
builder.Services.Configure<ApprovalSettings>(builder.Configuration.GetSection(ApprovalSettings.SectionName));
builder.Services.Configure<EmailSettings>(builder.Configuration.GetSection(EmailSettings.SectionName));
builder.Services.AddScoped<IJwtProvider, JwtProvider>();

// Application Services
builder.Services.AddHttpClient();
builder.Services.AddMemoryCache();
builder.Services.AddDataProtection();
builder.Services.AddScoped<ISystemSettingService, SystemSettingService>();
builder.Services.AddScoped<ILlmClientFactory, LlmClientFactory>();
builder.Services.AddScoped<IHrmAgentToolRegistry, HrmAgentToolRegistry>();
builder.Services.AddScoped<ILlmRouterService, LlmRouterService>();
builder.Services.AddScoped<IEmailService, EmailService>();
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<IDepartmentService, DepartmentService>();
builder.Services.AddSingleton<IFaceRecognizer, FaceRecognizer>();
builder.Services.AddScoped<IEmployeeService, EmployeeService>();
builder.Services.AddScoped<IEmployeeSelfService, EmployeeSelfService>();
builder.Services.AddScoped<IContractService, ContractService>();
builder.Services.AddScoped<IAttendanceService, AttendanceService>();
builder.Services.AddScoped<ILeaveService, LeaveService>();
builder.Services.AddScoped<ILeaveConfigService, LeaveConfigService>();
builder.Services.AddScoped<IApprovalService, ApprovalService>();
builder.Services.AddScoped<IPayrollService, PayrollService>();
builder.Services.AddScoped<IAnalyticsService, AnalyticsService>();
builder.Services.AddScoped<IExcelPdfService, ExcelPdfService>();
builder.Services.AddScoped<IWorkTaskService, WorkTaskService>();
builder.Services.AddScoped<IChatTaskService, ChatTaskService>();
builder.Services.AddScoped<IProbationReviewService, ProbationReviewService>();
builder.Services.AddScoped<IAttendancePeriodService, AttendancePeriodService>();
builder.Services.AddSingleton<ChatPresenceTracker>();
builder.Services.AddScoped<IChatService, ChatService>();
builder.Services.AddScoped<IAiKnowledgeService, AiKnowledgeService>();
builder.Services.AddScoped<IOnboardingOkrService, OnboardingOkrService>();
builder.Services.AddScoped<IHrAutomationService, HrAutomationService>();
builder.Services.AddScoped<IDashboardService, DashboardService>();
builder.Services.AddScoped<IAccountRoleService, AccountRoleService>();
builder.Services.AddSingleton<IUserAccessCache, UserAccessCache>();
builder.Services.AddScoped<ITaxPolicyService, TaxPolicyService>();
builder.Services.AddHostedService<ReminderBackgroundService>();
builder.Services.AddHostedService<OutboxDispatcher>();

builder.Services.AddControllers()
    .ConfigureApiBehaviorOptions(options =>
    {
        options.InvalidModelStateResponseFactory = context =>
        {
            var localizer = context.HttpContext.RequestServices.GetService<IMessageLocalizer>();
            var message = localizer?.Get("Validation.General") is { } vMsg && vMsg != "Validation.General"
                ? vMsg
                : "Dữ liệu đầu vào không hợp lệ.";
            var errors = context.ModelState
                .Where(kv => kv.Value?.Errors.Count > 0)
                .ToDictionary(
                    kv => string.IsNullOrWhiteSpace(kv.Key) ? "general" : kv.Key,
                    kv => kv.Value!.Errors.Select(e => string.IsNullOrWhiteSpace(e.ErrorMessage) ? message : e.ErrorMessage).Distinct().ToArray()
                );
            return new BadRequestObjectResult(new
            {
                code = "VALIDATION_ERROR",
                message,
                errors
            });
        };
    })
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
        options.JsonSerializerOptions.Converters.Add(new UtcDateTimeJsonConverter());
        options.JsonSerializerOptions.Converters.Add(new NullableUtcDateTimeJsonConverter());
    });
builder.Services.AddSignalR()
    .AddJsonProtocol(options =>
    {
        options.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter());
        options.PayloadSerializerOptions.Converters.Add(new UtcDateTimeJsonConverter());
        options.PayloadSerializerOptions.Converters.Add(new NullableUtcDateTimeJsonConverter());
    });

// JWT Authentication
var jwtSection = builder.Configuration.GetSection(JwtSettings.SectionName);
var secretKey = jwtSection["SecretKey"] ?? throw new InvalidOperationException("JwtSettings:SecretKey is missing.");
FacePhotos.Configure(secretKey);

builder.Services.AddAuthentication(options =>
{
    options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
})
.AddJwtBearer(options =>
{
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true,
        ValidateAudience = true,
        ValidateLifetime = true,
        ValidateIssuerSigningKey = true,
        ValidIssuer = jwtSection["Issuer"],
        ValidAudience = jwtSection["Audience"],
        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secretKey)),
        ClockSkew = TimeSpan.Zero
    };

    // Support JWT token via query string for SignalR WebSocket/SSE connections
    options.Events = new JwtBearerEvents
    {
        OnMessageReceived = context =>
        {
            var accessToken = context.Request.Query["access_token"];
            var path = context.HttpContext.Request.Path;
            if (!string.IsNullOrEmpty(accessToken) &&
                (path.StartsWithSegments("/hubs/notifications") || path.StartsWithSegments("/hubs/chat")))
            {
                context.Token = accessToken;
            }
            return Task.CompletedTask;
        },
        OnTokenValidated = async context =>
        {
            var principal = context.Principal;
            var identity = principal?.Identity as ClaimsIdentity;
            if (principal is null || identity is null)
            {
                context.Fail("Token không hợp lệ.");
                return;
            }

            var userIdValue = principal.FindFirst("UserId")?.Value;
            if (!int.TryParse(userIdValue, out var userId))
            {
                context.Fail("Token không hợp lệ.");
                return;
            }

            var db = context.HttpContext.RequestServices.GetRequiredService<QTNSHRMDbContext>();
            var authCache = context.HttpContext.RequestServices.GetRequiredService<IUserAccessCache>();
            var cachedAuth = await authCache.GetOrLoadAsync(userId, db, context.HttpContext.RequestAborted);

            if (cachedAuth is null || !cachedAuth.IsActive)
            {
                context.Fail("Tài khoản đã bị vô hiệu hóa hoặc vai trò không còn hoạt động.");
                return;
            }

            var tokenVersionValue = principal.FindFirst("TokenVersion")?.Value;
            var tokenVersion = int.TryParse(tokenVersionValue, out var parsedVersion) ? parsedVersion : 0;
            if (tokenVersion != cachedAuth.TokenVersion)
            {
                authCache.Invalidate(userId);
                context.Fail("Phiên đăng nhập đã hết hiệu lực. Vui lòng đăng nhập lại.");
                return;
            }

            foreach (var claim in identity.FindAll(c =>
                         c.Type is "Role" or "Roles" or ClaimTypes.Role or "Permissions" or "DataScope").ToList())
            {
                identity.RemoveClaim(claim);
            }

            identity.AddClaim(new Claim("Role", cachedAuth.PrimaryRole));
            identity.AddClaim(new Claim("DataScope", cachedAuth.DataScope));
            foreach (var role in cachedAuth.Roles)
            {
                identity.AddClaim(new Claim(ClaimTypes.Role, role));
                identity.AddClaim(new Claim("Roles", role));
            }
            foreach (var permission in cachedAuth.Permissions)
            {
                identity.AddClaim(new Claim("Permissions", permission));
            }
        }
    };
});

builder.Services.AddAuthorization();

// CORS for Angular frontend (configurable via appsettings Cors:AllowedOrigins)
var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>();
if (allowedOrigins is null || allowedOrigins.Length == 0)
    allowedOrigins = new[] { "http://localhost:4200" };

builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowFrontend", policy =>
    {
        policy.WithOrigins(allowedOrigins)
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials();
    });
});

// Rate Limiting (Auth login & AI streaming guardrails)
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddFixedWindowLimiter("AuthLogin", limiter =>
    {
        limiter.PermitLimit = 60;
        limiter.Window = TimeSpan.FromMinutes(1);
        limiter.QueueLimit = 0;
    });
    options.AddFixedWindowLimiter("AiChat", limiter =>
    {
        limiter.PermitLimit = 30;
        limiter.Window = TimeSpan.FromMinutes(1);
        limiter.QueueLimit = 2;
    });
});

builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    options.KnownNetworks.Clear();
    options.KnownProxies.Clear();
});

// Swagger with JWT Bearer support
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "QTNSHRM API",
        Version = "v1",
        Description = "Hệ thống Quản trị Nhân sự QTNSHRM (.NET 8)"
    });

    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Name = "Authorization",
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        In = ParameterLocation.Header,
        Description = "Nhập JWT token theo định dạng: Bearer {token}"
    });

    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" }
            },
            Array.Empty<string>()
        }
    });
});

var app = builder.Build();

// Tạo database, bảng, cột và dữ liệu mẫu lần đầu; các lần sau chỉ bổ sung bảng/cột còn thiếu
using (var scope = app.Services.CreateScope())
{
    var logger = scope.ServiceProvider.GetRequiredService<ILogger<Program>>();
    try
    {
        var db = scope.ServiceProvider.GetRequiredService<QTNSHRMDbContext>();
        var useMigrationsOnly = app.Configuration.GetValue("Database:UseMigrationsOnly", false);
        var autoMigrate = app.Configuration.GetValue("Database:AutoMigrate", true);
        await DatabaseInitializer.InitializeAsync(db, logger, useMigrationsOnly);
        var workTaskService = scope.ServiceProvider.GetRequiredService<IWorkTaskService>();
        await workTaskService.EnsureSchemaAsync();
        var accountRoleService = scope.ServiceProvider.GetRequiredService<IAccountRoleService>();
        await accountRoleService.EnsureSchemaAsync();
        var chatService = scope.ServiceProvider.GetRequiredService<IChatService>();
        await chatService.EnsureSchemaAsync();
        var probationReviewService = scope.ServiceProvider.GetRequiredService<IProbationReviewService>();
        await probationReviewService.EnsureSchemaAsync();
        var attendancePeriodService = scope.ServiceProvider.GetRequiredService<IAttendancePeriodService>();
        await attendancePeriodService.EnsureSchemaAsync();
        var leaveService = scope.ServiceProvider.GetRequiredService<ILeaveService>();
        await leaveService.EnsureSchemaAsync();
        var aiKnowledgeService = scope.ServiceProvider.GetRequiredService<IAiKnowledgeService>();
        await aiKnowledgeService.EnsureSchemaAsync();
        var onboardingOkrService = scope.ServiceProvider.GetRequiredService<IOnboardingOkrService>();
        await onboardingOkrService.EnsureSchemaAsync();
        var taxPolicyService = scope.ServiceProvider.GetRequiredService<ITaxPolicyService>();
        await taxPolicyService.EnsureSchemaAsync();
        var leaveConfigService = scope.ServiceProvider.GetRequiredService<ILeaveConfigService>();
        await leaveConfigService.EnsureSchemaAsync();
        var employeeSelfService = scope.ServiceProvider.GetRequiredService<IEmployeeSelfService>();
        await employeeSelfService.EnsureSchemaAsync();
        if (autoMigrate)
        {
            await DatabaseInitializer.ApplyMigrationsAsync(db, logger);
        }
        await DatabaseInitializer.VerifySchemaAsync(db);
        logger.LogInformation("Database đã đủ bảng và cột.");
    }
    catch (Exception ex)
    {
        logger.LogCritical(ex, "Không chuẩn bị được database nên dừng khởi động. Kiểm tra SQL Server đang chạy và ConnectionStrings:DefaultConnection trong appsettings.json.");
        throw;
    }
}

var supportedCultures = new[]
{
    new CultureInfo("vi-VN"),
    new CultureInfo("vi"),
    new CultureInfo("en-US"),
    new CultureInfo("en")
};
var localizationOptions = new RequestLocalizationOptions
{
    DefaultRequestCulture = new RequestCulture("vi-VN"),
    SupportedCultures = supportedCultures,
    SupportedUICultures = supportedCultures
};
localizationOptions.RequestCultureProviders.Insert(0, new QueryStringRequestCultureProvider
{
    QueryStringKey = "lang",
    UIQueryStringKey = "lang"
});
app.UseRequestLocalization(localizationOptions);

app.UseMiddleware<GlobalExceptionMiddleware>();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

if (app.Configuration.GetValue("Server:ForceHttpsRedirection", false))
{
    app.UseHttpsRedirection();
}
app.Use(async (context, next) =>
{
    // Legacy contract files were stored under wwwroot; they must now be served through the authorized API.
    if (context.Request.Path.StartsWithSegments("/uploads/contracts", StringComparison.OrdinalIgnoreCase))
    {
        context.Response.StatusCode = StatusCodes.Status404NotFound;
        return;
    }
    await next();
});
app.UseForwardedHeaders();
app.UseDefaultFiles();
app.UseStaticFiles();
app.UseCors("AllowFrontend");
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/health", () => Results.Ok(new
{
    status = "Healthy",
    timestampUtc = DateTime.UtcNow
})).AllowAnonymous();

// Ảnh khuôn mặt nằm ngoài wwwroot; thẻ ảnh không gửi được mã đăng nhập nên kiểm tra chữ ký trong đường dẫn.
FacePhotos.MoveOutOfWebRoot(app.Environment);
app.MapGet("/uploads/{folder:regex(^(faces|attendance|signatures)$)}/{**file}", (HttpContext context) =>
{
    context.Response.Headers.CacheControl = "private, no-store";
    if (!FacePhotos.IsAllowed(context.Request)) return Results.StatusCode(StatusCodes.Status403Forbidden);
    return FacePhotos.FindFile(app.Environment, context.Request.Path) is { } path
        ? Results.File(path, "image/jpeg")
        : Results.NotFound();
}).AllowAnonymous();

app.MapControllers();
app.MapHub<NotificationHub>("/hubs/notifications");
app.MapHub<ChatHub>("/hubs/chat");

// Phục vụ SPA Angular khi đã build vào wwwroot (chạy 1 cổng duy nhất qua Cloudflare Tunnel / Nginx)
if (File.Exists(Path.Combine(app.Environment.WebRootPath ?? Path.Combine(app.Environment.ContentRootPath, "wwwroot"), "index.html")))
{
    app.MapFallbackToFile("index.html");
}

app.Run();
