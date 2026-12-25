using System.Globalization;
using System.Text;

namespace QTNSHRM.Common;

public static class TextSearch
{
    /// <summary>Bỏ dấu và chữ hoa để tìm tiếng Việt không cần gõ dấu.</summary>
    public static string Normalize(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return "";
        var chars = value.Trim().Normalize(NormalizationForm.FormD)
            .Where(c => CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark);
        return new string(chars.ToArray()).Replace('đ', 'd').Replace('Đ', 'D').ToLowerInvariant();
    }
}
