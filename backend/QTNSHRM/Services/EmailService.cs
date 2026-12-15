using System.Net;
using System.Net.Mail;
using Microsoft.Extensions.Options;

namespace QTNSHRM.Services;

public class EmailSettings
{
    public const string SectionName = "EmailSettings";
    public bool EnableEmail { get; set; } = false;
    public string SmtpHost { get; set; } = "smtp.gmail.com";
    public int SmtpPort { get; set; } = 587;
    public bool EnableSsl { get; set; } = true;
    public string SmtpUser { get; set; } = string.Empty;
    public string SmtpPassword { get; set; } = string.Empty;
    public string FromEmail { get; set; } = "no-reply@qtnshrm.vn";
    public string FromName { get; set; } = "QTNSHRM Enterprise";
}

public interface IEmailService
{
    Task SendEmailAsync(string toEmail, string subject, string htmlBody, CancellationToken cancellationToken = default);
}

public class EmailService : IEmailService
{
    private readonly EmailSettings _fallbackSettings;
    private readonly ILogger<EmailService> _logger;
    private readonly ISystemSettingService? _settingService;

    public EmailService(
        IOptions<EmailSettings> settings,
        ILogger<EmailService> logger,
        ISystemSettingService? settingService = null)
    {
        _fallbackSettings = settings.Value;
        _logger = logger;
        _settingService = settingService;
    }

    public async Task SendEmailAsync(string toEmail, string subject, string htmlBody, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(toEmail)) return;

        var smtp = _settingService is not null
            ? await _settingService.GetSmtpDecryptedAsync(cancellationToken)
            : new Models.CompanySmtpSettings
            {
                Host = _fallbackSettings.SmtpHost,
                Port = _fallbackSettings.SmtpPort,
                EnableSsl = _fallbackSettings.EnableSsl,
                Username = _fallbackSettings.SmtpUser,
                Password = _fallbackSettings.SmtpPassword,
                FromEmail = _fallbackSettings.FromEmail,
                FromName = _fallbackSettings.FromName,
                EnableEmail = _fallbackSettings.EnableEmail
            };

        if (!smtp.EnableEmail)
        {
            _logger.LogInformation("[DEV EMAIL SKIPPED] To: {To} | Subject: {Subject}", toEmail, subject);
            return;
        }

        try
        {
            using var client = new SmtpClient(smtp.Host, smtp.Port)
            {
                EnableSsl = smtp.EnableSsl,
                Credentials = new NetworkCredential(smtp.Username, smtp.Password)
            };

            using var message = new MailMessage
            {
                From = new MailAddress(smtp.FromEmail, smtp.FromName),
                Subject = subject,
                Body = htmlBody,
                IsBodyHtml = true
            };
            message.To.Add(toEmail);

            await client.SendMailAsync(message, cancellationToken);
            _logger.LogInformation("Email sent to {To} | Subject: {Subject}", toEmail, subject);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to send email to {To} | Subject: {Subject}", toEmail, subject);
            throw;
        }
    }
}

