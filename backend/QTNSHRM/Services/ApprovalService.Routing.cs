using System.Globalization;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Data;
using QTNSHRM.Models;

namespace QTNSHRM.Services;

/// <summary>Từ cấu hình các bước và nội dung đơn, tìm ra ai duyệt ở từng bước.</summary>
public partial class ApprovalService
{
    /// <summary>Phần nội dung đơn dùng để xét điều kiện của từng bước.</summary>
    private sealed record RoutingInput(
        string RequestType,
        decimal? Amount = null,
        decimal? Days = null,
        decimal? Hours = null,
        string? LeaveTypeCode = null,
        IReadOnlyDictionary<string, string?>? ExtraFields = null,
        IReadOnlyDictionary<string, List<int>>? ChosenApprovers = null,
        int? OptionalSecondApproverId = null);

    private sealed record PlannedStep(int StepOrder, int ApproverId, string StepRole, string Mode, ApprovalStepOptions Options);

    private sealed record RoutingPlan(List<PlannedStep> Steps, List<int> CcUserIds, List<ApproverChoiceDto> Choices);

    private static string NormalizeType(string type) => type switch
    {
        "LEAVE" => "Leave",
        "OVERTIME" => "OT",
        "ATTENDANCE_EXPLANATION" => "AttendanceFix",
        "BUSINESS_TRIP" => "BusinessTrip",
        "EMPLOYEE_PROFILE_UPDATE" => "ProfileUpdate",
        _ => type
    };

    private static ApprovalTemplateRuleItem? TemplateOf(ApprovalWorkflowRulesSettings rules, string requestType) =>
        rules.Templates.FirstOrDefault(t => string.Equals(t.RequestType, NormalizeType(requestType), StringComparison.OrdinalIgnoreCase));

    private async Task<RoutingPlan> BuildRoutingPlanAsync(
        Employee requester,
        RoutingInput input,
        CancellationToken ct,
        ApprovalWorkflowRulesSettings? draftRules = null,
        List<string>? notes = null)
    {
        var rules = draftRules ?? await GetWorkflowRulesAsync(ct);
        var type = NormalizeType(input.RequestType);
        var template = TemplateOf(rules, type);
        var defaults = new ApprovalWorkflowRulesSettings().Templates.FirstOrDefault(t => t.RequestType == type);
        var nodes = ApprovalFlow.NodesOf(rules, template is { Nodes.Count: > 0 } or { Steps.Count: > 0 } ? template : defaults, type);
        if (type == "General" && input.OptionalSecondApproverId is > 0 and var second && second != requester.Id)
            nodes = nodes.Append(new ApprovalNodeRule { Id = "second", Approvers = new() { $"User:{second}" }, WhenEmpty = "Skip" }).ToList();

        var directory = await LoadDirectoryAsync(nodes, template, ct);
        var delegates = await LoadDelegatesAsync(rules, ct);
        var departments = directory.DepartmentLine(requester.DepartmentId).ToHashSet();

        var plan = new RoutingPlan(new(), new(), new());
        var dedup = ApprovalFlow.DedupOf(rules);
        // Những người chắc chắn đã duyệt trước đó: bước chỉ có một người, hoặc bước cần tất cả đồng ý
        var certain = new HashSet<int>();
        var lastGroup = new HashSet<int>();
        var order = 0;

        foreach (var (node, index) in nodes.Select((n, i) => (n, i)))
        {
            var label = StepRoleLabel(string.Join("|", node.Approvers));
            if (!Applies(node, input, departments))
            {
                notes?.Add($"Không cần {label}: bước này chỉ dành cho đơn có {await DescribeConditionsAsync(node, directory, template, ct)}.");
                continue;
            }

            var found = new List<(int Id, string Role)>();
            if (node.Approvers.Contains("RequesterChoice"))
            {
                plan.Choices.Add(new ApproverChoiceDto(node.Id, index + 1));
                var chosen = input.ChosenApprovers?.GetValueOrDefault(node.Id) ?? new();
                found.AddRange(chosen.Where(id => id != requester.Id && directory.IsActive(id)).Select(id => (id, "RequesterChoice")));
                if (found.Count == 0)
                {
                    notes?.Add($"Bước {index + 1}: người gửi tự chọn người duyệt.");
                    continue;
                }
            }
            else
            {
                foreach (var source in node.Approvers) found.AddRange(directory.Resolve(source, requester));
                var hadRequester = found.RemoveAll(f => f.Id == requester.Id) > 0;
                if (found.Count == 0 && hadRequester)
                {
                    if (node.WhenRequester == "Skip")
                    {
                        notes?.Add($"Bỏ qua bước {label} vì người duyệt chính là người gửi đơn.");
                        continue;
                    }
                    found.AddRange(directory.Resolve(node.WhenRequester, requester).Where(f => f.Id != requester.Id));
                    if (found.Count == 0 && directory.Fallback(requester) is { } upper) found.Add(upper);
                    if (found.Count > 0) notes?.Add($"Bước {label}: người duyệt chính là người gửi đơn nên chuyển cho {StepRoleLabel(found[0].Role)}.");
                }
                else if (found.Count == 0)
                {
                    if (node.WhenEmpty == "Skip")
                    {
                        notes?.Add($"Bỏ qua bước {label}: không có ai giữ vị trí này.");
                        continue;
                    }
                    if (node.WhenEmpty.StartsWith("User:")) found.AddRange(directory.Resolve(node.WhenEmpty, requester).Where(f => f.Id != requester.Id));
                    if (found.Count == 0 && directory.Fallback(requester) is { } upper) found.Add(upper);
                    if (found.Count > 0) notes?.Add($"Bước {label} không có ai giữ vị trí này nên chuyển cho {StepRoleLabel(found[0].Role)}.");
                }
                else if (hadRequester) notes?.Add($"Bước {label}: bỏ người gửi đơn ra khỏi danh sách duyệt.");
            }

            var people = found
                .Select(f => delegates.TryGetValue(f.Id, out var to) && to != requester.Id ? (Id: to, Role: $"{f.Role} (Ủy quyền)") : f)
                .DistinctBy(f => f.Id)
                .ToList();
            if (people.Count == 0) continue;

            var options = new ApprovalStepOptions(node.AllowTransfer, node.AllowAddApprover, node.AllowReturn, node.RequireComment, node.RequireSignature,
                node.HiddenFields.Count > 0 ? node.HiddenFields : null, node.EditableFields.Count > 0 ? node.EditableFields : null);
            var inTurn = node.Mode == ApprovalFlow.Sequential || node.Approvers.Any(a => a.StartsWith("ManagerChain", StringComparison.OrdinalIgnoreCase));
            var groups = inTurn ? people.Select(p => new[] { p }.ToList()).ToList() : new List<List<(int Id, string Role)>> { people };
            foreach (var group in groups)
            {
                if (group.Count == 1 && !node.RequireSignature
                    && (dedup == "First" ? certain : dedup == "Consecutive" ? lastGroup : new HashSet<int>()).Contains(group[0].Id))
                {
                    notes?.Add($"Gộp bước {StepRoleLabel(group[0].Role)} vào bước trước vì cùng một người duyệt.");
                    continue;
                }
                order++;
                var mode = node.Mode == ApprovalFlow.Any && group.Count > 1 ? ApprovalFlow.Any : ApprovalFlow.All;
                plan.Steps.AddRange(group.Select(p => new PlannedStep(order, p.Id, p.Role.Length > 50 ? p.Role[..50] : p.Role, mode, options)));
                lastGroup = mode == ApprovalFlow.All ? group.Select(p => p.Id).ToHashSet() : new();
                certain.UnionWith(lastGroup);
            }
        }

        if (plan.Steps.Count == 0 && (plan.Choices.Count == 0 || input.ChosenApprovers is not null))
        {
            // Không để đơn tự duyệt khi mọi bước đều bị bỏ qua
            if (directory.Fallback(requester, managers: false) is { } last)
                plan.Steps.Add(new PlannedStep(1, last.Id, last.Role, ApprovalFlow.All, new ApprovalStepOptions()));
            notes?.Add("Không tìm được người duyệt theo cấu hình nên đơn chuyển cho cấp quản trị.");
        }

        // Đơn nghỉ ngắn theo cấu hình kiểu cũ không qua Nhân sự thì Nhân sự luôn nhận bản sao
        var ccRoles = (template?.AutoCcRoles ?? defaults?.AutoCcRoles ?? new()).ToList();
        if (type == "Leave" && template?.Nodes is null && (input.Days ?? 1m) <= rules.LeaveManagerMaxDays) ccRoles.Add("HR");
        plan.CcUserIds.AddRange(ccRoles.SelectMany(directory.UsersOf).Where(u => u.EmployeeId != requester.Id).Select(u => u.UserId).Distinct());
        return plan;
    }

    private static bool Applies(ApprovalNodeRule node, RoutingInput input, IReadOnlySet<int> departments) =>
        node.Conditions.Count == 0 || node.Conditions.Any(group => group.All(c => Matches(c, input, departments)));

    private static bool Matches(ApprovalConditionRule c, RoutingInput input, IReadOnlySet<int> departments)
    {
        switch (c.Field)
        {
            case "department":
                var inside = int.TryParse(c.Value, out var id) && departments.Contains(id);
                return c.Op == "ne" ? !inside : inside;
            case "leaveType":
                var same = string.Equals(c.Value, input.LeaveTypeCode, StringComparison.OrdinalIgnoreCase);
                return c.Op == "ne" ? !same : same;
        }
        string? text = null;
        if (c.Field.StartsWith("extra:")) input.ExtraFields?.TryGetValue(c.Field[6..], out text);
        else text = (c.Field switch { "days" => input.Days, "hours" => input.Hours, _ => input.Amount } ?? 0m).ToString(CultureInfo.InvariantCulture);

        if (ApprovalFlow.TryNumber(text, out var left) && ApprovalFlow.TryNumber(c.Value, out var right))
            return c.Op switch { "gt" => left > right, "gte" => left >= right, "lt" => left < right, "lte" => left <= right, "ne" => left != right, _ => left == right };
        var equal = string.Equals(text?.Trim(), c.Value.Trim(), StringComparison.OrdinalIgnoreCase);
        return c.Op == "eq" ? equal : c.Op == "ne" && !equal;
    }

    private async Task<string> DescribeConditionsAsync(ApprovalNodeRule node, CompanyDirectory directory, ApprovalTemplateRuleItem? template, CancellationToken ct)
    {
        var groups = new List<string>();
        foreach (var group in node.Conditions)
        {
            var parts = new List<string>();
            foreach (var c in group)
            {
                ApprovalFlow.TryNumber(c.Value, out var number);
                var (name, value) = c.Field switch
                {
                    "days" => ("số ngày", $"{number:0.##} ngày"),
                    "hours" => ("số giờ", $"{number:0.##} giờ"),
                    "amount" => ("số tiền", Vnd(number)),
                    "department" => ("phòng ban", int.TryParse(c.Value, out var id) ? directory.DepartmentName(id) : c.Value),
                    "leaveType" => ("loại nghỉ", await _dbContext.LeaveTypeConfigs.AsNoTracking().Where(x => x.Code == c.Value).Select(x => x.NameVi).FirstOrDefaultAsync(ct) ?? c.Value),
                    _ => ($"\"{template?.FormFields?.FirstOrDefault(f => $"extra:{f.Key}" == c.Field)?.Label ?? c.Field[6..]}\"", c.Value)
                };
                var op = c.Op switch { "gt" => "trên", "gte" => "từ", "lt" => "dưới", "lte" => "đến", "ne" => "khác", _ => "là" };
                parts.Add($"{name} {op} {value}");
            }
            groups.Add(string.Join(" và ", parts));
        }
        return string.Join(", hoặc ", groups);
    }

    private async Task<Dictionary<int, int>> LoadDelegatesAsync(ApprovalWorkflowRulesSettings rules, CancellationToken ct)
    {
        if (!rules.AllowDelegation) return new();
        var today = DateOnly.FromDateTime(VietnamTimeHelper.Now());
        var active = await _dbContext.ApprovalDelegations.AsNoTracking()
            .Where(d => d.IsActive && d.StartDate <= today && today <= d.EndDate && d.FromUser.EmployeeId != null && d.ToUser.EmployeeId != null)
            .OrderBy(d => d.Id)
            .Select(d => new { From = d.FromUser.EmployeeId!.Value, To = d.ToUser.EmployeeId!.Value })
            .ToListAsync(ct);
        return active.GroupBy(d => d.From).ToDictionary(g => g.Key, g => g.Last().To);
    }

    private sealed record DirectoryEmployee(int Id, int? ManagerId, int DepartmentId, string Status);
    private sealed record DirectoryUser(int UserId, int EmployeeId, List<string> Roles);
    private sealed record DirectoryDepartment(int Id, string Name, int? ParentId, int? ManagerId);

    /// <summary>Sơ đồ tổ chức và người giữ vai trò, nạp một lần cho mỗi lần tính luồng duyệt.</summary>
    private sealed record CompanyDirectory(
        Dictionary<int, DirectoryEmployee> Employees,
        Dictionary<int, DirectoryDepartment> Departments,
        List<DirectoryUser> Users,
        Dictionary<string, string> RoleNames)
    {
        public bool IsActive(int employeeId) => Employees.TryGetValue(employeeId, out var e) && e.Status != "Resigned";

        public string DepartmentName(int id) => Departments.GetValueOrDefault(id)?.Name ?? $"#{id}";

        /// <summary>Phòng ban và các đơn vị cấp trên của nó.</summary>
        public IEnumerable<int> DepartmentLine(int departmentId)
        {
            var seen = new HashSet<int>();
            for (int? id = departmentId; id.HasValue && seen.Add(id.Value); id = Departments.GetValueOrDefault(id.Value)?.ParentId)
                yield return id.Value;
        }

        private List<int> ManagersOf(Employee requester)
        {
            var result = new List<int>();
            var seen = new HashSet<int> { requester.Id };
            for (var id = requester.ManagerId; id.HasValue && seen.Add(id.Value); id = Employees.GetValueOrDefault(id.Value)?.ManagerId)
                if (IsActive(id.Value)) result.Add(id.Value);
            return result;
        }

        private bool HasDirector => Users.Any(u => u.Roles.Contains(UserAccessResolver.Director));

        /// <summary>Công ty chưa gán Giám đốc thì tài khoản quản trị cũ giữ vai trò này.</summary>
        private string ExecutiveCode => HasDirector ? UserAccessResolver.Director : UserAccessResolver.SuperAdmin;

        public IEnumerable<DirectoryUser> UsersOf(string role)
        {
            var code = ApprovalFlow.IsExecutive(role) ? ExecutiveCode : role;
            return Users.Where(u => u.Roles.Contains(code, StringComparer.OrdinalIgnoreCase) && IsActive(u.EmployeeId));
        }

        public IEnumerable<(int Id, string Role)> Resolve(string source, Employee requester)
        {
            var (kind, value) = ApprovalFlow.Split(source);
            int.TryParse(value, out var number);
            switch (kind)
            {
                case "DirectManager":
                    return ManagersOf(requester).Take(1).Select(id => (id, "DirectManager"));
                case "Manager":
                    return ManagersOf(requester).Skip(number - 1).Take(1).Select(id => (id, number == 1 ? "DirectManager" : source));
                case "ManagerChain":
                    return ManagersOf(requester).Take(number).Select((id, i) => (id, i == 0 ? "DirectManager" : $"Manager:{i + 1}")).ToList();
                case "DepartmentHead":
                    return DepartmentLine(requester.DepartmentId).Skip(Math.Max(1, number) - 1).Take(1)
                        .Select(id => Departments.GetValueOrDefault(id)?.ManagerId).Where(id => id.HasValue && IsActive(id.Value))
                        .Select(id => (id!.Value, number > 1 ? source : "DepartmentHead")).ToList();
                case "User":
                    return IsActive(number) ? new[] { (number, "SpecificApprover") } : Array.Empty<(int, string)>();
                case "Role":
                    return UsersOf(value).Select(u => (u.EmployeeId, $"Role:{RoleNames.GetValueOrDefault(value, value)}")).ToList();
                default:
                    var name = ApprovalFlow.IsExecutive(kind) ? ExecutiveCode : kind;
                    return UsersOf(kind).Select(u => (u.EmployeeId, name)).ToList();
            }
        }

        /// <summary>Cấp trên gần nhất nhận thay khi bước không có người duyệt.</summary>
        public (int Id, string Role)? Fallback(Employee requester, bool managers = true)
        {
            var sources = managers ? new[] { "DirectManager", "DepartmentHead", "DepartmentHead:2", "SuperAdmin", "HR" } : new[] { "SuperAdmin", "HR" };
            foreach (var found in sources.SelectMany(s => Resolve(s, requester)))
                if (found.Id != requester.Id) return found;
            // Giám đốc tự gửi đơn mà công ty chỉ có một Giám đốc: để quản trị hệ thống xử lý
            return Users.Where(u => u.Roles.Contains(UserAccessResolver.SuperAdmin) && u.EmployeeId != requester.Id && IsActive(u.EmployeeId))
                .Select(u => ((int, string)?)(u.EmployeeId, UserAccessResolver.SuperAdmin)).FirstOrDefault();
        }
    }

    private async Task<CompanyDirectory> LoadDirectoryAsync(IEnumerable<ApprovalNodeRule> nodes, ApprovalTemplateRuleItem? template, CancellationToken ct)
    {
        var codes = nodes.SelectMany(n => n.Approvers).Select(ApprovalFlow.Split).Where(s => s.Kind == "Role").Select(s => s.Value)
            .Concat(template?.AutoCcRoles ?? new())
            .Concat(new[] { "HR", "CB", UserAccessResolver.Director, UserAccessResolver.SuperAdmin }).Distinct().ToArray();
        var users = (await _dbContext.Users.AsNoTracking()
            .Where(u => u.EmployeeId != null && u.IsActive).InRole(codes).OrderBy(u => u.Id)
            .Select(u => new { u.Id, EmployeeId = u.EmployeeId!.Value, u.Role.RoleCode, Extra = u.ExtraRoles.Where(x => x.Role.IsActive).Select(x => x.Role.RoleCode).ToList() })
            .ToListAsync(ct))
            .Select(u => new DirectoryUser(u.Id, u.EmployeeId, u.Extra.Append(u.RoleCode).ToList())).ToList();
        return new CompanyDirectory(
            await _dbContext.Employees.AsNoTracking().Select(e => new DirectoryEmployee(e.Id, e.ManagerId, e.DepartmentId, e.Status)).ToDictionaryAsync(e => e.Id, ct),
            await _dbContext.Departments.AsNoTracking().Select(d => new DirectoryDepartment(d.Id, d.DepartmentName, d.ParentId, d.ManagerId)).ToDictionaryAsync(d => d.Id, ct),
            users,
            await _dbContext.Roles.AsNoTracking().ToDictionaryAsync(r => r.RoleCode, r => r.RoleName, ct));
    }

    /// <summary>Mẫu đơn mà người đang đăng nhập được gửi.</summary>
    public async Task<IReadOnlyList<ApprovalTemplateDto>> GetTemplatesAsync(CancellationToken cancellationToken = default)
    {
        var empId = _currentUser.EmployeeId ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");
        var requester = await _dbContext.Employees.AsNoTracking().FirstAsync(e => e.Id == empId, cancellationToken);
        var result = new List<ApprovalTemplateDto>();
        foreach (var t in (await GetWorkflowRulesAsync(cancellationToken)).Templates)
            result.Add(new ApprovalTemplateDto(t.RequestType, t.IsEnabled && await MaySubmitAsync(t, requester, cancellationToken), t.FormFields ?? new()));
        return result;
    }

    private async Task<bool> MaySubmitAsync(ApprovalTemplateRuleItem? template, Employee requester, CancellationToken ct)
    {
        // Hai đơn này do hệ thống mở ra khi nhân viên chấm công hoặc sửa hồ sơ, ai cũng phải gửi được
        if (template?.SubmitScope is not { IsEveryone: false } scope || template.RequestType is "ProfileUpdate" or FaceCheckType) return true;
        if (scope.EmployeeIds.Contains(requester.Id)) return true;
        if (scope.RoleCodes.Count > 0 && await _dbContext.Users.AsNoTracking()
                .Where(u => u.EmployeeId == requester.Id && u.IsActive).InRole(scope.RoleCodes.ToArray()).AnyAsync(ct)) return true;
        if (scope.DepartmentIds.Count == 0) return false;
        var parents = await _dbContext.Departments.AsNoTracking().ToDictionaryAsync(d => d.Id, d => d.ParentId, ct);
        var seen = new HashSet<int>();
        for (int? id = requester.DepartmentId; id.HasValue && seen.Add(id.Value); id = parents.GetValueOrDefault(id.Value))
            if (scope.DepartmentIds.Contains(id.Value)) return true;
        return false;
    }

    private static string Vnd(decimal value) => value.ToString("N0", CultureInfo.GetCultureInfo("vi-VN")) + " ₫";

    /// <summary>Tên tiếng Việt của vai trò duyệt, dùng trong ghi chú luồng và phiếu in.</summary>
    public static string StepRoleLabel(string? roleSpec) => string.Join(" và ", (roleSpec ?? string.Empty)
        .Split('|', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
        .Select(raw =>
        {
            var note = raw.EndsWith(')') && raw.IndexOf(" (") is > 0 and var at ? raw[at..] : "";
            var (kind, value) = ApprovalFlow.Split(raw[..^note.Length]);
            var name = kind switch
            {
                "DirectManager" => "Quản lý trực tiếp",
                "Manager" => $"Quản lý cấp {value}",
                "ManagerChain" => $"Lần lượt {value} cấp quản lý",
                "DepartmentHead" => value.Length == 0 ? "Trưởng phòng" : $"Trưởng đơn vị cấp {value}",
                "HR" => "Nhân sự",
                "CB" => "Lương & Phúc lợi",
                "Role" => value,
                "User" or "SpecificApprover" => "Người được chỉ định",
                "RequesterChoice" => "Người gửi tự chọn",
                "OptionalApprover" => "Người duyệt bổ sung",
                "AdditionalApprover" => "Người duyệt thêm",
                "Forwarded" => "Được chuyển duyệt",
                "Handover" => "Nhận bàn giao",
                _ => ApprovalFlow.IsExecutive(kind) ? "Giám đốc" : kind
            };
            return name + (note == " (Handover)" ? " (Bàn giao)" : note);
        }));
}
