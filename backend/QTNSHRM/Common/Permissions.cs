using System.Collections.Concurrent;

namespace QTNSHRM.Common;

public static class Permissions
{
    public const string EmployeesView = "employees.view";
    public const string EmployeesManage = "employees.manage";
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
            PayrollViewSelf, PayrollManage, SystemAuditView, SystemRolesManage
        },
        "HR" => new[]
        {
            EmployeesView, EmployeesManage, OrgChartView, OrgChartManage,
            ContractsView, ContractsManage, AttendanceView, AttendanceManage,
            ApprovalsView, ApprovalsSubmit, ApprovalsApprove,
            PayrollViewSelf
        },
        "CB" => new[]
        {
            EmployeesView, OrgChartView, ContractsView,
            AttendanceView, AttendanceManage,
            ApprovalsView, ApprovalsSubmit,
            PayrollViewSelf, PayrollManage
        },
        "Manager" => new[]
        {
            EmployeesView, OrgChartView,
            AttendanceView,
            ApprovalsView, ApprovalsSubmit, ApprovalsApprove,
            PayrollViewSelf
        },
        _ => new[]
        {
            OrgChartView, AttendanceView,
            ApprovalsView, ApprovalsSubmit,
            PayrollViewSelf
        }
        };
    }
}

