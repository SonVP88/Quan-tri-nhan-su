using System.Text.RegularExpressions;

namespace QTNSHRM.Common;

/// <summary>Tên của AI Agent trong Tin nhắn và cách nhận ra khi được nhắc tới.</summary>
public static class AiBot
{
    public const string DefaultName = "Trợ lý AI";
    public const int MaxNameLength = 30;

    // Cách gọi cũ vẫn dùng được sau khi đổi tên.
    private static readonly string[] LegacyTags = { "Bot", "LarkAI" };

    public static string NameOrDefault(string? name) => string.IsNullOrWhiteSpace(name) ? DefaultName : name.Trim();

    /// <summary>Kiểm tra tên do quản trị viên nhập; để trống thì dùng tên mặc định.</summary>
    public static string Validate(string? name)
    {
        var value = Regex.Replace(NameOrDefault(name), @"\s+", " ");
        if (value.Length < 2 || value.Length > MaxNameLength || !Regex.IsMatch(value, @"^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} ._\-]*$"))
            throw new AppException($"Tên bot phải có từ 2 đến {MaxNameLength} ký tự, chỉ gồm chữ, số, khoảng trắng, dấu chấm hoặc gạch nối.");
        return value;
    }

    public static bool IsMentioned(string? content, string? name)
        => !string.IsNullOrEmpty(content) && LegacyTags.Prepend(NameOrDefault(name))
            .Any(tag => Regex.IsMatch(content, $@"@{Regex.Escape(tag)}(?![\p{{L}}\p{{M}}\p{{N}}])", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant));
}
