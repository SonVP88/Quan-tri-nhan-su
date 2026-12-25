using System.Collections.Concurrent;
using System.Text.Json;

namespace QTNSHRM.Common;

public static class Permissions
{
    public const string EmployeesView = "employees.view";
    public const string EmployeesManage = "employees.manage";
    public const string EmployeesHideSalary = "employees.hide_salary";
    public const string OrgChartView = "orgchart.view";
    public const string OrgChartManage = "orgchart.manage";
    public const string ContractsView = "contracts.view";
    public const string ContractsManage = "contracts.manage";
    public const string AttendanceView = "attendance.view";
    public const string AttendanceManage = "attendance.manage";
    public const string ApprovalsView = "approvals.view";
    public const string ApprovalsSubmit = "approvals.submit";
    public const string ApprovalsApprove = "approvals.approve";
    public const string PayrollViewSelf = "payroll.view_self";
    public const string PayrollManage = "payroll.manage";
    public const string PayrollApprove = "payroll.approve";
    /// <summary>Xác nhận chi trả và xuất file ngân hàng, không được sửa số liệu lương.</summary>
    public const string PayrollPay = "payroll.pay";
    public const string AnalyticsView = "analytics.view";
    public const string TasksManage = "tasks.manage";
    public const string SystemAuditView = "system.audit_view";
    public const string SystemRolesManage = "system.roles_manage";

    private static readonly ConcurrentDictionary<string, IReadOnlyList<string>> RuntimeOverrides = new(StringComparer.OrdinalIgnoreCase);

    public static void SetRolePermissions(string roleCode, IReadOnlyList<string> permissions)
    {
        RuntimeOverrides[roleCode] = permissions.Distinct().ToArray();
    }

    public static IReadOnlyList<string> GetByRole(string roleCode)
    {
        if (RuntimeOverrides.TryGetValue(roleCode, out var custom))
            return custom;

        return roleCode switch
    {
        "SuperAdmin" => new[]
        {
            EmployeesView, EmployeesManage, OrgChartView, OrgChartManage,
            ContractsView, ContractsManage, AttendanceView, AttendanceManage,
            ApprovalsView, ApprovalsSubmit, ApprovalsApprove,
            PayrollViewSelf, PayrollManage, PayrollApprove, PayrollPay, AnalyticsView, TasksManage,
            SystemAuditView, SystemRolesManage
        },
        "HR" => new[]
        {
            EmployeesView, EmployeesManage, OrgChartView, OrgChartManage,
            ContractsView, ContractsManage, AttendanceView, AttendanceManage,
            ApprovalsView, ApprovalsSubmit, ApprovalsApprove,
            PayrollViewSelf, AnalyticsView, TasksManage
        },
        "CB" => new[]
        {
            EmployeesView, OrgChartView, ContractsView,
            AttendanceView, AttendanceManage,
            ApprovalsView, ApprovalsSubmit, ApprovalsApprove,
            PayrollViewSelf, PayrollManage, AnalyticsView
        },
        "Manager" => new[]
        {
            EmployeesView, OrgChartView,
            AttendanceView,
            ApprovalsView, ApprovalsSubmit, ApprovalsApprove,
            PayrollViewSelf, AnalyticsView, TasksManage
        },
        "Director" => new[]
        {
            EmployeesView, OrgChartView,
            AttendanceView,
            ApprovalsView, ApprovalsSubmit, ApprovalsApprove,
            PayrollViewSelf, PayrollApprove, AnalyticsView
        },
        "Accountant" => new[]
        {
            EmployeesView, ContractsView,
            AttendanceView,
            ApprovalsView, ApprovalsSubmit, ApprovalsApprove,
            PayrollViewSelf, PayrollPay, AnalyticsView
        },
        "Leader" => new[]
        {
            EmployeesView, OrgChartView,
            AttendanceView,
            ApprovalsView, ApprovalsSubmit, ApprovalsApprove,
            PayrollViewSelf, AnalyticsView, TasksManage
        },
        "ITAdmin" => new[]
        {
            EmployeesView, OrgChartView,
            AttendanceView,
            ApprovalsView, ApprovalsSubmit,
            PayrollViewSelf, TasksManage,
            SystemAuditView, SystemRolesManage
        },
        _ => new[]
        {
            OrgChartView, AttendanceView,
            ApprovalsView, ApprovalsSubmit,
            PayrollViewSelf
        }
        };
    }

    public static IReadOnlyList<string> Resolve(string roleCode, string? permissionsJson)
    {
        if (!string.IsNullOrWhiteSpace(permissionsJson))
        {
            try
            {
                var parsed = JsonSerializer.Deserialize<List<string>>(permissionsJson);
                if (parsed is not null)
                    return parsed.Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
            }
            catch (JsonException)
            {
                // Bỏ qua JSON lỗi và dùng quyền mặc định theo RoleCode
            }
        }

        return GetByRole(roleCode);
    }
}
