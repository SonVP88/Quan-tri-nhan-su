using Microsoft.EntityFrameworkCore;
using QTNSHRM.Data;

namespace QTNSHRM.Context;

public class QTNSHRMDbContext : DbContext
{
    public QTNSHRMDbContext(DbContextOptions<QTNSHRMDbContext> options) : base(options) { }

    public DbSet<Role> Roles => Set<Role>();
    public DbSet<SystemSetting> SystemSettings => Set<SystemSetting>();
    public DbSet<EmployeeAsset> EmployeeAssets => Set<EmployeeAsset>();
    public DbSet<CompanyAnnouncement> CompanyAnnouncements => Set<CompanyAnnouncement>();
    public DbSet<AiConversation> AiConversations => Set<AiConversation>();
    public DbSet<AiMessage> AiMessages => Set<AiMessage>();
    public DbSet<Department> Departments => Set<Department>();
    public DbSet<Position> Positions => Set<Position>();
    public DbSet<WorkShift> WorkShifts => Set<WorkShift>();
    public DbSet<Employee> Employees => Set<Employee>();
    public DbSet<User> Users => Set<User>();
    public DbSet<UserRole> UserRoles => Set<UserRole>();
    public DbSet<Contract> Contracts => Set<Contract>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<AttendanceLog> AttendanceLogs => Set<AttendanceLog>();
    public DbSet<OfficeLocation> OfficeLocations => Set<OfficeLocation>();
    public DbSet<EmployeeHistory> EmployeeHistories => Set<EmployeeHistory>();
    public DbSet<EmployeeDocument> EmployeeDocuments => Set<EmployeeDocument>();
    public DbSet<LeaveType> LeaveTypes => Set<LeaveType>();
    public DbSet<LeaveBalance> LeaveBalances => Set<LeaveBalance>();
    public DbSet<ApprovalRequest> ApprovalRequests => Set<ApprovalRequest>();
    public DbSet<ApprovalStep> ApprovalSteps => Set<ApprovalStep>();
    public DbSet<ApprovalEvent> ApprovalEvents => Set<ApprovalEvent>();
    public DbSet<ApprovalDelegation> ApprovalDelegations => Set<ApprovalDelegation>();
    public DbSet<PayrollPeriod> PayrollPeriods => Set<PayrollPeriod>();
    public DbSet<Payslip> Payslips => Set<Payslip>();
    public DbSet<WorkProject> WorkProjects => Set<WorkProject>();
    public DbSet<WorkProjectMember> WorkProjectMembers => Set<WorkProjectMember>();
    public DbSet<WorkProjectPhase> WorkProjectPhases => Set<WorkProjectPhase>();
    public DbSet<WorkTask> WorkTasks => Set<WorkTask>();
    public DbSet<WorkTaskAssignee> WorkTaskAssignees => Set<WorkTaskAssignee>();
    public DbSet<WorkTaskComment> WorkTaskComments => Set<WorkTaskComment>();
    public DbSet<WorkTaskChecklistItem> WorkTaskChecklistItems => Set<WorkTaskChecklistItem>();
    public DbSet<WorkTaskHistory> WorkTaskHistories => Set<WorkTaskHistory>();
    public DbSet<WorkTaskAutomation> WorkTaskAutomations => Set<WorkTaskAutomation>();
    public DbSet<ChatRoom> ChatRooms => Set<ChatRoom>();
    public DbSet<ChatRoomMember> ChatRoomMembers => Set<ChatRoomMember>();
    public DbSet<ChatMessage> ChatMessages => Set<ChatMessage>();
    public DbSet<ChatMessageReaction> ChatMessageReactions => Set<ChatMessageReaction>();
    public DbSet<ProbationReview> ProbationReviews => Set<ProbationReview>();
    public DbSet<AttendancePeriod> AttendancePeriods => Set<AttendancePeriod>();
    public DbSet<EmployeeAttendanceConfirmation> EmployeeAttendanceConfirmations => Set<EmployeeAttendanceConfirmation>();
    public DbSet<EmployeeSalaryHistory> EmployeeSalaryHistories => Set<EmployeeSalaryHistory>();
    public DbSet<OutboxMessage> OutboxMessages => Set<OutboxMessage>();
    public DbSet<AttendanceGroup> AttendanceGroups => Set<AttendanceGroup>();
    public DbSet<AttendanceGroupShift> AttendanceGroupShifts => Set<AttendanceGroupShift>();
    public DbSet<AttendanceGroupScheduleDay> AttendanceGroupScheduleDays => Set<AttendanceGroupScheduleDay>();
    public DbSet<AttendanceGroupMember> AttendanceGroupMembers => Set<AttendanceGroupMember>();
    public DbSet<AttendancePunch> AttendancePunches => Set<AttendancePunch>();
    public DbSet<LeavePolicy> LeavePolicies => Set<LeavePolicy>();
    public DbSet<LeaveLedger> LeaveLedgers => Set<LeaveLedger>();
    public DbSet<LeaveTypeConfig> LeaveTypeConfigs => Set<LeaveTypeConfig>();
    public DbSet<KnowledgeDocument> KnowledgeDocuments => Set<KnowledgeDocument>();
    public DbSet<AiUserMemory> AiUserMemories => Set<AiUserMemory>();
    public DbSet<AiAuditLog> AiAuditLogs => Set<AiAuditLog>();
    public DbSet<LifecycleChecklistTask> LifecycleChecklistTasks => Set<LifecycleChecklistTask>();
    public DbSet<OkrObjective> OkrObjectives => Set<OkrObjective>();
    public DbSet<OkrKeyResult> OkrKeyResults => Set<OkrKeyResult>();
    public DbSet<TaxInsurancePolicy> TaxInsurancePolicies => Set<TaxInsurancePolicy>();
    public DbSet<EmployeeTaxProfile> EmployeeTaxProfiles => Set<EmployeeTaxProfile>();
    public DbSet<EmployeeDependent> EmployeeDependents => Set<EmployeeDependent>();
    public DbSet<PayrollAdjustment> PayrollAdjustments => Set<PayrollAdjustment>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<Role>(e =>
        {
            e.ToTable("Roles");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.RoleCode).IsUnique();
            e.Property(x => x.RoleCode).HasMaxLength(50).IsRequired();
            e.Property(x => x.RoleName).HasMaxLength(100).IsRequired();
            e.Property(x => x.Description).HasMaxLength(255);
            e.Property(x => x.DataScope).HasMaxLength(30).IsRequired();
        });

        modelBuilder.Entity<SystemSetting>(e =>
        {
            e.ToTable("SystemSettings");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.SettingKey).IsUnique();
            e.Property(x => x.SettingKey).HasMaxLength(100).IsRequired();
            e.Property(x => x.Category).HasMaxLength(50).IsRequired();
            e.Property(x => x.ValueJson).IsRequired();
            e.Property(x => x.Description).HasMaxLength(500);

            e.HasOne(x => x.UpdatedByUser)
                .WithMany()
                .HasForeignKey(x => x.UpdatedBy)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<Department>(e =>
        {
            e.ToTable("Departments");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.DepartmentCode).IsUnique();
            e.Property(x => x.DepartmentCode).HasMaxLength(50).IsRequired();
            e.Property(x => x.DepartmentName).HasMaxLength(150).IsRequired();

            e.HasOne(x => x.Parent)
                .WithMany(x => x.Children)
                .HasForeignKey(x => x.ParentId)
                .OnDelete(DeleteBehavior.NoAction);

            e.HasOne(x => x.Manager)
                .WithMany(x => x.ManagedDepartments)
                .HasForeignKey(x => x.ManagerId)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<Position>(e =>
        {
            e.ToTable("Positions");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.PositionCode).IsUnique();
            e.Property(x => x.PositionCode).HasMaxLength(50).IsRequired();
            e.Property(x => x.PositionName).HasMaxLength(150).IsRequired();
            e.Property(x => x.Description).HasMaxLength(500);

            e.HasOne(x => x.Department)
                .WithMany(x => x.Positions)
                .HasForeignKey(x => x.DepartmentId)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<WorkShift>(e =>
        {
            e.ToTable("WorkShifts");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.ShiftCode).IsUnique();
            e.Property(x => x.ShiftCode).HasMaxLength(50).IsRequired();
            e.Property(x => x.ShiftName).HasMaxLength(100).IsRequired();
            e.Property(x => x.WorkingHours).HasPrecision(4, 2);
        });

        modelBuilder.Entity<Employee>(e =>
        {
            e.ToTable("Employees");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.EmployeeCode).IsUnique();
            e.HasIndex(x => x.Email).IsUnique();
            e.Property(x => x.EmployeeCode).HasMaxLength(30).IsRequired();
            e.Property(x => x.FullName).HasMaxLength(150).IsRequired();
            e.Property(x => x.Email).HasMaxLength(150).IsRequired();
            e.Property(x => x.PhoneNumber).HasMaxLength(20);
            e.Property(x => x.Gender).HasMaxLength(20);
            e.Property(x => x.IdentityCardNumber).HasMaxLength(30);
            e.Property(x => x.IdentityNumber).HasMaxLength(30);
            e.Property(x => x.IdentityIssuePlace).HasMaxLength(200);
            e.Property(x => x.FacePhotoUrl).HasMaxLength(500);
            e.Property(x => x.FacePendingPhotoUrl).HasMaxLength(500);
            e.Property(x => x.FaceReviewNote).HasMaxLength(500);
            e.Property(x => x.TaxCode).HasMaxLength(30);
            e.Property(x => x.SocialInsuranceNo).HasMaxLength(30);
            e.Property(x => x.Address).HasMaxLength(300);
            e.Property(x => x.AvatarUrl).HasMaxLength(500);
            e.Property(x => x.Status).HasMaxLength(30).IsRequired();
            e.Property(x => x.BaseSalary).HasPrecision(18, 2);
            e.Property(x => x.EmploymentType).HasMaxLength(30).IsRequired();
            e.Property(x => x.SalaryType).HasMaxLength(20).IsRequired();
            e.Property(x => x.InsuranceSalary).HasPrecision(18, 2);
            e.Property(x => x.ProbationRate).HasPrecision(5, 2);
            e.Property(x => x.HourlyRate).HasPrecision(18, 2);
            e.Property(x => x.BankAccountNo).HasMaxLength(50);
            e.Property(x => x.BankName).HasMaxLength(100);

            e.HasOne(x => x.Department)
                .WithMany(x => x.Employees)
                .HasForeignKey(x => x.DepartmentId)
                .OnDelete(DeleteBehavior.NoAction);

            e.HasOne(x => x.Position)
                .WithMany(x => x.Employees)
                .HasForeignKey(x => x.PositionId)
                .OnDelete(DeleteBehavior.NoAction);

            e.HasOne(x => x.Manager)
                .WithMany(x => x.DirectReports)
                .HasForeignKey(x => x.ManagerId)
                .OnDelete(DeleteBehavior.NoAction);

            e.HasOne(x => x.DefaultShift)
                .WithMany(x => x.Employees)
                .HasForeignKey(x => x.DefaultShiftId)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<EmployeeDocument>(e =>
        {
            e.ToTable("EmployeeDocuments");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.EmployeeId, x.UploadedAt });
            e.Property(x => x.DocumentType).HasMaxLength(50).IsRequired();
            e.Property(x => x.FileName).HasMaxLength(255).IsRequired();
            e.Property(x => x.StoredFileName).HasMaxLength(100).IsRequired();
            e.Property(x => x.ContentType).HasMaxLength(150).IsRequired();
            e.Property(x => x.Status).HasMaxLength(30).IsRequired();
            e.HasOne(x => x.Employee).WithMany().HasForeignKey(x => x.EmployeeId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.UploadedByUser).WithMany().HasForeignKey(x => x.UploadedByUserId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne(x => x.ReviewedByUser).WithMany().HasForeignKey(x => x.ReviewedByUserId).OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<User>(e =>
        {
            e.ToTable("Users");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.Email).IsUnique();
            e.HasIndex(x => x.EmployeeId).IsUnique();
            e.Property(x => x.Email).HasMaxLength(150).IsRequired();
            e.Property(x => x.PasswordHash).HasMaxLength(255).IsRequired();
            e.Property(x => x.PasswordResetToken).HasMaxLength(255);
            e.Property(x => x.RefreshToken).HasMaxLength(500);

            e.HasOne(x => x.Employee)
                .WithOne(x => x.User)
                .HasForeignKey<User>(x => x.EmployeeId)
                .OnDelete(DeleteBehavior.NoAction);

            e.HasOne(x => x.Role)
                .WithMany(x => x.Users)
                .HasForeignKey(x => x.RoleId)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<UserRole>(e =>
        {
            e.ToTable("UserRoles");
            e.HasKey(x => new { x.UserId, x.RoleId });
            e.HasOne(x => x.User).WithMany(x => x.ExtraRoles).HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Role).WithMany().HasForeignKey(x => x.RoleId).OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<Contract>(e =>
        {
            e.ToTable("Contracts");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.ContractNumber).IsUnique();
            e.Property(x => x.ContractNumber).HasMaxLength(50).IsRequired();
            e.Property(x => x.ContractType).HasMaxLength(50).IsRequired();
            e.Property(x => x.BaseSalary).HasPrecision(18, 2);
            e.Property(x => x.AllowanceAmount).HasPrecision(18, 2);
            e.Property(x => x.Status).HasMaxLength(30).IsRequired();
            e.Property(x => x.FileUrl).HasMaxLength(500);
            e.Property(x => x.Notes).HasMaxLength(500);

            e.HasOne(x => x.Employee)
                .WithMany(x => x.Contracts)
                .HasForeignKey(x => x.EmployeeId)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<Notification>(e =>
        {
            e.ToTable("Notifications");
            e.HasKey(x => x.Id);
            e.Property(x => x.Title).HasMaxLength(200).IsRequired();
            e.Property(x => x.Message).HasMaxLength(1000).IsRequired();
            e.Property(x => x.Type).HasMaxLength(50).IsRequired();
            e.Property(x => x.ActionUrl).HasMaxLength(300);

            e.HasOne(x => x.User)
                .WithMany(x => x.Notifications)
                .HasForeignKey(x => x.UserId)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<AuditLog>(e =>
        {
            e.ToTable("AuditLogs");
            e.HasKey(x => x.Id);
            e.Property(x => x.Action).HasMaxLength(50).IsRequired();
            e.Property(x => x.EntityName).HasMaxLength(100).IsRequired();
            e.Property(x => x.EntityId).HasMaxLength(50);
            e.Property(x => x.IpAddress).HasMaxLength(50);
            e.Property(x => x.UserAgent).HasMaxLength(300);

            e.HasOne(x => x.User)
                .WithMany(x => x.AuditLogs)
                .HasForeignKey(x => x.UserId)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<AttendanceLog>(e =>
        {
            e.ToTable("AttendanceLogs");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.EmployeeId, x.WorkDate }).IsUnique();
            e.Property(x => x.CheckInSource).HasMaxLength(50);
            e.Property(x => x.CheckOutSource).HasMaxLength(50);
            e.Property(x => x.CheckInPhotoUrl).HasMaxLength(500);
            e.Property(x => x.CheckOutPhotoUrl).HasMaxLength(500);
            e.Property(x => x.FaceMatchScore).HasPrecision(5, 2);
            e.Property(x => x.CheckInIp).HasMaxLength(50);
            e.Property(x => x.WorkHours).HasPrecision(5, 2);
            e.Property(x => x.OvertimeHours).HasPrecision(5, 2);
            e.Property(x => x.Status).HasMaxLength(30).IsRequired();
            e.Property(x => x.Notes).HasMaxLength(500);

            e.HasOne(x => x.Employee)
                .WithMany(x => x.AttendanceLogs)
                .HasForeignKey(x => x.EmployeeId)
                .OnDelete(DeleteBehavior.NoAction);

            e.HasOne(x => x.WorkShift)
                .WithMany(x => x.AttendanceLogs)
                .HasForeignKey(x => x.WorkShiftId)
                .OnDelete(DeleteBehavior.NoAction);

            e.HasOne(x => x.OfficeLocation)
                .WithMany(x => x.AttendanceLogs)
                .HasForeignKey(x => x.OfficeLocationId)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<OfficeLocation>(e =>
        {
            e.ToTable("OfficeLocations");
            e.HasKey(x => x.Id);
            e.Property(x => x.Name).HasMaxLength(150).IsRequired();
            e.Property(x => x.AllowedIpsJson).IsRequired();
            e.Property(x => x.WifiLabel).HasMaxLength(100);
            e.Property(x => x.Latitude).HasPrecision(10, 7);
            e.Property(x => x.Longitude).HasPrecision(10, 7);
            e.Property(x => x.FaceMatchThreshold).HasPrecision(5, 2);
        });

        modelBuilder.Entity<EmployeeHistory>(e =>
        {
            e.ToTable("EmployeeHistories");
            e.HasKey(x => x.Id);
            e.Property(x => x.EventType).HasMaxLength(50).IsRequired();
            e.Property(x => x.Note).HasMaxLength(500);

            e.HasOne(x => x.Employee)
                .WithMany(x => x.Histories)
                .HasForeignKey(x => x.EmployeeId)
                .OnDelete(DeleteBehavior.NoAction);

            e.HasOne(x => x.CreatedByUser)
                .WithMany()
                .HasForeignKey(x => x.CreatedBy)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<LeaveType>(e =>
        {
            e.ToTable("LeaveTypes");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.LeaveTypeCode).IsUnique();
            e.Property(x => x.LeaveTypeCode).HasMaxLength(50).IsRequired();
            e.Property(x => x.LeaveTypeName).HasMaxLength(100).IsRequired();
            e.Property(x => x.DefaultDaysPerYear).HasPrecision(5, 2);
            e.Property(x => x.Description).HasMaxLength(300);
        });

        modelBuilder.Entity<LeaveBalance>(e =>
        {
            e.ToTable("LeaveBalances");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.EmployeeId, x.LeaveTypeId, x.Year }).IsUnique();
            e.Property(x => x.TotalDays).HasPrecision(5, 2);
            e.Property(x => x.CarriedOverDays).HasPrecision(5, 2);
            e.Property(x => x.UsedDays).HasPrecision(5, 2);
            e.Property(x => x.PendingDays).HasPrecision(5, 2);
            e.Property(x => x.RemainingDays)
                .HasPrecision(6, 2)
                .HasComputedColumnSql("[TotalDays] + [CarriedOverDays] - [UsedDays] - [PendingDays]", stored: true);

            e.HasOne(x => x.Employee)
                .WithMany(x => x.LeaveBalances)
                .HasForeignKey(x => x.EmployeeId)
                .OnDelete(DeleteBehavior.NoAction);

            e.HasOne(x => x.LeaveType)
                .WithMany(x => x.LeaveBalances)
                .HasForeignKey(x => x.LeaveTypeId)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<ApprovalRequest>(e =>
        {
            e.ToTable("ApprovalRequests");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.RequestCode).IsUnique();
            e.Property(x => x.RequestCode).HasMaxLength(50).IsRequired();
            e.Property(x => x.RequestType).HasMaxLength(50).IsRequired();
            e.Property(x => x.Category).HasMaxLength(50).IsRequired();
            e.Property(x => x.Title).HasMaxLength(255).IsRequired();
            e.Property(x => x.Reason).HasMaxLength(500);
            e.Property(x => x.PayloadJson).IsRequired();
            e.Property(x => x.TotalAmount).HasPrecision(18, 2);
            e.Property(x => x.AttachmentsJson);
            e.Property(x => x.CcUserIdsJson);
            e.Property(x => x.Status).HasMaxLength(30).IsRequired();
            e.Property(x => x.PaymentStatus).HasMaxLength(20).IsRequired();
            e.Property(x => x.PaymentProofUrl).HasMaxLength(500);

            e.HasIndex(x => new { x.Category, x.Status });
            e.HasIndex(x => x.PaymentStatus);

            e.HasOne(x => x.Requester)
                .WithMany(x => x.ApprovalRequests)
                .HasForeignKey(x => x.RequesterId)
                .OnDelete(DeleteBehavior.NoAction);

            e.HasOne(x => x.PaidByUser)
                .WithMany()
                .HasForeignKey(x => x.PaidBy)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<ApprovalStep>(e =>
        {
            e.ToTable("ApprovalSteps");
            e.HasKey(x => x.Id);
            // Một bước có thể có nhiều người duyệt nên không đặt duy nhất
            e.HasIndex(x => new { x.ApprovalRequestId, x.StepOrder });
            e.Property(x => x.StepRole).HasMaxLength(50);
            e.Property(x => x.Mode).HasMaxLength(20).HasDefaultValue("All").IsRequired();
            e.Property(x => x.SignatureUrl).HasMaxLength(300);
            e.Property(x => x.Status).HasMaxLength(30).IsRequired();
            e.Property(x => x.Comment).HasMaxLength(500);

            e.HasOne(x => x.ApprovalRequest)
                .WithMany(x => x.Steps)
                .HasForeignKey(x => x.ApprovalRequestId)
                .OnDelete(DeleteBehavior.NoAction);

            e.HasOne(x => x.Approver)
                .WithMany(x => x.ApprovalSteps)
                .HasForeignKey(x => x.ApproverId)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<ApprovalEvent>(e =>
        {
            e.ToTable("ApprovalEvents");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.ApprovalRequestId);
            e.Property(x => x.Kind).HasMaxLength(30).IsRequired();
            e.Property(x => x.Content).HasMaxLength(2000);
            e.HasOne(x => x.ApprovalRequest)
                .WithMany(x => x.Events)
                .HasForeignKey(x => x.ApprovalRequestId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Employee)
                .WithMany()
                .HasForeignKey(x => x.EmployeeId)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<PayrollPeriod>(e =>
        {
            e.ToTable("PayrollPeriods");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.PeriodCode).IsUnique();
            e.HasIndex(x => new { x.Year, x.Month, x.PeriodType }).IsUnique();
            e.Property(x => x.PeriodCode).HasMaxLength(30).IsRequired();
            e.Property(x => x.PeriodType).HasMaxLength(20).IsRequired();
            e.Property(x => x.StandardWorkDays).HasPrecision(5, 2);
            e.Property(x => x.Status).HasMaxLength(30).IsRequired();
            e.Property(x => x.ApprovalComment).HasMaxLength(500);

            e.HasOne(x => x.SubmittedByUser)
                .WithMany()
                .HasForeignKey(x => x.SubmittedBy)
                .OnDelete(DeleteBehavior.NoAction);

            e.HasOne(x => x.ApprovedByUser)
                .WithMany()
                .HasForeignKey(x => x.ApprovedBy)
                .OnDelete(DeleteBehavior.NoAction);

            e.HasOne(x => x.ClosedByUser)
                .WithMany(x => x.ClosedPayrollPeriods)
                .HasForeignKey(x => x.ClosedBy)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<Payslip>(e =>
        {
            e.ToTable("Payslips");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.PayrollPeriodId, x.EmployeeId }).IsUnique();
            e.Property(x => x.StandardWorkDays).HasPrecision(5, 2);
            e.Property(x => x.ActualWorkDays).HasPrecision(5, 2);
            e.Property(x => x.PaidLeaveDays).HasPrecision(5, 2);
            e.Property(x => x.UnpaidLeaveDays).HasPrecision(5, 2);
            e.Property(x => x.OvertimeHours).HasPrecision(6, 2);
            e.Property(x => x.BaseSalary).HasPrecision(18, 2);
            e.Property(x => x.Allowances).HasPrecision(18, 2);
            e.Property(x => x.OvertimePay).HasPrecision(18, 2);
            e.Property(x => x.Bonus).HasPrecision(18, 2);
            e.Property(x => x.GrossSalary).HasPrecision(18, 2);
            e.Property(x => x.BHXH_Employee).HasPrecision(18, 2);
            e.Property(x => x.BHYT_Employee).HasPrecision(18, 2);
            e.Property(x => x.BHTN_Employee).HasPrecision(18, 2);
            e.Property(x => x.BHXH_Employer).HasPrecision(18, 2);
            e.Property(x => x.BHYT_Employer).HasPrecision(18, 2);
            e.Property(x => x.BHTN_Employer).HasPrecision(18, 2);
            e.Property(x => x.TaxableIncome).HasPrecision(18, 2);
            e.Property(x => x.PersonalDeduction).HasPrecision(18, 2);
            e.Property(x => x.DependentDeduction).HasPrecision(18, 2);
            e.Property(x => x.PIT_Tax).HasPrecision(18, 2);
            e.Property(x => x.OtherDeductions).HasPrecision(18, 2);
            e.Property(x => x.NetSalary).HasPrecision(18, 2);
            e.Property(x => x.EmploymentTypeSnapshot).HasMaxLength(30);
            e.Property(x => x.SalaryTypeSnapshot).HasMaxLength(20);
            e.Property(x => x.InsuranceSalaryBase).HasPrecision(18, 2);
            e.Property(x => x.TaxCalculationMethod).HasMaxLength(30);
            e.Property(x => x.Status).HasMaxLength(30).IsRequired();
            e.Property(x => x.Notes).HasMaxLength(500);

            e.HasOne(x => x.PayrollPeriod)
                .WithMany(x => x.Payslips)
                .HasForeignKey(x => x.PayrollPeriodId)
                .OnDelete(DeleteBehavior.NoAction);

            e.HasOne(x => x.Employee)
                .WithMany(x => x.Payslips)
                .HasForeignKey(x => x.EmployeeId)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<ApprovalDelegation>(e =>
        {
            e.ToTable("ApprovalDelegations");
            e.HasKey(x => x.Id);

            e.HasOne(x => x.FromUser)
                .WithMany()
                .HasForeignKey(x => x.FromUserId)
                .OnDelete(DeleteBehavior.NoAction);

            e.HasOne(x => x.ToUser)
                .WithMany()
                .HasForeignKey(x => x.ToUserId)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<EmployeeAsset>(e =>
        {
            e.ToTable("EmployeeAssets");
            e.HasKey(x => x.Id);
            e.Property(x => x.AssetCode).HasMaxLength(50).IsRequired();
            e.Property(x => x.AssetName).HasMaxLength(200).IsRequired();
            e.Property(x => x.Category).HasMaxLength(50).IsRequired();
            e.Property(x => x.SerialNumber).HasMaxLength(100);
            e.Property(x => x.Status).HasMaxLength(20).IsRequired();
            e.Property(x => x.Note).HasMaxLength(500);

            e.HasOne(x => x.Employee)
                .WithMany()
                .HasForeignKey(x => x.EmployeeId)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<CompanyAnnouncement>(e =>
        {
            e.ToTable("CompanyAnnouncements");
            e.HasKey(x => x.Id);
            e.Property(x => x.Title).HasMaxLength(255).IsRequired();
            e.Property(x => x.Content).IsRequired();
            e.Property(x => x.AttachmentUrl).HasMaxLength(500);

            e.HasOne(x => x.TargetDepartment)
                .WithMany()
                .HasForeignKey(x => x.TargetDepartmentId)
                .OnDelete(DeleteBehavior.NoAction);

            e.HasOne(x => x.CreatedByUser)
                .WithMany()
                .HasForeignKey(x => x.CreatedBy)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<AiConversation>(e =>
        {
            e.ToTable("AiConversations");
            e.HasKey(x => x.Id);
            e.Property(x => x.Title).HasMaxLength(255).IsRequired();
            e.HasOne(x => x.User)
                .WithMany()
                .HasForeignKey(x => x.UserId)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<AiMessage>(e =>
        {
            e.ToTable("AiMessages");
            e.HasKey(x => x.Id);
            e.Property(x => x.Role).HasMaxLength(20).IsRequired();
            e.Property(x => x.Content).IsRequired();
            e.Property(x => x.ActionStatus).HasMaxLength(20);
            e.HasOne(x => x.Conversation)
                .WithMany(c => c.Messages)
                .HasForeignKey(x => x.ConversationId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<WorkProject>(e =>
        {
            e.ToTable("WorkProjects");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.ProjectCode).IsUnique();
            e.Property(x => x.ProjectCode).HasMaxLength(50).IsRequired();
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.Status).HasMaxLength(30).IsRequired();
            e.HasOne(x => x.ManagerUser).WithMany().HasForeignKey(x => x.ManagerUserId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne(x => x.Department).WithMany().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne(x => x.CreatedByUser).WithMany().HasForeignKey(x => x.CreatedBy).OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<WorkProjectMember>(e =>
        {
            e.ToTable("WorkProjectMembers");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.ProjectId, x.UserId }).IsUnique();
            e.Property(x => x.Role).HasMaxLength(50).IsRequired();
            e.HasOne(x => x.Project).WithMany(p => p.Members).HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<WorkProjectPhase>(e =>
        {
            e.ToTable("WorkProjectPhases");
            e.HasKey(x => x.Id);
            e.Property(x => x.Name).HasMaxLength(150).IsRequired();
            e.Property(x => x.Status).HasMaxLength(30).IsRequired();
            e.HasOne(x => x.Project).WithMany(p => p.Phases).HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<WorkTask>(e =>
        {
            e.ToTable("WorkTasks");
            e.HasKey(x => x.Id);
            e.Property(x => x.Title).HasMaxLength(300).IsRequired();
            e.Property(x => x.Status).HasMaxLength(30).IsRequired();
            e.Property(x => x.TaskType).HasMaxLength(30).IsRequired();
            e.Property(x => x.Priority).HasMaxLength(20).IsRequired();
            e.Property(x => x.Source).HasMaxLength(50).IsRequired();
            e.Property(x => x.EstimatedHours).HasPrecision(6, 2);
            e.Property(x => x.ActualHours).HasPrecision(6, 2);
            e.HasOne(x => x.Assignee).WithMany().HasForeignKey(x => x.AssigneeId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne(x => x.CreatedByUser).WithMany().HasForeignKey(x => x.CreatedBy).OnDelete(DeleteBehavior.NoAction);
            e.HasOne(x => x.ParentTask).WithMany(t => t.SubTasks).HasForeignKey(x => x.ParentTaskId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne(x => x.Project).WithMany(p => p.Tasks).HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne(x => x.Phase).WithMany().HasForeignKey(x => x.PhaseId).OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<WorkTaskAssignee>(e =>
        {
            e.ToTable("WorkTaskAssignees");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.TaskId, x.UserId, x.Kind }).IsUnique();
            e.Property(x => x.Kind).HasMaxLength(10).IsRequired();
            e.HasOne(x => x.Task).WithMany(t => t.TaskAssignees).HasForeignKey(x => x.TaskId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<WorkTaskComment>(e =>
        {
            e.ToTable("WorkTaskComments");
            e.HasKey(x => x.Id);
            e.Property(x => x.Content).IsRequired();
            e.HasOne(x => x.Task).WithMany(t => t.Comments).HasForeignKey(x => x.TaskId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<WorkTaskChecklistItem>(e =>
        {
            e.ToTable("WorkTaskChecklistItems");
            e.HasKey(x => x.Id);
            e.Property(x => x.Title).HasMaxLength(300).IsRequired();
            e.HasOne(x => x.Task).WithMany(t => t.ChecklistItems).HasForeignKey(x => x.TaskId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.CreatedByUser).WithMany().HasForeignKey(x => x.CreatedBy).OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<WorkTaskHistory>(e =>
        {
            e.ToTable("WorkTaskHistories");
            e.HasKey(x => x.Id);
            e.Property(x => x.Action).HasMaxLength(50).IsRequired();
            e.Property(x => x.OldValue).HasMaxLength(500);
            e.Property(x => x.NewValue).HasMaxLength(500);
            e.HasOne(x => x.Task).WithMany(t => t.Histories).HasForeignKey(x => x.TaskId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.ChangedByUser).WithMany().HasForeignKey(x => x.ChangedBy).OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<ChatRoom>(e =>
        {
            e.ToTable("ChatRooms");
            e.HasKey(x => x.Id);
            e.Property(x => x.RoomType).HasMaxLength(20).IsRequired();
            e.Property(x => x.Name).HasMaxLength(255);
            e.Property(x => x.AvatarUrl).HasMaxLength(500);
            e.Property(x => x.LastMessagePreview).HasMaxLength(500);
            e.HasIndex(x => x.DepartmentId).IsUnique().HasFilter("[DepartmentId] IS NOT NULL");
            e.HasOne(x => x.Department).WithMany().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne(x => x.CreatedByUser).WithMany().HasForeignKey(x => x.CreatedBy).OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<ChatRoomMember>(e =>
        {
            e.ToTable("ChatRoomMembers");
            e.HasKey(x => x.Id);
            e.Property(x => x.MemberRole).HasMaxLength(20).IsRequired();
            e.HasIndex(x => new { x.RoomId, x.UserId }).IsUnique();
            e.HasIndex(x => x.UserId);
            e.HasOne(x => x.Room).WithMany(r => r.Members).HasForeignKey(x => x.RoomId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<ChatMessage>(e =>
        {
            e.ToTable("ChatMessages");
            e.HasKey(x => x.Id);
            e.Property(x => x.MessageType).HasMaxLength(20).IsRequired();
            e.Property(x => x.Content).IsRequired();
            e.Property(x => x.ActionStatus).HasMaxLength(20);
            e.HasIndex(x => new { x.RoomId, x.CreatedAt });
            e.HasOne(x => x.Room).WithMany(r => r.Messages).HasForeignKey(x => x.RoomId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.SenderUser).WithMany().HasForeignKey(x => x.SenderUserId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne(x => x.ActionRequestedByUser).WithMany().HasForeignKey(x => x.ActionRequestedByUserId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne(x => x.ReplyToMessage).WithMany().HasForeignKey(x => x.ReplyToMessageId).OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<ProbationReview>(e =>
        {
            e.ToTable("ProbationReviews");
            e.HasKey(x => x.Id);
            e.Property(x => x.OverallScore).HasColumnType("decimal(4,2)");
            e.Property(x => x.Result).HasMaxLength(30);
            e.Property(x => x.ProposedBaseSalary).HasColumnType("decimal(18,2)");
            e.Property(x => x.ProposedInsuranceSalary).HasColumnType("decimal(18,2)");
            e.Property(x => x.Status).HasMaxLength(30).IsRequired();
            e.Property(x => x.HrNote).HasMaxLength(1000);
            e.HasIndex(x => new { x.EmployeeId, x.Status });
            e.HasIndex(x => x.ReviewerUserId);
            e.HasOne(x => x.Employee).WithMany().HasForeignKey(x => x.EmployeeId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne(x => x.ReviewerUser).WithMany().HasForeignKey(x => x.ReviewerUserId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne(x => x.ApprovedByUser).WithMany().HasForeignKey(x => x.ApprovedByUserId).OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<AttendancePeriod>(e =>
        {
            e.ToTable("AttendancePeriods");
            e.HasKey(x => x.Id);
            e.Property(x => x.Status).HasMaxLength(20).IsRequired();
            e.HasIndex(x => new { x.Year, x.Month }).IsUnique();
            e.HasOne(x => x.LockedByUser).WithMany().HasForeignKey(x => x.LockedByUserId).OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<EmployeeAttendanceConfirmation>(e =>
        {
            e.ToTable("EmployeeAttendanceConfirmations");
            e.HasKey(x => x.Id);
            e.Property(x => x.Status).HasMaxLength(20).IsRequired();
            e.Property(x => x.DisputeNote).HasMaxLength(1000);
            e.HasIndex(x => new { x.AttendancePeriodId, x.EmployeeId }).IsUnique();
            e.HasOne(x => x.AttendancePeriod).WithMany(p => p.Confirmations).HasForeignKey(x => x.AttendancePeriodId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Employee).WithMany().HasForeignKey(x => x.EmployeeId).OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<EmployeeSalaryHistory>(e =>
        {
            e.ToTable("EmployeeSalaryHistories");
            e.HasKey(x => x.Id);
            e.Property(x => x.EmploymentStatus).HasMaxLength(30).IsRequired();
            e.Property(x => x.BaseSalary).HasColumnType("decimal(18,2)");
            e.Property(x => x.InsuranceSalary).HasColumnType("decimal(18,2)");
            e.Property(x => x.ProbationRate).HasColumnType("decimal(5,2)");
            e.Property(x => x.Reason).HasMaxLength(255);
            e.HasIndex(x => new { x.EmployeeId, x.EffectiveDate });
            e.HasOne(x => x.Employee).WithMany().HasForeignKey(x => x.EmployeeId).OnDelete(DeleteBehavior.Cascade);
        });

        // Đảm bảo mọi cột decimal chưa khai báo precision tường minh đều có chuẩn decimal(18,2) để tránh cảnh báo EF Core & mất số thập phân.
        foreach (var property in modelBuilder.Model.GetEntityTypes()
                     .SelectMany(t => t.GetProperties())
                     .Where(p => (p.ClrType == typeof(decimal) || p.ClrType == typeof(decimal?))
                                 && p.GetColumnType() == null
                                 && p.GetPrecision() == null))
        {
            property.SetPrecision(18);
            property.SetScale(2);
        }
    }
}
