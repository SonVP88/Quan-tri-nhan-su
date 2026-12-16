using System.Text.Json;
using Google.GenAI.Types;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Models;
using QTNSHRM.Provider;

namespace QTNSHRM.Services;

public record ToolExecutionResult(
    string ToolName,
    string ThinkingLabel,
    string ThinkingType, // "tool" | "policy"
    object ResultPayload,
    AiActionCardDto? ActionCard = null
);

public interface IHrmAgentToolRegistry
{
    IReadOnlyList<FunctionDeclaration> GetAllowedFunctionDeclarations(string executionMode);
    Task<ToolExecutionResult> ExecuteToolAsync(
        string toolName,
        IDictionary<string, object?> args,
        string executionMode,
        CancellationToken cancellationToken = default);
}

public class HrmAgentToolRegistry : IHrmAgentToolRegistry
{
    private static readonly JsonSerializerOptions WebJson = new(JsonSerializerDefaults.Web);

    private readonly QTNSHRMDbContext _dbContext;
    private readonly ICurrentUserProvider _currentUser;
    private readonly IAttendanceService _attendanceService;
    private readonly ILeaveService _leaveService;
    private readonly IPayrollService _payrollService;
    private readonly IEmployeeService _employeeService;
    private readonly IApprovalService _approvalService;

    public HrmAgentToolRegistry(
        QTNSHRMDbContext dbContext,
        ICurrentUserProvider currentUser,
        IAttendanceService attendanceService,
        ILeaveService leaveService,
        IPayrollService payrollService,
        IEmployeeService employeeService,
        IApprovalService approvalService)
    {
        _dbContext = dbContext;
        _currentUser = currentUser;
        _attendanceService = attendanceService;
        _leaveService = leaveService;
        _payrollService = payrollService;
        _employeeService = employeeService;
        _approvalService = approvalService;
    }

    public IReadOnlyList<FunctionDeclaration> GetAllowedFunctionDeclarations(string executionMode)
    {
        var isApprover = _currentUser.Role == "SuperAdmin"
            || _currentUser.Permissions.Contains(Permissions.ApprovalsApprove, StringComparer.OrdinalIgnoreCase);
        var isPayrollAuditor = _currentUser.Role == "SuperAdmin"
            || _currentUser.Permissions.Contains(Permissions.PayrollManage, StringComparer.OrdinalIgnoreCase)
            || _currentUser.Permissions.Contains(Permissions.PayrollApprove, StringComparer.OrdinalIgnoreCase);

        var list = new List<FunctionDeclaration>
        {
            new()
            {
                Name = "GetMyWorkOverview",
                Description = "Lấy tổng quan công, quỹ phép tồn, số lần đi muộn và ca làm việc của chính người dùng hiện tại theo tháng/năm.",
                Parameters = ObjectSchema(
                    new Dictionary<string, Schema>
                    {
                        ["month"] = IntSchema("Tháng (1-12), mặc định tháng hiện tại."),
                        ["year"] = IntSchema("Năm (VD: 2026), mặc định năm hiện tại.")
                    })
            },
            new()
            {
                Name = "GetMyLatestPayslip",
                Description = "Lấy phiếu lương đã phát hành (Paid) của chính người dùng hiện tại kèm chi tiết cách tính BHXH, BHYT, BHTN, Thuế TNCN.",
                Parameters = ObjectSchema(
                    new Dictionary<string, Schema>
                    {
                        ["month"] = IntSchema("Tháng cần tra cứu (tùy chọn)."),
                        ["year"] = IntSchema("Năm cần tra cứu (tùy chọn).")
                    })
            },
            new()
            {
                Name = "SearchEmployees",
                Description = "Tra cứu danh bạ nhân viên theo tên, mã nhân viên hoặc tên phòng ban (tự động áp dụng phạm vi quyền dữ liệu).",
                Parameters = ObjectSchema(
                    new Dictionary<string, Schema>
                    {
                        ["keyword"] = StrSchema("Từ khóa tên, mã NV hoặc email."),
                        ["departmentName"] = StrSchema("Tên phòng ban (tùy chọn).")
                    })
            },
            new()
            {
                Name = "SearchCompanyPolicies",
                Description = "Tìm kiếm quy chế, thông báo nội bộ và lịch nghỉ lễ của công ty để trả lời chính sách và trích dẫn nguồn.",
                Parameters = ObjectSchema(
                    new Dictionary<string, Schema>
                    {
                        ["query"] = StrSchema("Từ khóa tìm kiếm trong quy chế/thông báo.")
                    },
                    required: new[] { "query" })
            }
        };

        if (isApprover)
        {
            list.Add(new FunctionDeclaration
            {
                Name = "GetPendingApprovals",
                Description = "Lấy danh sách các đơn đang chờ người dùng hiện tại phê duyệt.",
                Parameters = ObjectSchema(new Dictionary<string, Schema>())
            });
        }

        if (isPayrollAuditor)
        {
            list.Add(new FunctionDeclaration
            {
                Name = "AuditPayrollPeriod",
                Description = "Rà soát kỳ lương của tháng/năm, so sánh với tháng trước để phát hiện nhân sự biến động Net > 20%, OT cao hoặc lệch công.",
                Parameters = ObjectSchema(
                    new Dictionary<string, Schema>
                    {
                        ["month"] = IntSchema("Tháng cần soát."),
                        ["year"] = IntSchema("Năm cần soát.")
                    },
                    required: new[] { "month", "year" })
            });
        }

        if (!string.Equals(executionMode, "ReadOnly", StringComparison.OrdinalIgnoreCase))
        {
            list.Add(new FunctionDeclaration
            {
                Name = "DraftApprovalRequest",
                Description = "Soạn thảo đơn phê duyệt (Leave, OT, LateEarly, AttendanceFix, WFH, BusinessTrip, Reimbursement, Payment, Purchase...) kèm kiểm tra phép tồn và xem trước luồng duyệt. KHÔNG tự ghi vào DB.",
                Parameters = ObjectSchema(
                    new Dictionary<string, Schema>
                    {
                        ["requestType"] = StrSchema("Loại đơn: Leave, OT, LateEarly, AttendanceFix, WFH, BusinessTrip, Reimbursement, Payment, CashAdvance, Purchase, General."),
                        ["title"] = StrSchema("Tiêu đề ngắn gọn của đơn."),
                        ["startDate"] = StrSchema("Ngày bắt đầu yyyy-MM-dd (nếu có)."),
                        ["endDate"] = StrSchema("Ngày kết thúc yyyy-MM-dd (nếu có)."),
                        ["leaveSession"] = StrSchema("Buổi nghỉ: FullDay, Morning, hoặc Afternoon."),
                        ["reason"] = StrSchema("Lý do gửi đơn."),
                        ["lineItemsJson"] = StrSchema("JSON mảng chi phí [{description, quantity, unitPrice, amount}] nếu là đơn hoàn ứng/mua sắm."),
                        ["totalAmount"] = NumSchema("Tổng số tiền VNĐ nếu là đơn tài chính/công tác.")
                    },
                    required: new[] { "requestType", "title", "reason" })
            });

            if (isApprover)
            {
                list.Add(new FunctionDeclaration
                {
                    Name = "DraftApprovalDecision",
                    Description = "Tạo thẻ xác nhận trước khi Phê duyệt hoặc Từ chối một đơn cụ thể.",
                    Parameters = ObjectSchema(
                        new Dictionary<string, Schema>
                        {
                            ["requestId"] = IntSchema("ID của đơn phê duyệt."),
                            ["action"] = StrSchema("Approve hoặc Reject."),
                            ["comment"] = StrSchema("Ghi chú phê duyệt/từ chối.")
                        },
                        required: new[] { "requestId", "action" })
                });

                list.Add(new FunctionDeclaration
                {
                    Name = "DraftSendReminder",
                    Description = "Tạo thẻ xác nhận trước khi gửi thông báo nhắc việc cho nhân viên.",
                    Parameters = ObjectSchema(
                        new Dictionary<string, Schema>
                        {
                            ["targetEmployeeIds"] = ArrayIntSchema("Danh sách EmployeeId người nhận."),
                            ["title"] = StrSchema("Tiêu đề thông báo."),
                            ["message"] = StrSchema("Nội dung thông báo.")
                        },
                        required: new[] { "targetEmployeeIds", "title", "message" })
                });
            }
        }

        return list;
    }

    public async Task<ToolExecutionResult> ExecuteToolAsync(
        string toolName,
        IDictionary<string, object?> args,
        string executionMode,
        CancellationToken cancellationToken = default)
    {
        var isApprover = _currentUser.Role == "SuperAdmin"
            || _currentUser.Permissions.Contains(Permissions.ApprovalsApprove, StringComparer.OrdinalIgnoreCase);
        var isPayrollAuditor = _currentUser.Role == "SuperAdmin"
            || _currentUser.Permissions.Contains(Permissions.PayrollManage, StringComparer.OrdinalIgnoreCase)
            || _currentUser.Permissions.Contains(Permissions.PayrollApprove, StringComparer.OrdinalIgnoreCase);

        switch (toolName)
        {
            case "GetMyWorkOverview":
            {
                var now = VietnamTimeHelper.Now();
                var month = GetInt(args, "month") ?? now.Month;
                var year = GetInt(args, "year") ?? now.Year;
                var empId = _currentUser.EmployeeId ?? throw new ForbiddenException("Tài khoản chưa liên kết hồ sơ nhân viên.");

                var timesheet = await _attendanceService.GetMyTimesheetAsync(month, year, cancellationToken);
                var balances = await _leaveService.GetBalancesAsync(empId, year, all: false, cancellationToken);
                var emp = await _dbContext.Employees.AsNoTracking()
                    .Include(e => e.DefaultShift)
                    .FirstOrDefaultAsync(e => e.Id == empId, cancellationToken);

                return new ToolExecutionResult(
                    toolName,
                    $"Đang tra cứu bảng công tháng {month}/{year} & quỹ phép của bạn...",
                    "tool",
                    new
                    {
                        month,
                        year,
                        defaultShift = emp?.DefaultShift is not null
                            ? new { emp.DefaultShift.ShiftName, start = emp.DefaultShift.StartTime.ToString("HH:mm"), end = emp.DefaultShift.EndTime.ToString("HH:mm") }
                            : null,
                        timesheetSummary = new
                        {
                            timesheet.PresentDays,
                            timesheet.LateDays,
                            timesheet.WfhDays,
                            timesheet.TotalWorkHours,
                            timesheet.TotalOvertimeHours,
                            leaveDays = timesheet.Logs.Count(l => l.Status == "OnLeave")
                        },
                        leaveBalances = balances.Select(b => new
                        {
                            b.LeaveTypeCode,
                            b.LeaveTypeName,
                            b.TotalDays,
                            b.CarriedOverDays,
                            b.UsedDays,
                            b.RemainingDays
                        })
                    });
            }

            case "GetMyLatestPayslip":
            {
                var month = GetInt(args, "month");
                var year = GetInt(args, "year");
                var slips = await _payrollService.GetMyPayslipsAsync(cancellationToken);
                var filtered = slips.AsEnumerable();
                if (year.HasValue) filtered = filtered.Where(s => s.Year == year.Value);
                if (month.HasValue) filtered = filtered.Where(s => s.Month == month.Value);
                var slip = filtered.FirstOrDefault();

                return new ToolExecutionResult(
                    toolName,
                    "Đang đọc phiếu lương đã phát hành của bạn...",
                    "tool",
                    slip is null
                        ? new { found = false, message = "Không tìm thấy phiếu lương đã phát hành phù hợp." }
                        : new { found = true, payslip = slip });
            }

            case "SearchEmployees":
            {
                var keyword = GetString(args, "keyword");
                var deptName = GetString(args, "departmentName");
                int? deptId = null;
                if (!string.IsNullOrWhiteSpace(deptName))
                {
                    deptId = await _dbContext.Departments.AsNoTracking()
                        .Where(d => d.DepartmentName.Contains(deptName))
                        .Select(d => (int?)d.Id)
                        .FirstOrDefaultAsync(cancellationToken);
                }

                var paged = await _employeeService.GetPagedAsync(1, 10, keyword, deptId, null, cancellationToken);
                return new ToolExecutionResult(
                    toolName,
                    $"Đang tìm kiếm nhân sự{(string.IsNullOrWhiteSpace(keyword) ? "" : $" \"{keyword}\"")}...",
                    "tool",
                    new { total = paged.TotalCount, items = paged.Items });
            }

            case "SearchCompanyPolicies":
            {
                var query = GetString(args, "query") ?? "";
                var nowUtc = DateTime.UtcNow;
                var anns = await _dbContext.CompanyAnnouncements.AsNoTracking()
                    .Where(a => !a.ExpiresAt.HasValue || a.ExpiresAt.Value >= nowUtc)
                    .OrderByDescending(a => a.IsPinned)
                    .ThenByDescending(a => a.CreatedAt)
                    .ToListAsync(cancellationToken);

                var matched = string.IsNullOrWhiteSpace(query)
                    ? anns.Take(5).ToList()
                    : anns.Where(a =>
                            a.Title.Contains(query, StringComparison.OrdinalIgnoreCase) ||
                            a.Content.Contains(query, StringComparison.OrdinalIgnoreCase))
                        .Take(5)
                        .ToList();

                if (matched.Count == 0) matched = anns.Take(3).ToList();

                return new ToolExecutionResult(
                    toolName,
                    "Đang tra cứu quy chế & thông báo nội bộ công ty...",
                    "policy",
                    new
                    {
                        policies = matched.Select(a => new
                        {
                            a.Id,
                            a.Title,
                            a.Content,
                            a.AttachmentUrl,
                            a.IsPinned
                        })
                    });
            }

            case "GetPendingApprovals":
            {
                if (!isApprover) throw new ForbiddenException("Vai trò của bạn không có quyền xem danh sách chờ duyệt.");
                var center = await _approvalService.GetApprovalCenterAsync(cancellationToken);
                return new ToolExecutionResult(
                    toolName,
                    "Đang lấy danh sách đơn chờ bạn phê duyệt...",
                    "tool",
                    new
                    {
                        count = center.PendingMyApproval.Count,
                        requests = center.PendingMyApproval.Take(10).Select(r => new
                        {
                            r.Id,
                            r.RequestCode,
                            r.RequesterName,
                            r.DepartmentName,
                            r.RequestType,
                            r.Title,
                            r.TotalAmount,
                            r.SubmittedAt
                        })
                    });
            }

            case "AuditPayrollPeriod":
            {
                if (!isPayrollAuditor) throw new ForbiddenException("Vai trò của bạn không có quyền rà soát bảng lương.");
                var now = VietnamTimeHelper.Now();
                var month = GetInt(args, "month") ?? now.Month;
                var year = GetInt(args, "year") ?? now.Year;

                var period = await _dbContext.PayrollPeriods.AsNoTracking()
                    .FirstOrDefaultAsync(p => p.Year == year && p.Month == month && p.PeriodType == "Monthly", cancellationToken);
                if (period is null)
                {
                    return new ToolExecutionResult(toolName, $"Kiểm tra kỳ lương {month:00}/{year}...", "tool",
                        new { found = false, message = $"Chưa có kỳ lương tháng {month:00}/{year}." });
                }

                var currentSlips = await _dbContext.Payslips.AsNoTracking()
                    .Include(p => p.Employee).ThenInclude(e => e.Department)
                    .Where(p => p.PayrollPeriodId == period.Id)
                    .ToListAsync(cancellationToken);

                var prevDate = new DateOnly(year, month, 1).AddMonths(-1);
                var prevPeriod = await _dbContext.PayrollPeriods.AsNoTracking()
                    .FirstOrDefaultAsync(p => p.Year == prevDate.Year && p.Month == prevDate.Month && p.PeriodType == "Monthly", cancellationToken);

                var prevMap = prevPeriod is null
                    ? new Dictionary<int, decimal>()
                    : await _dbContext.Payslips.AsNoTracking()
                        .Where(p => p.PayrollPeriodId == prevPeriod.Id)
                        .ToDictionaryAsync(p => p.EmployeeId, p => p.NetSalary, cancellationToken);

                var anomalies = new List<object>();
                foreach (var s in currentSlips)
                {
                    prevMap.TryGetValue(s.EmployeeId, out var prevNet);
                    decimal? pctChange = prevNet > 0 ? Math.Round(((s.NetSalary - prevNet) / prevNet) * 100m, 1) : null;
                    bool netSwing = pctChange.HasValue && Math.Abs(pctChange.Value) > 20m;
                    bool highOt = s.OvertimeHours >= 20m;
                    bool lowWork = s.ActualWorkDays < (s.StandardWorkDays - 3m);

                    if (netSwing || highOt || lowWork)
                    {
                        anomalies.Add(new
                        {
                            s.Employee.EmployeeCode,
                            s.Employee.FullName,
                            Department = s.Employee.Department.DepartmentName,
                            s.ActualWorkDays,
                            s.StandardWorkDays,
                            s.OvertimeHours,
                            CurrentNet = s.NetSalary,
                            PreviousNet = prevNet,
                            NetChangePercent = pctChange,
                            Flags = new[]
                            {
                                netSwing ? "Biến động Net > 20%" : null,
                                highOt ? "OT cao (>= 20h)" : null,
                                lowWork ? "Thiếu công (> 3 ngày)" : null
                            }.Where(x => x is not null)
                        });
                    }
                }

                return new ToolExecutionResult(
                    toolName,
                    $"Đang đối soát bảng lương tháng {month:00}/{year} với tháng trước...",
                    "tool",
                    new
                    {
                        period = new { period.PeriodCode, period.Status, totalEmployees = currentSlips.Count, totalNet = currentSlips.Sum(x => x.NetSalary) },
                        anomalyCount = anomalies.Count,
                        anomalies
                    });
            }

            case "DraftApprovalRequest":
            {
                if (string.Equals(executionMode, "ReadOnly", StringComparison.OrdinalIgnoreCase))
                    throw new AppException("Hệ thống AI đang ở chế độ Chỉ đọc (ReadOnly), không thể soạn thảo đơn.");

                var empId = _currentUser.EmployeeId ?? throw new ForbiddenException("Tài khoản chưa liên kết hồ sơ nhân viên.");
                var requestType = GetString(args, "requestType") ?? "General";
                var title = GetString(args, "title") ?? $"Đơn {requestType}";
                var reason = GetString(args, "reason") ?? "";
                var startStr = GetString(args, "startDate");
                var endStr = GetString(args, "endDate");
                var session = GetString(args, "leaveSession") ?? "FullDay";
                var totalAmount = GetDecimal(args, "totalAmount");
                var lineItemsJson = GetString(args, "lineItemsJson");

                DateOnly? startDate = DateOnly.TryParse(startStr, out var sd) ? sd : null;
                DateOnly? endDate = DateOnly.TryParse(endStr, out var ed) ? ed : startDate;

                decimal? totalDays = null;
                int? leaveTypeId = null;
                ValidateLeaveBalanceResponse? balanceCheck = null;

                if (string.Equals(requestType, "Leave", StringComparison.OrdinalIgnoreCase))
                {
                    var annual = await _dbContext.LeaveTypes.AsNoTracking()
                        .FirstOrDefaultAsync(lt => lt.LeaveTypeCode == "ANNUAL", cancellationToken);
                    leaveTypeId = annual?.Id ?? 1;
                    if (startDate.HasValue && endDate.HasValue)
                    {
                        totalDays = session is "Morning" or "Afternoon" ? 0.5m : CountWorkingDays(startDate.Value, endDate.Value);
                        balanceCheck = await _leaveService.ValidateBalanceAsync(empId, leaveTypeId.Value, totalDays.Value, startDate.Value.Year, cancellationToken);
                    }
                }

                List<ExpenseLineItemDto>? items = null;
                if (!string.IsNullOrWhiteSpace(lineItemsJson))
                {
                    try { items = JsonSerializer.Deserialize<List<ExpenseLineItemDto>>(lineItemsJson, WebJson); }
                    catch { items = null; }
                }

                var preview = await _approvalService.PreviewFlowAsync(new PreviewApprovalFlowRequest(
                    requestType,
                    totalAmount,
                    startDate,
                    endDate,
                    session), cancellationToken);

                var draftPayload = new CreateApprovalRequestDto(
                    RequestType: requestType,
                    Title: title,
                    Reason: reason,
                    LeaveTypeId: leaveTypeId,
                    StartDate: startDate,
                    EndDate: endDate,
                    TotalDays: totalDays,
                    Session: session,
                    WorkDate: startDate,
                    TotalAmount: totalAmount,
                    Items: items
                );

                var card = new AiActionCardDto(
                    "CreateApproval",
                    $"Xác nhận gửi đơn: {title}",
                    $"{requestType}{(startDate.HasValue ? $" · {startDate:dd/MM/yyyy}" : "")}{(totalAmount > 0 ? $" · {totalAmount:N0} VNĐ" : "")}",
                    new
                    {
                        request = draftPayload,
                        balanceCheck,
                        approvalSteps = preview.Steps.Select(s => new { s.StepOrder, s.ApproverName, s.StepRole })
                    });

                return new ToolExecutionResult(
                    toolName,
                    "Đã kiểm tra điều kiện và dựng luồng duyệt dự kiến...",
                    "tool",
                    new { drafted = true, balanceCheck, previewSteps = preview.Steps },
                    card);
            }

            case "DraftApprovalDecision":
            {
                if (!isApprover) throw new ForbiddenException("Bạn không có quyền duyệt đơn.");
                if (string.Equals(executionMode, "ReadOnly", StringComparison.OrdinalIgnoreCase))
                    throw new AppException("Hệ thống AI đang ở chế độ Chỉ đọc.");

                var requestId = GetInt(args, "requestId") ?? throw new AppException("Thiếu requestId.");
                var action = GetString(args, "action") ?? "Approve";
                var comment = GetString(args, "comment") ?? "";

                var reqDto = await _approvalService.GetByIdAsync(requestId, cancellationToken);
                var card = new AiActionCardDto(
                    "ApproveOrReject",
                    $"{(action.Equals("Reject", StringComparison.OrdinalIgnoreCase) ? "Từ chối" : "Phê duyệt")} đơn {reqDto.RequestCode}",
                    $"{reqDto.RequesterName} · {reqDto.Title}",
                    new { requestId, requestCode = reqDto.RequestCode, action, comment });

                return new ToolExecutionResult(
                    toolName,
                    $"Đang chuẩn bị thẻ xác nhận xử lý đơn {reqDto.RequestCode}...",
                    "tool",
                    new { drafted = true, request = new { reqDto.Id, reqDto.RequestCode, reqDto.Title, reqDto.RequesterName } },
                    card);
            }

            case "DraftSendReminder":
            {
                if (!isApprover) throw new ForbiddenException("Bạn không có quyền gửi thông báo nhắc việc.");
                if (string.Equals(executionMode, "ReadOnly", StringComparison.OrdinalIgnoreCase))
                    throw new AppException("Hệ thống AI đang ở chế độ Chỉ đọc.");

                var targetIds = GetIntList(args, "targetEmployeeIds");
                var title = GetString(args, "title") ?? "Nhắc việc từ quản lý";
                var message = GetString(args, "message") ?? "";

                var recipients = await _dbContext.Employees.AsNoTracking()
                    .Include(e => e.Department)
                    .Include(e => e.User)
                    .Where(e => targetIds.Contains(e.Id) && e.User != null)
                    .Select(e => new
                    {
                        employeeId = e.Id,
                        userId = e.User!.Id,
                        e.FullName,
                        department = e.Department.DepartmentName,
                        e.Email
                    })
                    .ToListAsync(cancellationToken);

                var card = new AiActionCardDto(
                    "SendNotification",
                    $"Xác nhận gửi thông báo tới {recipients.Count} nhân sự",
                    title,
                    new { recipients, title, message });

                return new ToolExecutionResult(
                    toolName,
                    $"Đang chuẩn bị danh sách {recipients.Count} người nhận...",
                    "tool",
                    new { drafted = true, recipients },
                    card);
            }

            default:
                throw new AppException($"Tool '{toolName}' không tồn tại.");
        }
    }

    private static decimal CountWorkingDays(DateOnly start, DateOnly end)
    {
        if (end < start) return 0m;
        decimal count = 0m;
        for (var d = start; d <= end; d = d.AddDays(1))
        {
            if (d.DayOfWeek is not DayOfWeek.Saturday and not DayOfWeek.Sunday)
                count += 1m;
        }
        return count > 0 ? count : 1m;
    }

    private static Schema ObjectSchema(Dictionary<string, Schema> properties, string[]? required = null) => new()
    {
        Type = Google.GenAI.Types.Type.Object,
        Properties = properties,
        Required = required?.ToList()
    };

    private static Schema StrSchema(string description) => new()
    {
        Type = Google.GenAI.Types.Type.String,
        Description = description
    };

    private static Schema IntSchema(string description) => new()
    {
        Type = Google.GenAI.Types.Type.Integer,
        Description = description
    };

    private static Schema NumSchema(string description) => new()
    {
        Type = Google.GenAI.Types.Type.Number,
        Description = description
    };

    private static Schema ArrayIntSchema(string description) => new()
    {
        Type = Google.GenAI.Types.Type.Array,
        Description = description,
        Items = new Schema { Type = Google.GenAI.Types.Type.Integer }
    };

    private static string? GetString(IDictionary<string, object?> args, string key)
    {
        if (!args.TryGetValue(key, out var val) || val is null) return null;
        if (val is JsonElement je) return je.ValueKind == JsonValueKind.String ? je.GetString() : je.ToString();
        return val.ToString();
    }

    private static int? GetInt(IDictionary<string, object?> args, string key)
    {
        if (!args.TryGetValue(key, out var val) || val is null) return null;
        if (val is JsonElement je)
        {
            if (je.ValueKind == JsonValueKind.Number && je.TryGetInt32(out var i)) return i;
            if (je.ValueKind == JsonValueKind.String && int.TryParse(je.GetString(), out var s)) return s;
            return null;
        }
        return int.TryParse(val.ToString(), out var parsed) ? parsed : null;
    }

    private static decimal? GetDecimal(IDictionary<string, object?> args, string key)
    {
        if (!args.TryGetValue(key, out var val) || val is null) return null;
        if (val is JsonElement je)
        {
            if (je.ValueKind == JsonValueKind.Number && je.TryGetDecimal(out var d)) return d;
            if (je.ValueKind == JsonValueKind.String && decimal.TryParse(je.GetString(), out var s)) return s;
            return null;
        }
        return decimal.TryParse(val.ToString(), out var parsed) ? parsed : null;
    }

    private static List<int> GetIntList(IDictionary<string, object?> args, string key)
    {
        var list = new List<int>();
        if (!args.TryGetValue(key, out var val) || val is null) return list;
        if (val is JsonElement je && je.ValueKind == JsonValueKind.Array)
        {
            foreach (var item in je.EnumerateArray())
            {
                if (item.ValueKind == JsonValueKind.Number && item.TryGetInt32(out var i)) list.Add(i);
            }
        }
        else if (val is IEnumerable<object?> seq)
        {
            foreach (var item in seq)
            {
                if (item is not null && int.TryParse(item.ToString(), out var i)) list.Add(i);
            }
        }
        return list;
    }
}
