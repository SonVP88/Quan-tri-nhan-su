using System.Globalization;
using System.Text.Json;

namespace QTNSHRM.Services;

public interface IMessageLocalizer
{
    string CurrentLanguage { get; }
    string Get(string key, params object[] args);
    string GetForCulture(string culture, string key, params object[] args);
}

public class MessageLocalizer : IMessageLocalizer
{
    private readonly IReadOnlyDictionary<string, string> _vi;
    private readonly IReadOnlyDictionary<string, string> _en;

    public MessageLocalizer(IWebHostEnvironment env)
    {
        var baseDir = Path.Combine(env.ContentRootPath, "Resources", "Localization");
        if (!Directory.Exists(baseDir))
            baseDir = Path.Combine(AppContext.BaseDirectory, "Resources", "Localization");

        _vi = LoadDictionary(Path.Combine(baseDir, "vi.json"));
        _en = LoadDictionary(Path.Combine(baseDir, "en.json"));
    }

    public string CurrentLanguage => NormalizeLanguage(CultureInfo.CurrentUICulture.TwoLetterISOLanguageName);

    public string Get(string key, params object[] args)
        => GetForCulture(CurrentLanguage, key, args);

    public string GetForCulture(string culture, string key, params object[] args)
    {
        var lang = NormalizeLanguage(culture);
        var dict = lang == "en" ? _en : _vi;
        if (!dict.TryGetValue(key, out var template) && !_vi.TryGetValue(key, out template))
            return key;

        if (args is null || args.Length == 0)
            return template;

        try
        {
            return string.Format(CultureInfo.InvariantCulture, template, args);
        }
        catch
        {
            return template;
        }
    }

    public static string NormalizeLanguage(string? culture)
    {
        if (string.IsNullOrWhiteSpace(culture)) return "vi";
        return culture.Trim().StartsWith("en", StringComparison.OrdinalIgnoreCase) ? "en" : "vi";
    }

    private static IReadOnlyDictionary<string, string> LoadDictionary(string path)
    {
        if (!File.Exists(path))
            return new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        var json = File.ReadAllText(path);
        var parsed = JsonSerializer.Deserialize<Dictionary<string, string>>(json);
        return parsed is not null
            ? new Dictionary<string, string>(parsed, StringComparer.OrdinalIgnoreCase)
            : new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
    }
}

