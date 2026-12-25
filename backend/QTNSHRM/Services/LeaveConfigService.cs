using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Models;
using QTNSHRM.Provider;

namespace QTNSHRM.Services;

public record UpsertLeaveTypeConfigRequest(
    string Code,
    string NameVi,
    string NameEn,
    string MinUnit = "HalfDay",
    string CountMethod = "WorkingDays",
    bool IsPaid = true,
    bool DeductsLeaveBalance = false,
    string BalanceType = "None",
    bool AllowProbation = true,
    string GenderRestriction = "All",
    decimal? MaxDaysPerRequest = null,
    decimal? MaxDaysPerYear = null,
    decimal? RequireDocThresholdDays = null,
    int AllowRetroactiveDays = 7,
    int DisplayOrder = 0
);

public record CalculateLeaveDurationRequest(
    string LeaveTypeCode,
    DateOnly StartDate,
    DateOnly EndDate,
    string LeaveSession = "FullDay", // FullDay | Morning | Afternoon | Hourly
    TimeOnly? StartTime = null,
    TimeOnly? EndTime = null
);

public record CalculateLeaveDurationResponse(
    decimal DurationDays,
    decimal DurationHours,
    bool RequireDocument,
    string CountMethod
);

public record AttendanceLeaveContextDto(
    bool HasCheckedIn,
    bool HasCheckedOut,
    decimal WorkHours,
    List<string> AllowedSessions,
    string? BlockReason
);

public record AvailableLeaveTypeDto(
    int Id,
    string Code,
    string NameVi,
    string NameEn,
    string MinUnit,
    string CountMethod,
    bool IsPaid,
    bool DeductsLeaveBalance,
    string BalanceType,
    decimal? AvailableDays,
    decimal? MaxDaysPerRequest,
    decimal? MaxDaysPerYear,
    decimal? RequireDocThresholdDays,
    int AllowRetroactiveDays
);

public record AvailableLeaveTypesResponse(
    List<AvailableLeaveTypeDto> LeaveTypes,
    AttendanceLeaveContextDto AttendanceContext
);

public interface ILeaveConfigService
{
    Task EnsureSchemaAsync(CancellationToken ct = default);
    Task<List<LeaveTypeConfig>> GetAllConfigsAsync(CancellationToken ct = default);
    Task<LeaveTypeConfig> CreateConfigAsync(UpsertLeaveTypeConfigRequest req, CancellationToken ct = default);
    Task<LeaveTypeConfig> UpdateConfigAsync(int id, UpsertLeaveTypeConfigRequest req, CancellationToken ct = default);
    Task<LeaveTypeConfig> ToggleConfigAsync(int id, CancellationToken ct = default);
    Task<AvailableLeaveTypesResponse> GetAvailableForEmployeeAsync(DateOnly date, CancellationToken ct = default);
    Task<CalculateLeaveDurationResponse> CalculateDurationAsync(CalculateLeaveDurationRequest req, CancellationToken ct = default);
}

public class LeaveConfigService : ILeaveConfigService
{
    private readonly QTNSHRMDbContext _db;
    private readonly ICurrentUserProvider _currentUser;
    private readonly ISystemSettingService? _settingService;
    private readonly IMessageLocalizer? _localizer;

    public LeaveConfigService(
        QTNSHRMDbContext db,
        ICurrentUserProvider currentUser,
        ISystemSettingService? settingService = null,
        IMessageLocalizer? localizer = null)
    {
        _db = db;
        _currentUser = currentUser;
        _settingService = settingService;
        _localizer = localizer;
    }

    public async Task EnsureSchemaAsync(CancellationToken ct = default)
    {
        if (_db.Database.IsRelational())
        {
            await _db.Database.ExecuteSqlRawAsync(@"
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
", ct);
        }

        await SeedHistory.RunOnceAsync(_db, "LeaveTypeConfigs", () => SeedDefaultLeaveTypesAsync(ct), ct);
    }

    public async Task SeedDefaultLeaveTypesAsync(CancellationToken ct = default)
    {
        var existingCodes = await _db.LeaveTypeConfigs.AsNoTracking().Select(c => c.Code).ToListAsync(ct);
        var existingSet = existingCodes.ToHashSet(StringComparer.OrdinalIgnoreCase);

        var seeds = new List<LeaveTypeConfig>
        {
            new() { Code = "Annual", NameVi = "Nghỉ phép năm", NameEn = "Annual Leave", MinUnit = "HalfDay", CountMethod = "WorkingDays", IsPaid = true, DeductsLeaveBalance = true, BalanceType = "Annual", AllowProbation = false, GenderRestriction = "All", RequireDocThresholdDays = null, DisplayOrder = 1 },
            new() { Code = "Personal", NameVi = "Nghỉ việc riêng không lương", NameEn = "Personal Leave", MinUnit = "Hour", CountMethod = "WorkingDays", IsPaid = false, DeductsLeaveBalance = false, BalanceType = "None", AllowProbation = true, GenderRestriction = "All", RequireDocThresholdDays = null, DisplayOrder = 2 },
            new() { Code = "Sick", NameVi = "Nghỉ ốm", NameEn = "Sick Leave", MinUnit = "Hour", CountMethod = "WorkingDays", IsPaid = true, DeductsLeaveBalance = false, BalanceType = "None", AllowProbation = true, GenderRestriction = "All", RequireDocThresholdDays = 1.0m, DisplayOrder = 3 },
            new() { Code = "Compensatory", NameVi = "Nghỉ bù làm thêm giờ", NameEn = "Compensatory Leave", MinUnit = "Hour", CountMethod = "WorkingDays", IsPaid = true, DeductsLeaveBalance = true, BalanceType = "Compensatory", AllowProbation = true, GenderRestriction = "All", RequireDocThresholdDays = null, DisplayOrder = 4 },
            new() { Code = "Marriage", NameVi = "Nghỉ kết hôn", NameEn = "Marriage Leave", MinUnit = "Day", CountMethod = "WorkingDays", IsPaid = true, DeductsLeaveBalance = false, BalanceType = "None", AllowProbation = true, GenderRestriction = "All", MaxDaysPerRequest = 3m, RequireDocThresholdDays = 0m, DisplayOrder = 5 },
            new() { Code = "Maternity", NameVi = "Nghỉ thai sản", NameEn = "Maternity Leave", MinUnit = "Day", CountMethod = "CalendarDays", IsPaid = true, DeductsLeaveBalance = false, BalanceType = "None", AllowProbation = true, GenderRestriction = "Female", MaxDaysPerRequest = 180m, RequireDocThresholdDays = 0m, DisplayOrder = 6 },
            new() { Code = "Paternity", NameVi = "Nghỉ chăm vợ sinh", NameEn = "Paternity Leave", MinUnit = "Day", CountMethod = "WorkingDays", IsPaid = true, DeductsLeaveBalance = false, BalanceType = "None", AllowProbation = true, GenderRestriction = "Male", MaxDaysPerRequest = 14m, RequireDocThresholdDays = 0m, DisplayOrder = 7 },
            new() { Code = "PrenatalCheckup", NameVi = "Nghỉ khám thai", NameEn = "Prenatal Check-up Leave", MinUnit = "HalfDay", CountMethod = "WorkingDays", IsPaid = true, DeductsLeaveBalance = false, BalanceType = "None", AllowProbation = true, GenderRestriction = "Female", MaxDaysPerRequest = 2m, MaxDaysPerYear = 10m, RequireDocThresholdDays = 0m, DisplayOrder = 8 },
            new() { Code = "Bereavement", NameVi = "Nghỉ tang", NameEn = "Bereavement Leave", MinUnit = "Day", CountMethod = "WorkingDays", IsPaid = true, DeductsLeaveBalance = false, BalanceType = "None", AllowProbation = true, GenderRestriction = "All", MaxDaysPerRequest = 3m, RequireDocThresholdDays = null, DisplayOrder = 9 },
            new() { Code = "Breastfeeding", NameVi = "Nghỉ nuôi con nhỏ", NameEn = "Breastfeeding Leave", MinUnit = "Hour", CountMethod = "WorkingDays", IsPaid = true, DeductsLeaveBalance = false, BalanceType = "None", AllowProbation = true, GenderRestriction = "Female", MaxDaysPerRequest = 0.13m, RequireDocThresholdDays = null, DisplayOrder = 10 }
        };

        var toAdd = seeds.Where(s => !existingSet.Contains(s.Code)).ToList();
        if (toAdd.Count > 0)
        {
            _db.LeaveTypeConfigs.AddRange(toAdd);
            await _db.SaveChangesAsync(ct);
        }
    }

    public async Task<List<LeaveTypeConfig>> GetAllConfigsAsync(CancellationToken ct = default)
        => await _db.LeaveTypeConfigs.AsNoTracking().OrderBy(c => c.DisplayOrder).ThenBy(c => c.Id).ToListAsync(ct);

    public async Task<LeaveTypeConfig> CreateConfigAsync(UpsertLeaveTypeConfigRequest req, CancellationToken ct = default)
    {
        var code = (req.Code ?? "").Trim();
        if (string.IsNullOrWhiteSpace(code))
            throw new BusinessValidationException("code", "Mã loại nghỉ không được để trống.");
        if (await _db.LeaveTypeConfigs.AnyAsync(c => c.Code == code, ct))
            throw new BusinessValidationException("code", $"Mã loại nghỉ '{code}' đã tồn tại.");

        var entity = new LeaveTypeConfig
        {
            Code = code,
            NameVi = req.NameVi.Trim(),
            NameEn = req.NameEn.Trim(),
            MinUnit = req.MinUnit,
            CountMethod = req.CountMethod,
            IsPaid = req.IsPaid,
            DeductsLeaveBalance = req.DeductsLeaveBalance,
            BalanceType = req.BalanceType,
            AllowProbation = req.AllowProbation,
            GenderRestriction = req.GenderRestriction,
            MaxDaysPerRequest = req.MaxDaysPerRequest,
            MaxDaysPerYear = req.MaxDaysPerYear,
            RequireDocThresholdDays = req.RequireDocThresholdDays,
            AllowRetroactiveDays = req.AllowRetroactiveDays,
            DisplayOrder = req.DisplayOrder,
            IsActive = true
        };
        _db.LeaveTypeConfigs.Add(entity);
        await _db.SaveChangesAsync(ct);
        return entity;
    }

    public async Task<LeaveTypeConfig> UpdateConfigAsync(int id, UpsertLeaveTypeConfigRequest req, CancellationToken ct = default)
    {
        var entity = await _db.LeaveTypeConfigs.FirstOrDefaultAsync(c => c.Id == id, ct)
            ?? throw new NotFoundException("Không tìm thấy cấu hình loại nghỉ.");
        entity.NameVi = req.NameVi.Trim();
        entity.NameEn = req.NameEn.Trim();
        entity.MinUnit = req.MinUnit;
        entity.CountMethod = req.CountMethod;
        entity.IsPaid = req.IsPaid;
        entity.DeductsLeaveBalance = req.DeductsLeaveBalance;
        entity.BalanceType = req.BalanceType;
        entity.AllowProbation = req.AllowProbation;
        entity.GenderRestriction = req.GenderRestriction;
        entity.MaxDaysPerRequest = req.MaxDaysPerRequest;
        entity.MaxDaysPerYear = req.MaxDaysPerYear;
        entity.RequireDocThresholdDays = req.RequireDocThresholdDays;
        entity.AllowRetroactiveDays = req.AllowRetroactiveDays;
        entity.DisplayOrder = req.DisplayOrder;
        entity.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);
        return entity;
    }

    public async Task<LeaveTypeConfig> ToggleConfigAsync(int id, CancellationToken ct = default)
    {
        var entity = await _db.LeaveTypeConfigs.FirstOrDefaultAsync(c => c.Id == id, ct)
            ?? throw new NotFoundException("Không tìm thấy cấu hình loại nghỉ.");
        entity.IsActive = !entity.IsActive;
        entity.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);
        return entity;
    }

    public async Task<AvailableLeaveTypesResponse> GetAvailableForEmployeeAsync(DateOnly date, CancellationToken ct = default)
    {
        var empId = _currentUser.EmployeeId ?? throw new ForbiddenException("Tài khoản chưa liên kết hồ sơ nhân viên.");
        var emp = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == empId, ct)
            ?? throw new NotFoundException("Không tìm thấy hồ sơ nhân viên.");

        var allConfigs = await _db.LeaveTypeConfigs.AsNoTracking()
            .Where(c => c.IsActive)
            .OrderBy(c => c.DisplayOrder)
            .ToListAsync(ct);

        bool isProbation = string.Equals(emp.Status, "Probation", StringComparison.OrdinalIgnoreCase);
        var gender = (emp.Gender ?? "").Trim();

        var filtered = allConfigs.Where(c =>
        {
            if (isProbation && !c.AllowProbation) return false;
            if (!c.GenderRestriction.Equals("All", StringComparison.OrdinalIgnoreCase) &&
                !c.GenderRestriction.Equals(gender, StringComparison.OrdinalIgnoreCase))
                return false;
            return true;
        }).ToList();

        var balances = await _db.LeaveBalances.AsNoTracking()
            .Include(b => b.LeaveType)
            .Where(b => b.EmployeeId == empId && b.Year == date.Year)
            .ToListAsync(ct);

        var counted = await LeaveMath.CountedCarryAsync(_db, balances, date, ct);

        var items = filtered.Select(c =>
        {
            decimal? avail = null;
            if (c.DeductsLeaveBalance)
            {
                var bal = balances.FirstOrDefault(b =>
                    (c.BalanceType == "Annual" && b.LeaveType.LeaveTypeCode.Equals("ANNUAL", StringComparison.OrdinalIgnoreCase)) ||
                    (c.BalanceType == "Compensatory" && b.LeaveType.LeaveTypeCode.Equals("COMP_OFF", StringComparison.OrdinalIgnoreCase)));
                var quota = bal is null ? 0m
                    : c.BalanceType == "Annual" ? LeaveMath.Accrued(bal.TotalDays, emp.HireDate, date.Year, date.Month)
                    : bal.TotalDays;
                avail = bal is null ? 0m : Math.Max(0m, quota + counted[bal.Id] - bal.UsedDays - bal.PendingDays);
            }
            return new AvailableLeaveTypeDto(
                c.Id, c.Code, c.NameVi, c.NameEn, c.MinUnit, c.CountMethod,
                c.IsPaid, c.DeductsLeaveBalance, c.BalanceType, avail,
                c.MaxDaysPerRequest, c.MaxDaysPerYear, c.RequireDocThresholdDays, c.AllowRetroactiveDays);
        }).ToList();

        var attRules = _settingService is not null
            ? await _settingService.GetAsync<AttendanceRulesSettings>(SettingKeys.AttendanceRules, ct)
            : new AttendanceRulesSettings();
        var morningEnd = TimeOnly.TryParse(attRules.MorningShiftEnd, out var me) ? me : new TimeOnly(12, 0);
        var shiftHours = attRules.HoursPerWorkDay > 0 ? attRules.HoursPerWorkDay : 8m;

        var log = await _db.AttendanceLogs.AsNoTracking()
            .FirstOrDefaultAsync(a => a.EmployeeId == empId && a.WorkDate == date, ct);

        AttendanceLeaveContextDto attCtx;
        if (log is null || !log.CheckInTime.HasValue)
        {
            attCtx = new(false, false, 0m, new() { "FullDay", "Morning", "Afternoon", "Hourly" }, null);
        }
        else if (log.CheckOutTime.HasValue && log.WorkHours >= 0.75m * shiftHours)
        {
            var blockMsg = _localizer?.CurrentLanguage == "en"
                ? "You have completed full attendance for this day and cannot apply for leave."
                : "Bạn đã hoàn tất chấm công ngày này, không thể đăng ký nghỉ.";
            attCtx = new(true, true, log.WorkHours, new(), blockMsg);
        }
        else if (TimeOnly.FromDateTime(log.CheckInTime.Value) < morningEnd && !log.CheckOutTime.HasValue)
        {
            attCtx = new(true, false, log.WorkHours, new() { "Afternoon", "Hourly" }, null);
        }
        else
        {
            attCtx = new(true, log.CheckOutTime.HasValue, log.WorkHours, new() { "FullDay", "Morning", "Afternoon", "Hourly" }, null);
        }

        return new AvailableLeaveTypesResponse(items, attCtx);
    }

    public async Task<CalculateLeaveDurationResponse> CalculateDurationAsync(CalculateLeaveDurationRequest req, CancellationToken ct = default)
    {
        if (req.EndDate < req.StartDate)
            throw new BusinessValidationException("endDate", "Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.");

        var cfg = await _db.LeaveTypeConfigs.AsNoTracking()
            .FirstOrDefaultAsync(c => c.Code == req.LeaveTypeCode, ct)
            ?? throw new NotFoundException($"Không tìm thấy loại nghỉ '{req.LeaveTypeCode}'.");

        var attRules = _settingService is not null
            ? await _settingService.GetAsync<AttendanceRulesSettings>(SettingKeys.AttendanceRules, ct)
            : new AttendanceRulesSettings();
        decimal hoursPerDay = attRules.HoursPerWorkDay > 0 ? attRules.HoursPerWorkDay : 8m;

        decimal days = 0m;
        decimal hours = 0m;
        var session = string.IsNullOrWhiteSpace(req.LeaveSession) ? "FullDay" : req.LeaveSession.Trim();

        if (session.Equals("Hourly", StringComparison.OrdinalIgnoreCase))
        {
            if (req.StartDate != req.EndDate)
                throw new BusinessValidationException("endDate", "Nghỉ theo giờ bắt buộc ngày bắt đầu và ngày kết thúc phải trùng nhau.");
            if (!req.StartTime.HasValue || !req.EndTime.HasValue || req.EndTime.Value <= req.StartTime.Value)
                throw new BusinessValidationException("leaveEndTime", "Giờ kết thúc nghỉ phải lớn hơn giờ bắt đầu.");

            hours = Math.Round((decimal)(req.EndTime.Value.ToTimeSpan() - req.StartTime.Value.ToTimeSpan()).TotalHours, 2);
            days = Math.Round(hours / hoursPerDay, 2);
        }
        else if (session.Equals("Morning", StringComparison.OrdinalIgnoreCase) || session.Equals("Afternoon", StringComparison.OrdinalIgnoreCase))
        {
            if (req.StartDate != req.EndDate)
                throw new BusinessValidationException("endDate", "Nghỉ nửa ngày (Sáng/Chiều) bắt buộc ngày bắt đầu và kết thúc trùng nhau.");
            days = 0.5m;
            hours = Math.Round(hoursPerDay * 0.5m, 2);
        }
        else
        {
            if (cfg.CountMethod.Equals("CalendarDays", StringComparison.OrdinalIgnoreCase))
            {
                days = (decimal)(req.EndDate.DayNumber - req.StartDate.DayNumber + 1);
            }
            else
            {
                var holidays = attRules.Holidays.Select(h => h.Date).ToHashSet();
                for (var d = req.StartDate; d <= req.EndDate; d = d.AddDays(1))
                {
                    if (d.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday) continue;
                    if (holidays.Contains(d.ToString("yyyy-MM-dd"))) continue;
                    days += 1m;
                }
            }
            hours = Math.Round(days * hoursPerDay, 2);
        }

        bool requireDoc = cfg.RequireDocThresholdDays.HasValue && days >= cfg.RequireDocThresholdDays.Value;
        return new CalculateLeaveDurationResponse(days, hours, requireDoc, cfg.CountMethod);
    }
}

