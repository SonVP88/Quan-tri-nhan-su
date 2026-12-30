/* ============================================================================
 * LARK HRM - ENTERPRISE HUMAN RESOURCE MANAGEMENT DATABASE
 * Target DBMS : Microsoft SQL Server (T-SQL 2016+)
 * File        : database/init_lark_hrm.sql
 * Description : Full DDL (16 tables, Constraints, Indexes) + Vietnamese Seed Data
 * ============================================================================ */

USE master;
GO

IF DB_ID(N'LarkHRM') IS NULL
BEGIN
    CREATE DATABASE LarkHRM COLLATE Vietnamese_CI_AS;
END
GO

USE LarkHRM;
GO

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

/* ============================================================================
 * 0. CLEANUP EXISTING OBJECTS (IDEMPOTENT RE-RUN)
 * ============================================================================ */
IF OBJECT_ID(N'dbo.Departments', N'U') IS NOT NULL
BEGIN
    ALTER TABLE dbo.Departments DROP CONSTRAINT IF EXISTS FK_Departments_Manager;
END
GO

DROP TABLE IF EXISTS dbo.ChatMessages;
DROP TABLE IF EXISTS dbo.ChatRoomMembers;
DROP TABLE IF EXISTS dbo.ChatRooms;
DROP TABLE IF EXISTS dbo.AiMessages;
DROP TABLE IF EXISTS dbo.AiConversations;
DROP TABLE IF EXISTS dbo.CompanyAnnouncements;
DROP TABLE IF EXISTS dbo.EmployeeAssets;
DROP TABLE IF EXISTS dbo.SystemSettings;
DROP TABLE IF EXISTS dbo.AuditLogs;
DROP TABLE IF EXISTS dbo.Notifications;
DROP TABLE IF EXISTS dbo.Payslips;
DROP TABLE IF EXISTS dbo.PayrollPeriods;
DROP TABLE IF EXISTS dbo.ApprovalDelegations;
DROP TABLE IF EXISTS dbo.ApprovalSteps;
DROP TABLE IF EXISTS dbo.ApprovalRequests;
DROP TABLE IF EXISTS dbo.LeaveBalances;
DROP TABLE IF EXISTS dbo.LeaveTypes;
DROP TABLE IF EXISTS dbo.AttendanceLogs;
DROP TABLE IF EXISTS dbo.OfficeLocations;
DROP TABLE IF EXISTS dbo.EmployeeHistories;
DROP TABLE IF EXISTS dbo.Contracts;
DROP TABLE IF EXISTS dbo.Users;
DROP TABLE IF EXISTS dbo.Employees;
DROP TABLE IF EXISTS dbo.WorkShifts;
DROP TABLE IF EXISTS dbo.Positions;
DROP TABLE IF EXISTS dbo.Departments;
DROP TABLE IF EXISTS dbo.Roles;
GO

/* ============================================================================
 * 1. CORE SYSTEM, AUTH & AUDIT (Roles, Users, Notifications, AuditLogs)
 * ============================================================================ */

-- 1.1 Roles
CREATE TABLE dbo.Roles (
    Id          INT IDENTITY(1,1) NOT NULL,
    RoleCode    NVARCHAR(50)      NOT NULL,
    RoleName    NVARCHAR(100)     NOT NULL,
    Description     NVARCHAR(255)     NULL,
    PermissionsJson NVARCHAR(MAX)     NULL,
    DataScope       NVARCHAR(30)      NOT NULL CONSTRAINT DF_Roles_DataScope DEFAULT (N'Self'), -- All, DepartmentSubtree, Self
    IsActive        BIT               NOT NULL CONSTRAINT DF_Roles_IsActive DEFAULT (1),
    CreatedAt   DATETIME2         NOT NULL CONSTRAINT DF_Roles_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt   DATETIME2         NULL,

    CONSTRAINT PK_Roles PRIMARY KEY CLUSTERED (Id),
    CONSTRAINT UQ_Roles_RoleCode UNIQUE (RoleCode)
);
GO

-- 1.2 Departments (3+ level Org Chart via ParentId)
CREATE TABLE dbo.Departments (
    Id             INT IDENTITY(1,1) NOT NULL,
    DepartmentCode NVARCHAR(50)      NOT NULL,
    DepartmentName NVARCHAR(150)     NOT NULL,
    ParentId       INT               NULL,
    ManagerId      INT               NULL, -- FK added after Employees table is created
    Level          INT               NOT NULL CONSTRAINT DF_Departments_Level DEFAULT (1),
    SortOrder      INT               NOT NULL CONSTRAINT DF_Departments_SortOrder DEFAULT (0),
    IsActive       BIT               NOT NULL CONSTRAINT DF_Departments_IsActive DEFAULT (1),
    CreatedAt      DATETIME2         NOT NULL CONSTRAINT DF_Departments_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt      DATETIME2         NULL,

    CONSTRAINT PK_Departments PRIMARY KEY CLUSTERED (Id),
    CONSTRAINT UQ_Departments_Code UNIQUE (DepartmentCode),
    CONSTRAINT FK_Departments_Parent FOREIGN KEY (ParentId) REFERENCES dbo.Departments(Id) ON DELETE NO ACTION
);
GO

-- 1.3 Positions
CREATE TABLE dbo.Positions (
    Id           INT IDENTITY(1,1) NOT NULL,
    PositionCode NVARCHAR(50)      NOT NULL,
    PositionName NVARCHAR(150)     NOT NULL,
    DepartmentId INT               NULL,
    JobLevel     INT               NOT NULL CONSTRAINT DF_Positions_JobLevel DEFAULT (1),
    Description  NVARCHAR(500)     NULL,
    IsActive     BIT               NOT NULL CONSTRAINT DF_Positions_IsActive DEFAULT (1),
    CreatedAt    DATETIME2         NOT NULL CONSTRAINT DF_Positions_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt    DATETIME2         NULL,

    CONSTRAINT PK_Positions PRIMARY KEY CLUSTERED (Id),
    CONSTRAINT UQ_Positions_Code UNIQUE (PositionCode),
    CONSTRAINT FK_Positions_Department FOREIGN KEY (DepartmentId) REFERENCES dbo.Departments(Id) ON DELETE NO ACTION
);
GO

-- 1.4 WorkShifts (Created before Employees for DefaultShiftId FK)
CREATE TABLE dbo.WorkShifts (
    Id              INT IDENTITY(1,1) NOT NULL,
    ShiftCode       NVARCHAR(50)      NOT NULL,
    ShiftName       NVARCHAR(100)     NOT NULL,
    StartTime       TIME(0)           NOT NULL,
    EndTime         TIME(0)           NOT NULL,
    BreakStartTime  TIME(0)           NULL,
    BreakEndTime    TIME(0)           NULL,
    WorkingHours    DECIMAL(4,2)      NOT NULL CONSTRAINT DF_WorkShifts_WorkingHours DEFAULT (8.00),
    GraceMinutes    INT               NOT NULL CONSTRAINT DF_WorkShifts_GraceMinutes DEFAULT (15),
    IsFlexible      BIT               NOT NULL CONSTRAINT DF_WorkShifts_IsFlexible DEFAULT (0),
    IsActive        BIT               NOT NULL CONSTRAINT DF_WorkShifts_IsActive DEFAULT (1),
    CreatedAt       DATETIME2         NOT NULL CONSTRAINT DF_WorkShifts_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt       DATETIME2         NULL,

    CONSTRAINT PK_WorkShifts PRIMARY KEY CLUSTERED (Id),
    CONSTRAINT UQ_WorkShifts_Code UNIQUE (ShiftCode)
);
GO

-- 1.5 Employees
CREATE TABLE dbo.Employees (
    Id                  INT IDENTITY(1,1) NOT NULL,
    EmployeeCode        NVARCHAR(30)      NOT NULL,
    FullName            NVARCHAR(150)     NOT NULL,
    Email               NVARCHAR(150)     NOT NULL,
    PhoneNumber         NVARCHAR(20)      NULL,
    DateOfBirth         DATE              NULL,
    Gender              NVARCHAR(20)      NULL, -- Nam / Nữ / Khác
    IdentityCardNumber      NVARCHAR(30)      NULL, -- CCCD/CMND
    IdentityNumber          NVARCHAR(30)      NULL,
    IdentityIssueDate       DATE              NULL,
    IdentityIssuePlace      NVARCHAR(200)     NULL,
    EmergencyContactJson    NVARCHAR(MAX)     NULL,
    DependentsJson          NVARCHAR(MAX)     NULL,
    OnboardingChecklistJson NVARCHAR(MAX)     NULL,
    FacePhotoUrl            NVARCHAR(500)     NULL,
    FaceDescriptorJson      NVARCHAR(MAX)     NULL,
    TaxCode                 NVARCHAR(30)      NULL, -- Mã số thuế TNCN
    SocialInsuranceNo   NVARCHAR(30)      NULL, -- Số sổ BHXH
    DependentCount      INT               NOT NULL CONSTRAINT DF_Employees_DependentCount DEFAULT (0),
    Address             NVARCHAR(300)     NULL,
    AvatarUrl           NVARCHAR(500)     NULL,

    DepartmentId        INT               NOT NULL,
    PositionId          INT               NOT NULL,
    ManagerId           INT               NULL,
    DefaultShiftId      INT               NULL,

    HireDate            DATE              NOT NULL,
    OfficialDate        DATE              NULL,
    TerminationDate     DATE              NULL,
    Status              NVARCHAR(30)      NOT NULL CONSTRAINT DF_Employees_Status DEFAULT (N'Probation'), -- Probation, Official, Resigned, OnLeave
    BaseSalary          DECIMAL(18,2)     NOT NULL CONSTRAINT DF_Employees_BaseSalary DEFAULT (0.00),
    EmploymentType      NVARCHAR(30)      NOT NULL CONSTRAINT DF_Employees_EmploymentType DEFAULT (N'Official'), -- Probation, Official, PartTime, Intern
    SalaryType          NVARCHAR(20)      NOT NULL CONSTRAINT DF_Employees_SalaryType DEFAULT (N'Gross'), -- Gross, Net
    InsuranceSalary     DECIMAL(18,2)     NULL,
    ProbationRate       DECIMAL(5,2)      NOT NULL CONSTRAINT DF_Employees_ProbationRate DEFAULT (85.00),
    HourlyRate          DECIMAL(18,2)     NULL,
    HasTaxCommitment08  BIT               NOT NULL CONSTRAINT DF_Employees_TaxCommitment08 DEFAULT (0),
    BankAccountNo       NVARCHAR(50)      NULL,
    BankName            NVARCHAR(100)     NULL,

    CreatedAt           DATETIME2         NOT NULL CONSTRAINT DF_Employees_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt           DATETIME2         NULL,

    CONSTRAINT PK_Employees PRIMARY KEY CLUSTERED (Id),
    CONSTRAINT UQ_Employees_EmployeeCode UNIQUE (EmployeeCode),
    CONSTRAINT UQ_Employees_Email UNIQUE (Email),
    CONSTRAINT FK_Employees_Department FOREIGN KEY (DepartmentId) REFERENCES dbo.Departments(Id) ON DELETE NO ACTION,
    CONSTRAINT FK_Employees_Position FOREIGN KEY (PositionId) REFERENCES dbo.Positions(Id) ON DELETE NO ACTION,
    CONSTRAINT FK_Employees_Manager FOREIGN KEY (ManagerId) REFERENCES dbo.Employees(Id) ON DELETE NO ACTION,
    CONSTRAINT FK_Employees_DefaultShift FOREIGN KEY (DefaultShiftId) REFERENCES dbo.WorkShifts(Id) ON DELETE NO ACTION,
    CONSTRAINT CK_Employees_Status CHECK (Status IN (N'Probation', N'Official', N'Resigned', N'OnLeave'))
);
GO

-- Add circular FK from Departments.ManagerId -> Employees.Id
ALTER TABLE dbo.Departments
ADD CONSTRAINT FK_Departments_Manager FOREIGN KEY (ManagerId) REFERENCES dbo.Employees(Id) ON DELETE NO ACTION;
GO

-- 1.6 Users
CREATE TABLE dbo.Users (
    Id                  INT IDENTITY(1,1) NOT NULL,
    EmployeeId          INT               NULL,
    RoleId              INT               NOT NULL,
    Email               NVARCHAR(150)     NOT NULL,
    PasswordHash        NVARCHAR(255)     NOT NULL,
    IsActive            BIT               NOT NULL CONSTRAINT DF_Users_IsActive DEFAULT (1),
    MustChangePassword  BIT               NOT NULL CONSTRAINT DF_Users_MustChangePassword DEFAULT (0),
    PasswordResetToken  NVARCHAR(255)     NULL,
    PasswordResetExpiry DATETIME2         NULL,
    LastLoginAt         DATETIME2         NULL,
    RefreshToken        NVARCHAR(500)     NULL,
    RefreshTokenExpiry  DATETIME2         NULL,
    PreferredLanguage   NVARCHAR(10)      NOT NULL CONSTRAINT DF_Users_PreferredLanguage DEFAULT (N'vi'),
    TokenVersion        INT               NOT NULL CONSTRAINT DF_Users_TokenVersion DEFAULT (0),
    CreatedAt           DATETIME2         NOT NULL CONSTRAINT DF_Users_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt           DATETIME2         NULL,

    CONSTRAINT PK_Users PRIMARY KEY CLUSTERED (Id),
    CONSTRAINT UQ_Users_Email UNIQUE (Email),
    CONSTRAINT UQ_Users_EmployeeId UNIQUE (EmployeeId),
    CONSTRAINT FK_Users_Employee FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id) ON DELETE NO ACTION,
    CONSTRAINT FK_Users_Role FOREIGN KEY (RoleId) REFERENCES dbo.Roles(Id) ON DELETE NO ACTION
);
GO

-- 1.7 Contracts
CREATE TABLE dbo.Contracts (
    Id              INT IDENTITY(1,1) NOT NULL,
    ContractNumber  NVARCHAR(50)      NOT NULL,
    EmployeeId      INT               NOT NULL,
    ContractType    NVARCHAR(50)      NOT NULL, -- Probation, FixedTerm, Indefinite
    StartDate       DATE              NOT NULL,
    EndDate         DATE              NULL,     -- NULL for Indefinite contracts
    BaseSalary      DECIMAL(18,2)     NOT NULL,
    AllowanceAmount DECIMAL(18,2)     NOT NULL CONSTRAINT DF_Contracts_Allowance DEFAULT (0.00),
    SignedDate      DATE              NULL,
    Status          NVARCHAR(30)      NOT NULL CONSTRAINT DF_Contracts_Status DEFAULT (N'Active'), -- Draft, Active, Expired, Terminated
    FileUrl         NVARCHAR(500)     NULL,
    Notes           NVARCHAR(500)     NULL,
    CreatedAt       DATETIME2         NOT NULL CONSTRAINT DF_Contracts_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt       DATETIME2         NULL,

    CONSTRAINT PK_Contracts PRIMARY KEY CLUSTERED (Id),
    CONSTRAINT UQ_Contracts_Number UNIQUE (ContractNumber),
    CONSTRAINT FK_Contracts_Employee FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id) ON DELETE NO ACTION,
    CONSTRAINT CK_Contracts_Type CHECK (ContractType IN (N'Probation', N'FixedTerm', N'Indefinite')),
    CONSTRAINT CK_Contracts_Status CHECK (Status IN (N'Draft', N'Active', N'Expired', N'Terminated'))
);
GO

-- 1.8 Notifications
CREATE TABLE dbo.Notifications (
    Id          INT IDENTITY(1,1) NOT NULL,
    UserId      INT               NOT NULL,
    Title       NVARCHAR(200)     NOT NULL,
    Message     NVARCHAR(1000)    NOT NULL,
    Type        NVARCHAR(50)      NOT NULL CONSTRAINT DF_Notifications_Type DEFAULT (N'System'), -- Approval, ContractAlert, Payroll, System
    ReferenceId INT               NULL,
    ActionUrl   NVARCHAR(300)     NULL,
    IsRead      BIT               NOT NULL CONSTRAINT DF_Notifications_IsRead DEFAULT (0),
    ReadAt      DATETIME2         NULL,
    CreatedAt   DATETIME2         NOT NULL CONSTRAINT DF_Notifications_CreatedAt DEFAULT (SYSUTCDATETIME()),

    CONSTRAINT PK_Notifications PRIMARY KEY CLUSTERED (Id),
    CONSTRAINT FK_Notifications_User FOREIGN KEY (UserId) REFERENCES dbo.Users(Id) ON DELETE NO ACTION
);
GO

-- 1.9 AuditLogs
CREATE TABLE dbo.AuditLogs (
    Id          INT IDENTITY(1,1) NOT NULL,
    UserId      INT               NULL,
    Action      NVARCHAR(50)      NOT NULL, -- CREATE, UPDATE, DELETE, APPROVE, REJECT, LOGIN
    EntityName  NVARCHAR(100)     NOT NULL,
    EntityId    NVARCHAR(50)      NULL,
    OldValues   NVARCHAR(MAX)     NULL,
    NewValues   NVARCHAR(MAX)     NULL,
    IpAddress   NVARCHAR(50)      NULL,
    UserAgent   NVARCHAR(300)     NULL,
    CreatedAt   DATETIME2         NOT NULL CONSTRAINT DF_AuditLogs_CreatedAt DEFAULT (SYSUTCDATETIME()),

    CONSTRAINT PK_AuditLogs PRIMARY KEY CLUSTERED (Id),
    CONSTRAINT FK_AuditLogs_User FOREIGN KEY (UserId) REFERENCES dbo.Users(Id) ON DELETE NO ACTION
);
GO

-- 1.8 EmployeeHistories
CREATE TABLE dbo.EmployeeHistories (
    Id              INT IDENTITY(1,1) NOT NULL,
    EmployeeId      INT               NOT NULL,
    EventType       NVARCHAR(50)      NOT NULL, -- Hired, ProbationPassed, Promoted, Transferred, SalaryChanged, Resigned
    EffectiveDate   DATE              NOT NULL,
    OldValueJson    NVARCHAR(MAX)     NULL,
    NewValueJson    NVARCHAR(MAX)     NULL,
    Note            NVARCHAR(500)     NULL,
    CreatedBy       INT               NULL,
    CreatedAt       DATETIME2         NOT NULL CONSTRAINT DF_EmployeeHistories_CreatedAt DEFAULT (SYSUTCDATETIME()),

    CONSTRAINT PK_EmployeeHistories PRIMARY KEY CLUSTERED (Id),
    CONSTRAINT FK_EmployeeHistories_Employee FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id) ON DELETE NO ACTION,
    CONSTRAINT FK_EmployeeHistories_CreatedBy FOREIGN KEY (CreatedBy) REFERENCES dbo.Users(Id) ON DELETE NO ACTION
);
GO

-- 1.9 SystemSettings (Dynamic Settings Engine)
CREATE TABLE dbo.SystemSettings (
    Id          INT IDENTITY(1,1) NOT NULL,
    SettingKey  NVARCHAR(100)     NOT NULL,
    Category    NVARCHAR(50)      NOT NULL, -- Company, Security, Attendance, Approval, Payroll, Automation
    ValueJson   NVARCHAR(MAX)     NOT NULL,
    Description NVARCHAR(500)     NULL,
    UpdatedBy   INT               NULL,
    UpdatedAt   DATETIME2         NOT NULL CONSTRAINT DF_SystemSettings_UpdatedAt DEFAULT (SYSUTCDATETIME()),

    CONSTRAINT PK_SystemSettings PRIMARY KEY CLUSTERED (Id),
    CONSTRAINT UQ_SystemSettings_Key UNIQUE (SettingKey),
    CONSTRAINT FK_SystemSettings_UpdatedBy FOREIGN KEY (UpdatedBy) REFERENCES dbo.Users(Id) ON DELETE NO ACTION,
    CONSTRAINT CK_SystemSettings_ValueJson CHECK (ISJSON(ValueJson) = 1)
);
GO

-- 1.10 EmployeeAssets (Cấp phát & thu hồi tài sản nhân viên)
CREATE TABLE dbo.EmployeeAssets (
    Id              INT IDENTITY(1,1) NOT NULL,
    EmployeeId      INT               NOT NULL,
    AssetCode       NVARCHAR(50)      NOT NULL,
    AssetName       NVARCHAR(200)     NOT NULL,
    Category        NVARCHAR(50)      NOT NULL, -- Laptop, Monitor, Phone, AccessCard, Other
    SerialNumber    NVARCHAR(100)     NULL,
    AssignedDate    DATE              NOT NULL,
    ReturnedDate    DATE              NULL,
    Status          NVARCHAR(20)      NOT NULL CONSTRAINT DF_EmployeeAssets_Status DEFAULT (N'Assigned'), -- Assigned, Returned, Lost
    Note            NVARCHAR(500)     NULL,
    CreatedAt       DATETIME2         NOT NULL CONSTRAINT DF_EmployeeAssets_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt       DATETIME2         NULL,

    CONSTRAINT PK_EmployeeAssets PRIMARY KEY CLUSTERED (Id),
    CONSTRAINT FK_EmployeeAssets_Employee FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id) ON DELETE NO ACTION,
    CONSTRAINT CK_EmployeeAssets_Status CHECK (Status IN (N'Assigned', N'Returned', N'Lost'))
);
GO

-- 1.11 CompanyAnnouncements (Bảng tin & Quy chế nội bộ)
CREATE TABLE dbo.CompanyAnnouncements (
    Id                  INT IDENTITY(1,1) NOT NULL,
    Title               NVARCHAR(255)     NOT NULL,
    Content             NVARCHAR(MAX)     NOT NULL,
    AttachmentUrl       NVARCHAR(500)     NULL,
    IsPinned            BIT               NOT NULL CONSTRAINT DF_CompanyAnnouncements_IsPinned DEFAULT (0),
    TargetDepartmentId  INT               NULL,
    CreatedBy           INT               NOT NULL,
    CreatedAt           DATETIME2         NOT NULL CONSTRAINT DF_CompanyAnnouncements_CreatedAt DEFAULT (SYSUTCDATETIME()),
    ExpiresAt           DATETIME2         NULL,

    CONSTRAINT PK_CompanyAnnouncements PRIMARY KEY CLUSTERED (Id),
    CONSTRAINT FK_CompanyAnnouncements_Department FOREIGN KEY (TargetDepartmentId) REFERENCES dbo.Departments(Id) ON DELETE NO ACTION,
    CONSTRAINT FK_CompanyAnnouncements_CreatedBy FOREIGN KEY (CreatedBy) REFERENCES dbo.Users(Id) ON DELETE NO ACTION
);
GO

-- 1.12 AiConversations & AiMessages (HRM AI Agent)
CREATE TABLE dbo.AiConversations (
    Id          INT IDENTITY(1,1) NOT NULL,
    UserId      INT               NOT NULL,
    Title       NVARCHAR(255)     NOT NULL,
    CreatedAt   DATETIME2         NOT NULL CONSTRAINT DF_AiConversations_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt   DATETIME2         NOT NULL CONSTRAINT DF_AiConversations_UpdatedAt DEFAULT (SYSUTCDATETIME()),

    CONSTRAINT PK_AiConversations PRIMARY KEY CLUSTERED (Id),
    CONSTRAINT FK_AiConversations_User FOREIGN KEY (UserId) REFERENCES dbo.Users(Id) ON DELETE NO ACTION
);
GO

CREATE TABLE dbo.AiMessages (
    Id                  INT IDENTITY(1,1) NOT NULL,
    ConversationId      INT               NOT NULL,
    [Role]              NVARCHAR(20)      NOT NULL, -- user, assistant
    Content             NVARCHAR(MAX)     NOT NULL,
    AttachmentsJson     NVARCHAR(MAX)     NULL,
    ThinkingStepsJson   NVARCHAR(MAX)     NULL,
    ActionCardJson      NVARCHAR(MAX)     NULL,
    ActionStatus        NVARCHAR(20)      NULL, -- Pending, Confirmed, Cancelled
    DurationMs          INT               NULL,
    CreatedAt           DATETIME2         NOT NULL CONSTRAINT DF_AiMessages_CreatedAt DEFAULT (SYSUTCDATETIME()),

    CONSTRAINT PK_AiMessages PRIMARY KEY CLUSTERED (Id),
    CONSTRAINT FK_AiMessages_Conversation FOREIGN KEY (ConversationId) REFERENCES dbo.AiConversations(Id) ON DELETE CASCADE,
    CONSTRAINT CK_AiMessages_Role CHECK ([Role] IN (N'user', N'assistant')),
    CONSTRAINT CK_AiMessages_ActionStatus CHECK (ActionStatus IS NULL OR ActionStatus IN (N'Pending', N'Confirmed', N'Cancelled'))
);
GO

CREATE NONCLUSTERED INDEX IX_AiConversations_UserId ON dbo.AiConversations(UserId, UpdatedAt DESC);
CREATE NONCLUSTERED INDEX IX_AiMessages_ConversationId ON dbo.AiMessages(ConversationId, Id);
GO

/* ============================================================================
 * 2. TIMEKEEPING & LEAVE (OfficeLocations, AttendanceLogs, LeaveTypes, LeaveBalances)
 * ============================================================================ */

-- 2.0 OfficeLocations
CREATE TABLE dbo.OfficeLocations (
    Id                  INT IDENTITY(1,1) NOT NULL,
    Name                NVARCHAR(150)     NOT NULL,
    AllowedIpsJson      NVARCHAR(MAX)     NOT NULL CONSTRAINT DF_OfficeLocations_Ips DEFAULT (N'[]'),
    WifiLabel           NVARCHAR(100)     NULL,
    Latitude            DECIMAL(10,7)     NULL,
    Longitude           DECIMAL(10,7)     NULL,
    RadiusMeters        INT               NOT NULL CONSTRAINT DF_OfficeLocations_Radius DEFAULT (200),
    RequireFaceMatch    BIT               NOT NULL CONSTRAINT DF_OfficeLocations_ReqFace DEFAULT (1),
    FaceMatchThreshold  DECIMAL(5,2)      NOT NULL CONSTRAINT DF_OfficeLocations_Threshold DEFAULT (80.00),
    IsActive            BIT               NOT NULL CONSTRAINT DF_OfficeLocations_IsActive DEFAULT (1),
    CreatedAt           DATETIME2         NOT NULL CONSTRAINT DF_OfficeLocations_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt           DATETIME2         NULL,

    CONSTRAINT PK_OfficeLocations PRIMARY KEY CLUSTERED (Id)
);
GO

-- 2.1 AttendanceLogs
CREATE TABLE dbo.AttendanceLogs (
    Id              INT IDENTITY(1,1) NOT NULL,
    EmployeeId      INT               NOT NULL,
    WorkShiftId     INT               NOT NULL,
    WorkDate        DATE              NOT NULL,
    CheckInTime     DATETIME2         NULL,
    CheckOutTime    DATETIME2         NULL,
    CheckInSource   NVARCHAR(50)      NULL, -- MobileGPS, WiFi, FaceID, ManualExplanation
    CheckOutSource  NVARCHAR(50)      NULL,
    CheckInPhotoUrl NVARCHAR(500)     NULL,
    CheckOutPhotoUrl NVARCHAR(500)    NULL,
    FaceMatchScore  DECIMAL(5,2)      NULL,
    CheckInIp       NVARCHAR(50)      NULL,
    OfficeLocationId INT              NULL,
    LateMinutes     INT               NOT NULL CONSTRAINT DF_AttendanceLogs_LateMinutes DEFAULT (0),
    EarlyLeaveMins  INT               NOT NULL CONSTRAINT DF_AttendanceLogs_EarlyLeaveMins DEFAULT (0),
    WorkHours       DECIMAL(5,2)      NOT NULL CONSTRAINT DF_AttendanceLogs_WorkHours DEFAULT (0.00),
    OvertimeHours   DECIMAL(5,2)      NOT NULL CONSTRAINT DF_AttendanceLogs_OvertimeHours DEFAULT (0.00),
    Status          NVARCHAR(30)      NOT NULL CONSTRAINT DF_AttendanceLogs_Status DEFAULT (N'Present'), -- Present, Late, EarlyLeave, Absent, OnLeave, Holiday
    Notes           NVARCHAR(500)     NULL,
    CreatedAt       DATETIME2         NOT NULL CONSTRAINT DF_AttendanceLogs_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt       DATETIME2         NULL,

    CONSTRAINT PK_AttendanceLogs PRIMARY KEY CLUSTERED (Id),
    CONSTRAINT UQ_AttendanceLogs_Employee_WorkDate UNIQUE (EmployeeId, WorkDate),
    CONSTRAINT FK_AttendanceLogs_Employee FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id) ON DELETE NO ACTION,
    CONSTRAINT FK_AttendanceLogs_WorkShift FOREIGN KEY (WorkShiftId) REFERENCES dbo.WorkShifts(Id) ON DELETE NO ACTION,
    CONSTRAINT FK_AttendanceLogs_OfficeLocation FOREIGN KEY (OfficeLocationId) REFERENCES dbo.OfficeLocations(Id) ON DELETE NO ACTION,
    CONSTRAINT CK_AttendanceLogs_Status CHECK (Status IN (N'Present', N'Late', N'EarlyLeave', N'WFH', N'Absent', N'OnLeave', N'Holiday'))
);
GO

-- 2.2 LeaveTypes
CREATE TABLE dbo.LeaveTypes (
    Id                  INT IDENTITY(1,1) NOT NULL,
    LeaveTypeCode       NVARCHAR(50)      NOT NULL,
    LeaveTypeName       NVARCHAR(100)     NOT NULL,
    DefaultDaysPerYear  DECIMAL(5,2)      NOT NULL CONSTRAINT DF_LeaveTypes_DefaultDays DEFAULT (0.00),
    IsPaid              BIT               NOT NULL CONSTRAINT DF_LeaveTypes_IsPaid DEFAULT (1),
    RequiresAttachment  BIT               NOT NULL CONSTRAINT DF_LeaveTypes_RequiresAttachment DEFAULT (0),
    Description         NVARCHAR(300)     NULL,
    IsActive            BIT               NOT NULL CONSTRAINT DF_LeaveTypes_IsActive DEFAULT (1),
    CreatedAt           DATETIME2         NOT NULL CONSTRAINT DF_LeaveTypes_CreatedAt DEFAULT (SYSUTCDATETIME()),

    CONSTRAINT PK_LeaveTypes PRIMARY KEY CLUSTERED (Id),
    CONSTRAINT UQ_LeaveTypes_Code UNIQUE (LeaveTypeCode)
);
GO

-- 2.3 LeaveBalances
CREATE TABLE dbo.LeaveBalances (
    Id              INT IDENTITY(1,1) NOT NULL,
    EmployeeId      INT               NOT NULL,
    LeaveTypeId     INT               NOT NULL,
    [Year]          INT               NOT NULL,
    TotalDays               DECIMAL(5,2)      NOT NULL CONSTRAINT DF_LeaveBalances_TotalDays DEFAULT (0.00),
    CarriedOverDays         DECIMAL(5,2)      NOT NULL CONSTRAINT DF_LeaveBalances_CarriedOver DEFAULT (0.00),
    CarriedOverExpireDate   DATE              NULL,
    UsedDays                DECIMAL(5,2)      NOT NULL CONSTRAINT DF_LeaveBalances_UsedDays DEFAULT (0.00),
    PendingDays             DECIMAL(5,2)      NOT NULL CONSTRAINT DF_LeaveBalances_PendingDays DEFAULT (0.00),
    RemainingDays           AS (TotalDays + CarriedOverDays - UsedDays - PendingDays) PERSISTED,
    UpdatedAt       DATETIME2         NULL,

    CONSTRAINT PK_LeaveBalances PRIMARY KEY CLUSTERED (Id),
    CONSTRAINT UQ_LeaveBalances_Emp_Type_Year UNIQUE (EmployeeId, LeaveTypeId, [Year]),
    CONSTRAINT FK_LeaveBalances_Employee FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id) ON DELETE NO ACTION,
    CONSTRAINT FK_LeaveBalances_LeaveType FOREIGN KEY (LeaveTypeId) REFERENCES dbo.LeaveTypes(Id) ON DELETE NO ACTION
);
GO

/* ============================================================================
 * 3. LARK-STYLE APPROVAL WORKFLOW (ApprovalRequests, ApprovalSteps)
 * ============================================================================ */

-- 3.1 ApprovalRequests
CREATE TABLE dbo.ApprovalRequests (
    Id              INT IDENTITY(1,1) NOT NULL,
    RequestCode     NVARCHAR(50)      NOT NULL,
    RequesterId     INT               NOT NULL,
    RequestType     NVARCHAR(50)      NOT NULL, -- Leave, OT, LateEarly, AttendanceFix, BusinessTrip, WFH, Payment, Reimbursement, CashAdvance, Recruitment, Resignation, Purchase, General
    Category        NVARCHAR(50)      NOT NULL CONSTRAINT DF_ApprovalRequests_Category DEFAULT (N'Attendance'), -- Attendance, Finance, HR, Admin
    Title           NVARCHAR(255)     NOT NULL,
    Reason          NVARCHAR(500)     NULL,
    PayloadJson     NVARCHAR(MAX)     NOT NULL, -- Dynamic JSON payload per RequestType
    TotalAmount     DECIMAL(18,2)     NULL,
    AttachmentsJson NVARCHAR(MAX)     NULL,
    CcUserIdsJson   NVARCHAR(MAX)     NULL,
    CurrentStep     INT               NOT NULL CONSTRAINT DF_ApprovalRequests_CurrentStep DEFAULT (1),
    Status          NVARCHAR(30)      NOT NULL CONSTRAINT DF_ApprovalRequests_Status DEFAULT (N'Pending'), -- Pending, Approved, Rejected, Withdrawn, Cancelled
    PaymentStatus   NVARCHAR(20)      NOT NULL CONSTRAINT DF_ApprovalRequests_PaymentStatus DEFAULT (N'None'), -- None, Unpaid, Paid
    PaidBy          INT               NULL,
    PaidAt          DATETIME2         NULL,
    PaymentProofUrl NVARCHAR(500)     NULL,
    SubmittedAt     DATETIME2         NOT NULL CONSTRAINT DF_ApprovalRequests_SubmittedAt DEFAULT (SYSUTCDATETIME()),
    CompletedAt     DATETIME2         NULL,
    CreatedAt       DATETIME2         NOT NULL CONSTRAINT DF_ApprovalRequests_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt       DATETIME2         NULL,

    CONSTRAINT PK_ApprovalRequests PRIMARY KEY CLUSTERED (Id),
    CONSTRAINT UQ_ApprovalRequests_Code UNIQUE (RequestCode),
    CONSTRAINT FK_ApprovalRequests_Requester FOREIGN KEY (RequesterId) REFERENCES dbo.Employees(Id) ON DELETE NO ACTION,
    CONSTRAINT FK_ApprovalRequests_PaidBy FOREIGN KEY (PaidBy) REFERENCES dbo.Users(Id) ON DELETE NO ACTION,
    CONSTRAINT CK_ApprovalRequests_PayloadJson CHECK (ISJSON(PayloadJson) = 1),
    CONSTRAINT CK_ApprovalRequests_Category CHECK (Category IN (N'Attendance', N'Finance', N'HR', N'Admin')),
    CONSTRAINT CK_ApprovalRequests_Status CHECK (Status IN (N'Pending', N'Returned', N'Approved', N'Rejected', N'Withdrawn', N'Cancelled', N'Revoked', N'Replaced')),
    CONSTRAINT CK_ApprovalRequests_PaymentStatus CHECK (PaymentStatus IN (N'None', N'Unpaid', N'Paid'))
);
GO

-- 3.2 ApprovalSteps
CREATE TABLE dbo.ApprovalSteps (
    Id                  INT IDENTITY(1,1) NOT NULL,
    ApprovalRequestId   INT               NOT NULL,
    StepOrder           INT               NOT NULL,
    ApproverId          INT               NOT NULL,
    StepRole            NVARCHAR(50)      NULL, -- DirectManager, HR, DepartmentHead
    Status              NVARCHAR(30)      NOT NULL CONSTRAINT DF_ApprovalSteps_Status DEFAULT (N'Pending'), -- Waiting, Pending, Approved, Rejected, Skipped
    Comment             NVARCHAR(500)     NULL,
    ActionAt            DATETIME2         NULL,
    CreatedAt           DATETIME2         NOT NULL CONSTRAINT DF_ApprovalSteps_CreatedAt DEFAULT (SYSUTCDATETIME()),

    CONSTRAINT PK_ApprovalSteps PRIMARY KEY CLUSTERED (Id),
    CONSTRAINT FK_ApprovalSteps_Request FOREIGN KEY (ApprovalRequestId) REFERENCES dbo.ApprovalRequests(Id) ON DELETE NO ACTION,
    CONSTRAINT FK_ApprovalSteps_Approver FOREIGN KEY (ApproverId) REFERENCES dbo.Employees(Id) ON DELETE NO ACTION,
    CONSTRAINT CK_ApprovalSteps_Status CHECK (Status IN (N'Waiting', N'Pending', N'Approved', N'Rejected', N'Skipped'))
);
CREATE NONCLUSTERED INDEX IX_ApprovalSteps_Request_Order ON dbo.ApprovalSteps(ApprovalRequestId, StepOrder);
GO

-- 3.3 ApprovalDelegations
CREATE TABLE dbo.ApprovalDelegations (
    Id          INT IDENTITY(1,1) NOT NULL,
    FromUserId  INT               NOT NULL,
    ToUserId    INT               NOT NULL,
    StartDate   DATE              NOT NULL,
    EndDate     DATE              NOT NULL,
    IsActive    BIT               NOT NULL CONSTRAINT DF_ApprovalDelegations_IsActive DEFAULT (1),
    CreatedAt   DATETIME2         NOT NULL CONSTRAINT DF_ApprovalDelegations_CreatedAt DEFAULT (SYSUTCDATETIME()),

    CONSTRAINT PK_ApprovalDelegations PRIMARY KEY CLUSTERED (Id),
    CONSTRAINT FK_ApprovalDelegations_FromUser FOREIGN KEY (FromUserId) REFERENCES dbo.Users(Id) ON DELETE NO ACTION,
    CONSTRAINT FK_ApprovalDelegations_ToUser FOREIGN KEY (ToUserId) REFERENCES dbo.Users(Id) ON DELETE NO ACTION
);
GO

/* ============================================================================
 * 4. PAYROLL & COMPENSATION (PayrollPeriods, Payslips)
 * ============================================================================ */

-- 4.1 PayrollPeriods
CREATE TABLE dbo.PayrollPeriods (
    Id                  INT IDENTITY(1,1) NOT NULL,
    PeriodCode          NVARCHAR(30)      NOT NULL, -- e.g. PAY-2026-12
    PeriodType          NVARCHAR(20)      NOT NULL CONSTRAINT DF_PayrollPeriods_PeriodType DEFAULT (N'Monthly'), -- Monthly, Bonus
    [Year]              INT               NOT NULL,
    [Month]             INT               NOT NULL,
    StartDate           DATE              NOT NULL,
    EndDate             DATE              NOT NULL,
    StandardWorkDays    DECIMAL(5,2)      NOT NULL CONSTRAINT DF_PayrollPeriods_StdDays DEFAULT (22.00),
    Status              NVARCHAR(30)      NOT NULL CONSTRAINT DF_PayrollPeriods_Status DEFAULT (N'Draft'), -- Draft, Calculated, PendingApproval, Approved, Locked, Paid
    SubmittedBy         INT               NULL,
    SubmittedAt         DATETIME2         NULL,
    ApprovedBy          INT               NULL,
    ApprovedAt          DATETIME2         NULL,
    ApprovalComment     NVARCHAR(500)     NULL,
    ClosedBy            INT               NULL,
    ClosedAt            DATETIME2         NULL,
    CreatedAt           DATETIME2         NOT NULL CONSTRAINT DF_PayrollPeriods_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt           DATETIME2         NULL,

    CONSTRAINT PK_PayrollPeriods PRIMARY KEY CLUSTERED (Id),
    CONSTRAINT UQ_PayrollPeriods_Code UNIQUE (PeriodCode),
    CONSTRAINT UQ_PayrollPeriods_Year_Month_Type UNIQUE ([Year], [Month], PeriodType),
    CONSTRAINT FK_PayrollPeriods_SubmittedBy FOREIGN KEY (SubmittedBy) REFERENCES dbo.Users(Id) ON DELETE NO ACTION,
    CONSTRAINT FK_PayrollPeriods_ApprovedBy FOREIGN KEY (ApprovedBy) REFERENCES dbo.Users(Id) ON DELETE NO ACTION,
    CONSTRAINT FK_PayrollPeriods_ClosedBy FOREIGN KEY (ClosedBy) REFERENCES dbo.Users(Id) ON DELETE NO ACTION,
    CONSTRAINT CK_PayrollPeriods_Month CHECK ([Month] BETWEEN 1 AND 12),
    CONSTRAINT CK_PayrollPeriods_PeriodType CHECK (PeriodType IN (N'Monthly', N'Bonus')),
    CONSTRAINT CK_PayrollPeriods_Status CHECK (Status IN (N'Draft', N'Calculated', N'PendingApproval', N'Approved', N'Locked', N'Paid'))
);
GO

-- 4.2 Payslips
CREATE TABLE dbo.Payslips (
    Id                  INT IDENTITY(1,1) NOT NULL,
    PayrollPeriodId     INT               NOT NULL,
    EmployeeId          INT               NOT NULL,
    StandardWorkDays    DECIMAL(5,2)      NOT NULL CONSTRAINT DF_Payslips_StdDays DEFAULT (22.00),
    ActualWorkDays      DECIMAL(5,2)      NOT NULL CONSTRAINT DF_Payslips_ActualDays DEFAULT (0.00),
    PaidLeaveDays       DECIMAL(5,2)      NOT NULL CONSTRAINT DF_Payslips_PaidLeave DEFAULT (0.00),
    UnpaidLeaveDays     DECIMAL(5,2)      NOT NULL CONSTRAINT DF_Payslips_UnpaidLeave DEFAULT (0.00),
    OvertimeHours       DECIMAL(6,2)      NOT NULL CONSTRAINT DF_Payslips_OTHours DEFAULT (0.00),

    BaseSalary          DECIMAL(18,2)     NOT NULL CONSTRAINT DF_Payslips_BaseSalary DEFAULT (0.00),
    Allowances          DECIMAL(18,2)     NOT NULL CONSTRAINT DF_Payslips_Allowances DEFAULT (0.00),
    OvertimePay         DECIMAL(18,2)     NOT NULL CONSTRAINT DF_Payslips_OvertimePay DEFAULT (0.00),
    Bonus               DECIMAL(18,2)     NOT NULL CONSTRAINT DF_Payslips_Bonus DEFAULT (0.00),
    GrossSalary         DECIMAL(18,2)     NOT NULL CONSTRAINT DF_Payslips_GrossSalary DEFAULT (0.00),

    -- Compulsory Insurance (Employee contribution: BHXH 8%, BHYT 1.5%, BHTN 1%)
    BHXH_Employee       DECIMAL(18,2)     NOT NULL CONSTRAINT DF_Payslips_BHXH_Emp DEFAULT (0.00),
    BHYT_Employee       DECIMAL(18,2)     NOT NULL CONSTRAINT DF_Payslips_BHYT_Emp DEFAULT (0.00),
    BHTN_Employee       DECIMAL(18,2)     NOT NULL CONSTRAINT DF_Payslips_BHTN_Emp DEFAULT (0.00),

    -- Compulsory Insurance (Employer contribution: BHXH 17.5%, BHYT 3%, BHTN 1%)
    BHXH_Employer       DECIMAL(18,2)     NOT NULL CONSTRAINT DF_Payslips_BHXH_Er DEFAULT (0.00),
    BHYT_Employer       DECIMAL(18,2)     NOT NULL CONSTRAINT DF_Payslips_BHYT_Er DEFAULT (0.00),
    BHTN_Employer       DECIMAL(18,2)     NOT NULL CONSTRAINT DF_Payslips_BHTN_Er DEFAULT (0.00),

    -- Personal Income Tax (Thuế TNCN) & Deductions
    TaxableIncome       DECIMAL(18,2)     NOT NULL CONSTRAINT DF_Payslips_TaxableIncome DEFAULT (0.00),
    PersonalDeduction   DECIMAL(18,2)     NOT NULL CONSTRAINT DF_Payslips_PersonalDed DEFAULT (11000000.00),
    DependentDeduction  DECIMAL(18,2)     NOT NULL CONSTRAINT DF_Payslips_DependentDed DEFAULT (0.00),
    PIT_Tax             DECIMAL(18,2)     NOT NULL CONSTRAINT DF_Payslips_PIT DEFAULT (0.00),
    OtherDeductions     DECIMAL(18,2)     NOT NULL CONSTRAINT DF_Payslips_OtherDed DEFAULT (0.00),

    NetSalary               DECIMAL(18,2)     NOT NULL CONSTRAINT DF_Payslips_NetSalary DEFAULT (0.00),
    EmploymentTypeSnapshot  NVARCHAR(30)      NULL,
    SalaryTypeSnapshot      NVARCHAR(20)      NULL,
    InsuranceSalaryBase     DECIMAL(18,2)     NOT NULL CONSTRAINT DF_Payslips_InsSalaryBase DEFAULT (0.00),
    TaxCalculationMethod    NVARCHAR(30)      NULL, -- Progressive, Flat10Percent, Exempt
    CalculationBreakdownJson NVARCHAR(MAX)    NULL,
    FeedbackJson            NVARCHAR(MAX)     NULL,
    HasOpenFeedback         BIT               NOT NULL CONSTRAINT DF_Payslips_HasOpenFeedback DEFAULT (0),
    Status                  NVARCHAR(30)      NOT NULL CONSTRAINT DF_Payslips_Status DEFAULT (N'Draft'), -- Draft, Confirmed, Paid
    Notes               NVARCHAR(500)     NULL,
    CreatedAt           DATETIME2         NOT NULL CONSTRAINT DF_Payslips_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt           DATETIME2         NULL,

    CONSTRAINT PK_Payslips PRIMARY KEY CLUSTERED (Id),
    CONSTRAINT UQ_Payslips_Period_Employee UNIQUE (PayrollPeriodId, EmployeeId),
    CONSTRAINT FK_Payslips_PayrollPeriod FOREIGN KEY (PayrollPeriodId) REFERENCES dbo.PayrollPeriods(Id) ON DELETE NO ACTION,
    CONSTRAINT FK_Payslips_Employee FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id) ON DELETE NO ACTION,
    CONSTRAINT CK_Payslips_Status CHECK (Status IN (N'Draft', N'Confirmed', N'Paid'))
);
GO

/* ============================================================================
 * 5. NON-CLUSTERED INDEXES FOR FREQUENTLY FILTERED COLUMNS
 * ============================================================================ */

-- Employees indexes
CREATE NONCLUSTERED INDEX IX_Employees_DepartmentId ON dbo.Employees(DepartmentId);
CREATE NONCLUSTERED INDEX IX_Employees_ManagerId    ON dbo.Employees(ManagerId);
CREATE NONCLUSTERED INDEX IX_Employees_Status       ON dbo.Employees(Status);

-- Departments indexes
CREATE NONCLUSTERED INDEX IX_Departments_ParentId   ON dbo.Departments(ParentId);
CREATE NONCLUSTERED INDEX IX_Departments_ManagerId  ON dbo.Departments(ManagerId);

-- Contracts indexes (Contract expiration alert queries)
CREATE NONCLUSTERED INDEX IX_Contracts_EmployeeId   ON dbo.Contracts(EmployeeId);
CREATE NONCLUSTERED INDEX IX_Contracts_EndDate      ON dbo.Contracts(EndDate) INCLUDE (EmployeeId, Status);
CREATE NONCLUSTERED INDEX IX_Contracts_Status       ON dbo.Contracts(Status);

-- AttendanceLogs indexes
CREATE NONCLUSTERED INDEX IX_AttendanceLogs_WorkDate ON dbo.AttendanceLogs(WorkDate);
CREATE NONCLUSTERED INDEX IX_AttendanceLogs_Status   ON dbo.AttendanceLogs(Status);

-- ApprovalRequests & ApprovalSteps indexes
CREATE NONCLUSTERED INDEX IX_ApprovalRequests_Status          ON dbo.ApprovalRequests(Status);
CREATE NONCLUSTERED INDEX IX_ApprovalRequests_RequesterId     ON dbo.ApprovalRequests(RequesterId, Status);
CREATE NONCLUSTERED INDEX IX_ApprovalRequests_Category_Status ON dbo.ApprovalRequests(Category, Status);
CREATE NONCLUSTERED INDEX IX_ApprovalRequests_PaymentStatus   ON dbo.ApprovalRequests(PaymentStatus);
CREATE NONCLUSTERED INDEX IX_ApprovalSteps_ApproverId         ON dbo.ApprovalSteps(ApproverId, Status);

-- Payslips & PayrollPeriods indexes
CREATE NONCLUSTERED INDEX IX_PayrollPeriods_Status ON dbo.PayrollPeriods(Status);
CREATE NONCLUSTERED INDEX IX_Payslips_EmployeeId   ON dbo.Payslips(EmployeeId);
CREATE NONCLUSTERED INDEX IX_Payslips_Status       ON dbo.Payslips(Status);

-- Notifications & AuditLogs indexes
CREATE NONCLUSTERED INDEX IX_Notifications_UserId_IsRead ON dbo.Notifications(UserId, IsRead);
CREATE NONCLUSTERED INDEX IX_AuditLogs_Entity            ON dbo.AuditLogs(EntityName, EntityId);
GO

/* ============================================================================
 * 6. SEED DATA (VIETNAMESE SAMPLE DATA)
 * ============================================================================ */
DECLARE @Today       DATE = CAST(GETDATE() AS DATE);
DECLARE @CurrentYear INT  = YEAR(@Today);
DECLARE @CurrentMonth INT = MONTH(@Today);
-- BCrypt hash for 'Admin@123' (cost factor 11)
DECLARE @DefaultPasswordHash NVARCHAR(255) = N'$2a$11$2mQnLKCcBdVsJ7vy7se9deX4K6OmtQOC5jnHyJxiHMCQKdIVm23RK';

-- 6.1 Seed 9 Roles
SET IDENTITY_INSERT dbo.Roles ON;
INSERT INTO dbo.Roles (Id, RoleCode, RoleName, Description, DataScope)
VALUES
    (1, N'SuperAdmin', N'Quản trị viên cao nhất',       N'Toàn quyền cấu hình hệ thống và phân quyền', N'All'),
    (2, N'HR',         N'Nhân sự',                      N'Quản lý hồ sơ nhân sự, hợp đồng, tuyển dụng, nghỉ phép', N'All'),
    (3, N'CB',         N'Lương & Phúc lợi',             N'Quản lý chấm công, bảng lương, BHXH và thuế TNCN', N'All'),
    (4, N'Manager',    N'Quản lý trực tiếp',            N'Phê duyệt đơn từ và quản lý nhân sự thuộc bộ phận', N'DepartmentSubtree'),
    (5, N'Employee',   N'Nhân viên',                    N'Xem thông tin cá nhân, chấm công, gửi đơn từ, xem phiếu lương', N'Self'),
    (6, N'Director',   N'Giám đốc',                     N'Phê duyệt đơn từ, xem phân tích và phê duyệt bảng lương', N'All'),
    (7, N'Accountant', N'Kế toán trưởng',               N'Quản lý và phê duyệt bảng lương, chấm công, xác nhận chi tiền', N'All'),
    (8, N'Leader',     N'Trưởng nhóm',                  N'Duyệt đơn từ, quản lý công việc nhóm', N'DepartmentSubtree'),
    (9, N'ITAdmin',    N'IT / Quản trị hệ thống',       N'Cấu hình hệ thống, phân quyền và nhật ký', N'All');
SET IDENTITY_INSERT dbo.Roles OFF;

-- 6.2 Seed 3-Level Department Tree (Org Chart)
-- Level 1: Ban Giám đốc
-- Level 2: Khối Công nghệ, Khối Vận hành
-- Level 3: Nhóm Backend, Nhóm Frontend, Nhóm Nhân sự
SET IDENTITY_INSERT dbo.Departments ON;
INSERT INTO dbo.Departments (Id, DepartmentCode, DepartmentName, ParentId, Level, SortOrder)
VALUES
    (1, N'BOD',  N'Ban Giám đốc',   NULL, 1, 1),
    (2, N'TECH', N'Khối Công nghệ', 1,    2, 1),
    (3, N'OPS',  N'Khối Vận hành',  1,    2, 2),
    (4, N'BE',   N'Nhóm Backend',   2,    3, 1),
    (5, N'FE',   N'Nhóm Frontend',  2,    3, 2),
    (6, N'HR',   N'Nhóm Nhân sự',   3,    3, 1);
SET IDENTITY_INSERT dbo.Departments OFF;

-- 6.3 Seed Positions
SET IDENTITY_INSERT dbo.Positions ON;
INSERT INTO dbo.Positions (Id, PositionCode, PositionName, DepartmentId, JobLevel)
VALUES
    (1, N'CEO',       N'Tổng Giám đốc',               1, 10),
    (2, N'CTO',       N'Giám đốc Công nghệ',          2, 9),
    (3, N'COO',       N'Giám đốc Vận hành',           3, 9),
    (4, N'HR_MGR',    N'Trưởng phòng Nhân sự',        6, 7),
    (5, N'CB_SPEC',   N'Chuyên viên Lương & Phúc lợi', 6, 5),
    (6, N'TECH_LEAD', N'Trưởng nhóm Backend',         4, 7),
    (7, N'SR_BE',     N'Lập trình viên Backend Senior', 4, 6),
    (8, N'JR_BE',     N'Lập trình viên Backend Junior', 4, 3),
    (9, N'SR_FE',     N'Lập trình viên Frontend Senior',5, 6),
    (10,N'FR_FE',     N'Lập trình viên Frontend Fresher',5, 2);
SET IDENTITY_INSERT dbo.Positions OFF;

-- 6.4 Seed 2 WorkShifts
SET IDENTITY_INSERT dbo.WorkShifts ON;
INSERT INTO dbo.WorkShifts (Id, ShiftCode, ShiftName, StartTime, EndTime, BreakStartTime, BreakEndTime, WorkingHours, GraceMinutes, IsFlexible)
VALUES
    (1, N'HC_0830', N'Ca Hành chính (08:30 - 17:30)', '08:30:00', '17:30:00', '12:00:00', '13:00:00', 8.00, 15, 0),
    (2, N'FLEX_09', N'Ca Linh hoạt (09:00 - 18:00)',  '09:00:00', '18:00:00', '12:00:00', '13:00:00', 8.00, 30, 1);
SET IDENTITY_INSERT dbo.WorkShifts OFF;

-- 6.5 Seed 10 Vietnamese Employees (Official + Probation, proper ManagerId Org Chart)
SET IDENTITY_INSERT dbo.Employees ON;
INSERT INTO dbo.Employees (
    Id, EmployeeCode, FullName, Email, PhoneNumber, DateOfBirth, Gender,
    IdentityCardNumber, TaxCode, SocialInsuranceNo, DependentCount, Address,
    DepartmentId, PositionId, ManagerId, DefaultShiftId,
    HireDate, OfficialDate, Status, BaseSalary, BankAccountNo, BankName
)
VALUES
    (1,  N'NV001', N'Nguyễn Minh Tuấn',   N'tuan.nguyen@larkhrm.vn',  N'0901000001', '1985-04-12', N'Nam', N'001085000001', N'8012345001', N'0123456001', 2, N'Quận 1, TP. Hồ Chí Minh',
         1, 1, NULL, 1, DATEADD(YEAR, -5, @Today), DATEADD(MONTH, -58, @Today), N'Official', 85000000.00, N'19030000001', N'Techcombank'),
    (2,  N'NV002', N'Trần Quốc Bảo',      N'bao.tran@larkhrm.vn',     N'0901000002', '1988-09-20', N'Nam', N'001088000002', N'8012345002', N'0123456002', 1, N'Quận 3, TP. Hồ Chí Minh',
         2, 2, 1,    2, DATEADD(YEAR, -4, @Today), DATEADD(MONTH, -46, @Today), N'Official', 65000000.00, N'19030000002', N'Techcombank'),
    (3,  N'NV003', N'Lê Thị Thu Hà',      N'ha.le@larkhrm.vn',        N'0901000003', '1989-11-05', N'Nữ',  N'001089000003', N'8012345003', N'0123456003', 1, N'Quận Phú Nhuận, TP. Hồ Chí Minh',
         3, 3, 1,    1, DATEADD(YEAR, -4, @Today), DATEADD(MONTH, -46, @Today), N'Official', 60000000.00, N'19030000003', N'Vietcombank'),
    (4,  N'NV004', N'Phạm Ngọc Lan',      N'lan.pham@larkhrm.vn',     N'0901000004', '1992-02-14', N'Nữ',  N'001092000004', N'8012345004', N'0123456004', 0, N'Quận Bình Thạnh, TP. Hồ Chí Minh',
         6, 4, 3,    1, DATEADD(YEAR, -3, @Today), DATEADD(MONTH, -34, @Today), N'Official', 35000000.00, N'19030000004', N'Vietcombank'),
    (5,  N'NV005', N'Hoàng Thùy Linh',    N'linh.hoang@larkhrm.vn',   N'0901000005', '1995-07-19', N'Nữ',  N'001095000005', N'8012345005', N'0123456005', 0, N'Quận Tân Bình, TP. Hồ Chí Minh',
         6, 5, 4,    1, DATEADD(YEAR, -2, @Today), DATEADD(MONTH, -22, @Today), N'Official', 22000000.00, N'19030000005', N'ACB'),
    (6,  N'NV006', N'Vũ Đức Anh',         N'anh.vu@larkhrm.vn',       N'0901000006', '1991-06-30', N'Nam', N'001091000006', N'8012345006', N'0123456006', 1, N'TP. Thủ Đức, TP. Hồ Chí Minh',
         4, 6, 2,    2, DATEADD(YEAR, -3, @Today), DATEADD(MONTH, -34, @Today), N'Official', 45000000.00, N'19030000006', N'TPBank'),
    (7,  N'NV007', N'Đặng Hoàng Nam',     N'nam.dang@larkhrm.vn',     N'0901000007', '1994-12-01', N'Nam', N'001094000007', N'8012345007', N'0123456007', 0, N'Quận 7, TP. Hồ Chí Minh',
         4, 7, 6,    2, DATEADD(YEAR, -1, @Today), DATEADD(MONTH, -10, @Today), N'Official', 32000000.00, N'19030000007', N'Techcombank'),
    (8,  N'NV008', N'Bùi Quang Huy',      N'huy.bui@larkhrm.vn',      N'0901000008', '1999-03-22', N'Nam', N'001099000008', N'8012345008', NULL,          0, N'Quận Gò Vấp, TP. Hồ Chí Minh',
         4, 8, 6,    2, DATEADD(DAY, -48, @Today), NULL,                       N'Probation', 16000000.00, N'19030000008', N'MBBank'),
    (9,  N'NV009', N'Ngô Thanh Thảo',     N'thao.ngo@larkhrm.vn',     N'0901000009', '1993-08-15', N'Nữ',  N'001093000009', N'8012345009', N'0123456009', 0, N'Quận 10, TP. Hồ Chí Minh',
         5, 9, 2,    2, DATEADD(MONTH, -14, @Today), DATEADD(MONTH, -12, @Today), N'Official', 30000000.00, N'19030000009', N'Vietcombank'),
    (10, N'NV010', N'Đỗ Khánh Vy',        N'vy.do@larkhrm.vn',        N'0901000010', '2002-01-10', N'Nữ',  N'001102000010', N'8012345010', NULL,          0, N'Quận 5, TP. Hồ Chí Minh',
         5, 10, 9,   2, DATEADD(DAY, -55, @Today), NULL,                       N'Probation', 12000000.00, N'19030000010', N'MBBank');
SET IDENTITY_INSERT dbo.Employees OFF;

-- Update Department Managers
UPDATE dbo.Departments SET ManagerId = 1 WHERE Id = 1; -- BOD -> Nguyễn Minh Tuấn
UPDATE dbo.Departments SET ManagerId = 2 WHERE Id = 2; -- TECH -> Trần Quốc Bảo
UPDATE dbo.Departments SET ManagerId = 3 WHERE Id = 3; -- OPS -> Lê Thị Thu Hà
UPDATE dbo.Departments SET ManagerId = 6 WHERE Id = 4; -- BE -> Vũ Đức Anh
UPDATE dbo.Departments SET ManagerId = 9 WHERE Id = 5; -- FE -> Ngô Thanh Thảo
UPDATE dbo.Departments SET ManagerId = 4 WHERE Id = 6; -- HR -> Phạm Ngọc Lan

-- 6.6 Seed 10 User Accounts (Password: Admin@123 hashed with BCrypt)
SET IDENTITY_INSERT dbo.Users ON;
INSERT INTO dbo.Users (Id, EmployeeId, RoleId, Email, PasswordHash, IsActive)
VALUES
    (1,  1,  1, N'tuan.nguyen@larkhrm.vn', @DefaultPasswordHash, 1), -- SuperAdmin
    (2,  2,  4, N'bao.tran@larkhrm.vn',    @DefaultPasswordHash, 1), -- Manager
    (3,  3,  4, N'ha.le@larkhrm.vn',       @DefaultPasswordHash, 1), -- Manager
    (4,  4,  2, N'lan.pham@larkhrm.vn',    @DefaultPasswordHash, 1), -- HR
    (5,  5,  3, N'linh.hoang@larkhrm.vn',  @DefaultPasswordHash, 1), -- CB
    (6,  6,  4, N'anh.vu@larkhrm.vn',      @DefaultPasswordHash, 1), -- Manager
    (7,  7,  5, N'nam.dang@larkhrm.vn',    @DefaultPasswordHash, 1), -- Employee
    (8,  8,  5, N'huy.bui@larkhrm.vn',     @DefaultPasswordHash, 1), -- Employee
    (9,  9,  4, N'thao.ngo@larkhrm.vn',    @DefaultPasswordHash, 1), -- Manager
    (10, 10, 5, N'vy.do@larkhrm.vn',       @DefaultPasswordHash, 1); -- Employee
SET IDENTITY_INSERT dbo.Users OFF;

-- 6.7 Seed Contracts (Includes 2 contracts expiring within 15 days for alert testing)
SET IDENTITY_INSERT dbo.Contracts ON;
INSERT INTO dbo.Contracts (Id, ContractNumber, EmployeeId, ContractType, StartDate, EndDate, BaseSalary, AllowanceAmount, SignedDate, Status, Notes)
VALUES
    (1,  N'HDLD-2021-001', 1,  N'Indefinite', DATEADD(YEAR, -5, @Today),    NULL,                         85000000.00, 5000000.00, DATEADD(YEAR, -5, @Today),    N'Active', N'Hợp đồng không xác định thời hạn'),
    (2,  N'HDLD-2022-002', 2,  N'Indefinite', DATEADD(YEAR, -4, @Today),    NULL,                         65000000.00, 3000000.00, DATEADD(YEAR, -4, @Today),    N'Active', N'Hợp đồng không xác định thời hạn'),
    (3,  N'HDLD-2022-003', 3,  N'Indefinite', DATEADD(YEAR, -4, @Today),    NULL,                         60000000.00, 3000000.00, DATEADD(YEAR, -4, @Today),    N'Active', N'Hợp đồng không xác định thời hạn'),
    (4,  N'HDLD-2023-004', 4,  N'Indefinite', DATEADD(YEAR, -3, @Today),    NULL,                         35000000.00, 2000000.00, DATEADD(YEAR, -3, @Today),    N'Active', N'Hợp đồng không xác định thời hạn'),
    (5,  N'HDLD-2024-005', 5,  N'FixedTerm',  DATEADD(YEAR, -2, @Today),    DATEADD(MONTH, 6, @Today),    22000000.00, 1500000.00, DATEADD(YEAR, -2, @Today),    N'Active', N'Hợp đồng xác định thời hạn 30 tháng'),
    (6,  N'HDLD-2023-006', 6,  N'Indefinite', DATEADD(YEAR, -3, @Today),    NULL,                         45000000.00, 2000000.00, DATEADD(YEAR, -3, @Today),    N'Active', N'Hợp đồng không xác định thời hạn'),
    -- Expiring in 12 days (Test Alert #1: Fixed-term contract renewal)
    (7,  N'HDLD-2025-007', 7,  N'FixedTerm',  DATEADD(DAY, -353, @Today),   DATEADD(DAY, 12, @Today),     32000000.00, 1500000.00, DATEADD(DAY, -353, @Today),   N'Active', N'Hợp đồng 1 năm - Sắp hết hạn trong 12 ngày'),
    -- Probation contract ending in 25 days (outside 15-day window)
    (8,  N'HDTV-2026-008', 8,  N'Probation',  DATEADD(DAY, -35, @Today),    DATEADD(DAY, 25, @Today),     16000000.00, 500000.00,  DATEADD(DAY, -35, @Today),    N'Active', N'Hợp đồng thử việc 60 ngày'),
    (9,  N'HDLD-2025-009', 9,  N'FixedTerm',  DATEADD(MONTH, -12, @Today),  DATEADD(MONTH, 12, @Today),   30000000.00, 1500000.00, DATEADD(MONTH, -12, @Today),  N'Active', N'Hợp đồng 2 năm'),
    -- Expiring in 5 days (Test Alert #3: Probation contract ending)
    (10, N'HDTV-2026-010', 10, N'Probation',  DATEADD(DAY, -55, @Today),    DATEADD(DAY, 5, @Today),      12000000.00, 500000.00,  DATEADD(DAY, -55, @Today),    N'Active', N'Hợp đồng thử việc 60 ngày - Sắp hết hạn trong 5 ngày');
SET IDENTITY_INSERT dbo.Contracts OFF;

-- 6.8 Seed 3 LeaveTypes + Initialize LeaveBalances for all 10 Employees
SET IDENTITY_INSERT dbo.LeaveTypes ON;
INSERT INTO dbo.LeaveTypes (Id, LeaveTypeCode, LeaveTypeName, DefaultDaysPerYear, IsPaid, RequiresAttachment, Description)
VALUES
    (1, N'ANNUAL',        N'Phép năm',                   12.00, 1, 0, N'Nghỉ phép năm hưởng nguyên lương theo Điều 113 BLLĐ 2019 (12 ngày/năm, tính theo từng tháng 1 ngày/tháng không cộng dồn)'),
    (2, N'SICK',          N'Nghỉ ốm (BHXH)',             30.00, 0, 1, N'Nghỉ ốm hưởng chế độ BHXH 75% (doanh nghiệp không trả lương; tối đa 30 ngày/năm khi đóng BHXH < 15 năm, 40 ngày nếu 15-<30 năm, 60 ngày nếu >=30 năm), bắt buộc giấy chứng nhận nghỉ việc hưởng BHXH'),
    (3, N'UNPAID',        N'Nghỉ không lương',            0.00, 0, 0, N'Nghỉ việc riêng không hưởng lương (Điều 115 khoản 3 BLLĐ 2019)'),
    (4, N'COMP_OFF',      N'Nghỉ bù',                     0.00, 1, 0, N'Nghỉ bù quy đổi từ giờ làm thêm (OT)'),
    (5, N'PERSONAL_PAID', N'Nghỉ việc riêng (có lương)',  3.00, 1, 1, N'Theo Điều 115 BLLĐ 2019: Kết hôn (3 ngày), con đẻ/nuôi kết hôn (1 ngày), cha/mẹ/vợ/chồng/con mất (3 ngày)');
SET IDENTITY_INSERT dbo.LeaveTypes OFF;

INSERT INTO dbo.LeaveBalances (EmployeeId, LeaveTypeId, [Year], TotalDays, UsedDays, PendingDays)
SELECT
    e.Id,
    lt.Id,
    @CurrentYear,
    CASE WHEN lt.LeaveTypeCode = N'ANNUAL' AND e.Status = N'Probation' THEN 0.00 ELSE lt.DefaultDaysPerYear END,
    CASE WHEN lt.LeaveTypeCode = N'ANNUAL' AND e.Id = 7 THEN 2.00 ELSE 0.00 END,
    CASE WHEN lt.LeaveTypeCode = N'ANNUAL' AND e.Id = 7 THEN 1.00 ELSE 0.00 END
FROM dbo.Employees e
CROSS JOIN dbo.LeaveTypes lt;

-- 6.9 Seed 5 Days of AttendanceLogs (for sample employees across 5 recent days)
DECLARE @DayOffset INT = 4;
WHILE @DayOffset >= 0
BEGIN
    DECLARE @WorkDt DATE = DATEADD(DAY, -@DayOffset, @Today);

    INSERT INTO dbo.AttendanceLogs (EmployeeId, WorkShiftId, WorkDate, CheckInTime, CheckOutTime, CheckInSource, CheckOutSource, LateMinutes, EarlyLeaveMins, WorkHours, OvertimeHours, Status)
    SELECT
        e.Id,
        e.DefaultShiftId,
        @WorkDt,
        DATEADD(MINUTE, CASE WHEN e.Id = 8 AND @DayOffset = 1 THEN 25 ELSE 0 END, DATEADD(HOUR, CASE WHEN e.DefaultShiftId = 1 THEN 8 ELSE 9 END, DATEADD(MINUTE, CASE WHEN e.DefaultShiftId = 1 THEN 30 ELSE 0 END, CAST(@WorkDt AS DATETIME2)))),
        DATEADD(HOUR, CASE WHEN e.DefaultShiftId = 1 THEN 17 ELSE 18 END, DATEADD(MINUTE, CASE WHEN e.DefaultShiftId = 1 THEN 30 ELSE 0 END, CAST(@WorkDt AS DATETIME2))),
        N'MobileGPS',
        N'MobileGPS',
        CASE WHEN e.Id = 8 AND @DayOffset = 1 THEN 25 ELSE 0 END,
        0,
        CASE WHEN e.Id = 8 AND @DayOffset = 1 THEN 7.58 ELSE 8.00 END,
        CASE WHEN e.Id = 7 AND @DayOffset = 2 THEN 2.00 ELSE 0.00 END,
        CASE WHEN e.Id = 8 AND @DayOffset = 1 THEN N'Late' ELSE N'Present' END
    FROM dbo.Employees e
    WHERE e.Id IN (4, 5, 6, 7, 8, 9, 10);

    SET @DayOffset = @DayOffset - 1;
END

-- 6.10 Seed 6 ApprovalRequests (Attendance + Finance + Admin) + ApprovalSteps
SET IDENTITY_INSERT dbo.ApprovalRequests ON;
INSERT INTO dbo.ApprovalRequests (Id, RequestCode, RequesterId, RequestType, Category, Title, Reason, PayloadJson, TotalAmount, CurrentStep, Status, PaymentStatus)
VALUES
    (1, N'REQ-LEAVE-2026-001', 7, N'LEAVE', N'Attendance',
        N'Đơn xin nghỉ phép năm - Đặng Hoàng Nam',
        N'Giải quyết việc gia đình',
        N'{"leaveTypeId":1,"leaveTypeCode":"ANNUAL","startDate":"2026-12-21","endDate":"2026-12-21","totalDays":1,"isHalfDay":false}',
        NULL, 1, N'Pending', N'None'),
    (2, N'REQ-OT-2026-002', 7, N'OVERTIME', N'Attendance',
        N'Đơn đăng ký làm thêm giờ (OT) - Đặng Hoàng Nam',
        N'Triển khai release hệ thống HRM sprint cuối',
        N'{"workDate":"2026-12-13","startTime":"18:30","endTime":"20:30","otHours":2.0,"otMultiplier":1.5}',
        NULL, 2, N'Approved', N'None'),
    (3, N'REQ-EXP-2026-003', 8, N'ATTENDANCE_EXPLANATION', N'Attendance',
        N'Đơn giải trình chấm công đi muộn - Bùi Quang Huy',
        N'Kẹt xe do mưa lớn tại ngã tư Hàng Xanh',
        N'{"workDate":"2026-12-14","recordedCheckIn":"09:25","expectedCheckIn":"09:00","checkInTime":"09:00","checkOutTime":"18:00","lateMinutes":25}',
        NULL, 1, N'Pending', N'None'),
    (4, N'REQ-REIMB-2026-004', 7, N'Reimbursement', N'Finance',
        N'Hoàn ứng chi phí công tác Hà Nội - Đặng Hoàng Nam',
        N'Công tác triển khai khách hàng tại Hà Nội 2 ngày',
        N'{"bankName":"Techcombank","bankAccountNo":"19036888999001","accountHolder":"DANG HOANG NAM","items":[{"description":"Vé máy bay khứ hồi SGN-HAN","quantity":1,"unitPrice":2450000,"amount":2450000},{"description":"Taxi & Di chuyển nội thành","quantity":4,"unitPrice":200000,"amount":800000}]}',
        3250000.00, 2, N'Approved', N'Unpaid'),
    (5, N'REQ-PAY-2026-005', 8, N'Payment', N'Finance',
        N'Đề nghị thanh toán gia hạn bản quyền Cloud Server Q4',
        N'Thanh toán hóa đơn AWS & Cloud hạ tầng quý IV/2026',
        N'{"vendorName":"Amazon Web Services","invoiceNumber":"INV-AWS-2026-12","bankName":"Vietcombank","bankAccountNo":"0071001234567","accountHolder":"CONG TY TNHH CLOUD VN","dueDate":"2026-12-25"}',
        25000000.00, 1, N'Pending', N'Unpaid'),
    (6, N'REQ-PUR-2026-006', 7, N'Purchase', N'Admin',
        N'Đề xuất mua màn hình Dell UltraSharp 27" cho team Dev',
        N'Bổ sung màn hình cho nhân sự mới team Backend',
        N'{"items":[{"description":"Màn hình Dell U2724D 27 inch","quantity":1,"unitPrice":12500000,"amount":12500000}],"expectedDate":"2026-12-28"}',
        12500000.00, 1, N'Pending', N'None');
SET IDENTITY_INSERT dbo.ApprovalRequests OFF;

SET IDENTITY_INSERT dbo.ApprovalSteps ON;
INSERT INTO dbo.ApprovalSteps (Id, ApprovalRequestId, StepOrder, ApproverId, StepRole, Status, Comment, ActionAt)
VALUES
    -- Request 1: Leave (Step 1: Direct Manager Vũ Đức Anh -> Pending, Step 2: HR Phạm Ngọc Lan -> Waiting)
    (1, 1, 1, 6, N'DirectManager', N'Pending',  NULL, NULL),
    (2, 1, 2, 4, N'HR',            N'Waiting',  NULL, NULL),
    -- Request 2: Overtime (Approved)
    (3, 2, 1, 6, N'DirectManager', N'Approved', N'Đồng ý OT để kịp tiến độ release', DATEADD(DAY, -1, SYSUTCDATETIME())),
    (4, 2, 2, 5, N'CB',            N'Approved', N'Đã ghi nhận 2h OT vào bảng công', DATEADD(HOUR, -12, SYSUTCDATETIME())),
    -- Request 3: Attendance Explanation (Pending Direct Manager)
    (5, 3, 1, 6, N'DirectManager', N'Pending',  NULL, NULL),
    -- Request 4: Reimbursement <= 5tr (Approved Manager -> Approved CB, waiting payment)
    (6, 4, 1, 6, N'DirectManager', N'Approved', N'Xác nhận chi phí công tác hợp lệ', DATEADD(DAY, -2, SYSUTCDATETIME())),
    (7, 4, 2, 5, N'CB',            N'Approved', N'Đã kiểm tra hóa đơn, chuyển chờ chi tiền', DATEADD(DAY, -1, SYSUTCDATETIME())),
    -- Request 5: Payment > 20tr (Step 1 Manager -> Step 2 CB -> Step 3 SuperAdmin)
    (8, 5, 1, 6, N'DirectManager', N'Pending',  NULL, NULL),
    (9, 5, 2, 5, N'CB',            N'Waiting',  NULL, NULL),
    (10, 5, 3, 1, N'SuperAdmin',   N'Waiting',  NULL, NULL),
    -- Request 6: Purchase 5-20tr (Step 1 Manager -> Step 2 CB -> Step 3 HR)
    (11, 6, 1, 6, N'DirectManager', N'Pending', NULL, NULL),
    (12, 6, 2, 5, N'CB',            N'Waiting', NULL, NULL),
    (13, 6, 3, 4, N'HR',            N'Waiting', NULL, NULL);
SET IDENTITY_INSERT dbo.ApprovalSteps OFF;

-- 6.11 Seed 1 PayrollPeriod & Sample Payslips (Demonstrates BHXH, BHYT, BHTN, PIT, NetSalary)
DECLARE @PeriodStart DATE = DATEFROMPARTS(@CurrentYear, @CurrentMonth, 1);
DECLARE @PeriodEnd   DATE = EOMONTH(@PeriodStart);

SET IDENTITY_INSERT dbo.PayrollPeriods ON;
INSERT INTO dbo.PayrollPeriods (Id, PeriodCode, [Year], [Month], StartDate, EndDate, StandardWorkDays, Status)
VALUES
    (1, CONCAT(N'PAY-', @CurrentYear, N'-', RIGHT(CONCAT(N'0', @CurrentMonth), 2)), @CurrentYear, @CurrentMonth, @PeriodStart, @PeriodEnd, 22.00, N'Draft');
SET IDENTITY_INSERT dbo.PayrollPeriods OFF;

INSERT INTO dbo.Payslips (
    PayrollPeriodId, EmployeeId, StandardWorkDays, ActualWorkDays, PaidLeaveDays, UnpaidLeaveDays, OvertimeHours,
    BaseSalary, Allowances, OvertimePay, Bonus, GrossSalary,
    BHXH_Employee, BHYT_Employee, BHTN_Employee,
    BHXH_Employer, BHYT_Employer, BHTN_Employer,
    TaxableIncome, PersonalDeduction, DependentDeduction, PIT_Tax, OtherDeductions, NetSalary, Status
)
VALUES
    -- NV007: Đặng Hoàng Nam (Base 32M, Allowance 1.5M, OT 2h)
    (1, 7, 22.00, 22.00, 0.00, 0.00, 2.00,
     32000000.00, 1500000.00, 545455.00, 0.00, 34045455.00,
     2560000.00, 480000.00, 320000.00,   -- 8%, 1.5%, 1% of 32M
     5600000.00, 960000.00, 320000.00,   -- 17.5%, 3%, 1% of 32M
     19685455.00, 11000000.00, 0.00, 2437091.00, 0.00, 28248364.00, N'Draft'),
    -- NV008: Bùi Quang Huy (Probation 16M, no compulsory insurance during probation)
    (1, 8, 22.00, 22.00, 0.00, 0.00, 0.00,
     16000000.00, 500000.00, 0.00, 0.00, 16500000.00,
     0.00, 0.00, 0.00,
     0.00, 0.00, 0.00,
     5500000.00, 11000000.00, 0.00, 0.00, 0.00, 16500000.00, N'Draft');

-- 6.12 Seed Sample Notifications & AuditLogs
INSERT INTO dbo.Notifications (UserId, Title, Message, Type, ReferenceId, ActionUrl, IsRead)
VALUES
    (6, N'Yêu cầu phê duyệt mới', N'Đặng Hoàng Nam đã gửi đơn xin nghỉ phép năm.', N'Approval', 1, N'/approvals/1', 0),
    (4, N'Cảnh báo hợp đồng sắp hết hạn', N'Có 2 hợp đồng sẽ hết hạn trong vòng 15 ngày tới.', N'ContractAlert', NULL, N'/contracts?expiringDays=15', 0);

INSERT INTO dbo.AuditLogs (UserId, Action, EntityName, EntityId, NewValues, IpAddress)
VALUES
    (1, N'SEED', N'Database', N'LarkHRM', N'{"message":"Initialized LarkHRM database with 16 tables and seed data"}', N'127.0.0.1');
GO

-- 6.13 Seed Default OfficeLocation
INSERT INTO dbo.OfficeLocations (Name, AllowedIpsJson, WifiLabel, RadiusMeters, RequireFaceMatch, FaceMatchThreshold, IsActive)
VALUES (N'Trụ sở chính - Văn phòng QTNSHRM', N'["127.0.0.1", "::1"]', N'QTNSHRM_Office_5G', 200, 1, 80.00, 1);
GO

-- 6.14 Seed 6 Dynamic SystemSettings Groups
INSERT INTO dbo.SystemSettings (SettingKey, Category, ValueJson, Description)
VALUES
    (N'Company.Profile', N'Company',
     N'{"companyName":"CÔNG TY CỔ PHẦN CÔNG NGHỆ QTNSHRM","taxCode":"0109998888","address":"Tầng 12, Tòa nhà TechHub, Cầu Giấy, Hà Nội","logoUrl":"","hotline":"1900 6868","defaultLanguage":"vi"}',
     N'Thông tin doanh nghiệp hiển thị trên phiếu lương và chứng từ PDF'),
    (N'Company.Smtp', N'Company',
     N'{"host":"smtp.gmail.com","port":587,"enableSsl":true,"username":"","password":"","fromEmail":"no-reply@qtnshrm.vn","fromName":"QTNSHRM Enterprise","enableEmail":false,"notifyOnPayslip":true,"notifyOnContractExpiry":true,"notifyOnApproval":true}',
     N'Cấu hình máy chủ SMTP gửi email tự động'),
    (N'Attendance.Rules', N'Attendance',
     N'{"requireFaceMatch":true,"requireLivenessCheck":true,"faceMatchThreshold":80,"requireOfficeWifi":true,"allowWfhBypassWifi":true,"standardHoursPerDay":8,"annualLeaveSeniorityYears":5,"maxLeaveCarryOverDays":5,"carryOverExpireMonthDay":"03-31","holidays":[{"date":"2026-01-01","name":"Tết Dương lịch"},{"date":"2026-04-30","name":"Ngày Giải phóng miền Nam"},{"date":"2026-05-01","name":"Ngày Quốc tế Lao động"},{"date":"2026-09-02","name":"Ngày Quốc khánh"}]}',
     N'Quy tắc chấm công, xác thực khuôn mặt, Wi-Fi và ngày lễ'),
    (N'Approval.WorkflowRules', N'Approval',
     N'{"templates":[{"requestType":"Leave","isEnabled":true},{"requestType":"OT","isEnabled":true},{"requestType":"LateEarly","isEnabled":true},{"requestType":"AttendanceFix","isEnabled":true},{"requestType":"WFH","isEnabled":true},{"requestType":"BusinessTrip","isEnabled":true},{"requestType":"Payment","isEnabled":true},{"requestType":"Reimbursement","isEnabled":true},{"requestType":"CashAdvance","isEnabled":true},{"requestType":"Recruitment","isEnabled":true},{"requestType":"Resignation","isEnabled":true},{"requestType":"Purchase","isEnabled":true},{"requestType":"General","isEnabled":true}],"leaveManagerMaxDays":2,"otManagerMaxHours":4,"businessTripAmountThreshold":5000000,"businessTripDaysThreshold":3,"financeTiers":[{"maxAmount":5000000,"roles":["DirectManager","CB"]},{"maxAmount":20000000,"roles":["DirectManager","CB","HR"]},{"maxAmount":null,"roles":["DirectManager","CB","SuperAdmin"]}],"allowDelegation":true,"autoMergeDuplicateApprover":true}',
     N'Cấu hình luồng duyệt động theo mẫu đơn và hạn mức tài chính'),
    (N'Payroll.Rules', N'Payroll',
     N'{"socialInsuranceRate":8,"healthInsuranceRate":1.5,"unemploymentInsuranceRate":1,"socialInsuranceEmployerRate":17.5,"healthInsuranceEmployerRate":3,"unemploymentInsuranceEmployerRate":1,"socialInsuranceCap":46800000,"unemploymentInsuranceCap":99200000,"personalDeduction":11000000,"dependentDeduction":4400000,"probationDefaultRate":85,"flatTaxThreshold":2000000,"flatTaxRate":10,"otWeekdayRate":150,"otWeekendRate":200,"otHolidayRate":300,"requireMultiLevelApproval":true,"taxBrackets":[{"from":0,"to":5000000,"rate":5},{"from":5000000,"to":10000000,"rate":10},{"from":10000000,"to":18000000,"rate":15},{"from":18000000,"to":32000000,"rate":20},{"from":32000000,"to":52000000,"rate":25},{"from":52000000,"to":80000000,"rate":30},{"from":80000000,"to":null,"rate":35}],"allowanceTemplates":[{"code":"LUNCH","name":"Phụ cấp ăn trưa","defaultAmount":730000,"isTaxExempt":true},{"code":"PHONE","name":"Phụ cấp điện thoại","defaultAmount":300000,"isTaxExempt":true},{"code":"TRANSPORT","name":"Phụ cấp xăng xe","defaultAmount":500000,"isTaxExempt":false}]}',
     N'Cấu hình tính lương, bảo hiểm, biểu thuế TNCN 7 bậc và phụ cấp mẫu'),
    (N'Automation.Rules', N'Automation',
     N'{"contractExpiryAlertDays":[30,15,7],"probationReviewAlertDaysBefore":7,"dailyJobHour":8,"autoDisableAccountOnResign":true,"forceChangePasswordFirstLogin":true}',
     N'Cấu hình job nhắc việc tự động và tự động hóa tài khoản'),
    (N'AI.Settings', N'AI',
     N'{"providers":[],"executionMode":"AskBeforeWrite","enableAutoFailover":true,"enabledSkills":["nghi-phep","hoan-ung","tra-luong","duyet-don","soat-luong","nhac-viec","hoi-quy-che"],"dailyLimitPerUser":50}',
     N'Cấu hình AI Agent, Pool API Key đa nhà cung cấp và chế độ thực thi');
GO

-- 6.15 Seed Sample EmployeeAssets & CompanyAnnouncements
DECLARE @SeedToday DATE = CAST(GETDATE() AS DATE);
INSERT INTO dbo.EmployeeAssets (EmployeeId, AssetCode, AssetName, Category, SerialNumber, AssignedDate, Status, Note)
VALUES
    (7, N'AST-LAP-007', N'MacBook Pro 14 M3', N'Laptop', N'C02ZN123456', DATEADD(MONTH, -6, @SeedToday), N'Assigned', N'Cấp phát khi nhận việc'),
    (7, N'AST-MON-007', N'Dell UltraSharp U2723QE', N'Monitor', N'DL27-99881', DATEADD(MONTH, -5, @SeedToday), N'Assigned', N'Màn hình làm việc tại VP'),
    (8, N'AST-LAP-008', N'ThinkPad X1 Carbon Gen 11', N'Laptop', N'PF445566', DATEADD(DAY, -25, @SeedToday), N'Assigned', N'Máy thử việc');

INSERT INTO dbo.CompanyAnnouncements (Title, Content, IsPinned, TargetDepartmentId, CreatedBy)
VALUES
    (N'Quy chế làm việc & Chấm công năm 2026', N'Toàn thể CBNV vui lòng thực hiện chấm công bằng khuôn mặt kết nối Wi-Fi văn phòng trước 08:30 hàng ngày. Trường hợp đi công tác hoặc làm việc tại nhà (WFH), vui lòng tạo đơn trên Trung tâm Phê duyệt trước giờ làm việc.', 1, NULL, 1),
    (N'Thông báo lịch nghỉ lễ & Chuyển phép tồn cuối năm', N'Phép năm còn dư sẽ được chuyển tối đa 05 ngày sang năm mới và sử dụng hết trước ngày 31/03. CBNV có thể theo dõi số phép chuyển trong mục Quỹ phép.', 1, NULL, 4);
GO

/* ============================================================================
 * 7. INTERNAL REALTIME CHAT (Lark Messenger)
 * ============================================================================ */
CREATE TABLE dbo.ChatRooms (
    Id                 INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    RoomType           NVARCHAR(20)      NOT NULL DEFAULT N'Direct', -- Direct, Department, Group
    Name               NVARCHAR(255)     NULL,
    Description        NVARCHAR(500)     NULL,
    DepartmentId       INT               NULL REFERENCES dbo.Departments(Id),
    AvatarUrl          NVARCHAR(500)     NULL,
    OnlyAdminCanSend   BIT               NOT NULL DEFAULT 0,
    AllowMemberInvite  BIT               NOT NULL DEFAULT 1,
    PinnedMessageId    INT               NULL,
    IsDissolved        BIT               NOT NULL DEFAULT 0,
    LastMessagePreview NVARCHAR(500)     NULL,
    LastMessageAt      DATETIME2         NULL,
    CreatedBy          INT               NULL REFERENCES dbo.Users(Id),
    CreatedAt          DATETIME2         NOT NULL DEFAULT GETUTCDATE()
);
CREATE UNIQUE NONCLUSTERED INDEX UX_ChatRooms_DepartmentId
    ON dbo.ChatRooms(DepartmentId)
    WHERE DepartmentId IS NOT NULL;

CREATE TABLE dbo.ChatRoomMembers (
    Id                INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    RoomId            INT               NOT NULL REFERENCES dbo.ChatRooms(Id) ON DELETE CASCADE,
    UserId            INT               NOT NULL REFERENCES dbo.Users(Id),
    MemberRole        NVARCHAR(20)      NOT NULL DEFAULT N'Member', -- Owner, Admin, Member
    LastReadMessageId INT               NULL,
    IsMuted           BIT               NOT NULL DEFAULT 0,
    JoinedAt          DATETIME2         NOT NULL DEFAULT GETUTCDATE(),
    CONSTRAINT UQ_ChatRoomMembers_Room_User UNIQUE (RoomId, UserId)
);
CREATE NONCLUSTERED INDEX IX_ChatRoomMembers_UserId ON dbo.ChatRoomMembers(UserId);

CREATE TABLE dbo.ChatMessages (
    Id                      INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    RoomId                  INT               NOT NULL REFERENCES dbo.ChatRooms(Id) ON DELETE CASCADE,
    SenderUserId            INT               NULL REFERENCES dbo.Users(Id),
    IsBotMessage            BIT               NOT NULL DEFAULT 0,
    MessageType             NVARCHAR(20)      NOT NULL DEFAULT N'Text', -- Text, Image, File, System, AiActionCard, TaskCard
    Content                 NVARCHAR(MAX)     NOT NULL,
    AttachmentsJson         NVARCHAR(MAX)     NULL,
    MentionedUserIdsJson    NVARCHAR(MAX)     NULL,
    ReplyToMessageId        INT               NULL REFERENCES dbo.ChatMessages(Id),
    ActionCardJson          NVARCHAR(MAX)     NULL,
    ActionRequestedByUserId INT               NULL REFERENCES dbo.Users(Id),
    ActionStatus            NVARCHAR(20)      NULL, -- Pending, Confirmed, Cancelled
    IsRecalled              BIT               NOT NULL DEFAULT 0,
    CreatedAt               DATETIME2         NOT NULL DEFAULT GETUTCDATE()
);
CREATE NONCLUSTERED INDEX IX_ChatMessages_RoomId_CreatedAt ON dbo.ChatMessages(RoomId, CreatedAt DESC);
GO

-- 7.1 Seed Department ChatRooms & Members for all existing Departments
INSERT INTO dbo.ChatRooms (RoomType, Name, DepartmentId, LastMessagePreview, LastMessageAt, CreatedBy)
SELECT N'Department', d.DepartmentName, d.Id, N'Nhóm phòng ban đã được khởi tạo', GETUTCDATE(), 1
FROM dbo.Departments d
WHERE d.IsActive = 1;

INSERT INTO dbo.ChatRoomMembers (RoomId, UserId, MemberRole)
SELECT cr.Id, u.Id,
    CASE WHEN d.ManagerId = e.Id THEN N'Owner' ELSE N'Member' END
FROM dbo.ChatRooms cr
JOIN dbo.Departments d ON cr.DepartmentId = d.Id
JOIN dbo.Employees e ON e.DepartmentId = d.Id AND e.Status <> N'Resigned'
JOIN dbo.Users u ON u.EmployeeId = e.Id AND u.IsActive = 1
WHERE cr.RoomType = N'Department';
GO

/* ============================================================================
 * 8. CHAT-TO-TASK (Lark Tasks)
 * ============================================================================ */
CREATE TABLE dbo.WorkTasks (
    Id                  INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    Title               NVARCHAR(300)     NOT NULL,
    Description         NVARCHAR(MAX)     NULL,
    CreatedBy           INT               NOT NULL REFERENCES dbo.Users(Id),
    AssigneeId          INT               NULL REFERENCES dbo.Users(Id),
    FollowerUserIdsJson NVARCHAR(MAX)     NULL,
    SourceRoomId        INT               NULL REFERENCES dbo.ChatRooms(Id),
    SourceMessageId     INT               NULL REFERENCES dbo.ChatMessages(Id),
    Priority            NVARCHAR(20)      NOT NULL DEFAULT N'Medium', -- Low, Medium, High, Urgent
    Status              NVARCHAR(30)      NOT NULL DEFAULT N'Todo',   -- Todo, InProgress, Done, Cancelled
    TaskType            NVARCHAR(30)      NOT NULL DEFAULT N'Task',
    DueDate             DATETIME2         NULL,
    Deadline            DATE              NULL,
    CompletedAt         DATETIME2         NULL,
    ReminderSentAt      DATETIME2         NULL,
    Source              NVARCHAR(50)      NOT NULL DEFAULT N'Internal',
    CreatedAt           DATETIME2         NOT NULL DEFAULT GETUTCDATE(),
    UpdatedAt           DATETIME2         NOT NULL DEFAULT GETUTCDATE()
);
CREATE NONCLUSTERED INDEX IX_WorkTasks_Assignee_Status_DueDate ON dbo.WorkTasks(AssigneeId, Status, DueDate);
CREATE NONCLUSTERED INDEX IX_WorkTasks_SourceMessageId ON dbo.WorkTasks(SourceMessageId) WHERE SourceMessageId IS NOT NULL;
GO

-- 8.1 Seed 3 WorkTasks mẫu (1 Todo sắp đến hạn, 1 InProgress, 1 Done)
INSERT INTO dbo.WorkTasks (Title, Description, CreatedBy, AssigneeId, Priority, Status, DueDate, Deadline, Source)
VALUES
(N'Hoàn thiện báo cáo nhân sự tuần', N'Tổng hợp số liệu biến động nhân sự và chuyên cần tuần này', 1, COALESCE((SELECT TOP 1 Id FROM dbo.Users WHERE Id > 1 AND IsActive = 1 ORDER BY Id), 1), N'High', N'Todo', DATEADD(MINUTE, 90, GETUTCDATE()), CAST(GETUTCDATE() AS DATE), N'Chat'),
(N'Rà soát hồ sơ thử việc tháng 12', N'Kiểm tra đánh giá thử việc cho nhân viên mới', 1, COALESCE((SELECT TOP 1 Id FROM dbo.Users WHERE Id > 1 AND IsActive = 1 ORDER BY Id), 1), N'Medium', N'InProgress', DATEADD(DAY, 2, GETUTCDATE()), DATEADD(DAY, 2, CAST(GETUTCDATE() AS DATE)), N'Internal'),
(N'Cập nhật nội quy làm việc từ xa', N'Ban hành quy chế WFH mới trên cổng nội bộ', 1, 1, N'Low', N'Done', DATEADD(DAY, -1, GETUTCDATE()), DATEADD(DAY, -1, CAST(GETUTCDATE() AS DATE)), N'Internal');
GO

/* ============================================================================
 * 9. PROBATION REVIEWS (Đánh giá thử việc -> Chuyển chính thức)
 * ============================================================================ */
CREATE TABLE dbo.ProbationReviews (
    Id                      INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    EmployeeId              INT               NOT NULL REFERENCES dbo.Employees(Id),
    ReviewerUserId          INT               NOT NULL REFERENCES dbo.Users(Id),
    ProbationStartDate      DATE              NOT NULL,
    ProbationEndDate        DATE              NOT NULL,
    SelfReviewJson          NVARCHAR(MAX)     NULL,
    ManagerEvaluationJson   NVARCHAR(MAX)     NULL,
    OverallScore            DECIMAL(4,2)      NULL,
    Result                  NVARCHAR(30)      NULL, -- Pass, Extend, Fail
    ProposedBaseSalary      DECIMAL(18,2)     NULL,
    ProposedInsuranceSalary DECIMAL(18,2)     NULL,
    ExtendDays              INT               NULL,
    Status                  NVARCHAR(30)      NOT NULL DEFAULT N'PendingSelfReview', -- PendingSelfReview, PendingManager, PendingHRApproval, Approved, Rejected
    ApprovedByUserId        INT               NULL REFERENCES dbo.Users(Id),
    ApprovedAt              DATETIME2         NULL,
    HrNote                  NVARCHAR(1000)    NULL,
    CreatedAt               DATETIME2         NOT NULL DEFAULT GETUTCDATE(),
    UpdatedAt               DATETIME2         NOT NULL DEFAULT GETUTCDATE()
);
CREATE NONCLUSTERED INDEX IX_ProbationReviews_Employee_Status ON dbo.ProbationReviews(EmployeeId, Status);
CREATE NONCLUSTERED INDEX IX_ProbationReviews_ReviewerUserId ON dbo.ProbationReviews(ReviewerUserId);
GO

-- 9.1 Seed 1 ProbationReview mẫu ở trạng thái PendingSelfReview cho nhân viên thử việc
INSERT INTO dbo.ProbationReviews (EmployeeId, ReviewerUserId, ProbationStartDate, ProbationEndDate, Status)
SELECT TOP 1
    e.Id,
    COALESCE(
        (SELECT TOP 1 uMgr.Id FROM dbo.Users uMgr WHERE uMgr.EmployeeId = COALESCE(e.ManagerId, d.ManagerId) AND uMgr.IsActive = 1),
        1
    ),
    e.HireDate,
    DATEADD(DAY, 60, e.HireDate),
    N'PendingSelfReview'
FROM dbo.Employees e
JOIN dbo.Departments d ON e.DepartmentId = d.Id
WHERE e.Status = N'Probation';
GO

/* ============================================================================
 * 10. ATTENDANCE PERIOD LOCK, SALARY HISTORIES & APPROVAL REVOKE
 * ============================================================================ */
CREATE TABLE dbo.AttendancePeriods (
    Id              INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    [Month]         INT               NOT NULL,
    [Year]          INT               NOT NULL,
    Status          NVARCHAR(20)      NOT NULL DEFAULT N'Open', -- Open, Confirming, Locked
    ConfirmDeadline DATETIME2         NULL,
    LockedAt        DATETIME2         NULL,
    LockedByUserId  INT               NULL REFERENCES dbo.Users(Id),
    CreatedAt       DATETIME2         NOT NULL DEFAULT GETUTCDATE(),
    CONSTRAINT UQ_AttendancePeriods_Month_Year UNIQUE ([Month], [Year])
);

CREATE TABLE dbo.EmployeeAttendanceConfirmations (
    Id                 INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    AttendancePeriodId INT               NOT NULL REFERENCES dbo.AttendancePeriods(Id) ON DELETE CASCADE,
    EmployeeId         INT               NOT NULL REFERENCES dbo.Employees(Id),
    Status             NVARCHAR(20)      NOT NULL DEFAULT N'Pending', -- Pending, Confirmed, Disputed
    DisputeNote        NVARCHAR(1000)    NULL,
    ConfirmedAt        DATETIME2         NULL,
    CONSTRAINT UQ_EmpAttendanceConfirm_Period_Emp UNIQUE (AttendancePeriodId, EmployeeId)
);

CREATE TABLE dbo.EmployeeSalaryHistories (
    Id                      INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    EmployeeId              INT               NOT NULL REFERENCES dbo.Employees(Id) ON DELETE CASCADE,
    EffectiveDate           DATE              NOT NULL,
    EmploymentStatus        NVARCHAR(30)      NOT NULL, -- Probation, Official, PartTime
    BaseSalary              DECIMAL(18,2)     NOT NULL,
    InsuranceSalary         DECIMAL(18,2)     NOT NULL,
    Reason                  NVARCHAR(255)     NULL,
    SourceProbationReviewId INT               NULL,
    CreatedAt               DATETIME2         NOT NULL DEFAULT GETUTCDATE()
);
CREATE NONCLUSTERED INDEX IX_EmployeeSalaryHistories_Emp_Date ON dbo.EmployeeSalaryHistories(EmployeeId, EffectiveDate);
GO

-- Backfill EmployeeSalaryHistories from existing Employees
INSERT INTO dbo.EmployeeSalaryHistories (EmployeeId, EffectiveDate, EmploymentStatus, BaseSalary, InsuranceSalary, Reason)
SELECT e.Id, e.HireDate, e.Status, e.BaseSalary, COALESCE(e.InsuranceSalary, e.BaseSalary), N'Khởi tạo từ hồ sơ nhân viên'
FROM dbo.Employees e
WHERE NOT EXISTS (SELECT 1 FROM dbo.EmployeeSalaryHistories h WHERE h.EmployeeId = e.Id);
GO

IF COL_LENGTH('dbo.ApprovalRequests', 'RevokeStatus') IS NULL
    ALTER TABLE dbo.ApprovalRequests ADD RevokeStatus NVARCHAR(30) NOT NULL CONSTRAINT DF_ApprovalRequests_RevokeStatus DEFAULT N'None';
IF COL_LENGTH('dbo.ApprovalRequests', 'RevokeReason') IS NULL
    ALTER TABLE dbo.ApprovalRequests ADD RevokeReason NVARCHAR(1000) NULL;
IF COL_LENGTH('dbo.ApprovalRequests', 'RevokeRequestedAt') IS NULL
    ALTER TABLE dbo.ApprovalRequests ADD RevokeRequestedAt DATETIME2 NULL;
IF COL_LENGTH('dbo.ApprovalRequests', 'RevokeProcessedByUserId') IS NULL
    ALTER TABLE dbo.ApprovalRequests ADD RevokeProcessedByUserId INT NULL;
IF COL_LENGTH('dbo.ApprovalRequests', 'RevokeProcessedAt') IS NULL
    ALTER TABLE dbo.ApprovalRequests ADD RevokeProcessedAt DATETIME2 NULL;
IF COL_LENGTH('dbo.ApprovalRequests', 'RevokeProcessorNote') IS NULL
    ALTER TABLE dbo.ApprovalRequests ADD RevokeProcessorNote NVARCHAR(500) NULL;
GO

PRINT N'=== Database initialized successfully! ===';
GO

-- ============================================================================
-- TAX & PAYROLL ENGINE UPGRADE (TaxInsurancePolicies, EmployeeTaxProfiles,
-- EmployeeDependents, PayrollAdjustments, AuditLogs.IsAdminOverride)
-- ============================================================================
IF NOT EXISTS (SELECT 1 FROM dbo.Roles WHERE RoleCode = 'Accountant')
BEGIN
    INSERT INTO dbo.Roles (RoleCode, RoleName, Description, DataScope, IsActive, CreatedAt)
    VALUES ('Accountant', N'Kế toán tiền lương', N'Quản lý bảng lương, bảo hiểm, thuế TNCN và xuất báo cáo', 'All', 1, GETUTCDATE());
END

IF COL_LENGTH('dbo.AuditLogs', 'IsAdminOverride') IS NULL
    ALTER TABLE dbo.AuditLogs ADD IsAdminOverride BIT NOT NULL DEFAULT 0;

IF COL_LENGTH('dbo.PayrollPeriods', 'PolicyId') IS NULL
    ALTER TABLE dbo.PayrollPeriods ADD PolicyId INT NULL;
IF COL_LENGTH('dbo.PayrollPeriods', 'PolicySnapshotJson') IS NULL
    ALTER TABLE dbo.PayrollPeriods ADD PolicySnapshotJson NVARCHAR(MAX) NULL;
IF COL_LENGTH('dbo.PayrollPeriods', 'CalculatedByUserId') IS NULL
    ALTER TABLE dbo.PayrollPeriods ADD CalculatedByUserId INT NULL;
IF COL_LENGTH('dbo.PayrollPeriods', 'CalculatedAt') IS NULL
    ALTER TABLE dbo.PayrollPeriods ADD CalculatedAt DATETIME2 NULL;
IF COL_LENGTH('dbo.PayrollPeriods', 'ApprovedByUserId') IS NULL
    ALTER TABLE dbo.PayrollPeriods ADD ApprovedByUserId INT NULL;
IF COL_LENGTH('dbo.PayrollPeriods', 'IsTaxFiled') IS NULL
    ALTER TABLE dbo.PayrollPeriods ADD IsTaxFiled BIT NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.PayrollPeriods', 'TaxFiledAt') IS NULL
    ALTER TABLE dbo.PayrollPeriods ADD TaxFiledAt DATETIME2 NULL;
IF COL_LENGTH('dbo.PayrollPeriods', 'TaxFiledByUserId') IS NULL
    ALTER TABLE dbo.PayrollPeriods ADD TaxFiledByUserId INT NULL;
IF COL_LENGTH('dbo.PayrollPeriods', 'PaymentReference') IS NULL
    ALTER TABLE dbo.PayrollPeriods ADD PaymentReference NVARCHAR(200) NULL;

IF COL_LENGTH('dbo.Payslips', 'TaxMethod') IS NULL
    ALTER TABLE dbo.Payslips ADD TaxMethod NVARCHAR(30) NULL;
IF COL_LENGTH('dbo.Payslips', 'TaxExemptIncome') IS NULL
    ALTER TABLE dbo.Payslips ADD TaxExemptIncome DECIMAL(18,2) NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Payslips', 'OtTaxExemptAmount') IS NULL
    ALTER TABLE dbo.Payslips ADD OtTaxExemptAmount DECIMAL(18,2) NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Payslips', 'DependentsAppliedCount') IS NULL
    ALTER TABLE dbo.Payslips ADD DependentsAppliedCount INT NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Payslips', 'TotalDeductionsForTax') IS NULL
    ALTER TABLE dbo.Payslips ADD TotalDeductionsForTax DECIMAL(18,2) NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Payslips', 'AssessableIncome') IS NULL
    ALTER TABLE dbo.Payslips ADD AssessableIncome DECIMAL(18,2) NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Payslips', 'EmployerBhxh') IS NULL
    ALTER TABLE dbo.Payslips ADD EmployerBhxh DECIMAL(18,2) NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Payslips', 'EmployerBhyt') IS NULL
    ALTER TABLE dbo.Payslips ADD EmployerBhyt DECIMAL(18,2) NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Payslips', 'EmployerBhtn') IS NULL
    ALTER TABLE dbo.Payslips ADD EmployerBhtn DECIMAL(18,2) NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Payslips', 'EmployerUnionFee') IS NULL
    ALTER TABLE dbo.Payslips ADD EmployerUnionFee DECIMAL(18,2) NOT NULL DEFAULT 0;
IF COL_LENGTH('dbo.Payslips', 'TotalEmployerCost') IS NULL
    ALTER TABLE dbo.Payslips ADD TotalEmployerCost DECIMAL(18,2) NOT NULL DEFAULT 0;

IF OBJECT_ID('dbo.TaxInsurancePolicies', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.TaxInsurancePolicies (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        VersionName NVARCHAR(100) NOT NULL,
        EffectiveFrom DATE NOT NULL,
        IsActive BIT NOT NULL DEFAULT 1,
        PersonalDeduction DECIMAL(18,2) NOT NULL,
        DependentDeduction DECIMAL(18,2) NOT NULL,
        TaxBracketsJson NVARCHAR(MAX) NOT NULL,
        FlatTaxThreshold DECIMAL(18,2) NOT NULL DEFAULT 2000000,
        FlatTaxRate DECIMAL(5,2) NOT NULL DEFAULT 10.00,
        LunchAllowanceTaxFreeCap DECIMAL(18,2) NOT NULL DEFAULT 730000,
        PhoneAllowanceTaxFreeCap DECIMAL(18,2) NOT NULL DEFAULT 500000,
        SocialInsuranceCap DECIMAL(18,2) NOT NULL DEFAULT 46800000,
        UnemploymentInsuranceCap DECIMAL(18,2) NOT NULL DEFAULT 99200000,
        EmployeeRatesJson NVARCHAR(MAX) NOT NULL,
        EmployerRatesJson NVARCHAR(MAX) NOT NULL,
        CreatedByUserId INT NULL,
        CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
    );
END

IF OBJECT_ID('dbo.EmployeeTaxProfiles', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.EmployeeTaxProfiles (
        EmployeeId INT PRIMARY KEY,
        TaxCode NVARCHAR(30) NULL,
        HasCommitment08 BIT NOT NULL DEFAULT 0,
        Commitment08Year INT NULL,
        Commitment08DocUrl NVARCHAR(500) NULL,
        VerificationStatus NVARCHAR(20) NOT NULL DEFAULT 'Pending',
        VerifiedByUserId INT NULL,
        VerifiedAt DATETIME2 NULL,
        CONSTRAINT FK_EmployeeTaxProfiles_Employee FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id) ON DELETE CASCADE
    );
END

IF OBJECT_ID('dbo.EmployeeDependents', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.EmployeeDependents (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        EmployeeId INT NOT NULL,
        FullName NVARCHAR(150) NOT NULL,
        Relationship NVARCHAR(50) NOT NULL,
        IdentityNumber NVARCHAR(30) NULL,
        TaxCode NVARCHAR(30) NULL,
        EffectiveFrom DATE NOT NULL,
        EffectiveTo DATE NULL,
        ProofDocUrl NVARCHAR(500) NULL,
        VerificationStatus NVARCHAR(20) NOT NULL DEFAULT 'Pending',
        VerifiedByUserId INT NULL,
        VerifiedAt DATETIME2 NULL,
        CONSTRAINT FK_EmployeeDependents_Employee FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id) ON DELETE CASCADE
    );
END

IF OBJECT_ID('dbo.PayrollAdjustments', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.PayrollAdjustments (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        PayrollPeriodId INT NOT NULL,
        EmployeeId INT NOT NULL,
        AdjustmentType NVARCHAR(20) NOT NULL,
        Title NVARCHAR(200) NOT NULL,
        Amount DECIMAL(18,2) NOT NULL,
        IsTaxable BIT NOT NULL DEFAULT 1,
        Reason NVARCHAR(500) NOT NULL,
        CreatedByUserId INT NOT NULL,
        CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_PayrollAdjustments_Period FOREIGN KEY (PayrollPeriodId) REFERENCES dbo.PayrollPeriods(Id) ON DELETE CASCADE,
        CONSTRAINT FK_PayrollAdjustments_Employee FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id) ON DELETE CASCADE
    );
END

-- ============================================================================
-- 10 LARK LEAVE TYPES (LeaveTypeConfigs) & PARTIAL-DAY LEAVE COLUMNS
-- ============================================================================
IF COL_LENGTH('dbo.ApprovalRequests', 'LeaveTypeCode') IS NULL
    ALTER TABLE dbo.ApprovalRequests ADD LeaveTypeCode NVARCHAR(30) NULL;
IF COL_LENGTH('dbo.ApprovalRequests', 'LeaveSession') IS NULL
    ALTER TABLE dbo.ApprovalRequests ADD LeaveSession NVARCHAR(20) NULL;
IF COL_LENGTH('dbo.ApprovalRequests', 'LeaveStartTime') IS NULL
    ALTER TABLE dbo.ApprovalRequests ADD LeaveStartTime TIME NULL;
IF COL_LENGTH('dbo.ApprovalRequests', 'LeaveEndTime') IS NULL
    ALTER TABLE dbo.ApprovalRequests ADD LeaveEndTime TIME NULL;
IF COL_LENGTH('dbo.ApprovalRequests', 'LeaveDurationHours') IS NULL
    ALTER TABLE dbo.ApprovalRequests ADD LeaveDurationHours DECIMAL(5,2) NULL;
IF COL_LENGTH('dbo.ApprovalRequests', 'LeaveDurationDays') IS NULL
    ALTER TABLE dbo.ApprovalRequests ADD LeaveDurationDays DECIMAL(5,2) NULL;

IF OBJECT_ID('dbo.LeaveTypeConfigs', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.LeaveTypeConfigs (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        Code NVARCHAR(30) NOT NULL UNIQUE,
        NameVi NVARCHAR(150) NOT NULL,
        NameEn NVARCHAR(150) NOT NULL,
        MinUnit NVARCHAR(20) NOT NULL DEFAULT 'HalfDay',
        CountMethod NVARCHAR(20) NOT NULL DEFAULT 'WorkingDays',
        IsPaid BIT NOT NULL DEFAULT 1,
        DeductsLeaveBalance BIT NOT NULL DEFAULT 0,
        BalanceType NVARCHAR(30) NOT NULL DEFAULT 'None',
        AllowProbation BIT NOT NULL DEFAULT 1,
        GenderRestriction NVARCHAR(10) NOT NULL DEFAULT 'All',
        MaxDaysPerRequest DECIMAL(5,2) NULL,
        MaxDaysPerYear DECIMAL(5,2) NULL,
        RequireDocThresholdDays DECIMAL(5,2) NULL,
        AllowRetroactiveDays INT NOT NULL DEFAULT 7,
        DisplayOrder INT NOT NULL DEFAULT 0,
        IsActive BIT NOT NULL DEFAULT 1,
        CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
    );
END
