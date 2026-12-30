using System.ComponentModel.DataAnnotations;
using ClosedXML.Excel;
using Microsoft.EntityFrameworkCore;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Models;
using QTNSHRM.Provider;

namespace QTNSHRM.Services;

public record ImportRowErrorDto(int Row, string Message);
public record EmployeeImportResultDto(int ImportedCount, int FailedCount, IReadOnlyList<ImportRowErrorDto> Errors);

public interface IExcelPdfService
{
    byte[] GenerateEmployeeImportTemplate();
    Task<EmployeeImportResultDto> ImportEmployeesAsync(Stream fileStream, CancellationToken cancellationToken = default);
    Task<byte[]> ExportAttendanceMatrixAsync(int month, int year, int? departmentId, CancellationToken cancellationToken = default);
    Task<byte[]> ExportPayrollExcelAsync(int periodId, CancellationToken cancellationToken = default);
    Task<byte[]> ExportBankTransferExcelAsync(int periodId, CancellationToken cancellationToken = default);
    Task<byte[]> ExportPayslipPdfAsync(int payslipId, CancellationToken cancellationToken = default);
    Task<byte[]> ExportApprovalPdfAsync(int approvalId, IReadOnlyList<string>? hiddenFields = null, CancellationToken cancellationToken = default);
    Task<byte[]> ExportHrAnalyticsExcelAsync(
        int? year, int? month, int? departmentId, DateOnly? fromDate, DateOnly? toDate, CancellationToken cancellationToken = default);
    Task<byte[]> ExportHrAnalyticsPdfAsync(
        int? year, int? month, int? departmentId, DateOnly? fromDate, DateOnly? toDate, CancellationToken cancellationToken = default);
}

public class ExcelPdfService : IExcelPdfService
{
    private readonly QTNSHRMDbContext _dbContext;
    private readonly IAttendanceService _attendanceService;
    private readonly IPayrollService _payrollService;
    private readonly ICurrentUserProvider _currentUser;
    private readonly IOnboardingOkrService? _onboarding;
    private readonly ISystemSettingService? _settingService;
    private readonly IMessageLocalizer? _localizer;
    private readonly IAnalyticsService? _analyticsService;
    private readonly IWebHostEnvironment? _env;

    public ExcelPdfService(
        QTNSHRMDbContext dbContext,
        IAttendanceService attendanceService,
        IPayrollService payrollService,
        ICurrentUserProvider currentUser,
        ISystemSettingService? settingService = null,
        IMessageLocalizer? localizer = null,
        IAnalyticsService? analyticsService = null,
        IOnboardingOkrService? onboarding = null,
        IWebHostEnvironment? env = null)
    {
        _env = env;
        _onboarding = onboarding;
        _dbContext = dbContext;
        _attendanceService = attendanceService;
        _payrollService = payrollService;
        _currentUser = currentUser;
        _settingService = settingService;
        _localizer = localizer;
        _analyticsService = analyticsService;
    }

    public byte[] GenerateEmployeeImportTemplate()
    {
        using var wb = new XLWorkbook();
        var ws = wb.Worksheets.Add("NhanVien");

        var headers = new[] { "Mã NV*", "Họ tên*", "Email*", "Số điện thoại", "Mã phòng ban*", "Mã chức vụ*", "Trạng thái (Chính thức/Thử việc)", "Ngày vào làm (năm-tháng-ngày)*", "Lương cơ bản*" };
        for (int i = 0; i < headers.Length; i++)
        {
            var cell = ws.Cell(1, i + 1);
            cell.Value = headers[i];
            cell.Style.Font.Bold = true;
            cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#3370FF");
            cell.Style.Font.FontColor = XLColor.White;
        }

        ws.Cell(2, 1).Value = "NV099";
        ws.Cell(2, 2).Value = "Nguyễn Văn Mẫu";
        ws.Cell(2, 3).Value = "mau.nguyen@larkhrm.vn";
        ws.Cell(2, 4).Value = "0909123456";
        ws.Cell(2, 5).Value = "BE";
        ws.Cell(2, 6).Value = "JR_BE";
        ws.Cell(2, 7).Value = "Thử việc";
        ws.Cell(2, 8).Value = "2026-12-15";
        ws.Cell(2, 9).Value = 16000000;

        ws.Columns().AdjustToContents();
        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ms.ToArray();
    }

    public async Task<EmployeeImportResultDto> ImportEmployeesAsync(Stream fileStream, CancellationToken cancellationToken = default)
    {
        using var wb = new XLWorkbook(fileStream);
        var ws = wb.Worksheets.FirstOrDefault() ?? throw new AppException("Tệp Excel không có trang dữ liệu.");

        var departments = await _dbContext.Departments.AsNoTracking().ToDictionaryAsync(d => d.DepartmentCode.ToUpper(), d => d.Id, cancellationToken);
        var positions = await _dbContext.Positions.AsNoTracking().ToDictionaryAsync(p => p.PositionCode.ToUpper(), p => p.Id, cancellationToken);
        var existingCodes = new HashSet<string>(await _dbContext.Employees.AsNoTracking().Select(e => e.EmployeeCode.ToUpper()).ToListAsync(cancellationToken));
        var existingEmails = new HashSet<string>(await _dbContext.Employees.AsNoTracking().Select(e => e.Email.ToLower()).ToListAsync(cancellationToken));
        var leaveTypes = await _dbContext.LeaveTypes.AsNoTracking().Where(lt => lt.IsActive).ToListAsync(cancellationToken);

        var errors = new List<ImportRowErrorDto>();
        var toInsert = new List<Employee>();
        var emailAttr = new EmailAddressAttribute();

        int lastRow = ws.LastRowUsed()?.RowNumber() ?? 1;
        for (int r = 2; r <= lastRow; r++)
        {
            var code = ws.Cell(r, 1).GetString().Trim();
            var fullName = ws.Cell(r, 2).GetString().Trim();
            var email = ws.Cell(r, 3).GetString().Trim();
            var phone = ws.Cell(r, 4).GetString().Trim();
            var deptCode = ws.Cell(r, 5).GetString().Trim().ToUpperInvariant();
            var posCode = ws.Cell(r, 6).GetString().Trim().ToUpperInvariant();
            var status = ws.Cell(r, 7).GetString().Trim();
            var hireDateStr = ws.Cell(r, 8).GetString().Trim();
            var salaryParsed = ws.Cell(r, 9).TryGetValue<decimal>(out var baseSalary);

            if (string.IsNullOrWhiteSpace(code) && string.IsNullOrWhiteSpace(fullName) && string.IsNullOrWhiteSpace(email))
                continue;

            if (string.IsNullOrWhiteSpace(code) || string.IsNullOrWhiteSpace(fullName))
            {
                errors.Add(new ImportRowErrorDto(r, "Thiếu Mã NV hoặc Họ tên."));
                continue;
            }
            if (!emailAttr.IsValid(email))
            {
                errors.Add(new ImportRowErrorDto(r, $"Email '{email}' không đúng định dạng."));
                continue;
            }
            if (!existingCodes.Add(code.ToUpperInvariant()))
            {
                errors.Add(new ImportRowErrorDto(r, $"Mã NV '{code}' bị trùng hoặc đã tồn tại."));
                continue;
            }
            if (!existingEmails.Add(email.ToLowerInvariant()))
            {
                errors.Add(new ImportRowErrorDto(r, $"Email '{email}' bị trùng hoặc đã tồn tại."));
                continue;
            }
            if (!departments.TryGetValue(deptCode, out int deptId))
            {
                errors.Add(new ImportRowErrorDto(r, $"Mã phòng ban '{deptCode}' không tồn tại."));
                continue;
            }
            if (!positions.TryGetValue(posCode, out int posId))
            {
                errors.Add(new ImportRowErrorDto(r, $"Mã chức vụ '{posCode}' không tồn tại."));
                continue;
            }
            if (!DateOnly.TryParse(hireDateStr, out var hireDate))
            {
                hireDate = VietnamTimeHelper.Today();
            }
            if (!salaryParsed || baseSalary < 0)
            {
                errors.Add(new ImportRowErrorDto(r, "Lương cơ bản không hợp lệ."));
                continue;
            }

            // Nhận cả tên tiếng Việt lẫn mã cũ trong tệp mẫu trước đây
            string normalizedStatus = status.Equals("Official", StringComparison.OrdinalIgnoreCase) || status.Equals("Chính thức", StringComparison.OrdinalIgnoreCase)
                ? "Official"
                : "Probation";

            toInsert.Add(new Employee
            {
                EmployeeCode = code,
                FullName = fullName,
                Email = email,
                PhoneNumber = phone,
                DepartmentId = deptId,
                PositionId = posId,
                DefaultShiftId = 1,
                HireDate = hireDate,
                Status = normalizedStatus,
                BaseSalary = baseSalary,
                CreatedAt = DateTime.UtcNow
            });
        }

        if (toInsert.Count > 0)
        {
            _dbContext.Employees.AddRange(toInsert);
            await _dbContext.SaveChangesAsync(cancellationToken);

            int currentYear = VietnamTimeHelper.Today().Year;
            foreach (var emp in toInsert)
            {
                foreach (var lt in leaveTypes)
                {
                    _dbContext.LeaveBalances.Add(new LeaveBalance
                    {
                        EmployeeId = emp.Id,
                        LeaveTypeId = lt.Id,
                        Year = currentYear,
                        TotalDays = lt.LeaveTypeCode == "ANNUAL" && emp.Status == "Probation" ? 0m : lt.DefaultDaysPerYear
                    });
                }
            }
            await _dbContext.SaveChangesAsync(cancellationToken);

            if (_onboarding is not null)
                foreach (var emp in toInsert)
                    await _onboarding.StartOnboardingForNewHireAsync(emp.Id, _currentUser.UserId, cancellationToken);
        }

        return new EmployeeImportResultDto(toInsert.Count, errors.Count, errors);
    }

    public async Task<byte[]> ExportAttendanceMatrixAsync(int month, int year, int? departmentId, CancellationToken cancellationToken = default)
    {
        var summary = await _attendanceService.GetSummaryAsync(month, year, departmentId, cancellationToken);
        using var wb = new XLWorkbook();
        var ws = wb.Worksheets.Add($"ChamCong_T{summary.Month}_{summary.Year}");

        ws.Cell(1, 1).Value = $"BẢNG CHẤM CÔNG THÁNG {summary.Month:00}/{summary.Year} - QTNSHRM";
        ws.Cell(1, 1).Style.Font.Bold = true;
        ws.Cell(1, 1).Style.Font.FontSize = 14;

        ws.Cell(2, 1).Value = "Ký hiệu: P = Đủ công, L = Đi muộn, W = Làm từ xa, O = Nghỉ phép, A = Vắng mặt";
        ws.Cell(2, 1).Style.Font.Italic = true;

        ws.Cell(3, 1).Value = "Mã NV";
        ws.Cell(3, 2).Value = "Họ và tên";
        ws.Cell(3, 3).Value = "Phòng ban";
        for (int d = 1; d <= summary.DaysInMonth; d++)
        {
            ws.Cell(3, 3 + d).Value = d;
        }
        ws.Cell(3, 4 + summary.DaysInMonth).Value = "Tổng công";
        ws.Cell(3, 5 + summary.DaysInMonth).Value = "Tổng giờ";

        var headerRange = ws.Range(3, 1, 3, 5 + summary.DaysInMonth);
        headerRange.Style.Font.Bold = true;
        headerRange.Style.Fill.BackgroundColor = XLColor.FromHtml("#3370FF");
        headerRange.Style.Font.FontColor = XLColor.White;
        headerRange.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;

        int row = 4;
        foreach (var emp in summary.Employees)
        {
            ws.Cell(row, 1).Value = emp.EmployeeCode;
            ws.Cell(row, 2).Value = emp.FullName;
            ws.Cell(row, 3).Value = emp.DepartmentName;

            foreach (var cellData in emp.Days)
            {
                var cell = ws.Cell(row, 3 + cellData.Day);
                cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                switch (cellData.Status)
                {
                    case "Present":
                        cell.Value = "P";
                        cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#D1FAE5");
                        cell.Style.Font.FontColor = XLColor.FromHtml("#065F46");
                        break;
                    case "Late":
                        cell.Value = "L";
                        cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#FEF3C7");
                        cell.Style.Font.FontColor = XLColor.FromHtml("#92400E");
                        break;
                    case "WFH":
                        cell.Value = "W";
                        cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#DBEAFE");
                        cell.Style.Font.FontColor = XLColor.FromHtml("#1E40AF");
                        break;
                    case "OnLeave":
                        cell.Value = "O";
                        cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#EDE9FE");
                        cell.Style.Font.FontColor = XLColor.FromHtml("#5B21B6");
                        break;
                    case "Absent":
                        cell.Value = "A";
                        cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#FEE2E2");
                        cell.Style.Font.FontColor = XLColor.FromHtml("#991B1B");
                        break;
                    default:
                        cell.Value = "-";
                        break;
                }
            }

            ws.Cell(row, 4 + summary.DaysInMonth).Value = emp.PresentDays;
            ws.Cell(row, 5 + summary.DaysInMonth).Value = emp.TotalWorkHours;
            row++;
        }

        ws.Columns().AdjustToContents();
        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ms.ToArray();
    }

    public async Task<byte[]> ExportPayrollExcelAsync(int periodId, CancellationToken cancellationToken = default)
    {
        var payslips = await _payrollService.GetPayslipsByPeriodAsync(periodId, cancellationToken);
        using var wb = new XLWorkbook();
        var ws = wb.Worksheets.Add("BangLuong");

        var title = payslips.Count > 0 ? $"BẢNG LƯƠNG TỔNG HỢP THÁNG {payslips[0].Month:00}/{payslips[0].Year} - QTNSHRM" : "BẢNG LƯƠNG TỔNG HỢP";
        ws.Cell(1, 1).Value = title;
        ws.Cell(1, 1).Style.Font.Bold = true;
        ws.Cell(1, 1).Style.Font.FontSize = 14;

        var headers = new[] { "Mã NV", "Họ tên", "Phòng ban", "Công TT", "Giờ làm thêm", "Lương cơ bản", "Phụ cấp", "Tiền làm thêm giờ", "Thưởng", "Tổng thu nhập", "BHXH+YT+TN", "Thuế TNCN", "Khấu trừ khác", "Thực lĩnh" };
        for (int i = 0; i < headers.Length; i++)
        {
            var cell = ws.Cell(3, i + 1);
            cell.Value = headers[i];
            cell.Style.Font.Bold = true;
            cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#3370FF");
            cell.Style.Font.FontColor = XLColor.White;
        }

        int row = 4;
        foreach (var p in payslips)
        {
            ws.Cell(row, 1).Value = p.EmployeeCode;
            ws.Cell(row, 2).Value = p.EmployeeName;
            ws.Cell(row, 3).Value = p.DepartmentName;
            ws.Cell(row, 4).Value = p.ActualWorkDays;
            ws.Cell(row, 5).Value = p.OvertimeHours;
            ws.Cell(row, 6).Value = p.BaseSalary;
            ws.Cell(row, 7).Value = p.Allowances;
            ws.Cell(row, 8).Value = p.OvertimePay;
            ws.Cell(row, 9).Value = p.Bonus;
            ws.Cell(row, 10).Value = p.GrossSalary;
            ws.Cell(row, 11).Value = p.BHXH_Employee + p.BHYT_Employee + p.BHTN_Employee;
            ws.Cell(row, 12).Value = p.PIT_Tax;
            ws.Cell(row, 13).Value = p.OtherDeductions;
            ws.Cell(row, 14).Value = p.NetSalary;
            ws.Range(row, 6, row, 14).Style.NumberFormat.Format = "#,##0";
            row++;
        }

        if (payslips.Count > 0)
        {
            ws.Cell(row, 2).Value = "TỔNG CỘNG";
            ws.Cell(row, 2).Style.Font.Bold = true;
            ws.Cell(row, 10).Value = payslips.Sum(x => x.GrossSalary);
            ws.Cell(row, 14).Value = payslips.Sum(x => x.NetSalary);
            ws.Range(row, 10, row, 14).Style.Font.Bold = true;
            ws.Range(row, 6, row, 14).Style.NumberFormat.Format = "#,##0";
        }

        ws.Columns().AdjustToContents();
        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ms.ToArray();
    }

    public async Task<byte[]> ExportPayslipPdfAsync(int payslipId, CancellationToken cancellationToken = default)
    {
        var ps = await _payrollService.GetPayslipByIdAsync(payslipId, cancellationToken);
        var company = _settingService is not null
            ? await _settingService.GetAsync<Models.CompanyProfileSettings>(SettingKeys.CompanyProfile, cancellationToken)
            : new Models.CompanyProfileSettings();

        var isEn = (_localizer?.CurrentLanguage ?? "vi") == "en";
        var currency = isEn ? "VND" : "VNĐ";

        var document = Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4);
                page.Margin(36);
                page.DefaultTextStyle(x => x.FontFamily("Arial").FontSize(10));

                page.Header().Column(col =>
                {
                    ComposeLogo(col, company);
                    col.Item().Text(company.CompanyName).Bold().FontSize(13).FontColor("#3370FF");
                    col.Item().Text($"{(isEn ? "Tax ID" : "MST")}: {company.TaxCode} · {company.Address}").FontSize(8.5f).FontColor("#646A73");
                    col.Item().Text(isEn
                        ? $"EMPLOYEE PAYSLIP - {ps.Month:00}/{ps.Year}"
                        : $"PHIẾU LƯƠNG CÁ NHÂN - THÁNG {ps.Month:00}/{ps.Year}").Bold().FontSize(16);
                    col.Item().PaddingTop(4).LineHorizontal(1).LineColor("#DEE0E3");
                });

                page.Content().PaddingVertical(16).Column(col =>
                {
                    col.Spacing(12);
                    col.Item().Row(row =>
                    {
                        row.RelativeItem().Column(c =>
                        {
                            c.Item().Text($"{(isEn ? "Employee Code" : "Mã nhân viên")}: {ps.EmployeeCode}").Bold();
                            c.Item().Text($"{(isEn ? "Full Name" : "Họ và tên")}: {ps.EmployeeName}");
                            c.Item().Text($"{(isEn ? "Department" : "Phòng ban")}: {ps.DepartmentName} - {ps.PositionName}");
                        });
                        row.RelativeItem().AlignRight().Column(c =>
                        {
                            c.Item().Text($"{(isEn ? "Payroll Period" : "Kỳ lương")}: {ps.PeriodCode}");
                            c.Item().Text(isEn
                                ? $"Actual Work Days: {ps.ActualWorkDays}/{ps.StandardWorkDays} days"
                                : $"Công thực tế: {ps.ActualWorkDays}/{ps.StandardWorkDays} ngày");
                            c.Item().Text(isEn
                                ? $"Overtime Hours (OT): {ps.OvertimeHours} hrs"
                                : $"Giờ làm thêm: {ps.OvertimeHours} giờ");
                        });
                    });

                    col.Item().Table(table =>
                    {
                        table.ColumnsDefinition(cols =>
                        {
                            cols.RelativeColumn(3);
                            cols.RelativeColumn(2);
                        });

                        void AddRow(string label, string value, bool bold = false)
                        {
                            var left = table.Cell().BorderBottom(0.5f).BorderColor("#E5E7EB").PaddingVertical(5).Text(label);
                            var right = table.Cell().BorderBottom(0.5f).BorderColor("#E5E7EB").PaddingVertical(5).AlignRight().Text(value);
                            if (bold)
                            {
                                left.Bold();
                                right.Bold();
                            }
                        }

                        AddRow(isEn ? "1. Base Salary" : "1. Lương cơ bản", $"{ps.BaseSalary:N0} {currency}");
                        AddRow(isEn ? "2. Allowances" : "2. Phụ cấp", $"{ps.Allowances:N0} {currency}");
                        AddRow(isEn ? "3. Overtime Pay (OT)" : "3. Tiền làm thêm giờ", $"{ps.OvertimePay:N0} {currency}");
                        AddRow(isEn ? "4. Bonus" : "4. Thưởng", $"{ps.Bonus:N0} {currency}");
                        AddRow(isEn ? "TOTAL GROSS SALARY" : "TỔNG THU NHẬP", $"{ps.GrossSalary:N0} {currency}", true);
                        AddRow(isEn ? "5. Social Insurance (BHXH 8%)" : "5. BHXH (8%)", $"-{ps.BHXH_Employee:N0} {currency}");
                        AddRow(isEn ? "6. Health Insurance (BHYT 1.5%)" : "6. BHYT (1.5%)", $"-{ps.BHYT_Employee:N0} {currency}");
                        AddRow(isEn ? "7. Unemployment Insurance (BHTN 1%)" : "7. BHTN (1%)", $"-{ps.BHTN_Employee:N0} {currency}");
                        AddRow(isEn ? "8. Family & Personal Deduction" : "8. Giảm trừ gia cảnh", $"{(ps.PersonalDeduction + ps.DependentDeduction):N0} {currency}");
                        AddRow(isEn ? "9. Personal Income Tax (PIT)" : "9. Thuế TNCN", $"-{ps.PIT_Tax:N0} {currency}");
                        AddRow(isEn ? "10. Other Deductions" : "10. Khấu trừ khác", $"-{ps.OtherDeductions:N0} {currency}");
                        if (ps.NetSalaryOverride.HasValue)
                            AddRow(isEn ? "Accounting net adjustment" : "Điều chỉnh thực nhận của kế toán",
                                $"{(ps.NetSalaryOverride.Value - (ps.AutoNetSalary ?? 0m)):N0} {currency}");
                        AddRow(isEn ? "NET SALARY" : "THỰC LĨNH", $"{ps.NetSalary:N0} {currency}", true);
                    });

                    // Split-month proration table when isSplitMonth == true
                    if (!string.IsNullOrWhiteSpace(ps.CalculationBreakdownJson))
                    {
                        try
                        {
                            using var docJson = System.Text.Json.JsonDocument.Parse(ps.CalculationBreakdownJson);
                            if (docJson.RootElement.ValueKind == System.Text.Json.JsonValueKind.Object
                                && docJson.RootElement.TryGetProperty("isSplitMonth", out var splitProp)
                                && splitProp.GetBoolean()
                                && docJson.RootElement.TryGetProperty("segments", out var segsProp)
                                && segsProp.ValueKind == System.Text.Json.JsonValueKind.Array)
                            {
                                col.Item().PaddingTop(8).Text(isEn
                                    ? "SPLIT-MONTH SALARY PRORATION BREAKDOWN"
                                    : "CHI TIẾT TÍNH LƯƠNG TÁCH ĐOẠN GIỮA THÁNG").Bold().FontSize(10).FontColor("#3370FF");
                                col.Item().Table(segTable =>
                                {
                                    segTable.ColumnsDefinition(c =>
                                    {
                                        c.RelativeColumn(2.5f);
                                        c.RelativeColumn(2f);
                                        c.RelativeColumn(1.5f);
                                        c.RelativeColumn(1f);
                                        c.RelativeColumn(1.8f);
                                    });

                                    segTable.Header(h =>
                                    {
                                        h.Cell().Background("#F5F6F7").Padding(4).Text(isEn ? "Period Segment" : "Giai đoạn").Bold().FontSize(9);
                                        h.Cell().Background("#F5F6F7").Padding(4).Text(isEn ? "From - To" : "Từ - Đến").Bold().FontSize(9);
                                        h.Cell().Background("#F5F6F7").Padding(4).AlignRight().Text(isEn ? "Base Salary" : "Lương cơ bản").Bold().FontSize(9);
                                        h.Cell().Background("#F5F6F7").Padding(4).AlignRight().Text(isEn ? "Days" : "Công").Bold().FontSize(9);
                                        h.Cell().Background("#F5F6F7").Padding(4).AlignRight().Text(isEn ? "Amount" : "Thành tiền").Bold().FontSize(9);
                                    });

                                    foreach (var seg in segsProp.EnumerateArray())
                                    {
                                        var lbl = seg.GetProperty("label").GetString() ?? "";
                                        var from = seg.GetProperty("fromDate").GetString() ?? "";
                                        var to = seg.GetProperty("toDate").GetString() ?? "";
                                        var baseSal = seg.GetProperty("baseSalary").GetDecimal();
                                        var days = seg.GetProperty("workedDays").GetDecimal();
                                        var amt = seg.GetProperty("amount").GetDecimal();

                                        segTable.Cell().BorderBottom(0.5f).BorderColor("#E5E7EB").Padding(4).Text(lbl).FontSize(9);
                                        segTable.Cell().BorderBottom(0.5f).BorderColor("#E5E7EB").Padding(4).Text($"{from} → {to}").FontSize(9);
                                        segTable.Cell().BorderBottom(0.5f).BorderColor("#E5E7EB").Padding(4).AlignRight().Text($"{baseSal:N0}").FontSize(9);
                                        segTable.Cell().BorderBottom(0.5f).BorderColor("#E5E7EB").Padding(4).AlignRight().Text($"{days:0.##}").FontSize(9);
                                        segTable.Cell().BorderBottom(0.5f).BorderColor("#E5E7EB").Padding(4).AlignRight().Text($"{amt:N0} {(isEn ? "VND" : "đ")}").FontSize(9);
                                    }
                                });
                            }
                        }
                        catch { /* ignore non-split breakdown */ }
                    }
                });

                page.Footer().AlignCenter().Text(isEn
                    ? "Automatically generated from QTNSHRM System"
                    : "Phiếu lương được xuất tự động từ hệ thống QTNSHRM").FontSize(9).FontColor("#8F959E");
            });
        });

        return document.GeneratePdf();
    }

    private static readonly Dictionary<string, string> ApprovalWords = new()
    {
        ["Leave"] = "Xin nghỉ phép", ["OT"] = "Làm thêm giờ", ["LateEarly"] = "Đi muộn, về sớm", ["AttendanceFix"] = "Giải trình công",
        ["FaceCheck"] = "Xác minh chấm công", ["WFH"] = "Làm từ xa", ["BusinessTrip"] = "Đi công tác", ["Payment"] = "Đề nghị thanh toán",
        ["Reimbursement"] = "Hoàn ứng chi phí", ["CashAdvance"] = "Tạm ứng tiền mặt", ["Recruitment"] = "Đề xuất tuyển dụng",
        ["Resignation"] = "Xin nghỉ việc", ["ProfileUpdate"] = "Cập nhật hồ sơ", ["Purchase"] = "Đề xuất mua sắm", ["General"] = "Đề xuất chung",
        ["Pending"] = "Chờ duyệt", ["Waiting"] = "Chưa đến lượt", ["Approved"] = "Đã duyệt", ["Rejected"] = "Từ chối", ["Skipped"] = "Không cần duyệt",
        ["Returned"] = "Trả lại để sửa", ["Withdrawn"] = "Đã thu hồi", ["Cancelled"] = "Đã hủy", ["Revoked"] = "Đã hủy", ["Replaced"] = "Đã thay bằng đơn mới",
        ["Paid"] = "đã chi", ["Unpaid"] = "chờ chi", ["None"] = "không cần chi"
    };

    private static string Vi(string word) => ApprovalWords.GetValueOrDefault(word, word);

    public async Task<byte[]> ExportApprovalPdfAsync(int approvalId, IReadOnlyList<string>? hiddenFields = null, CancellationToken cancellationToken = default)
    {
        var hidden = hiddenFields ?? Array.Empty<string>();
        var req = await _dbContext.ApprovalRequests
            .AsNoTracking()
            .Include(r => r.Requester).ThenInclude(e => e.Department)
            .Include(r => r.Steps).ThenInclude(s => s.Approver)
            .FirstOrDefaultAsync(r => r.Id == approvalId, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy đơn phê duyệt mã {approvalId}.");

        var company = _settingService is not null
            ? await _settingService.GetAsync<Models.CompanyProfileSettings>(SettingKeys.CompanyProfile, cancellationToken)
            : new Models.CompanyProfileSettings();

        var doc = Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4);
                page.Margin(28);
                page.DefaultTextStyle(x => x.FontSize(10.5f).FontFamily("Arial"));

                page.Header().Column(col =>
                {
                    ComposeLogo(col, company);
                    col.Item().Text(company.CompanyName).Bold().FontSize(13).FontColor("#3370FF");
                    col.Item().Text($"MST: {company.TaxCode} · {company.Address}").FontSize(8.5f).FontColor("#646A73");
                    col.Item().Text($"PHIẾU ĐỀ NGHỊ & PHÊ DUYỆT (#{req.RequestCode})").Bold().FontSize(15).FontColor("#1F2329");
                    col.Item().PaddingBottom(8).LineHorizontal(1).LineColor("#DEE0E3");
                });

                page.Content().PaddingVertical(10).Column(col =>
                {
                    col.Spacing(8);
                    col.Item().Text($"Tiêu đề: {req.Title}").Bold().FontSize(12);
                    col.Item().Text($"Người đề nghị: {req.Requester.FullName} ({req.Requester.EmployeeCode}) · Phòng ban: {req.Requester.Department.DepartmentName}");
                    col.Item().Text($"Loại đơn: {Vi(req.RequestType)} · Trạng thái: {Vi(req.Status)} · Ngày gửi: {req.SubmittedAt.AddHours(7):dd/MM/yyyy HH:mm}");
                    if (req.TotalAmount is > 0 && !hidden.Contains("totalAmount"))
                        col.Item().Text($"Tổng số tiền: {req.TotalAmount.Value:N0} VNĐ (Thanh toán: {Vi(req.PaymentStatus)})").Bold().FontColor("#3370FF");
                    if (!string.IsNullOrWhiteSpace(req.Reason) && !hidden.Contains("reason"))
                        col.Item().Text($"Lý do / Diễn giải: {req.Reason}");

                    col.Item().PaddingTop(8).Text("LỊCH SỬ XÁC NHẬN & CHỮ KÝ CÁC CẤP").Bold().FontSize(11);
                    col.Item().Table(table =>
                    {
                        table.ColumnsDefinition(cols =>
                        {
                            cols.ConstantColumn(45);
                            cols.RelativeColumn(2);
                            cols.RelativeColumn(1.5f);
                            cols.RelativeColumn(1.2f);
                            cols.RelativeColumn(2);
                        });

                        table.Header(h =>
                        {
                            h.Cell().Background("#F5F6F7").Padding(5).Text("Bước").Bold();
                            h.Cell().Background("#F5F6F7").Padding(5).Text("Người duyệt").Bold();
                            h.Cell().Background("#F5F6F7").Padding(5).Text("Vai trò").Bold();
                            h.Cell().Background("#F5F6F7").Padding(5).Text("Trạng thái").Bold();
                            h.Cell().Background("#F5F6F7").Padding(5).Text("Ghi chú / Thời gian").Bold();
                        });

                        foreach (var s in req.Steps.OrderBy(x => x.StepOrder))
                        {
                            table.Cell().BorderBottom(0.5f).BorderColor("#DEE0E3").Padding(5).Text($"#{s.StepOrder}");
                            table.Cell().BorderBottom(0.5f).BorderColor("#DEE0E3").Padding(5).Text(s.Approver.FullName);
                            table.Cell().BorderBottom(0.5f).BorderColor("#DEE0E3").Padding(5).Text(ApprovalService.StepRoleLabel(s.StepRole));
                            table.Cell().BorderBottom(0.5f).BorderColor("#DEE0E3").Padding(5).Text(Vi(s.Status));
                            table.Cell().BorderBottom(0.5f).BorderColor("#DEE0E3").Padding(5).Column(note =>
                            {
                                if (!string.IsNullOrWhiteSpace(s.Comment)) note.Item().Text(s.Comment);
                                if (s.ActionAt.HasValue) note.Item().Text(s.ActionAt.Value.AddHours(7).ToString("dd/MM/yyyy HH:mm")).FontColor("#646A73");
                                if (s.SignatureUrl is not null && _env is not null && FacePhotos.FindFile(_env, s.SignatureUrl) is { } signature)
                                    note.Item().Height(40).AlignLeft().Image(signature).FitArea();
                            });
                        }
                    });
                });

                page.Footer().AlignCenter().Text("Phiếu phê duyệt được xuất tự động từ hệ thống QTNSHRM").FontSize(9).FontColor("#8F959E");
            });
        });

        return doc.GeneratePdf();
    }

    public async Task<byte[]> ExportBankTransferExcelAsync(int periodId, CancellationToken cancellationToken = default)
    {
        var period = await _dbContext.PayrollPeriods.AsNoTracking()
            .FirstOrDefaultAsync(p => p.Id == periodId, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy kỳ lương mã {periodId}.");

        var slips = await _dbContext.Payslips.AsNoTracking()
            .Include(p => p.Employee)
            .Where(p => p.PayrollPeriodId == periodId && p.NetSalary > 0)
            .OrderBy(p => p.Employee.EmployeeCode)
            .ToListAsync(cancellationToken);

        using var wb = new XLWorkbook();
        var ws = wb.Worksheets.Add("ChuyenKhoan_NH");

        var headers = new[] { "STT", "Họ tên", "Số tài khoản", "Ngân hàng", "Số tiền thực lĩnh", "Nội dung chuyển khoản" };
        for (int i = 0; i < headers.Length; i++)
        {
            var cell = ws.Cell(1, i + 1);
            cell.Value = headers[i];
            cell.Style.Font.Bold = true;
            cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#3370FF");
            cell.Style.Font.FontColor = XLColor.White;
        }

        var label = period.PeriodType == "Bonus" ? $"Thuong T{period.Month:00}/{period.Year}" : $"Luong T{period.Month:00}/{period.Year}";
        int row = 2;
        int idx = 1;
        foreach (var s in slips)
        {
            ws.Cell(row, 1).Value = idx++;
            ws.Cell(row, 2).Value = s.Employee.FullName;
            ws.Cell(row, 3).Value = s.Employee.BankAccountNo ?? "";
            ws.Cell(row, 4).Value = s.Employee.BankName ?? "";
            ws.Cell(row, 5).Value = s.NetSalary;
            ws.Cell(row, 5).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 6).Value = $"Thanh toan {label} - {s.Employee.EmployeeCode}";
            row++;
        }

        ws.Columns().AdjustToContents();
        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ms.ToArray();
    }

    public async Task<byte[]> ExportHrAnalyticsExcelAsync(
        int? year, int? month, int? departmentId, DateOnly? fromDate, DateOnly? toDate,
        CancellationToken cancellationToken = default)
    {
        var analytics = _analyticsService ?? throw new AppException("Dịch vụ báo cáo phân tích chưa được cấu hình.", 503);
        var data = await analytics.GetDashboardAsync(year, month, departmentId, fromDate, toDate, cancellationToken);
        using var workbook = new XLWorkbook();

        var summary = workbook.Worksheets.Add("TongQuan");
        summary.Cell(1, 1).Value = "BÁO CÁO & PHÂN TÍCH NHÂN SỰ";
        summary.Range(1, 1, 1, 3).Merge();
        summary.Cell(1, 1).Style.Font.Bold = true;
        summary.Cell(1, 1).Style.Font.FontSize = 16;
        summary.Cell(2, 1).Value = "Từ ngày";
        summary.Cell(2, 2).Value = data.PeriodStartDate.ToString("yyyy-MM-dd");
        summary.Cell(3, 1).Value = "Đến ngày";
        summary.Cell(3, 2).Value = data.PeriodEndDate.ToString("yyyy-MM-dd");
        summary.Cell(5, 1).Value = "Chỉ số";
        summary.Cell(5, 2).Value = "Giá trị";
        StyleAnalyticsHeader(summary.Range(5, 1, 5, 2));
        var kpis = new (string Label, object Value)[]
        {
            ("Số nhân sự đầu kỳ", data.Kpis.HeadcountAtPeriodStart),
            ("Số nhân sự cuối kỳ", data.Kpis.TotalEmployees),
            ("Tuyển mới", data.Kpis.NewHiresThisMonth),
            ("Nghỉ việc", data.Kpis.ResignationsInPeriod),
            ("Tăng/giảm số nhân sự (%)", data.Kpis.HeadcountChangePercent),
            ("Tỷ lệ nghỉ việc (%)", data.Kpis.TurnoverRate),
            ("Ngày phép có lương", data.LeaveSummary?.PaidLeaveDays ?? 0m),
            ("Ngày nghỉ không lương/vắng", data.LeaveSummary?.UnpaidLeaveDays ?? 0m),
            ("Số dư phép còn lại", data.LeaveSummary?.LeaveBalanceRemaining ?? 0m),
            ("Đơn phép chờ duyệt", data.LeaveSummary?.PendingLeaveRequests ?? 0),
            ("Tổng giờ làm thêm", data.OvertimeSummary?.TotalOvertimeHours ?? 0m),
            ("Giờ làm thêm chờ duyệt", data.OvertimeSummary?.PendingApprovalHours ?? 0m),
            ("Tỷ lệ vắng (%)", data.AttendanceBreakdown.AbsenceRatePercent)
        };
        var r = 6;
        foreach (var (label, value) in kpis)
        {
            summary.Cell(r, 1).Value = label;
            summary.Cell(r, 2).Value = XLCellValue.FromObject(value);
            r++;
        }
        summary.Columns().AdjustToContents();

        var departmentSheet = workbook.Worksheets.Add("TheoPhongBan");
        var deptHeaders = new[] { "Mã phòng ban", "Phòng ban", "Số nhân sự", "Tuyển mới", "Nghỉ việc", "Ngày có mặt", "Ngày nghỉ phép", "Ngày vắng", "Giờ làm thêm", "Tổng thu nhập", "Thực lĩnh", "Chi phí công ty" };
        for (var i = 0; i < deptHeaders.Length; i++) departmentSheet.Cell(1, i + 1).Value = deptHeaders[i];
        StyleAnalyticsHeader(departmentSheet.Range(1, 1, 1, deptHeaders.Length));
        var row = 2;
        foreach (var dept in data.DepartmentDetails ?? Array.Empty<AnalyticsDepartmentReportDto>())
        {
            departmentSheet.Cell(row, 1).Value = dept.DepartmentId;
            departmentSheet.Cell(row, 2).Value = dept.DepartmentName;
            departmentSheet.Cell(row, 3).Value = dept.Headcount;
            departmentSheet.Cell(row, 4).Value = dept.NewHires;
            departmentSheet.Cell(row, 5).Value = dept.Resignations;
            departmentSheet.Cell(row, 6).Value = dept.PresentDays;
            departmentSheet.Cell(row, 7).Value = dept.PaidLeaveDays;
            departmentSheet.Cell(row, 8).Value = dept.UnpaidLeaveDays;
            departmentSheet.Cell(row, 9).Value = dept.OvertimeHours;
            if (dept.PayrollGross.HasValue) departmentSheet.Cell(row, 10).Value = dept.PayrollGross.Value;
            if (dept.PayrollNet.HasValue) departmentSheet.Cell(row, 11).Value = dept.PayrollNet.Value;
            if (dept.EmployerCost.HasValue) departmentSheet.Cell(row, 12).Value = dept.EmployerCost.Value;
            row++;
        }
        departmentSheet.Columns().AdjustToContents();
        departmentSheet.SheetView.FreezeRows(1);
        departmentSheet.RangeUsed()?.SetAutoFilter();

        if (data.MonthlyPayrollTrend is { Count: > 0 } payroll)
        {
            var payrollSheet = workbook.Worksheets.Add("QuyLuong");
            var payrollHeaders = new[] { "Kỳ", "Tổng thu nhập", "Thực lĩnh", "Chi phí công ty" };
            for (var i = 0; i < payrollHeaders.Length; i++) payrollSheet.Cell(1, i + 1).Value = payrollHeaders[i];
            StyleAnalyticsHeader(payrollSheet.Range(1, 1, 1, payrollHeaders.Length));
            var rr = 2;
            foreach (var p in payroll)
            {
                payrollSheet.Cell(rr, 1).Value = p.MonthLabel;
                payrollSheet.Cell(rr, 2).Value = p.TotalGrossSalary;
                payrollSheet.Cell(rr, 3).Value = p.TotalNetSalary;
                payrollSheet.Cell(rr, 4).Value = p.TotalEmployerCost;
                rr++;
            }
            payrollSheet.Columns().AdjustToContents();
            payrollSheet.RangeUsed()?.SetAutoFilter();
        }

        using var memory = new MemoryStream();
        workbook.SaveAs(memory);
        return memory.ToArray();
    }

    public async Task<byte[]> ExportHrAnalyticsPdfAsync(
        int? year, int? month, int? departmentId, DateOnly? fromDate, DateOnly? toDate,
        CancellationToken cancellationToken = default)
    {
        var analytics = _analyticsService ?? throw new AppException("Dịch vụ báo cáo phân tích chưa được cấu hình.", 503);
        var data = await analytics.GetDashboardAsync(year, month, departmentId, fromDate, toDate, cancellationToken);
        var company = _settingService is not null
            ? await _settingService.GetAsync<Models.CompanyProfileSettings>(SettingKeys.CompanyProfile, cancellationToken)
            : new Models.CompanyProfileSettings();
        var doc = Document.Create(container => container.Page(page =>
        {
            page.Size(PageSizes.A4.Landscape());
            page.Margin(28);
            page.DefaultTextStyle(x => x.FontFamily("Arial").FontSize(9));
            page.Header().Column(col =>
            {
                ComposeLogo(col, company);
                col.Item().Text(company.CompanyName).Bold().FontSize(12).FontColor("#3370FF");
                col.Item().Text("BÁO CÁO & PHÂN TÍCH NHÂN SỰ").Bold().FontSize(15);
                col.Item().Text($"Kỳ báo cáo: {data.PeriodStartDate:dd/MM/yyyy} – {data.PeriodEndDate:dd/MM/yyyy}").FontColor("#646A73");
            });
            page.Content().PaddingTop(12).Column(col =>
            {
                col.Spacing(10);
                col.Item().Text($"Số nhân sự đầu kỳ: {data.Kpis.HeadcountAtPeriodStart:N0}   |   Cuối kỳ: {data.Kpis.TotalEmployees:N0}   |   Tuyển mới: {data.Kpis.NewHiresThisMonth:N0}   |   Nghỉ việc: {data.Kpis.ResignationsInPeriod:N0}   |   Tỷ lệ nghỉ việc: {data.Kpis.TurnoverRate:N1}%").Bold();
                col.Item().Text($"Nghỉ phép có lương: {data.LeaveSummary?.PaidLeaveDays ?? 0m:N1} ngày   |   Nghỉ không lương/vắng: {data.LeaveSummary?.UnpaidLeaveDays ?? 0m:N1} ngày   |   Làm thêm giờ: {data.OvertimeSummary?.TotalOvertimeHours ?? 0m:N1} giờ   |   Vắng: {data.AttendanceBreakdown.AbsenceRatePercent:N2}%");
                var showPayrollColumns = data.DepartmentDetails?.Any(d => d.PayrollGross.HasValue) == true;
                col.Item().Table(table =>
                {
                    table.ColumnsDefinition(columns =>
                    {
                        columns.RelativeColumn(3); columns.ConstantColumn(35); columns.ConstantColumn(35);
                        columns.ConstantColumn(35); columns.ConstantColumn(40); columns.ConstantColumn(35);
                        columns.ConstantColumn(35); columns.ConstantColumn(40);
                        if (showPayrollColumns)
                        { columns.ConstantColumn(62); columns.ConstantColumn(62); columns.ConstantColumn(70); }
                    });
                    table.Header(header =>
                    {
                        AnalyticsPdfCell(header.Cell(), "Phòng ban", true); AnalyticsPdfCell(header.Cell(), "Số NS", true);
                        AnalyticsPdfCell(header.Cell(), "Tuyển", true); AnalyticsPdfCell(header.Cell(), "Nghỉ", true);
                        AnalyticsPdfCell(header.Cell(), "Có mặt", true); AnalyticsPdfCell(header.Cell(), "Phép", true);
                        AnalyticsPdfCell(header.Cell(), "Vắng", true); AnalyticsPdfCell(header.Cell(), "Làm thêm (giờ)", true);
                        if (showPayrollColumns)
                        { AnalyticsPdfCell(header.Cell(), "Tổng thu nhập", true); AnalyticsPdfCell(header.Cell(), "Thực lĩnh", true); AnalyticsPdfCell(header.Cell(), "Chi phí công ty", true); }
                    });
                    foreach (var department in data.DepartmentDetails ?? Array.Empty<AnalyticsDepartmentReportDto>())
                    {
                        AnalyticsPdfCell(table.Cell(), department.DepartmentName);
                        AnalyticsPdfCell(table.Cell(), department.Headcount.ToString());
                        AnalyticsPdfCell(table.Cell(), department.NewHires.ToString());
                        AnalyticsPdfCell(table.Cell(), department.Resignations.ToString());
                        AnalyticsPdfCell(table.Cell(), department.PresentDays.ToString());
                        AnalyticsPdfCell(table.Cell(), department.PaidLeaveDays.ToString("N1"));
                        AnalyticsPdfCell(table.Cell(), department.UnpaidLeaveDays.ToString("N1"));
                        AnalyticsPdfCell(table.Cell(), department.OvertimeHours.ToString("N1"));
                        if (showPayrollColumns)
                        {
                            AnalyticsPdfCell(table.Cell(), department.PayrollGross?.ToString("N0") ?? "—");
                            AnalyticsPdfCell(table.Cell(), department.PayrollNet?.ToString("N0") ?? "—");
                            AnalyticsPdfCell(table.Cell(), department.EmployerCost?.ToString("N0") ?? "—");
                        }
                    }
                });
                if (data.MonthlyPayrollTrend is { Count: > 0 } payroll)
                    col.Item().Text("Quỹ lương đã phát hành: " + string.Join(" · ", payroll.Select(p => $"{p.MonthLabel}: Tổng thu nhập {p.TotalGrossSalary:N0}, Thực lĩnh {p.TotalNetSalary:N0}"))).FontSize(8);
            });
            page.Footer().AlignCenter().Text(text =>
            {
                text.Span("Báo cáo theo phạm vi quyền dữ liệu của người xuất · ");
                text.CurrentPageNumber();
                text.Span("/");
                text.TotalPages();
            });
        }));
        return doc.GeneratePdf();
    }

    private static void StyleAnalyticsHeader(IXLRange range)
    {
        range.Style.Font.Bold = true;
        range.Style.Fill.BackgroundColor = XLColor.FromHtml("#3370FF");
        range.Style.Font.FontColor = XLColor.White;
        range.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
    }

    private static void AnalyticsPdfCell(IContainer cell, string value, bool isHeader = false)
    {
        var container = cell.BorderBottom(0.5f).BorderColor("#DEE0E3").PaddingVertical(4).PaddingHorizontal(3);
        if (isHeader) container = container.Background("#3370FF");
        var text = container.Text(value);
        if (isHeader) text.Bold().FontColor(Colors.White);
    }

    private void ComposeLogo(ColumnDescriptor col, CompanyProfileSettings company)
    {
        if (_env is null) return;
        var logo = ImageFiles.TryRead(company.LogoUrl, _env.WebRootPath ?? Path.Combine(_env.ContentRootPath, "wwwroot"));
        if (logo is not null) col.Item().PaddingBottom(4).Height(36).AlignLeft().Image(logo).FitArea();
    }
}
