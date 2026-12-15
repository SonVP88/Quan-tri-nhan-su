using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Hubs;

namespace QTNSHRM.Services;

/// <summary>
/// Background job chạy định kỳ 08:00 sáng mỗi ngày để nhắc nhở hợp đồng sắp hết hạn (30/15/7 ngày)
/// và nhân viên thử việc sắp đủ 60 ngày.
/// </summary>
public class ReminderBackgroundService : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<ReminderBackgroundService> _logger;

    public ReminderBackgroundService(IServiceScopeFactory scopeFactory, ILogger<ReminderBackgroundService> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        _logger.LogInformation("ReminderBackgroundService started.");

        // Wait briefly on startup then run initial scan, afterwards schedule daily at 08:00 AM VN time
        await Task.Delay(TimeSpan.FromSeconds(10), stoppingToken);

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await RunDailyRemindersAsync(stoppingToken);
            }
            catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
            {
                _logger.LogError(ex, "Error occurred during daily HR reminder scan.");
            }

            var delay = GetDelayUntilNext0800Am();
            _logger.LogInformation("Next HR reminder scan scheduled in {Delay}.", delay);
            await Task.Delay(delay, stoppingToken);
        }
    }

    private async Task RunDailyRemindersAsync(CancellationToken cancellationToken)
    {
        using var scope = _scopeFactory.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<QTNSHRMDbContext>();
        var hubContext = scope.ServiceProvider.GetRequiredService<IHubContext<NotificationHub>>();
        var emailService = scope.ServiceProvider.GetRequiredService<IEmailService>();
        var settingService = scope.ServiceProvider.GetRequiredService<ISystemSettingService>();
        var autoRules = await settingService.GetAsync<Models.AutomationRulesSettings>(SettingKeys.AutomationRules, cancellationToken);

        var nowVn = VietnamTimeHelper.Now();
        var today = DateOnly.FromDateTime(nowVn);
        var utcTodayStart = DateTime.UtcNow.Date;

        var hrUserIds = await dbContext.Users
            .AsNoTracking()
            .Include(u => u.Role)
            .Where(u => u.Role.RoleCode == "HR" && u.IsActive)
            .Select(u => u.Id)
            .ToListAsync(cancellationToken);

        var empToUser = await dbContext.Users
            .AsNoTracking()
            .Where(u => u.EmployeeId != null && u.IsActive)
            .ToDictionaryAsync(u => u.EmployeeId!.Value, u => u.Id, cancellationToken);

        // 1. Scan Contracts expiring using dynamic Automation.Rules
        var alertDays = autoRules.ContractExpiryAlertDays.Count > 0 ? autoRules.ContractExpiryAlertDays : new List<int> { 30, 15, 7 };
        var maxAlertDays = alertDays.Max();
        var threshold30 = today.AddDays(maxAlertDays);
        var expiringContracts = await dbContext.Contracts
            .AsNoTracking()
            .Include(c => c.Employee)
            .Where(c => c.Status == "Active" && c.EndDate != null && c.EndDate >= today && c.EndDate <= threshold30)
            .ToListAsync(cancellationToken);

        int createdCount = 0;

        foreach (var c in expiringContracts)
        {
            int daysLeft = c.EndDate!.Value.DayNumber - today.DayNumber;
            if (!alertDays.Contains(daysLeft) && daysLeft > alertDays.Min())
                continue;

            var targetUserIds = new HashSet<int>(hrUserIds);
            if (c.Employee.ManagerId.HasValue && empToUser.TryGetValue(c.Employee.ManagerId.Value, out var mgrUserId))
                targetUserIds.Add(mgrUserId);

            foreach (var uid in targetUserIds)
            {
                bool alreadyNotifiedToday = await dbContext.Notifications.AnyAsync(n =>
                    n.UserId == uid &&
                    n.Type == "ContractAlert" &&
                    n.ReferenceId == c.Id &&
                    n.CreatedAt >= utcTodayStart, cancellationToken);

                if (alreadyNotifiedToday) continue;

                dbContext.Notifications.Add(new Notification
                {
                    UserId = uid,
                    Title = $"Hợp đồng {c.ContractNumber} sắp hết hạn",
                    Message = $"Hợp đồng của {c.Employee.FullName} ({c.Employee.EmployeeCode}) còn {daysLeft} ngày (hết hạn {c.EndDate:dd/MM/yyyy}).",
                    Type = "ContractAlert",
                    ReferenceId = c.Id,
                    ActionUrl = "/contracts",
                    IsRead = false,
                    CreatedAt = DateTime.UtcNow
                });
                createdCount++;

                var targetEmail = await dbContext.Users.AsNoTracking().Where(u => u.Id == uid).Select(u => u.Email).FirstOrDefaultAsync(cancellationToken);
                if (!string.IsNullOrEmpty(targetEmail))
                {
                    await emailService.SendEmailAsync(
                        targetEmail,
                        $"[QTNSHRM] Cảnh báo hợp đồng {c.ContractNumber} sắp hết hạn",
                        $"<p>Hợp đồng <b>{c.ContractNumber}</b> của nhân viên <b>{c.Employee.FullName}</b> còn <b>{daysLeft} ngày</b> (hết hạn {c.EndDate:dd/MM/yyyy}).</p>",
                        cancellationToken);
                }
            }
        }

        // 2. Scan Probation Employees approaching 60 days (50..60 days since HireDate)
        var probationEmployees = await dbContext.Employees
            .AsNoTracking()
            .Where(e => e.Status == "Probation")
            .ToListAsync(cancellationToken);

        foreach (var emp in probationEmployees)
        {
            int daysWorked = today.DayNumber - emp.HireDate.DayNumber;
            if (daysWorked < 50 || daysWorked > 65)
                continue;

            var targetUserIds = new HashSet<int>(hrUserIds);
            if (emp.ManagerId.HasValue && empToUser.TryGetValue(emp.ManagerId.Value, out var mgrUserId))
                targetUserIds.Add(mgrUserId);

            foreach (var uid in targetUserIds)
            {
                bool alreadyNotifiedToday = await dbContext.Notifications.AnyAsync(n =>
                    n.UserId == uid &&
                    n.Type == "ProbationAlert" &&
                    n.ReferenceId == emp.Id &&
                    n.CreatedAt >= utcTodayStart, cancellationToken);

                if (alreadyNotifiedToday) continue;

                dbContext.Notifications.Add(new Notification
                {
                    UserId = uid,
                    Title = $"Nhắc đánh giá thử việc: {emp.FullName}",
                    Message = $"Nhân viên {emp.FullName} ({emp.EmployeeCode}) đã thử việc {daysWorked}/60 ngày. Vui lòng thực hiện đánh giá.",
                    Type = "ProbationAlert",
                    ReferenceId = emp.Id,
                    ActionUrl = $"/employees/{emp.Id}",
                    IsRead = false,
                    CreatedAt = DateTime.UtcNow
                });
                createdCount++;
            }
        }

        if (createdCount > 0)
        {
            await dbContext.SaveChangesAsync(cancellationToken);
            await hubContext.Clients.All.SendAsync("NotificationsUpdated", createdCount, cancellationToken);
            _logger.LogInformation("Created {Count} reminder notifications.", createdCount);
        }
    }

    private static TimeSpan GetDelayUntilNext0800Am()
    {
        var nowVn = VietnamTimeHelper.Now();
        var nextRun = nowVn.Date.AddHours(8);
        if (nowVn >= nextRun)
        {
            nextRun = nextRun.AddDays(1);
        }
        return nextRun - nowVn;
    }
}

