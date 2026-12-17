using System.Collections.Concurrent;

namespace QTNSHRM.Services;

public class ChatPresenceTracker
{
    private readonly ConcurrentDictionary<int, HashSet<string>> _onlineUsers = new();

    public bool UserConnected(int userId, string connectionId)
    {
        var set = _onlineUsers.GetOrAdd(userId, _ => new HashSet<string>());
        lock (set)
        {
            var wasEmpty = set.Count == 0;
            set.Add(connectionId);
            return wasEmpty;
        }
    }

    public bool UserDisconnected(int userId, string connectionId)
    {
        if (!_onlineUsers.TryGetValue(userId, out var set))
            return false;

        lock (set)
        {
            set.Remove(connectionId);
            if (set.Count == 0)
            {
                _onlineUsers.TryRemove(userId, out _);
                return true;
            }
            return false;
        }
    }

    public bool IsOnline(int userId)
    {
        if (!_onlineUsers.TryGetValue(userId, out var set))
            return false;
        lock (set)
        {
            return set.Count > 0;
        }
    }

    public IReadOnlyCollection<int> GetOnlineUserIds() => _onlineUsers.Keys.ToList();

    public IReadOnlyList<string> GetConnectionIds(int userId)
    {
        if (!_onlineUsers.TryGetValue(userId, out var set))
            return Array.Empty<string>();
        lock (set)
        {
            return set.ToList();
        }
    }
}

