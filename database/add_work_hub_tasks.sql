-- ============================================================
-- Work Hub Task & Project Management Module (Non-OT)
-- Idempotent T-SQL script for QTNSHRM (SQL Server)
-- ============================================================

IF OBJECT_ID('dbo.WorkProjects', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.WorkProjects (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        ProjectCode NVARCHAR(50) NOT NULL UNIQUE,
        Name NVARCHAR(200) NOT NULL,
        Description NVARCHAR(MAX) NULL,
        Status NVARCHAR(30) NOT NULL DEFAULT 'Active', -- Active, On Hold, Completed
        Active BIT NOT NULL DEFAULT 1,
        ManagerUserId INT NULL REFERENCES dbo.Users(Id),
        DepartmentId INT NULL REFERENCES dbo.Departments(Id),
        StartDate DATE NULL,
        EndDate DATE NULL,
        CreatedBy INT NULL REFERENCES dbo.Users(Id),
        CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
    );
END
GO

IF OBJECT_ID('dbo.WorkProjectMembers', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.WorkProjectMembers (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        ProjectId INT NOT NULL REFERENCES dbo.WorkProjects(Id) ON DELETE CASCADE,
        UserId INT NOT NULL REFERENCES dbo.Users(Id),
        Role NVARCHAR(50) NOT NULL DEFAULT 'Member', -- Manager, Member
        JoinedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT UQ_WorkProjectMembers UNIQUE (ProjectId, UserId)
    );
END
GO

IF OBJECT_ID('dbo.WorkProjectPhases', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.WorkProjectPhases (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        ProjectId INT NOT NULL REFERENCES dbo.WorkProjects(Id) ON DELETE CASCADE,
        Name NVARCHAR(150) NOT NULL,
        SortOrder INT NOT NULL DEFAULT 1,
        Status NVARCHAR(30) NOT NULL DEFAULT 'Active', -- Active, Completed
        StartDate DATE NULL,
        EndDate DATE NULL,
        CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
    );
END
GO

IF OBJECT_ID('dbo.WorkTasks', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.WorkTasks (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        Title NVARCHAR(300) NOT NULL,
        Description NVARCHAR(MAX) NULL,
        AssigneeId INT NULL REFERENCES dbo.Users(Id),
        CreatedBy INT NOT NULL REFERENCES dbo.Users(Id),
        Status NVARCHAR(30) NOT NULL DEFAULT 'Todo',
        TaskType NVARCHAR(30) NOT NULL DEFAULT 'Task', -- Task, Bug, Feature, Support
        Priority NVARCHAR(20) NOT NULL DEFAULT 'Medium', -- Low, Medium, High, Urgent
        StartDate DATE NULL,
        EndDate DATE NULL,
        Deadline DATE NULL,
        EstimatedHours DECIMAL(6,2) NOT NULL DEFAULT 0,
        ActualHours DECIMAL(6,2) NOT NULL DEFAULT 0,
        ParentTaskId INT NULL REFERENCES dbo.WorkTasks(Id),
        ProjectId INT NULL REFERENCES dbo.WorkProjects(Id),
        PhaseId INT NULL REFERENCES dbo.WorkProjectPhases(Id),
        Source NVARCHAR(50) NOT NULL DEFAULT 'Internal',
        CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        UpdatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CompletedAt DATETIME2 NULL
    );
    CREATE INDEX IX_WorkTasks_ProjectId ON dbo.WorkTasks(ProjectId);
    CREATE INDEX IX_WorkTasks_AssigneeId ON dbo.WorkTasks(AssigneeId);
    CREATE INDEX IX_WorkTasks_ParentTaskId ON dbo.WorkTasks(ParentTaskId);
    CREATE INDEX IX_WorkTasks_Status ON dbo.WorkTasks(Status);
END
GO

IF OBJECT_ID('dbo.WorkTaskAssignees', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.WorkTaskAssignees (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        TaskId INT NOT NULL REFERENCES dbo.WorkTasks(Id) ON DELETE CASCADE,
        UserId INT NOT NULL REFERENCES dbo.Users(Id),
        Kind NVARCHAR(10) NOT NULL DEFAULT 'Co', -- Co, Cc
        CONSTRAINT UQ_WorkTaskAssignees UNIQUE (TaskId, UserId, Kind)
    );
END
GO

IF OBJECT_ID('dbo.WorkTaskComments', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.WorkTaskComments (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        TaskId INT NOT NULL REFERENCES dbo.WorkTasks(Id) ON DELETE CASCADE,
        UserId INT NOT NULL REFERENCES dbo.Users(Id),
        Content NVARCHAR(MAX) NOT NULL,
        CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
    );
END
GO

IF OBJECT_ID('dbo.WorkTaskChecklistItems', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.WorkTaskChecklistItems (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        TaskId INT NOT NULL REFERENCES dbo.WorkTasks(Id) ON DELETE CASCADE,
        Title NVARCHAR(300) NOT NULL,
        IsDone BIT NOT NULL DEFAULT 0,
        SortOrder INT NOT NULL DEFAULT 0,
        CreatedBy INT NULL REFERENCES dbo.Users(Id),
        CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
    );
END
GO

IF OBJECT_ID('dbo.WorkTaskHistories', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.WorkTaskHistories (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        TaskId INT NOT NULL REFERENCES dbo.WorkTasks(Id) ON DELETE CASCADE,
        Action NVARCHAR(50) NOT NULL,
        OldValue NVARCHAR(500) NULL,
        NewValue NVARCHAR(500) NULL,
        ChangedBy INT NOT NULL REFERENCES dbo.Users(Id),
        CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE()
    );
END
GO

