namespace QTNSHRM.Common;

/// <summary>Ảnh dùng chung trên giao diện (ảnh nhóm, logo). Kiểm tra theo nội dung tệp, không tin phần mở rộng.</summary>
public static class ImageFiles
{
    public const int MaxBytes = 2 * 1024 * 1024;
    private const string UrlPrefix = "/uploads/images/";

    public static string? DetectExtension(ReadOnlySpan<byte> b)
    {
        if (b.StartsWith(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A })) return ".png";
        if (b.StartsWith(new byte[] { 0xFF, 0xD8, 0xFF })) return ".jpg";
        if (b.Length >= 12 && b.StartsWith("RIFF"u8) && b.Slice(8, 4).SequenceEqual("WEBP"u8)) return ".webp";
        return null;
    }

    public static async Task<string> SaveAsync(IFormFile? file, string webRoot, CancellationToken ct = default)
    {
        if (file is null || file.Length == 0) throw new AppException("Vui lòng chọn ảnh.");
        if (file.Length > MaxBytes) throw new AppException("Ảnh tối đa 2 MB.");
        using var buffer = new MemoryStream();
        await file.CopyToAsync(buffer, ct);
        var bytes = buffer.ToArray();
        var ext = DetectExtension(bytes) ?? throw new AppException("Chỉ chấp nhận ảnh PNG, JPG hoặc WEBP.");

        var month = VietnamTimeHelper.Now().ToString("yyyyMM");
        var dir = Path.Combine(webRoot, "uploads", "images", month);
        Directory.CreateDirectory(dir);
        var name = $"{Guid.NewGuid():N}{ext}";
        await File.WriteAllBytesAsync(Path.Combine(dir, name), bytes, ct);
        return $"{UrlPrefix}{month}/{name}";
    }

    /// <summary>Xóa ảnh cũ đã thay. Chỉ động tới tệp nằm trong thư mục ảnh tải lên; lỗi xóa không làm hỏng thao tác chính.</summary>
    public static void TryDelete(string? url, string webRoot)
    {
        if (string.IsNullOrWhiteSpace(url) || ResolvePath(url, webRoot) is not { } path) return;
        try { File.Delete(path); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { }
    }

    private static string? ResolvePath(string url, string webRoot)
    {
        if (!url.StartsWith(UrlPrefix, StringComparison.OrdinalIgnoreCase)) return null;
        var root = Path.GetFullPath(Path.Combine(webRoot, "uploads", "images")) + Path.DirectorySeparatorChar;
        var path = Path.GetFullPath(Path.Combine(root, url[UrlPrefix.Length..]));
        return path.StartsWith(root, StringComparison.OrdinalIgnoreCase) && File.Exists(path) ? path : null;
    }

    /// <summary>Đọc logo để in vào PDF. Chỉ đọc ảnh đã tải lên hệ thống, không gọi ra địa chỉ bên ngoài.</summary>
    public static byte[]? TryRead(string? url, string webRoot)
    {
        if (string.IsNullOrWhiteSpace(url)) return null;
        try
        {
            byte[] bytes;
            if (url.StartsWith("data:image/", StringComparison.OrdinalIgnoreCase))
            {
                bytes = Convert.FromBase64String(url[(url.IndexOf(',') + 1)..]);
            }
            else if (ResolvePath(url, webRoot) is { } path) bytes = File.ReadAllBytes(path);
            else return null;
            return DetectExtension(bytes) is null ? null : bytes;
        }
        catch (Exception ex) when (ex is FormatException or IOException or UnauthorizedAccessException or ArgumentException)
        {
            return null;
        }
    }
}
