namespace QTNSHRM.Common;

public static class VietnamTimeHelper
{
    public static DateTime Now()
    {
        try
        {
            var tz = TimeZoneInfo.FindSystemTimeZoneById("SE Asia Standard Time");
            return TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, tz);
        }
        catch
        {
            return DateTime.UtcNow.AddHours(7);
        }
    }

    public static DateOnly Today() => DateOnly.FromDateTime(Now());
}

