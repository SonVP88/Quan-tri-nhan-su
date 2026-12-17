using System.Text.Json;

namespace QTNSHRM.Common;

/// <summary>
/// Quy tắc hiển thị task dùng chung cho Work Hub và Tasks/Chat task.
/// Cả hai màn hình đều đọc/ghi bảng WorkTasks; các field Assignee, Co/CC (TaskAssignees)
/// và Follower phải được nhìn thấy thống nhất giữa hai hệ.
/// </summary>
public static class TaskAccessRules
{
    private static readonly JsonSerializerOptions WebJson = new(JsonSerializerDefaults.Web);

    public static List<int> ParseFollowerIds(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return new();
        try
        {
            return JsonSerializer.Deserialize<List<int>>(json, WebJson) ?? new();
        }
        catch (JsonException)
        {
            return new();
        }
    }

    public static bool IsFollower(string? json, int userId) => ParseFollowerIds(json).Contains(userId);
}
