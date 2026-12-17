namespace QTNSHRM.Models;

public record GlobalSearchEmployeeItem(
    int Id,
    string EmployeeCode,
    string FullName,
    string DepartmentName,
    string PositionName,
    string? AvatarUrl
);

public record GlobalSearchApprovalItem(
    int Id,
    string RequestCode,
    string Title,
    string Category,
    string Status,
    string RequesterName
);

public record GlobalSearchTaskItem(
    int Id,
    string Title,
    string Status,
    string Priority,
    string AssigneeName,
    DateTime? DueDate
);

public record GlobalSearchChatRoomItem(
    int Id,
    string RoomType,
    string Name,
    string? AvatarUrl,
    int MemberCount
);

public record GlobalSearchResponse(
    List<GlobalSearchEmployeeItem> Employees,
    List<GlobalSearchApprovalItem> Approvals,
    List<GlobalSearchTaskItem> Tasks,
    List<GlobalSearchChatRoomItem> ChatRooms
);

