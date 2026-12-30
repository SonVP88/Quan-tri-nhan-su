namespace QTNSHRM.Data;

public class Role
{
    public int Id { get; set; }
    public string RoleCode { get; set; } = string.Empty;
    public string RoleName { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? PermissionsJson { get; set; }
    public string DataScope { get; set; } = "Self";
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }

    public ICollection<User> Users { get; set; } = new List<User>();
}

/// <summary>Vai trò gán thêm ngoài vai trò chính (Users.RoleId).</summary>
public class UserRole
{
    public int UserId { get; set; }
    public int RoleId { get; set; }
    public int? AssignedByUserId { get; set; }
    public DateTime AssignedAt { get; set; } = DateTime.UtcNow;

    public User User { get; set; } = null!;
    public Role Role { get; set; } = null!;
}

public class Department
{
    public int Id { get; set; }
    public string DepartmentCode { get; set; } = string.Empty;
    public string DepartmentName { get; set; } = string.Empty;
    public int? ParentId { get; set; }
    public int? ManagerId { get; set; }
    public int Level { get; set; } = 1;
    public int SortOrder { get; set; } = 0;
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }

    public Department? Parent { get; set; }
    public ICollection<Department> Children { get; set; } = new List<Department>();
    public Employee? Manager { get; set; }
    public ICollection<Position> Positions { get; set; } = new List<Position>();
    public ICollection<Employee> Employees { get; set; } = new List<Employee>();
}

public class Position
{
    public int Id { get; set; }
    public string PositionCode { get; set; } = string.Empty;
    public string PositionName { get; set; } = string.Empty;
    public int? DepartmentId { get; set; }
    public int JobLevel { get; set; } = 1;
    public string? Description { get; set; }
    public string? PermissionsJson { get; set; }
    public string DataScope { get; set; } = "Self";
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }

    public Department? Department { get; set; }
    public ICollection<Employee> Employees { get; set; } = new List<Employee>();
}

public class WorkShift
{
    public int Id { get; set; }
    public string ShiftCode { get; set; } = string.Empty;
    public string ShiftName { get; set; } = string.Empty;
    public TimeOnly StartTime { get; set; }
    public TimeOnly EndTime { get; set; }
    public TimeOnly? BreakStartTime { get; set; }
    public TimeOnly? BreakEndTime { get; set; }
    public decimal WorkingHours { get; set; } = 8.00m;
    public int GraceMinutes { get; set; } = 15;
    public bool IsFlexible { get; set; } = false;
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }

    public ICollection<Employee> Employees { get; set; } = new List<Employee>();
    public ICollection<AttendanceLog> AttendanceLogs { get; set; } = new List<AttendanceLog>();
}

public class Employee
{
    public int Id { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string? PhoneNumber { get; set; }
    public DateOnly? DateOfBirth { get; set; }
    public string? Gender { get; set; }
    public string? IdentityCardNumber { get; set; }
    public string? IdentityNumber { get; set; }
    public DateOnly? IdentityIssueDate { get; set; }
    public string? IdentityIssuePlace { get; set; }
    public string? EmergencyContactJson { get; set; }
    public string? DependentsJson { get; set; }
    public string? OnboardingChecklistJson { get; set; }
    public string? FacePhotoUrl { get; set; }
    public string? FaceDescriptorJson { get; set; }
    /// <summary>Ảnh gốc mới gửi, chưa được Nhân sự duyệt nên chưa dùng để chấm công.</summary>
    public string? FacePendingPhotoUrl { get; set; }
    public string? FacePendingDescriptorJson { get; set; }
    /// <summary>Lý do Nhân sự từ chối ảnh gốc gần nhất.</summary>
    public string? FaceReviewNote { get; set; }
    public string? TaxCode { get; set; }
    public string? SocialInsuranceNo { get; set; }
    public int DependentCount { get; set; } = 0;
    public string? Address { get; set; }
    public string? AvatarUrl { get; set; }

    public int DepartmentId { get; set; }
    public int PositionId { get; set; }
    public int? ManagerId { get; set; }
    public int? DefaultShiftId { get; set; }

    public DateOnly HireDate { get; set; }
    public DateOnly? OfficialDate { get; set; }
    public DateOnly? TerminationDate { get; set; }
    public string Status { get; set; } = "Probation";
    public decimal BaseSalary { get; set; } = 0.00m;
    public string EmploymentType { get; set; } = "Official"; // Probation, Official, PartTime, Intern
    public string SalaryType { get; set; } = "Gross"; // Gross, Net
    public decimal? InsuranceSalary { get; set; }
    public decimal ProbationRate { get; set; } = 85.00m;
    public decimal? HourlyRate { get; set; }
    public bool HasTaxCommitment08 { get; set; } = false;
    public string? BankAccountNo { get; set; }
    public string? BankName { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }

    public Department Department { get; set; } = null!;
    public Position Position { get; set; } = null!;
    public Employee? Manager { get; set; }
    public WorkShift? DefaultShift { get; set; }
    public User? User { get; set; }

    public ICollection<Employee> DirectReports { get; set; } = new List<Employee>();
    public ICollection<Department> ManagedDepartments { get; set; } = new List<Department>();
    public ICollection<Contract> Contracts { get; set; } = new List<Contract>();
    public ICollection<AttendanceLog> AttendanceLogs { get; set; } = new List<AttendanceLog>();
    public ICollection<LeaveBalance> LeaveBalances { get; set; } = new List<LeaveBalance>();
    public ICollection<ApprovalRequest> ApprovalRequests { get; set; } = new List<ApprovalRequest>();
    public ICollection<ApprovalStep> ApprovalSteps { get; set; } = new List<ApprovalStep>();
    public ICollection<Payslip> Payslips { get; set; } = new List<Payslip>();
    public ICollection<EmployeeHistory> Histories { get; set; } = new List<EmployeeHistory>();
}

public class EmployeeHistory
{
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    public string EventType { get; set; } = string.Empty;
    public DateOnly EffectiveDate { get; set; }
    public string? OldValueJson { get; set; }
    public string? NewValueJson { get; set; }
    public string? Note { get; set; }
    public int? CreatedBy { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public Employee Employee { get; set; } = null!;
    public User? CreatedByUser { get; set; }
}

public class EmployeeDocument
{
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    public string DocumentType { get; set; } = "Other";
    public string FileName { get; set; } = string.Empty;
    public string StoredFileName { get; set; } = string.Empty;
    public string ContentType { get; set; } = "application/octet-stream";
    public long FileSize { get; set; }
    public DateOnly? ExpiryDate { get; set; }
    public string Status { get; set; } = "Pending";
    public int UploadedByUserId { get; set; }
    public DateTime UploadedAt { get; set; } = DateTime.UtcNow;
    public int? ReviewedByUserId { get; set; }
    public DateTime? ReviewedAt { get; set; }
    public string? ReviewNote { get; set; }
    public User? UploadedByUser { get; set; }
    public User? ReviewedByUser { get; set; }

    public Employee Employee { get; set; } = null!;
}

public class User
{
    public int Id { get; set; }
    public int? EmployeeId { get; set; }
    public int RoleId { get; set; }
    public string Email { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public bool IsActive { get; set; } = true;
    public bool MustChangePassword { get; set; } = false;
    public string? PasswordResetToken { get; set; }
    public DateTime? PasswordResetExpiry { get; set; }
    public DateTime? LastLoginAt { get; set; }
    public string? RefreshToken { get; set; }
    public DateTime? RefreshTokenExpiry { get; set; }
    public string PreferredLanguage { get; set; } = "vi";
    public int TokenVersion { get; set; } = 0;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }

    public Employee? Employee { get; set; }
    public Role Role { get; set; } = null!;
    public ICollection<UserRole> ExtraRoles { get; set; } = new List<UserRole>();
    public ICollection<Notification> Notifications { get; set; } = new List<Notification>();
    public ICollection<AuditLog> AuditLogs { get; set; } = new List<AuditLog>();
    public ICollection<PayrollPeriod> ClosedPayrollPeriods { get; set; } = new List<PayrollPeriod>();
}

public class Contract
{
    public int Id { get; set; }
    public string ContractNumber { get; set; } = string.Empty;
    public int EmployeeId { get; set; }
    public string ContractType { get; set; } = string.Empty;
    public DateOnly StartDate { get; set; }
    public DateOnly? EndDate { get; set; }
    public decimal BaseSalary { get; set; }
    public decimal AllowanceAmount { get; set; } = 0.00m;
    public DateOnly? SignedDate { get; set; }
    public string Status { get; set; } = "Active";
    public string? FileUrl { get; set; }
    public string? Notes { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }

    public Employee Employee { get; set; } = null!;
}

public class Notification
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public string Type { get; set; } = "System";
    public int? ReferenceId { get; set; }
    public string? ActionUrl { get; set; }
    public bool IsRead { get; set; } = false;
    public DateTime? ReadAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public User User { get; set; } = null!;
}

public class SystemSetting
{
    public int Id { get; set; }
    public string SettingKey { get; set; } = string.Empty;
    public string Category { get; set; } = string.Empty;
    public string ValueJson { get; set; } = "{}";
    public string? Description { get; set; }
    public int? UpdatedBy { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    public User? UpdatedByUser { get; set; }
}

public class AuditLog
{
    public int Id { get; set; }
    public int? UserId { get; set; }
    public string Action { get; set; } = string.Empty;
    public string EntityName { get; set; } = string.Empty;
    public string? EntityId { get; set; }
    public string? OldValues { get; set; }
    public string? NewValues { get; set; }
    public string? IpAddress { get; set; }
    public string? UserAgent { get; set; }
    public bool IsAdminOverride { get; set; } = false;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public User? User { get; set; }
}

public class EmployeeAsset
{
    public int Id { get; set; }
    public int EmployeeId { get; set; }
    public string AssetCode { get; set; } = string.Empty;
    public string AssetName { get; set; } = string.Empty;
    public string Category { get; set; } = "Laptop";
    public string? SerialNumber { get; set; }
    public DateOnly AssignedDate { get; set; }
    public DateOnly? ReturnedDate { get; set; }
    public string Status { get; set; } = "Assigned"; // Assigned, Returned, Lost
    public string? Note { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }

    public Employee Employee { get; set; } = null!;
}

public class CompanyAnnouncement
{
    public int Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
    public string? AttachmentUrl { get; set; }
    public bool IsPinned { get; set; }
    public int? TargetDepartmentId { get; set; }
    public int CreatedBy { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? ExpiresAt { get; set; }

    public Department? TargetDepartment { get; set; }
    public User CreatedByUser { get; set; } = null!;
}
