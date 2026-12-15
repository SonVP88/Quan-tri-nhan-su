using System.Text.Json;
using FluentValidation;

namespace QTNSHRM.Models;

public class CompanyProfileSettings
{
    public string CompanyName { get; set; } = "CÔNG TY CỔ PHẦN CÔNG NGHỆ QTNSHRM";
    public string TaxCode { get; set; } = "0109998888";
    public string Address { get; set; } = "Tầng 12, Tòa nhà TechHub, Cầu Giấy, Hà Nội";
    public string LogoUrl { get; set; } = "";
    public string Hotline { get; set; } = "1900 6868";
}

public class CompanySmtpSettings
{
    public string Host { get; set; } = "smtp.gmail.com";
    public int Port { get; set; } = 587;
    public bool EnableSsl { get; set; } = true;
    public string Username { get; set; } = "";
    public string Password { get; set; } = "";
    public string FromEmail { get; set; } = "no-reply@qtnshrm.vn";
    public string FromName { get; set; } = "QTNSHRM Enterprise";
    public bool EnableEmail { get; set; } = false;
    public bool NotifyOnPayslip { get; set; } = true;
    public bool NotifyOnContractExpiry { get; set; } = true;
    public bool NotifyOnApproval { get; set; } = true;
}

public class HolidayRuleItem
{
    public string Date { get; set; } = string.Empty; // yyyy-MM-dd
    public string Name { get; set; } = string.Empty;
}

public class AttendanceRulesSettings
{
    public bool RequireFaceMatch { get; set; } = true;
    public bool RequireLivenessCheck { get; set; } = true;
    public decimal FaceMatchThreshold { get; set; } = 80m;
    public bool RequireOfficeWifi { get; set; } = true;
    public bool AllowWfhBypassWifi { get; set; } = true;
    public decimal StandardHoursPerDay { get; set; } = 8m;
    public int AnnualLeaveSeniorityYears { get; set; } = 5;
    public decimal MaxLeaveCarryOverDays { get; set; } = 5m;
    public string CarryOverExpireMonthDay { get; set; } = "03-31";
    public List<HolidayRuleItem> Holidays { get; set; } = new();
}

public class ApprovalTemplateRuleItem
{
    public string RequestType { get; set; } = string.Empty;
    public bool IsEnabled { get; set; } = true;
}

public class FinanceTierRule
{
    public decimal? MaxAmount { get; set; }
    public List<string> Roles { get; set; } = new();
}

public class ApprovalWorkflowRulesSettings
{
    public List<ApprovalTemplateRuleItem> Templates { get; set; } = new()
    {
        new() { RequestType = "Leave", IsEnabled = true },
        new() { RequestType = "OT", IsEnabled = true },
        new() { RequestType = "LateEarly", IsEnabled = true },
        new() { RequestType = "AttendanceFix", IsEnabled = true },
        new() { RequestType = "WFH", IsEnabled = true },
        new() { RequestType = "BusinessTrip", IsEnabled = true },
        new() { RequestType = "Payment", IsEnabled = true },
        new() { RequestType = "Reimbursement", IsEnabled = true },
        new() { RequestType = "CashAdvance", IsEnabled = true },
        new() { RequestType = "Recruitment", IsEnabled = true },
        new() { RequestType = "Resignation", IsEnabled = true },
        new() { RequestType = "Purchase", IsEnabled = true },
        new() { RequestType = "General", IsEnabled = true }
    };
    public int LeaveManagerMaxDays { get; set; } = 2;
    public decimal OtManagerMaxHours { get; set; } = 4m;
    public decimal BusinessTripAmountThreshold { get; set; } = 5_000_000m;
    public int BusinessTripDaysThreshold { get; set; } = 3;
    public List<FinanceTierRule> FinanceTiers { get; set; } = new()
    {
        new() { MaxAmount = 5_000_000m, Roles = new() { "DirectManager", "CB" } },
        new() { MaxAmount = 20_000_000m, Roles = new() { "DirectManager", "CB", "HR" } },
        new() { MaxAmount = null, Roles = new() { "DirectManager", "CB", "SuperAdmin" } }
    };
    public bool AllowDelegation { get; set; } = true;
    public bool AutoMergeDuplicateApprover { get; set; } = true;
}

public class TaxBracketRule
{
    public decimal From { get; set; }
    public decimal? To { get; set; }
    public decimal Rate { get; set; } // % e.g. 5, 10, 15...
}

public class AllowanceTemplateRule
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public decimal DefaultAmount { get; set; }
    public bool IsTaxExempt { get; set; }
}

public class PayrollRulesSettings
{
    public decimal SocialInsuranceRate { get; set; } = 8m;
    public decimal HealthInsuranceRate { get; set; } = 1.5m;
    public decimal UnemploymentInsuranceRate { get; set; } = 1m;
    public decimal SocialInsuranceEmployerRate { get; set; } = 17.5m;
    public decimal HealthInsuranceEmployerRate { get; set; } = 3m;
    public decimal UnemploymentInsuranceEmployerRate { get; set; } = 1m;
    public decimal SocialInsuranceCap { get; set; } = 46_800_000m;
    public decimal UnemploymentInsuranceCap { get; set; } = 99_200_000m;
    public decimal PersonalDeduction { get; set; } = 11_000_000m;
    public decimal DependentDeduction { get; set; } = 4_400_000m;
    public decimal ProbationDefaultRate { get; set; } = 85m;
    public decimal FlatTaxThreshold { get; set; } = 2_000_000m;
    public decimal FlatTaxRate { get; set; } = 10m;
    public decimal OtWeekdayRate { get; set; } = 150m;
    public decimal OtWeekendRate { get; set; } = 200m;
    public decimal OtHolidayRate { get; set; } = 300m;
    public bool RequireMultiLevelApproval { get; set; } = true;
    public List<TaxBracketRule> TaxBrackets { get; set; } = new()
    {
        new() { From = 0m, To = 5_000_000m, Rate = 5m },
        new() { From = 5_000_000m, To = 10_000_000m, Rate = 10m },
        new() { From = 10_000_000m, To = 18_000_000m, Rate = 15m },
        new() { From = 18_000_000m, To = 32_000_000m, Rate = 20m },
        new() { From = 32_000_000m, To = 52_000_000m, Rate = 25m },
        new() { From = 52_000_000m, To = 80_000_000m, Rate = 30m },
        new() { From = 80_000_000m, To = null, Rate = 35m }
    };
    public List<AllowanceTemplateRule> AllowanceTemplates { get; set; } = new();
}

public class AutomationRulesSettings
{
    public List<int> ContractExpiryAlertDays { get; set; } = new() { 30, 15, 7 };
    public int ProbationReviewAlertDaysBefore { get; set; } = 7;
    public int DailyJobHour { get; set; } = 8;
    public bool AutoDisableAccountOnResign { get; set; } = true;
    public bool ForceChangePasswordFirstLogin { get; set; } = true;
}

public record SystemSettingItemDto(
    string SettingKey,
    string Category,
    JsonElement Value,
    string? Description,
    DateTime UpdatedAt
);

public record PublicSystemSettingsDto(
    CompanyProfileSettings Company,
    bool RequireFaceMatch,
    bool RequireLivenessCheck,
    decimal FaceMatchThreshold,
    IReadOnlyList<ApprovalTemplateRuleItem> ApprovalTemplates,
    IReadOnlyList<string>? EnabledAiSkills = null
);

public record TestSmtpRequest(string ToEmail);

public record AdminRoleDto(
    int Id,
    string RoleCode,
    string RoleName,
    string? Description,
    IReadOnlyList<string> Permissions,
    string DataScope,
    bool IsActive
);

public record UpsertRoleRequest(
    string RoleCode,
    string RoleName,
    string? Description,
    IReadOnlyList<string> Permissions,
    string DataScope = "Self"
);

public class TestSmtpRequestValidator : AbstractValidator<TestSmtpRequest>
{
    public TestSmtpRequestValidator()
    {
        RuleFor(x => x.ToEmail)
            .NotEmpty().WithMessage("Email nhận thử nghiệm không được để trống.")
            .EmailAddress().WithMessage("Email nhận thử nghiệm không đúng định dạng.");
    }
}

public class UpsertRoleRequestValidator : AbstractValidator<UpsertRoleRequest>
{
    public UpsertRoleRequestValidator()
    {
        RuleFor(x => x.RoleCode).NotEmpty().MaximumLength(50).WithMessage("Mã vai trò không hợp lệ.");
        RuleFor(x => x.RoleName).NotEmpty().MaximumLength(100).WithMessage("Tên vai trò không hợp lệ.");
        RuleFor(x => x.DataScope)
            .Must(s => s is "All" or "DepartmentSubtree" or "Self")
            .WithMessage("DataScope chỉ chấp nhận All, DepartmentSubtree hoặc Self.");
    }
}

