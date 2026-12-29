using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Hubs;

namespace QTNSHRM.Services;

/// <summary>
/// Background job chạy định kỳ 08:00 sáng mỗi ngày để nhắc nhở hợp đồng sắp hết hạn (30/15/7 ngày)
/// và nhân viên thử việc sắp hết hạn thử việc.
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

        // Wait briefly on startup then run daily HR reminders & 15-min Task due reminders concurrently
        await Task.Delay(TimeSpan.FromSeconds(10), stoppingToken);

        await Task.WhenAll(
            RunDailyLoopAsync(stoppingToken),
            RunTaskDueReminderLoopAsync(stoppingToken),
            RunApprovalReminderLoopAsync(stoppingToken)
        );
    }

    private async Task RunApprovalReminderLoopAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var automation = scope.ServiceProvider.GetRequiredService<IHrAutomationService>();
                var resigned = await automation.ProcessDueResignationsAsync(stoppingToken);
                var closed = await automation.CloseOverdueContractsAsync(stoppingToken);
                if (resigned + closed > 0)
                    _logger.LogInformation("HR automation: {Resigned} resignations finalized, {Closed} contracts closed.", resigned, closed);
                var approvalService = scope.ServiceProvider.GetRequiredService<IApprovalService>();
                var escalated = await approvalService.EscalateOverdueApprovalsAsync(stoppingToken);
                if (escalated > 0)
                    _logger.LogInformation("Escalated {Count} overdue approval steps.", escalated);
                var created = await approvalService.RemindOverdueApprovalsAsync(stoppingToken);
                if (created > 0)
                    _logger.LogInformation("Created {Count} overdue approval reminder notifications.", created);
                var advances = await approvalService.RemindOpenAdvancesAsync(stoppingToken);
                if (advances > 0)
                    _logger.LogInformation("Created {Count} advance settlement reminders.", advances);
                var selfService = scope.ServiceProvider.GetRequiredService<IEmployeeSelfService>();
                var expiring = await selfService.RemindExpiringDocumentsAsync(stoppingToken);
                if (expiring > 0)
                    _logger.LogInformation("Created {Count} expiring document reminder notifications.", expiring);
            }
            catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
            {
                _logger.LogError(ex, "Error occurred during overdue approval reminder scan.");
            }

            await Task.Delay(TimeSpan.FromMinutes(30), stoppingToken);
        }
    }

    private async Task RunDailyLoopAsync(CancellationToken stoppingToken)
    {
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

    private async Task RunTaskDueReminderLoopAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await RunTaskDueRemindersAsync(stoppingToken);
            }
            catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
            {
                _logger.LogError(ex, "Error occurred during 15-minute task due reminder scan.");
            }

            await Task.Delay(TimeSpan.FromMinutes(15), stoppingToken);
        }
    }

    private async Task RunTaskDueRemindersAsync(CancellationToken ct)
    {
        using var scope = _scopeFactory.CreateScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<QTNSHRMDbContext>();
        var notifHub = scope.ServiceProvider.GetRequiredService<IHubContext<NotificationHub>>();
        var chatHub = scope.ServiceProvider.GetRequiredService<IHubContext<ChatHub>>();

        var nowUtc = DateTime.UtcNow;
        var thresholdUtc = nowUtc.AddHours(2);

        var dueTasks = await dbContext.WorkTasks
            .Where(t => (t.Status == "Todo" || t.Status == "InProgress")
                        && t.DueDate != null
                        && t.DueDate <= thresholdUtc
                        && t.ReminderSentAt == null)
            .ToListAsync(ct);

        if (dueTasks.Count == 0) return;

        foreach (var t in dueTasks)
        {
            var dueVn = t.DueDate!.Value.AddHours(7);
            var reminderText = t.DueDate.Value <= nowUtc
                ? $"Nhắc việc: {t.Title} đã quá hạn vào lúc {dueVn:HH:mm dd/MM}"
                : $"Nhắc việc: {t.Title} sắp đến hạn vào lúc {dueVn:HH:mm dd/MM}";

            var targetUserId = t.AssigneeId ?? t.CreatedBy;
            var notif = new Notification
            {
                UserId = targetUserId,
                Title = "Nhắc nhở công việc",
                Message = reminderText,
                Type = "TaskReminder",
                ReferenceId = t.Id,
                ActionUrl = t.SourceRoomId.HasValue ? $"/messages?roomId={t.SourceRoomId.Value}" : "/work-hub",
                IsRead = false,
                CreatedAt = nowUtc
            };
            dbContext.Notifications.Add(notif);

            if (t.SourceRoomId.HasValue)
            {
                var room = await dbContext.ChatRooms.FirstOrDefaultAsync(r => r.Id == t.SourceRoomId.Value && !r.IsDissolved, ct);
                if (room is not null)
                {
                    var botMsg = new ChatMessage
                    {
                        RoomId = room.Id,
                        SenderUserId = null,
                        IsBotMessage = true,
                        MessageType = "Text",
                        Content = $"⏰ {reminderText}",
                        CreatedAt = nowUtc
                    };
                    dbContext.ChatMessages.Add(botMsg);
                    room.LastMessagePreview = botMsg.Content.Length > 180 ? botMsg.Content[..180] + "..." : botMsg.Content;
                    room.LastMessageAt = nowUtc;
                    await dbContext.SaveChangesAsync(ct);

                    var settingService = scope.ServiceProvider.GetService<ISystemSettingService>();
                    var botSettings = settingService is null ? null : await settingService.GetAsync<Models.AiSettingsData>(SettingKeys.AiSettings, ct);
                    await chatHub.Clients.Group($"room_{room.Id}").SendAsync("ReceiveMessage", new Models.ChatMessageDto(
                        botMsg.Id,
                        botMsg.RoomId,
                        null,
                        AiBot.NameOrDefault(botSettings?.BotName),
                        null,
                        true,
                        "Text",
                        botMsg.Content,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        false,
                        botMsg.CreatedAt
                    ), ct);
                }
            }

            t.ReminderSentAt = nowUtc;
        }

        await dbContext.SaveChangesAsync(ct);
        await notifHub.Clients.All.SendAsync("NotificationsUpdated", dueTasks.Count, ct);
        _logger.LogInformation("Sent due reminders for {Count} tasks.", dueTasks.Count);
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
            .Where(u => u.IsActive).InRole("HR")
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
            .Where(c => c.Status == "Active" && c.EndDate != null && c.EndDate >= today && c.EndDate <= threshold30 && c.Employee.Status != "Resigned")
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
                    ActionUrl = "/hr/contracts",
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

        // 2. Nhắc đánh giá trước khi hết thử việc theo số ngày cấu hình, tiếp tục nhắc đến 5 ngày sau hạn
        var probationEmployees = await ProbationPolicy.AwaitingDecision(dbContext)
            .AsNoTracking()
            .ToListAsync(cancellationToken);
        var probationEnds = await ProbationPolicy.GetEndDatesAsync(dbContext, autoRules, probationEmployees, cancellationToken);
        var probationAlertDays = Math.Max(1, autoRules.ProbationReviewAlertDaysBefore);

        foreach (var emp in probationEmployees)
        {
            var daysLeft = probationEnds[emp.Id].DayNumber - today.DayNumber;
            if (daysLeft > probationAlertDays || daysLeft < -5)
                continue;
            var remaining = daysLeft < 0 ? $"đã hết hạn thử việc {-daysLeft} ngày trước" : daysLeft == 0 ? "hết hạn thử việc hôm nay" : $"còn {daysLeft} ngày thử việc";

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
                    Message = $"Nhân viên {emp.FullName} ({emp.EmployeeCode}) {remaining} (kết thúc {probationEnds[emp.Id]:dd/MM/yyyy}). Vui lòng thực hiện đánh giá.",
                    Type = "ProbationAlert",
                    ReferenceId = emp.Id,
                    ActionUrl = "/hr/probation",
                    IsRead = false,
                    CreatedAt = DateTime.UtcNow
                });
                createdCount++;
            }
        }

        // 3. Auto-create ProbationReviews for Probation employees when the configured alert window opens
        var allProbationEmps = await ProbationPolicy.AwaitingDecision(dbContext)
            .AsNoTracking()
            .Include(e => e.Department)
            .Include(e => e.User)
            .ToListAsync(cancellationToken);

        foreach (var emp in allProbationEmps)
        {
            var probationEnd = probationEnds.TryGetValue(emp.Id, out var end) ? end : emp.HireDate.AddDays(autoRules.GetProbationDays(emp.PositionId));
            var daysUntilEnd = probationEnd.DayNumber - today.DayNumber;
            if (daysUntilEnd > probationAlertDays) continue;

            bool hasOpenReview = await dbContext.ProbationReviews.AnyAsync(r =>
                r.EmployeeId == emp.Id && r.Status != "Approved" && r.Status != "Rejected", cancellationToken);
            if (hasOpenReview) continue;

            var reviewerEmpId = emp.ManagerId ?? emp.Department?.ManagerId;
            int reviewerUid = 1;
            if (reviewerEmpId.HasValue && empToUser.TryGetValue(reviewerEmpId.Value, out var resolvedMgrUid))
                reviewerUid = resolvedMgrUid;

            var review = new ProbationReview
            {
                EmployeeId = emp.Id,
                ReviewerUserId = reviewerUid,
                ProbationStartDate = emp.HireDate,
                ProbationEndDate = probationEnd,
                Status = "PendingSelfReview",
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };
            dbContext.ProbationReviews.Add(review);
            await dbContext.SaveChangesAsync(cancellationToken);

            if (emp.User is not null && emp.User.IsActive)
            {
                dbContext.Notifications.Add(new Notification
                {
                    UserId = emp.User.Id,
                    Title = "Tự đánh giá kết thúc thử việc",
                    Message = $"Kỳ thử việc của bạn sẽ kết thúc vào {probationEnd:dd/MM/yyyy}. Vui lòng vào hoàn thành phiếu tự đánh giá.",
                    Type = "ProbationReview",
                    ReferenceId = review.Id,
                    ActionUrl = $"/hr/probation-reviews/{review.Id}",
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
