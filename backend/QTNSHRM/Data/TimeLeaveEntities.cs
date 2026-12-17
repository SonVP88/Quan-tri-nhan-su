namespace QTNSHRM.Data;

public class AttendanceLog
{
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    public int WorkShiftId { get; set; }
    public DateOnly WorkDate { get; set; }
    public DateTime? CheckInTime { get; set; }
    public DateTime? CheckOutTime { get; set; }
    public string? CheckInSource { get; set; }
    public string? CheckOutSource { get; set; }
    public string? CheckInPhotoUrl { get; set; }
    public string? CheckOutPhotoUrl { get; set; }
    public decimal? FaceMatchScore { get; set; }
    public string? CheckInIp { get; set; }
    public int? OfficeLocationId { get; set; }
    public int LateMinutes { get; set; } = 0;
    public int EarlyLeaveMins { get; set; } = 0;
    public decimal WorkHours { get; set; } = 0.00m;
    public decimal OvertimeHours { get; set; } = 0.00m;
    public string Status { get; set; } = "Present";
    public string? Notes { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }

    public Employee Employee { get; set; } = null!;
    public WorkShift WorkShift { get; set; } = null!;
    public OfficeLocation? OfficeLocation { get; set; }
}

public class OfficeLocation
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string AllowedIpsJson { get; set; } = "[]";
    public string WifiBssidsJson { get; set; } = "[]";
    public string? WifiLabel { get; set; }
    public decimal? Latitude { get; set; }
    public decimal? Longitude { get; set; }
    public int RadiusMeters { get; set; } = 200;
    public bool RequireFaceMatch { get; set; } = true;
    public decimal FaceMatchThreshold { get; set; } = 80.00m;
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }

    public ICollection<AttendanceLog> AttendanceLogs { get; set; } = new List<AttendanceLog>();
}

public class LeaveType
{
    public int Id { get; set; }
    public string LeaveTypeCode { get; set; } = string.Empty;
    public string LeaveTypeName { get; set; } = string.Empty;
    public decimal DefaultDaysPerYear { get; set; } = 0.00m;
    public bool IsPaid { get; set; } = true;
    public bool RequiresAttachment { get; set; } = false;
    public string? Description { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public ICollection<LeaveBalance> LeaveBalances { get; set; } = new List<LeaveBalance>();
}

public class LeaveBalance
{
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    public int LeaveTypeId { get; set; }
    public int Year { get; set; }
    public decimal TotalDays { get; set; } = 0.00m;
    public decimal CarriedOverDays { get; set; } = 0.00m;
    public DateOnly? CarriedOverExpireDate { get; set; }
    public decimal UsedDays { get; set; } = 0.00m;
    public decimal PendingDays { get; set; } = 0.00m;
    public decimal RemainingDays { get; private set; }
    public DateTime? UpdatedAt { get; set; }

    public Employee Employee { get; set; } = null!;
    public LeaveType LeaveType { get; set; } = null!;
}
