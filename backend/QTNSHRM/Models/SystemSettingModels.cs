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
    public string DefaultLanguage { get; set; } = "vi";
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
    /// <summary>All: chuyển hết phép dư (gộp tối đa 3 năm) | Limited: tối đa MaxLeaveCarryOverDays | None: không chuyển.</summary>
    public string LeaveCarryOverMode { get; set; } = "All";
    /// <summary>Chỉ dùng khi LeaveCarryOverMode là Limited.</summary>
    public decimal MaxLeaveCarryOverDays { get; set; } = 5m;
    /// <summary>Never: không có hạn dùng | Date: dùng đến hết CarryOverExpireMonthDay của năm mới.</summary>
    public string CarryOverExpiry { get; set; } = "Never";
    public string CarryOverExpireMonthDay { get; set; } = "03-31";
    public decimal OtMaxHoursPerDay { get; set; } = 4m;
    public decimal OtMaxHoursPerMonth { get; set; } = 40m;
    public bool OtRequireBeforehand { get; set; } = false;
    public int CompOffExpiryDays { get; set; } = 90;
    public bool RequireClockOutOnPartialLeave { get; set; } = true;
    public decimal HoursPerWorkDay { get; set; } = 8m;
    public string MorningShiftEnd { get; set; } = "12:00";
    public string AfternoonShiftStart { get; set; } = "13:30";
    public List<HolidayRuleItem> Holidays { get; set; } = new();
}

public class ApprovalTemplateRuleItem
{
    public string RequestType { get; set; } = string.Empty;
    public bool IsEnabled { get; set; } = true;
    public List<string>? Steps { get; set; }
    public List<string>? AutoCcRoles { get; set; }
    public List<ApprovalFormFieldRule>? FormFields { get; set; }
    /// <summary>Các bước duyệt. Khi có thì thay cho Steps, ngưỡng ngày và mốc tiền kiểu cũ.</summary>
    public List<ApprovalNodeRule>? Nodes { get; set; }
    public ApprovalSubmitScope? SubmitScope { get; set; }
    /// <summary>Các ô người nhận bản sao không nhìn thấy.</summary>
    public List<string>? CcHiddenFields { get; set; }
    public bool AllowWithdraw { get; set; } = true;
    public bool AllowRevoke { get; set; } = true;
    /// <summary>Số ngày sau khi duyệt còn được xin hủy. 0 là không giới hạn.</summary>
    public int RevokeWithinDays { get; set; }
    public bool AllowModify { get; set; } = true;
    /// <summary>Số ngày sau khi duyệt còn được sửa đơn. 0 là không giới hạn.</summary>
    public int ModifyWithinDays { get; set; }
}

public class ApprovalFormFieldRule
{
    public string Key { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    public string FieldType { get; set; } = "text"; // text | textarea | number | date | select | checkbox
    public bool Required { get; set; }
    public List<string> Options { get; set; } = new();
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
        new() { RequestType = "Leave", IsEnabled = true, Steps = new() { "DirectManager", "HR" }, AutoCcRoles = new() { "HR" } },
        new() { RequestType = "OT", IsEnabled = true, Steps = new() { "DirectManager", "HR" }, AutoCcRoles = new() },
        new() { RequestType = "LateEarly", IsEnabled = true, Steps = new() { "DirectManager", "HR" }, AutoCcRoles = new() },
        new() { RequestType = "AttendanceFix", IsEnabled = true, Steps = new() { "DirectManager", "HR" }, AutoCcRoles = new() },
        new() { RequestType = "FaceCheck", IsEnabled = true, Steps = new() { "DirectManager" }, AutoCcRoles = new() },
        new() { RequestType = "WFH", IsEnabled = true, Steps = new() { "DirectManager" }, AutoCcRoles = new() { "HR" } },
        new() { RequestType = "BusinessTrip", IsEnabled = true, Steps = new() { "DirectManager", "HR", "SuperAdmin" }, AutoCcRoles = new() { "CB" } },
        new() { RequestType = "Payment", IsEnabled = true, Steps = new() { "DirectManager", "CB" }, AutoCcRoles = new() },
        new() { RequestType = "Reimbursement", IsEnabled = true, Steps = new() { "DirectManager", "CB" }, AutoCcRoles = new() },
        new() { RequestType = "CashAdvance", IsEnabled = true, Steps = new() { "DirectManager", "CB" }, AutoCcRoles = new() },
        new() { RequestType = "Recruitment", IsEnabled = true, Steps = new() { "DirectManager", "HR", "SuperAdmin" }, AutoCcRoles = new() },
        new() { RequestType = "Resignation", IsEnabled = true, Steps = new() { "DirectManager", "HR", "SuperAdmin" }, AutoCcRoles = new() },
        new() { RequestType = "ProfileUpdate", IsEnabled = true, Steps = new() { "HR" }, AutoCcRoles = new() },
        new() { RequestType = "Purchase", IsEnabled = true, Steps = new() { "DirectManager", "CB" }, AutoCcRoles = new() },
        new() { RequestType = "General", IsEnabled = true, Steps = new() { "DirectManager" }, AutoCcRoles = new() }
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
    /// <summary>Số ngày làm việc chờ duyệt trước khi chuyển lên cấp trên. 0 là tắt.</summary>
    public int EscalateAfterDays { get; set; } = 3;
    public bool AllowDelegation { get; set; } = true;
    /// <summary>Cấu hình kiểu cũ, chỉ dùng khi chưa có DedupMode.</summary>
    public bool AutoMergeDuplicateApprover { get; set; } = true;
    public string? DedupMode { get; set; }

    /// <summary>
    /// Auto-trigger sau khi đơn đi đến trạng thái cuối.
    /// Hiện hỗ trợ Event: Approved | Rejected | Withdrawn; Action: NotifyRoles.
    /// </summary>
    public List<ApprovalAutoTriggerRule> AutoTriggers { get; set; } = new();
}

public class ApprovalAutoTriggerRule
{
    public string Event { get; set; } = "Approved";
    public string Action { get; set; } = "NotifyRoles";
    public List<string> Roles { get; set; } = new();
    public string? Message { get; set; }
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
    public decimal InsuranceMinWorkDays { get; set; } = 14m;
    public decimal NetVarianceWarningPercent { get; set; } = 25m;
    public bool RequireLockedAttendance { get; set; } = true;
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
    public bool AutoOnboardingChecklist { get; set; } = true;
    public bool AutoOffboardingOnResign { get; set; } = true;
    public bool AutoExpireContracts { get; set; } = true;
    public int ProbationDays { get; set; } = 60;
    public List<PositionProbationRule> ProbationDaysByPosition { get; set; } = new();
    public List<LifecycleTemplateItem> LifecycleTemplates { get; set; } = LifecycleTemplateItem.Defaults();

    public int GetProbationDays(int positionId) =>
        ProbationDaysByPosition.FirstOrDefault(r => r.PositionId == positionId)?.Days ?? ProbationDays;
}

public class PositionProbationRule
{
    public int PositionId { get; set; }
    public int Days { get; set; }
}

/// <summary>Một việc mẫu trong quy trình nhận việc hoặc nghỉ việc.</summary>
public class LifecycleTemplateItem
{
    public static readonly string[] WorkflowTypes = { "Onboarding", "Offboarding" };
    public static readonly string[] AssigneeRoles = { "Employee", "Manager", "HR", "IT", "CB" };

    public string WorkflowType { get; set; } = "Onboarding";
    public string Title { get; set; } = string.Empty;
    /// <summary>Employee | Manager | HR | IT | CB</summary>
    public string AssigneeRole { get; set; } = "HR";
    /// <summary>Số ngày so với ngày nhận việc hoặc ngày làm việc cuối. Số âm nghĩa là trước ngày đó.</summary>
    public int DueDays { get; set; }

    public static List<LifecycleTemplateItem> Defaults() => new()
    {
        new() { WorkflowType = "Onboarding", Title = "Cấp máy tính xách tay và tài khoản email", AssigneeRole = "IT", DueDays = 0 },
        new() { WorkflowType = "Onboarding", Title = "Hoàn thiện hồ sơ nhân sự và hợp đồng", AssigneeRole = "HR", DueDays = 3 },
        new() { WorkflowType = "Onboarding", Title = "Học nội quy và văn hóa công ty", AssigneeRole = "Employee", DueDays = 5 },
        new() { WorkflowType = "Onboarding", Title = "Đặt mục tiêu thử việc", AssigneeRole = "Manager", DueDays = 7 },
        new() { WorkflowType = "Offboarding", Title = "Bàn giao công việc và tài liệu", AssigneeRole = "Employee", DueDays = -1 },
        new() { WorkflowType = "Offboarding", Title = "Nhận bàn giao và phân công lại công việc", AssigneeRole = "Manager", DueDays = 0 },
        new() { WorkflowType = "Offboarding", Title = "Phỏng vấn nghỉ việc", AssigneeRole = "HR", DueDays = -1 },
        new() { WorkflowType = "Offboarding", Title = "Thu hồi thiết bị, thẻ từ và quyền truy cập", AssigneeRole = "IT", DueDays = 0 },
        new() { WorkflowType = "Offboarding", Title = "Chốt công, phép còn lại và lương cuối", AssigneeRole = "CB", DueDays = 7 }
    };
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
    IReadOnlyList<string>? EnabledAiSkills = null,
    string? BotName = null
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
            .WithMessage("Phạm vi dữ liệu chỉ nhận: toàn công ty, phòng ban và nhánh con, hoặc chỉ bản thân.");
    }
}
