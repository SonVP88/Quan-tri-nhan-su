using System.Text.Json;

namespace QTNSHRM.Models;

/// <summary>Một bước trên luồng duyệt.</summary>
public class ApprovalNodeRule
{
    public string Id { get; set; } = string.Empty;
    /// <summary>
    /// Người duyệt: DirectManager, Manager:2 (quản lý cấp 2), ManagerChain:3 (lần lượt từ quản lý trực tiếp lên 3 cấp),
    /// DepartmentHead, DepartmentHead:2 (trưởng đơn vị cấp trên), HR, CB, SuperAdmin (Giám đốc), Role:MÃ, User:mã nhân viên, RequesterChoice.
    /// </summary>
    public List<string> Approvers { get; set; } = new();
    /// <summary>All: tất cả đồng ý; Any: một người bất kỳ; Sequential: lần lượt từng người.</summary>
    public string Mode { get; set; } = ApprovalFlow.All;
    /// <summary>Các nhóm điều kiện là "hoặc"; trong một nhóm là "và". Trống nghĩa là luôn cần bước này.</summary>
    public List<List<ApprovalConditionRule>> Conditions { get; set; } = new();
    /// <summary>Không tìm được người duyệt. Skip: tự qua; Admin: cấp quản trị; User:mã nhân viên.</summary>
    public string WhenEmpty { get; set; } = "Admin";
    /// <summary>Người duyệt chính là người gửi. Skip: tự qua; DirectManager hoặc DepartmentHead: chuyển cho người đó.</summary>
    public string WhenRequester { get; set; } = "Skip";
    public bool AllowTransfer { get; set; } = true;
    public bool AllowAddApprover { get; set; } = true;
    public bool AllowReturn { get; set; } = true;
    public bool RequireComment { get; set; }
    public bool RequireSignature { get; set; }
    /// <summary>Các ô người duyệt bước này không nhìn thấy: totalAmount, reason, attachments, bank, extra:mã trường.</summary>
    public List<string> HiddenFields { get; set; } = new();
    /// <summary>Các trường bổ sung người duyệt bước này được sửa (extra:mã trường).</summary>
    public List<string> EditableFields { get; set; } = new();
}

public class ApprovalConditionRule
{
    public string Field { get; set; } = "days"; // days | hours | amount | leaveType | department | extra:mã trường
    public string Op { get; set; } = "gt";      // gt | gte | lt | lte | eq | ne
    public string Value { get; set; } = string.Empty;
}

/// <summary>Ai được gửi mẫu đơn này. Cả ba danh sách trống nghĩa là mọi nhân viên.</summary>
public class ApprovalSubmitScope
{
    public List<int> DepartmentIds { get; set; } = new();
    public List<string> RoleCodes { get; set; } = new();
    public List<int> EmployeeIds { get; set; } = new();

    public bool IsEveryone => DepartmentIds.Count + RoleCodes.Count + EmployeeIds.Count == 0;
}

/// <summary>Quyền của một bước, chép vào đơn lúc gửi để đổi cấu hình không ảnh hưởng đơn đang chạy.</summary>
public record ApprovalStepOptions(
    bool AllowTransfer = true,
    bool AllowAddApprover = true,
    bool AllowReturn = true,
    bool RequireComment = false,
    bool RequireSignature = false,
    IReadOnlyList<string>? HiddenFields = null,
    IReadOnlyList<string>? EditableFields = null)
{
    private static readonly ApprovalStepOptions Default = new();

    public static ApprovalStepOptions Parse(string? json) =>
        string.IsNullOrEmpty(json) ? Default : JsonSerializer.Deserialize<ApprovalStepOptions>(json) ?? Default;

    public string? ToJson() => AllowTransfer && AllowAddApprover && AllowReturn && !RequireComment && !RequireSignature
        && HiddenFields is not { Count: > 0 } && EditableFields is not { Count: > 0 } ? null : JsonSerializer.Serialize(this);
}

public record ApprovalEventDto(
    int Id,
    string Kind,
    int? EmployeeId,
    string ActorName,
    string? ActorAvatarUrl,
    string? Content,
    DateTime CreatedAt);

public record ApprovalCommentRequest(string Content, IReadOnlyList<int>? MentionEmployeeIds = null);

public record AddApprovalCcRequest(IReadOnlyList<int> EmployeeIds, string? Comment = null);

/// <summary>Phần người duyệt nộp kèm khi bấm duyệt.</summary>
public record ApprovalDecisionInput(Dictionary<string, string?>? ExtraFields = null, string? SignatureBase64 = null);

/// <summary>Bước mà người gửi phải tự chọn người duyệt.</summary>
public record ApproverChoiceDto(string NodeId, int StepNumber);

/// <summary>Mẫu đơn mà người đang đăng nhập được gửi.</summary>
public record ApprovalTemplateDto(string RequestType, bool CanSubmit, IReadOnlyList<ApprovalFormFieldRule> FormFields);

public record ApprovalRequestActionsDto(bool CanWithdraw, bool CanRevoke, bool CanModify, bool CanResubmit);

/// <summary>Đổi cấu hình kiểu cũ (danh sách vai trò, ngưỡng ngày, mốc tiền) sang các bước có điều kiện và kiểm tra cấu hình mới.</summary>
public static class ApprovalFlow
{
    public const string All = "All", Any = "Any", Sequential = "Sequential";
    public static readonly string[] FinanceTypes = { "Payment", "Reimbursement", "CashAdvance", "Purchase" };
    /// <summary>Loại đơn sửa được sau khi duyệt, giống Lark: nghỉ phép, công tác và làm từ xa.</summary>
    public static readonly string[] ModifiableTypes = { "Leave", "LEAVE", "WFH", "BusinessTrip", "BUSINESS_TRIP" };

    private static readonly string[] BasicSources = { "DirectManager", "DepartmentHead", "HR", "CB", "SuperAdmin", "Director", "RequesterChoice" };

    public static bool IsValidSource(string? source)
    {
        if (string.IsNullOrWhiteSpace(source)) return false;
        if (BasicSources.Contains(source, StringComparer.OrdinalIgnoreCase)) return true;
        var (kind, value) = Split(source);
        return kind switch
        {
            "Manager" or "ManagerChain" or "DepartmentHead" => int.TryParse(value, out var level) && level is >= 1 and <= 10,
            "User" => int.TryParse(value, out var id) && id > 0,
            "Role" => value.Length > 0,
            _ => false
        };
    }

    public static (string Kind, string Value) Split(string source)
    {
        var i = source.IndexOf(':');
        return i < 0 ? (source, "") : (source[..i], source[(i + 1)..]);
    }

    /// <summary>Các bước của mẫu đơn. Cấu hình lưu kiểu cũ được đổi sang bước có điều kiện tương đương.</summary>
    public static List<ApprovalNodeRule> NodesOf(ApprovalWorkflowRulesSettings rules, ApprovalTemplateRuleItem? template, string requestType)
    {
        // Chỉ Nhân sự được sửa hồ sơ nên đơn cập nhật hồ sơ không đổi người duyệt.
        if (requestType is "ProfileUpdate" or "EMPLOYEE_PROFILE_UPDATE") return new() { FromRole("HR", 0) };
        if (template?.Nodes is { Count: > 0 } nodes) return nodes;
        if (FinanceTypes.Contains(requestType) && rules.FinanceTiers.Any(t => t.Roles.Count > 0)) return FromTiers(rules.FinanceTiers);

        var steps = template?.Steps is { Count: > 0 } configured ? configured : DefaultSteps(requestType);
        var result = steps.Select(FromRole).ToList();
        if (result.Count > 1)
        {
            switch (requestType)
            {
                case "Leave" or "LEAVE":
                    result.Skip(1).ToList().ForEach(n => n.Conditions = When("days", "gt", rules.LeaveManagerMaxDays));
                    break;
                case "OT" or "OVERTIME":
                    result.Skip(1).ToList().ForEach(n => n.Conditions = When("hours", "gt", rules.OtManagerMaxHours));
                    break;
                case "BusinessTrip" or "BUSINESS_TRIP":
                    result.Where(n => n.Approvers.All(IsExecutive)).ToList().ForEach(n => n.Conditions = When("days", "gt", rules.BusinessTripDaysThreshold)
                        .Concat(When("amount", "gt", rules.BusinessTripAmountThreshold)).ToList());
                    break;
            }
        }
        return result;
    }

    private static List<string> DefaultSteps(string requestType) =>
        new ApprovalWorkflowRulesSettings().Templates.FirstOrDefault(t => t.RequestType == requestType)?.Steps ?? new() { "DirectManager" };

    public static bool IsExecutive(string source) => source.Equals("SuperAdmin", StringComparison.OrdinalIgnoreCase) || source.Equals("Director", StringComparison.OrdinalIgnoreCase);

    private static List<List<ApprovalConditionRule>> When(string field, string op, decimal value) =>
        new() { new() { Condition(field, op, value) } };

    private static ApprovalConditionRule Condition(string field, string op, decimal value) =>
        new() { Field = field, Op = op, Value = value.ToString("0.##", System.Globalization.CultureInfo.InvariantCulture) };

    private static ApprovalNodeRule FromRole(string spec, int index)
    {
        var approvers = (spec ?? "").Split('|', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToList();
        var manager = approvers.Contains("DirectManager") || approvers.Contains("DepartmentHead");
        return new ApprovalNodeRule
        {
            Id = $"b{index + 1}",
            Approvers = approvers,
            // Vai trò có nhiều người giữ thì ai duyệt cũng được
            Mode = approvers.Count > 1 ? All : Any,
            WhenEmpty = manager ? "Admin" : "Skip",
            WhenRequester = approvers.Contains("DepartmentHead") ? "DirectManager" : "Skip"
        };
    }

    /// <summary>Gộp các mốc tiền thành một chuỗi bước; vai trò chỉ có ở vài mốc thì thành bước có điều kiện số tiền.</summary>
    private static List<ApprovalNodeRule> FromTiers(List<FinanceTierRule> source)
    {
        var tiers = source.OrderBy(t => t.MaxAmount ?? decimal.MaxValue).ToList();
        var merged = new List<(string Role, List<int> Tiers)>();
        for (var i = 0; i < tiers.Count; i++)
        {
            var cursor = 0;
            foreach (var (role, at) in tiers[i].Roles.Select((r, at) => (r, at)))
            {
                var found = merged.FindIndex(cursor, m => m.Role == role && !m.Tiers.Contains(i));
                if (found < 0)
                {
                    // Chen ngay trước vai trò kế tiếp của mốc này để giữ đúng thứ tự duyệt, không có thì xếp cuối
                    var next = tiers[i].Roles.Skip(at + 1).Select(r => merged.FindIndex(cursor, m => m.Role == r)).Where(x => x >= 0).DefaultIfEmpty(merged.Count).First();
                    merged.Insert(found = next, (role, new List<int>()));
                }
                merged[found].Tiers.Add(i);
                cursor = found + 1;
            }
        }
        return merged.Select((m, index) =>
        {
            var node = FromRole(m.Role, index);
            for (var i = 0; i < m.Tiers.Count && m.Tiers.Count < tiers.Count; i++)
            {
                var from = m.Tiers[i];
                while (i + 1 < m.Tiers.Count && m.Tiers[i + 1] == m.Tiers[i] + 1) i++;
                var group = new List<ApprovalConditionRule>();
                if (from > 0) group.Add(Condition("amount", "gt", tiers[from - 1].MaxAmount!.Value));
                if (m.Tiers[i] < tiers.Count - 1 && tiers[m.Tiers[i]].MaxAmount is { } max) group.Add(Condition("amount", "lte", max));
                node.Conditions.Add(group);
            }
            return node;
        }).ToList();
    }

    /// <summary>Bản cấu hình đầy đủ để màn hình cài đặt hiển thị: mọi mẫu đơn đều có danh sách bước.</summary>
    public static ApprovalWorkflowRulesSettings Expand(ApprovalWorkflowRulesSettings rules)
    {
        foreach (var known in new ApprovalWorkflowRulesSettings().Templates)
            if (!rules.Templates.Any(t => t.RequestType == known.RequestType)) rules.Templates.Add(known);
        foreach (var template in rules.Templates)
        {
            // Kiểu cũ: đơn nghỉ ngắn không qua Nhân sự thì Nhân sự nhận bản sao
            if (template is { Nodes: null, RequestType: "Leave" } && template.AutoCcRoles?.Contains("HR") != true)
                template.AutoCcRoles = (template.AutoCcRoles ?? new()).Append("HR").ToList();
            template.Nodes = NodesOf(rules, template, template.RequestType);
        }
        rules.DedupMode = DedupOf(rules);
        return rules;
    }

    /// <summary>First: đã duyệt một lần thì các bước sau tự qua; Consecutive: chỉ khi hai bước liền nhau; None: luôn duyệt tay.</summary>
    public static string DedupOf(ApprovalWorkflowRulesSettings rules) =>
        rules.DedupMode is "First" or "Consecutive" or "None" ? rules.DedupMode : rules.AutoMergeDuplicateApprover ? "First" : "None";

    public static void Validate(ApprovalWorkflowRulesSettings rules)
    {
        if (rules.DedupMode is not (null or "First" or "Consecutive" or "None"))
            throw new Common.AppException("Cách xử lý người duyệt trùng không hợp lệ.");
        foreach (var template in rules.Templates)
        {
            if (template.RevokeWithinDays is < 0 or > 3650 || template.ModifyWithinDays is < 0 or > 3650)
                throw new Common.AppException("Số ngày được hủy hoặc sửa đơn phải từ 0 trở lên.");
            if (template.Nodes is null) continue;
            if (template.Nodes.Count == 0) throw new Common.AppException("Mỗi mẫu đơn phải có ít nhất một bước duyệt.");
            for (var i = 0; i < template.Nodes.Count; i++)
            {
                var node = template.Nodes[i];
                var name = $"Bước {i + 1} của mẫu đơn {template.RequestType}";
                if (string.IsNullOrWhiteSpace(node.Id)) node.Id = Guid.NewGuid().ToString("N")[..8];
                if (template.Nodes.Take(i).Any(n => n.Id == node.Id)) throw new Common.AppException($"{name} bị trùng mã, vui lòng xóa và thêm lại.");
                if (node.Approvers.Count == 0 || !node.Approvers.All(IsValidSource)) throw new Common.AppException($"{name} phải có ít nhất một người duyệt hợp lệ.");
                if (node.Approvers.Count > 1 && node.Approvers.Contains("RequesterChoice")) throw new Common.AppException($"{name}: bước để người gửi tự chọn không ghép với người duyệt khác.");
                if (node.Mode is not (All or Any or Sequential)) throw new Common.AppException($"{name} có cách duyệt không hợp lệ.");
                if (node.WhenEmpty is not ("Skip" or "Admin") && !(node.WhenEmpty.StartsWith("User:") && IsValidSource(node.WhenEmpty)))
                    throw new Common.AppException($"{name}: chưa chọn người duyệt thay khi không tìm được người duyệt.");
                if (node.WhenRequester is not ("Skip" or "DirectManager" or "DepartmentHead")) throw new Common.AppException($"{name} có cách xử lý người gửi không hợp lệ.");
                foreach (var c in node.Conditions.SelectMany(g => g))
                {
                    var numeric = c.Field is "days" or "hours" or "amount";
                    if (!numeric && c.Field is not ("leaveType" or "department") && !c.Field.StartsWith("extra:")) throw new Common.AppException($"{name} có điều kiện không hợp lệ.");
                    if (string.IsNullOrWhiteSpace(c.Value)) throw new Common.AppException($"{name} có điều kiện chưa nhập giá trị.");
                    if (c.Op is not ("gt" or "gte" or "lt" or "lte" or "eq" or "ne")) throw new Common.AppException($"{name} có phép so sánh không hợp lệ.");
                    if ((numeric || c.Op is not ("eq" or "ne")) && !TryNumber(c.Value, out _)) throw new Common.AppException($"{name}: giá trị so sánh phải là số.");
                }
                node.Conditions.RemoveAll(g => g.Count == 0);
            }
        }
    }

    public static bool TryNumber(string? text, out decimal value) =>
        decimal.TryParse(text, System.Globalization.NumberStyles.Number, System.Globalization.CultureInfo.InvariantCulture, out value);
}
