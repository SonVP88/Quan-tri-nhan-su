using System.Text.Json;

namespace QTNSHRM.Services;

/// <summary>
/// Bộ khuôn mặt gốc của nhân viên: nhiều góc chụp, mỗi góc là một dãy 128 số. Góc đầu tiên là nhìn thẳng.
/// Mẫu kiểu cũ chỉ có một dãy và chưa qua kiểm tra che mặt nên coi như chưa đăng ký.
/// </summary>
public static class FaceTemplates
{
    public const int DescriptorLength = 128;
    /// <summary>Nhìn thẳng, quay trái, quay phải.</summary>
    public const int RequiredAngles = 3;
    /// <summary>Các góc xa hơn mức này thì không chắc là cùng một người.</summary>
    public const double SamePersonDistance = 0.6;
    /// <summary>Gần hơn mức này với nhân viên khác thì coi là trùng khuôn mặt.</summary>
    public const double DuplicateDistance = 0.4;

    public static bool IsRegistered(string? json) => Parse(json).Length >= RequiredAngles;

    public static double[][] Parse(string? json)
    {
        if (string.IsNullOrWhiteSpace(json) || !json.TrimStart().StartsWith("[[")) return Array.Empty<double[]>();
        return JsonSerializer.Deserialize<double[][]>(json) ?? Array.Empty<double[]>();
    }

    public static bool IsValid(double[]? descriptor) =>
        descriptor is { Length: DescriptorLength } && descriptor.All(double.IsFinite) && descriptor.Any(v => v != 0);

    public static double Distance(double[] a, double[] b)
    {
        double sum = 0;
        for (var i = 0; i < a.Length; i++) sum += (a[i] - b[i]) * (a[i] - b[i]);
        return Math.Sqrt(sum);
    }

    /// <summary>Độ khớp theo góc gốc gần nhất. Khoảng cách 0,55 ứng với 80%.</summary>
    public static decimal Score(double[] live, double[][] templates)
    {
        if (templates.Length == 0) return 0m;
        var distance = templates.Min(t => Distance(live, t));
        return Math.Round((decimal)Math.Clamp((1.0 - Math.Max(0.0, distance - 0.25) / 1.5) * 100.0, 0.0, 100.0), 2);
    }
}
