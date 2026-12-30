using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.WebUtilities;

namespace QTNSHRM.Common;

/// <summary>
/// Ảnh khuôn mặt và ảnh chấm công. Chỉ mở được bằng đường dẫn có chữ ký do máy chủ cấp cho người đã đăng nhập
/// và hết hạn sau vài giờ; thẻ ảnh trên trình duyệt không gửi kèm được mã đăng nhập nên phải ký vào đường dẫn.
/// </summary>
public static class FacePhotos
{
    private const int MaxBytes = 3 * 1024 * 1024;
    private static readonly TimeSpan Lifetime = TimeSpan.FromHours(2);
    private static byte[] _key = RandomNumberGenerator.GetBytes(32);

    public static void Configure(string secret) =>
        _key = HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), "face-photo-url"u8);

    public static bool IsProtected(PathString path) =>
        path.StartsWithSegments("/uploads/faces", StringComparison.OrdinalIgnoreCase) ||
        path.StartsWithSegments("/uploads/attendance", StringComparison.OrdinalIgnoreCase) ||
        path.StartsWithSegments("/uploads/signatures", StringComparison.OrdinalIgnoreCase);

    public static string? Sign(string? url)
    {
        if (string.IsNullOrEmpty(url) || url.Contains('?') || !IsProtected(new PathString(url))) return url;
        var expires = DateTimeOffset.UtcNow.Add(Lifetime).ToUnixTimeSeconds();
        return $"{url}?exp={expires}&sig={Signature(url, expires)}";
    }

    public static bool IsAllowed(HttpRequest request) =>
        long.TryParse(request.Query["exp"], out var expires) &&
        expires > DateTimeOffset.UtcNow.ToUnixTimeSeconds() &&
        CryptographicOperations.FixedTimeEquals(
            Encoding.ASCII.GetBytes(Signature(request.Path.Value!, expires)),
            Encoding.ASCII.GetBytes(request.Query["sig"].ToString()));

    private static string Signature(string path, long expires) =>
        WebEncoders.Base64UrlEncode(HMACSHA256.HashData(_key, Encoding.UTF8.GetBytes($"{path}|{expires}")));

    /// <summary>Đọc ảnh JPG máy khách gửi lên, có hoặc không có phần đầu "data:image/jpeg;base64,".</summary>
    public static byte[] Decode(string? photoBase64, string error = "Ảnh khuôn mặt không hợp lệ. Vui lòng chụp lại.")
    {
        var raw = photoBase64 ?? "";
        raw = raw[(raw.IndexOf(',') + 1)..];
        if (raw.Length == 0 || raw.Length > MaxBytes / 3 * 4) throw new AppException(error);
        try
        {
            var bytes = Convert.FromBase64String(raw);
            if (ImageFiles.DetectExtension(bytes) == ".jpg") return bytes;
        }
        catch (FormatException) { }
        throw new AppException(error);
    }

    /// <summary>Thư mục ngoài wwwroot nên không có cách viết đường dẫn nào mở được ảnh mà không qua chữ ký.</summary>
    private static string Root(IWebHostEnvironment env) => Path.Combine(env.ContentRootPath, "App_Data", "uploads");

    public static string? FindFile(IWebHostEnvironment env, PathString url)
    {
        var root = Path.GetFullPath(Root(env)) + Path.DirectorySeparatorChar;
        var path = Path.GetFullPath(Path.Combine(root, url.Value!["/uploads/".Length..]));
        return path.StartsWith(root, StringComparison.OrdinalIgnoreCase) && File.Exists(path) ? path : null;
    }

    /// <summary>Chuyển ảnh lưu kiểu cũ trong wwwroot sang chỗ kín; đường dẫn trong cơ sở dữ liệu giữ nguyên.</summary>
    public static void MoveOutOfWebRoot(IWebHostEnvironment env)
    {
        var old = Path.Combine(env.WebRootPath ?? Path.Combine(env.ContentRootPath, "wwwroot"), "uploads");
        foreach (var folder in new[] { "faces", "attendance" })
        {
            var source = Path.Combine(old, folder);
            if (!Directory.Exists(source)) continue;
            foreach (var file in Directory.EnumerateFiles(source, "*", SearchOption.AllDirectories).ToList())
            {
                var target = Path.Combine(Root(env), Path.GetRelativePath(old, file));
                Directory.CreateDirectory(Path.GetDirectoryName(target)!);
                File.Move(file, target, overwrite: false);
            }
        }
    }

    /// <summary>Lưu ảnh vào uploads/{folder}. Tên tệp có phần ngẫu nhiên nên không đoán được.</summary>
    public static async Task<string> SaveAsync(byte[] jpeg, IWebHostEnvironment env, string folder, string prefix, CancellationToken ct)
    {
        var directory = Path.Combine(Root(env), folder);
        Directory.CreateDirectory(directory);
        var name = $"{prefix}_{DateTime.UtcNow:yyyyMMddHHmmss}_{Guid.NewGuid():N}.jpg";
        await File.WriteAllBytesAsync(Path.Combine(directory, name), jpeg, ct);
        return $"/uploads/{folder}/{name}";
    }
}

/// <summary>Đường dẫn ảnh gửi ra giao diện luôn kèm chữ ký.</summary>
public sealed class SignedPhotoUrlConverter : JsonConverter<string?>
{
    public override string? Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options) => reader.GetString();

    public override void Write(Utf8JsonWriter writer, string? value, JsonSerializerOptions options) =>
        writer.WriteStringValue(FacePhotos.Sign(value));
}
