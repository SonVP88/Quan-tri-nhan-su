namespace QTNSHRM.Data;

public class AttendanceGroup
{
    public int Id { get; set; }
    public string GroupCode { get; set; } = string.Empty;
    public string GroupName { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string Timezone { get; set; } = "Asia/Ho_Chi_Minh";

    // null = kế thừa cấu hình chung AttendanceRules
    public bool? RequireFaceMatch { get; set; }
    public decimal? FaceMatchThreshold { get; set; }
    public bool? RequireOfficeNetwork { get; set; }
    public bool? AllowWfhBypassNetwork { get; set; }
    public bool? AllowGps { get; set; }
    public bool? AllowWifi { get; set; }
    public bool AllowMultiplePunches { get; set; } = true;
    public bool RequireOvertimeApproval { get; set; } = true;
    public bool IsActive { get; set; } = true;

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }

    public ICollection<AttendanceGroupShift> Shifts { get; set; } = new List<AttendanceGroupShift>();
    public ICollection<AttendanceGroupScheduleDay> Schedule { get; set; } = new List<AttendanceGroupScheduleDay>();
    public ICollection<AttendanceGroupMember> Members { get; set; } = new List<AttendanceGroupMember>();
}

public class AttendanceGroupShift
{
    public int Id { get; set; }
    public int AttendanceGroupId { get; set; }
    public int WorkShiftId { get; set; }
    public bool IsDefault { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public AttendanceGroup AttendanceGroup { get; set; } = null!;
    public WorkShift WorkShift { get; set; } = null!;
}

public class AttendanceGroupMember
{
    public int Id { get; set; }
    public int AttendanceGroupId { get; set; }
    public int EmployeeId { get; set; }
    public DateTime AssignedAt { get; set; } = DateTime.UtcNow;

    public AttendanceGroup AttendanceGroup { get; set; } = null!;
    public Employee Employee { get; set; } = null!;
}

public class AttendanceGroupScheduleDay
{
    public int Id { get; set; }
    public int AttendanceGroupId { get; set; }
    /// <summary>0 = Chủ nhật, 1 = Thứ 2 ... 6 = Thứ 7 (DayOfWeek)</summary>
    public int DayOfWeek { get; set; }
    public bool IsWorkingDay { get; set; } = true;
    public int? WorkShiftId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public AttendanceGroup AttendanceGroup { get; set; } = null!;
    public WorkShift? WorkShift { get; set; }
}

public class AttendancePunch
{
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    public int WorkShiftId { get; set; }
    public int? AttendanceGroupId { get; set; }
    public DateOnly WorkDate { get; set; }
    public DateTime CheckInTime { get; set; }
    public DateTime? CheckOutTime { get; set; }
    public string? CheckInSource { get; set; }
    public string? CheckOutSource { get; set; }
    public string? CheckInPhotoUrl { get; set; }
    public string? CheckOutPhotoUrl { get; set; }
    public decimal? FaceMatchScore { get; set; }
    public string? CheckInIp { get; set; }
    public int? OfficeLocationId { get; set; }
    public bool IsWfh { get; set; }
    public string? Notes { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }
}
