using Microsoft.EntityFrameworkCore;
using QTNSHRM.Data;

namespace QTNSHRM.Context;

public class QTNSHRMDbContext : DbContext
{
    public QTNSHRMDbContext(DbContextOptions<QTNSHRMDbContext> options) : base(options) { }

    public DbSet<Role> Roles => Set<Role>();
    public DbSet<Department> Departments => Set<Department>();
    public DbSet<Position> Positions => Set<Position>();
    public DbSet<WorkShift> WorkShifts => Set<WorkShift>();
    public DbSet<Employee> Employees => Set<Employee>();
    public DbSet<User> Users => Set<User>();
    public DbSet<Contract> Contracts => Set<Contract>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<AttendanceLog> AttendanceLogs => Set<AttendanceLog>();
    public DbSet<LeaveType> LeaveTypes => Set<LeaveType>();
    public DbSet<LeaveBalance> LeaveBalances => Set<LeaveBalance>();
    public DbSet<ApprovalRequest> ApprovalRequests => Set<ApprovalRequest>();
    public DbSet<ApprovalStep> ApprovalSteps => Set<ApprovalStep>();
    public DbSet<PayrollPeriod> PayrollPeriods => Set<PayrollPeriod>();
    public DbSet<Payslip> Payslips => Set<Payslip>();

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
            e.Property(x => x.TaxCode).HasMaxLength(30);
            e.Property(x => x.SocialInsuranceNo).HasMaxLength(30);
            e.Property(x => x.Address).HasMaxLength(300);
            e.Property(x => x.AvatarUrl).HasMaxLength(500);
            e.Property(x => x.Status).HasMaxLength(30).IsRequired();
            e.Property(x => x.BaseSalary).HasPrecision(18, 2);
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

        modelBuilder.Entity<User>(e =>
        {
            e.ToTable("Users");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.Email).IsUnique();
            e.HasIndex(x => x.EmployeeId).IsUnique();
            e.Property(x => x.Email).HasMaxLength(150).IsRequired();
            e.Property(x => x.PasswordHash).HasMaxLength(255).IsRequired();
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
            e.Property(x => x.UsedDays).HasPrecision(5, 2);
            e.Property(x => x.PendingDays).HasPrecision(5, 2);
            e.Property(x => x.RemainingDays)
                .HasPrecision(6, 2)
                .HasComputedColumnSql("[TotalDays] - [UsedDays] - [PendingDays]", stored: true);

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
            e.Property(x => x.Title).HasMaxLength(200).IsRequired();
            e.Property(x => x.Reason).HasMaxLength(500);
            e.Property(x => x.PayloadJson).IsRequired();
            e.Property(x => x.Status).HasMaxLength(30).IsRequired();

            e.HasOne(x => x.Requester)
                .WithMany(x => x.ApprovalRequests)
                .HasForeignKey(x => x.RequesterId)
                .OnDelete(DeleteBehavior.NoAction);
        });

        modelBuilder.Entity<ApprovalStep>(e =>
        {
            e.ToTable("ApprovalSteps");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.ApprovalRequestId, x.StepOrder }).IsUnique();
            e.Property(x => x.StepRole).HasMaxLength(50);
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

        modelBuilder.Entity<PayrollPeriod>(e =>
        {
            e.ToTable("PayrollPeriods");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.PeriodCode).IsUnique();
            e.HasIndex(x => new { x.Year, x.Month }).IsUnique();
            e.Property(x => x.PeriodCode).HasMaxLength(30).IsRequired();
            e.Property(x => x.StandardWorkDays).HasPrecision(5, 2);
            e.Property(x => x.Status).HasMaxLength(30).IsRequired();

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
    }
}

