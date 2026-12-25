using ClosedXML.Excel;

namespace QTNSHRM.Common;

/// <summary>Dựng tệp Excel một bảng: tiêu đề, hàng đầu cột và dữ liệu.</summary>
public static class ExcelTable
{
    public const string ContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    public static byte[] Build(string sheetName, string title, string[] headers, IEnumerable<object?[]> rows)
    {
        using var wb = new XLWorkbook();
        var ws = wb.Worksheets.Add(sheetName);
        ws.Cell(1, 1).Value = title;
        ws.Cell(1, 1).Style.Font.Bold = true;
        ws.Cell(1, 1).Style.Font.FontSize = 14;

        for (var i = 0; i < headers.Length; i++)
        {
            var cell = ws.Cell(3, i + 1);
            cell.Value = headers[i];
            cell.Style.Font.Bold = true;
            cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#3370FF");
            cell.Style.Font.FontColor = XLColor.White;
        }

        var row = 4;
        foreach (var values in rows)
        {
            for (var i = 0; i < values.Length; i++)
            {
                var cell = ws.Cell(row, i + 1);
                switch (values[i])
                {
                    case null: break;
                    case decimal money:
                        cell.Value = money;
                        cell.Style.NumberFormat.Format = "#,##0";
                        break;
                    case DateOnly date:
                        cell.Value = date.ToDateTime(TimeOnly.MinValue);
                        cell.Style.DateFormat.Format = "dd/MM/yyyy";
                        break;
                    default:
                        // SetValue giữ nguyên dạng chữ, không để Excel hiểu thành công thức.
                        cell.SetValue(values[i]!.ToString());
                        break;
                }
            }
            row++;
        }

        ws.SheetView.FreezeRows(3);
        ws.Columns().AdjustToContents(3, Math.Min(row, 500));
        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ms.ToArray();
    }
}
