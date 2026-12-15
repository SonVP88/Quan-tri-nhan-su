namespace QTNSHRM.Models;

public record DepartmentDto(
    int Id,
    string DepartmentCode,
    string DepartmentName,
    int? ParentId,
    string? ParentName,
    int? ManagerId,
    string? ManagerName,
    string? ManagerCode,
    int Level,
    int SortOrder,
    bool IsActive,
    int EmployeeCount
);

public class DepartmentTreeDto
{
    public int Id { get; set; }
    public string DepartmentCode { get; set; } = string.Empty;
    public string DepartmentName { get; set; } = string.Empty;
    public int? ParentId { get; set; }
    public int? ManagerId { get; set; }
    public string? ManagerName { get; set; }
    public string? ManagerCode { get; set; }
    public int Level { get; set; }
    public int SortOrder { get; set; }
    public int DirectEmployeeCount { get; set; }
    public int TotalEmployeeCount { get; set; }
    public List<DepartmentTreeDto> Children { get; set; } = new();
}

public record CreateDepartmentRequest(
    string DepartmentCode,
    string DepartmentName,
    int? ParentId,
    int? ManagerId,
    int SortOrder = 0
);

public record UpdateDepartmentRequest(
    string DepartmentName,
    int? ParentId,
    int? ManagerId,
    int SortOrder,
    bool IsActive
);

