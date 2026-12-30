using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Models;
using QTNSHRM.Provider;

namespace QTNSHRM.Services;

public interface IEmployeeService
{
    Task<PagedResult<EmployeeListDto>> GetPagedAsync(
        int page,
        int pageSize,
        string? search,
        int? departmentId,
        string? status,
        CancellationToken cancellationToken = default,
        string? sortBy = null,
        bool sortDesc = false);

    /// <summary>Toàn bộ nhân viên theo bộ lọc (không phân trang) để xuất tệp.</summary>
    Task<IReadOnlyList<EmployeeListDto>> GetAllForExportAsync(
        string? search, int? departmentId, string? status, string? sortBy = null, bool sortDesc = false, CancellationToken cancellationToken = default);

    Task<Employee360Dto> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<Employee360Dto> CreateAsync(CreateEmployeeRequest request, CancellationToken cancellationToken = default);
    Task<Employee360Dto> UpdateAsync(int id, UpdateEmployeeRequest request, CancellationToken cancellationToken = default);
    Task DeleteAsync(int id, CancellationToken cancellationToken = default);
    /// <summary>Nhân viên tự chụp thì ảnh phải chờ Nhân sự duyệt; Nhân sự chụp cho người khác thì dùng được ngay.</summary>
    Task<Employee360Dto> RegisterFaceAsync(int id, RegisterFaceRequest request, CancellationToken cancellationToken = default);
    /// <summary>Đổi ảnh đại diện; không có tệp thì gỡ ảnh. Trả về đường dẫn ảnh mới.</summary>
    Task<string?> SetAvatarAsync(int id, IFormFile? file, CancellationToken cancellationToken = default);
    Task<FaceRegistrationStatusDto> GetMyFaceStatusAsync(CancellationToken cancellationToken = default);
    Task<IReadOnlyList<FaceReviewItemDto>> GetFaceReviewsAsync(CancellationToken cancellationToken = default);
    Task ReviewFaceAsync(int id, ReviewFaceRequest request, CancellationToken cancellationToken = default);
    Task<Employee360Dto> UpdateChecklistAsync(int id, UpdateChecklistRequest request, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<EmployeeAssetDto>> GetAssetsAsync(int employeeId, CancellationToken cancellationToken = default);
    Task<EmployeeAssetDto> CreateAssetAsync(int employeeId, UpsertEmployeeAssetRequest request, CancellationToken cancellationToken = default);
    Task<EmployeeAssetDto> UpdateAssetAsync(int employeeId, int assetId, UpsertEmployeeAssetRequest request, CancellationToken cancellationToken = default);
    Task DeleteAssetAsync(int employeeId, int assetId, CancellationToken cancellationToken = default);
}

public class EmployeeService : IEmployeeService
{
    private readonly QTNSHRMDbContext _dbContext;
    private readonly ICurrentUserProvider _currentUser;
    private readonly IWebHostEnvironment? _env;
    private readonly IEmailService? _emailService;
    private readonly ISystemSettingService? _settingService;
    private readonly IChatService? _chatService;
    private readonly IOnboardingOkrService? _onboarding;
    private readonly IFaceRecognizer? _faces;

    public EmployeeService(
        QTNSHRMDbContext dbContext,
        ICurrentUserProvider currentUser,
        IWebHostEnvironment? env = null,
        IEmailService? emailService = null,
        ISystemSettingService? settingService = null,
        IChatService? chatService = null,
        IOnboardingOkrService? onboarding = null,
        IFaceRecognizer? faces = null)
    {
        _dbContext = dbContext;
        _currentUser = currentUser;
        _env = env;
        _emailService = emailService;
        _settingService = settingService;
        _chatService = chatService;
        _onboarding = onboarding;
        _faces = faces;
    }

    public async Task<PagedResult<EmployeeListDto>> GetPagedAsync(
        int page,
        int pageSize,
        string? search,
        int? departmentId,
        string? status,
        CancellationToken cancellationToken = default,
        string? sortBy = null,
        bool sortDesc = false)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);
        var query = await BuildListQueryAsync(search, departmentId, status, sortBy, sortDesc, cancellationToken);

        return new PagedResult<EmployeeListDto>
        {
            Items = await query.Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(cancellationToken),
            Page = page,
            PageSize = pageSize,
            TotalCount = await query.CountAsync(cancellationToken)
        };
    }

    public async Task<IReadOnlyList<EmployeeListDto>> GetAllForExportAsync(
        string? search, int? departmentId, string? status, string? sortBy = null, bool sortDesc = false, CancellationToken cancellationToken = default)
        => await (await BuildListQueryAsync(search, departmentId, status, sortBy, sortDesc, cancellationToken)).ToListAsync(cancellationToken);

    private async Task<IQueryable<EmployeeListDto>> BuildListQueryAsync(
        string? search, int? departmentId, string? status, string? sortBy, bool sortDesc, CancellationToken cancellationToken)
    {
        var dataScope = GetEffectiveDataScope();
        var isManagerOnly = string.Equals(dataScope, "DepartmentSubtree", StringComparison.OrdinalIgnoreCase);
        var isEmployeeOnly = string.Equals(dataScope, "Self", StringComparison.OrdinalIgnoreCase);
        var currentEmpId = _currentUser.EmployeeId;
        var canSeeSalaries = _currentUser.CanSeeSalaries();

        var query = _dbContext.Employees
            .AsNoTracking()
            .Include(e => e.Department)
            .Include(e => e.Position)
            .Include(e => e.Manager)
            .AsQueryable();

        if (isEmployeeOnly)
        {
            query = currentEmpId.HasValue
                ? query.Where(e => e.Id == currentEmpId.Value)
                : query.Where(e => false);
        }
        else if (isManagerOnly)
        {
            var managedDeptIds = await GetManagedDepartmentIdsAsync(cancellationToken);
            query = query.Where(e =>
                managedDeptIds.Contains(e.DepartmentId) ||
                (currentEmpId.HasValue && (e.ManagerId == currentEmpId.Value || e.Id == currentEmpId.Value)));
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            // SQL Server so khớp không phân biệt dấu ("dang hoang" tìm ra "Đặng Hoàng").
            query = _dbContext.Database.IsSqlServer()
                ? query.Where(e =>
                    EF.Functions.Collate(e.FullName, "Latin1_General_100_CI_AI").Contains(term) ||
                    e.EmployeeCode.Contains(term) ||
                    e.Email.Contains(term))
                : query.Where(e =>
                    e.FullName.ToLower().Contains(term) ||
                    e.EmployeeCode.ToLower().Contains(term) ||
                    e.Email.ToLower().Contains(term));
        }

        if (departmentId.HasValue)
        {
            var deptIds = await GetSubtreeDepartmentIdsAsync(departmentId.Value, cancellationToken);
            query = query.Where(e => deptIds.Contains(e.DepartmentId));
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            query = query.Where(e => e.Status == status.Trim());
        }

        // Người không được xem lương thì không được sắp theo lương (thứ tự cũng làm lộ mức lương).
        if (sortBy == "baseSalary" && !canSeeSalaries) sortBy = null;
        IOrderedQueryable<Employee> By<TKey>(System.Linq.Expressions.Expression<Func<Employee, TKey>> key)
            => sortDesc ? query.OrderByDescending(key) : query.OrderBy(key);
        var ordered = sortBy switch
        {
            "fullName" => By(e => e.FullName),
            "departmentName" => By(e => e.Department.DepartmentName),
            "positionName" => By(e => e.Position.PositionName),
            "hireDate" => By(e => e.HireDate),
            "status" => By(e => e.Status),
            "baseSalary" => By(e => e.BaseSalary),
            _ => By(e => e.EmployeeCode)
        };

        return ordered
            .ThenBy(e => e.EmployeeCode)
            .Select(e => new EmployeeListDto(
                e.Id,
                e.EmployeeCode,
                e.FullName,
                e.Email,
                e.PhoneNumber,
                e.AvatarUrl,
                e.DepartmentId,
                e.Department.DepartmentName,
                e.PositionId,
                e.Position.PositionName,
                e.ManagerId,
                e.Manager != null ? e.Manager.FullName : null,
                e.HireDate,
                e.Status,
                (!canSeeSalaries && (!currentEmpId.HasValue || e.Id != currentEmpId.Value)) ? null : e.BaseSalary
            ));
    }

    public async Task<Employee360Dto> GetByIdAsync(int id, CancellationToken cancellationToken = default)
    {
        var employee = await _dbContext.Employees
            .AsNoTracking()
            .Include(e => e.Department)
            .Include(e => e.Position)
            .Include(e => e.Manager)
            .Include(e => e.DefaultShift)
            .Include(e => e.DirectReports)
                .ThenInclude(r => r.Position)
            .Include(e => e.Contracts)
            .Include(e => e.User)
            .Include(e => e.Histories)
            .Include(e => e.LeaveBalances)
                .ThenInclude(lb => lb.LeaveType)
            .FirstOrDefaultAsync(e => e.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy nhân viên mã {id}.");

        var dataScope = GetEffectiveDataScope();
        var isManagerOnly = string.Equals(dataScope, "DepartmentSubtree", StringComparison.OrdinalIgnoreCase);
        var isEmployeeOnly = string.Equals(dataScope, "Self", StringComparison.OrdinalIgnoreCase);
        if (isEmployeeOnly && employee.Id != _currentUser.EmployeeId)
            throw new ForbiddenException("Bạn chỉ có quyền xem hồ sơ của chính mình.");

        if (isManagerOnly)
        {
            var managedDeptIds = await GetManagedDepartmentIdsAsync(cancellationToken);
            var empId = _currentUser.EmployeeId;
            var canAccess = managedDeptIds.Contains(employee.DepartmentId)
                            || (empId.HasValue && (employee.ManagerId == empId.Value || employee.Id == empId.Value));

            if (!canAccess)
                throw new ForbiddenException("Bạn chỉ có quyền xem hồ sơ nhân viên thuộc phòng ban mình quản lý.");
        }

        var currentYear = DateTime.UtcNow.Year;
        var hideSensitive = !_currentUser.CanSeeSalaries() && employee.Id != _currentUser.EmployeeId;

        var assets = await _dbContext.EmployeeAssets
            .AsNoTracking()
            .Where(a => a.EmployeeId == employee.Id)
            .OrderByDescending(a => a.AssignedDate)
            .Select(a => new EmployeeAssetDto(
                a.Id, a.EmployeeId, a.AssetCode, a.AssetName, a.Category,
                a.SerialNumber, a.AssignedDate, a.ReturnedDate, a.Status, a.Note))
            .ToListAsync(cancellationToken);

        var visibleContracts = employee.Contracts
            .Where(c => !isEmployeeOnly || employee.Id == _currentUser.EmployeeId)
            .OrderByDescending(c => c.StartDate)
            .Select(c => new EmployeeContractSummaryDto(
                c.Id, c.ContractNumber, c.ContractType, c.StartDate, c.EndDate,
                hideSensitive ? null : c.BaseSalary,
                hideSensitive ? null : c.AllowanceAmount,
                c.Status, hideSensitive ? null : c.FileUrl))
            .ToList();

        var countedCarry = await LeaveMath.CountedCarryAsync(
            _dbContext, employee.LeaveBalances.Where(lb => lb.Year == currentYear).ToList(),
            DateOnly.FromDateTime(VietnamTimeHelper.Now()), cancellationToken);

        return new Employee360Dto(
            employee.Id,
            employee.EmployeeCode,
            employee.FullName,
            employee.Email,
            employee.PhoneNumber,
            employee.DateOfBirth,
            employee.Gender,
            employee.IdentityCardNumber,
            employee.IdentityNumber ?? employee.IdentityCardNumber,
            employee.IdentityIssueDate,
            employee.IdentityIssuePlace,
            employee.EmergencyContactJson,
            employee.DependentsJson,
            employee.OnboardingChecklistJson,
            employee.FacePhotoUrl,
            FaceTemplates.IsRegistered(employee.FaceDescriptorJson),
            employee.FacePendingDescriptorJson is not null,
            hideSensitive ? null : employee.TaxCode,
            employee.SocialInsuranceNo,
            employee.DependentCount,
            employee.Address,
            employee.AvatarUrl,
            employee.DepartmentId,
            employee.Department.DepartmentName,
            employee.PositionId,
            employee.Position.PositionName,
            employee.ManagerId,
            employee.Manager?.FullName,
            employee.DefaultShiftId,
            employee.DefaultShift?.ShiftName,
            employee.HireDate,
            employee.OfficialDate,
            employee.TerminationDate,
            employee.Status,
            hideSensitive ? null : employee.BaseSalary,
            employee.EmploymentType,
            employee.SalaryType,
            hideSensitive ? null : employee.InsuranceSalary,
            employee.ProbationRate,
            hideSensitive ? null : employee.HourlyRate,
            employee.HasTaxCommitment08,
            hideSensitive ? null : employee.BankAccountNo,
            hideSensitive ? null : employee.BankName,
            employee.User?.Id,
            employee.User?.IsActive,
            employee.DirectReports
                .Where(r => r.Status != "Resigned")
                .Select(r => new EmployeeDirectReportDto(r.Id, r.EmployeeCode, r.FullName, r.Position.PositionName, r.Status))
                .ToList(),
            visibleContracts,
            employee.LeaveBalances
                .Where(lb => lb.Year == currentYear)
                .Select(lb => new EmployeeLeaveBalanceDto(
                    lb.Id, lb.LeaveType.LeaveTypeCode, lb.LeaveType.LeaveTypeName,
                    lb.Year, lb.TotalDays, lb.UsedDays, lb.PendingDays,
                    lb.TotalDays + countedCarry[lb.Id] - lb.UsedDays - lb.PendingDays))
                .ToList(),
            employee.Histories
                .OrderByDescending(h => h.EffectiveDate)
                .ThenByDescending(h => h.Id)
                .Select(h => new EmployeeHistoryDto(
                    h.Id, h.EmployeeId, h.EventType, h.EffectiveDate, h.OldValueJson, h.NewValueJson, h.Note, h.CreatedAt))
                .ToList(),
            null,
            assets
        );
    }

    public async Task<Employee360Dto> CreateAsync(CreateEmployeeRequest request, CancellationToken cancellationToken = default)
    {
        await ValidateEmployeeFieldsAsync(
            null,
            request.EmployeeCode,
            request.Email,
            request.PhoneNumber,
            request.IdentityNumber ?? request.IdentityCardNumber,
            request.DateOfBirth,
            request.HireDate,
            request.OfficialDate,
            request.BaseSalary,
            request.InsuranceSalary,
            cancellationToken);

        var employee = new Employee
        {
            EmployeeCode = request.EmployeeCode.Trim(),
            FullName = request.FullName.Trim(),
            Email = request.Email.Trim(),
            PhoneNumber = request.PhoneNumber?.Trim(),
            DateOfBirth = request.DateOfBirth,
            Gender = request.Gender,
            IdentityCardNumber = request.IdentityCardNumber?.Trim(),
            IdentityNumber = request.IdentityNumber?.Trim() ?? request.IdentityCardNumber?.Trim(),
            IdentityIssueDate = request.IdentityIssueDate,
            IdentityIssuePlace = request.IdentityIssuePlace?.Trim(),
            EmergencyContactJson = request.EmergencyContactJson,
            DependentsJson = request.DependentsJson,
            OnboardingChecklistJson = request.OnboardingChecklistJson ?? DefaultOnboardingChecklistJson(),
            TaxCode = request.TaxCode?.Trim(),
            SocialInsuranceNo = request.SocialInsuranceNo?.Trim(),
            DependentCount = request.DependentCount,
            Address = request.Address?.Trim(),
            DepartmentId = request.DepartmentId,
            PositionId = request.PositionId,
            ManagerId = request.ManagerId,
            DefaultShiftId = request.DefaultShiftId ?? 1,
            HireDate = request.HireDate,
            OfficialDate = request.OfficialDate,
            Status = request.Status,
            BaseSalary = request.BaseSalary,
            EmploymentType = string.IsNullOrWhiteSpace(request.EmploymentType) ? (request.Status == "Probation" ? "Probation" : "Official") : request.EmploymentType,
            SalaryType = string.IsNullOrWhiteSpace(request.SalaryType) ? "Gross" : request.SalaryType,
            InsuranceSalary = request.InsuranceSalary,
            ProbationRate = request.ProbationRate > 0 ? request.ProbationRate : 85.00m,
            HourlyRate = request.HourlyRate,
            HasTaxCommitment08 = request.HasTaxCommitment08,
            BankAccountNo = request.BankAccountNo?.Trim(),
            BankName = request.BankName?.Trim(),
            CreatedAt = DateTime.UtcNow
        };

        _dbContext.Employees.Add(employee);
        await _dbContext.SaveChangesAsync(cancellationToken);

        var leaveTypes = await _dbContext.LeaveTypes.AsNoTracking().Where(lt => lt.IsActive).ToListAsync(cancellationToken);
        var currentYear = DateTime.UtcNow.Year;
        foreach (var lt in leaveTypes)
        {
            _dbContext.LeaveBalances.Add(new LeaveBalance
            {
                EmployeeId = employee.Id,
                LeaveTypeId = lt.Id,
                Year = currentYear,
                TotalDays = lt.LeaveTypeCode == "ANNUAL" && employee.Status == "Probation" ? 0m : lt.DefaultDaysPerYear,
                UsedDays = 0m,
                PendingDays = 0m
            });
        }
        await _dbContext.SaveChangesAsync(cancellationToken);

        _dbContext.EmployeeHistories.Add(new EmployeeHistory
        {
            EmployeeId = employee.Id,
            EventType = "Hired",
            EffectiveDate = employee.HireDate,
            NewValueJson = JsonSerializer.Serialize(new { employee.DepartmentId, employee.PositionId, employee.Status, employee.BaseSalary }),
            Note = "Tiếp nhận nhân sự mới",
            CreatedBy = _currentUser.UserId,
            CreatedAt = DateTime.UtcNow
        });

        ProvisionedAccountDto? provisioned = null;
        if (request.AutoCreateAccount)
        {
            var existingUser = await _dbContext.Users.AnyAsync(u => u.Email == employee.Email, cancellationToken);
            if (!existingUser)
            {
                var roleId = request.RoleId ?? await _dbContext.Roles
                    .Where(r => r.RoleCode == "Employee")
                    .Select(r => r.Id)
                    .FirstOrDefaultAsync(cancellationToken);
                if (roleId == 0) roleId = 5;
                if (request.RoleId.HasValue && !_currentUser.Has(Permissions.SystemRolesManage)
                    && await _dbContext.Roles.AnyAsync(r => r.Id == roleId && r.RoleCode != "Employee", cancellationToken))
                    throw new ForbiddenException("Chỉ Quản trị hệ thống mới được gán vai trò. Hãy tạo tài khoản với vai trò Nhân viên.");

                var autoRules = _settingService is not null
                    ? await _settingService.GetAsync<AutomationRulesSettings>(SettingKeys.AutomationRules, cancellationToken)
                    : new AutomationRulesSettings();

                var tempPassword = $"Qtns@{Guid.NewGuid().ToString("N")[..6]}";
                var newUser = new User
                {
                    EmployeeId = employee.Id,
                    RoleId = roleId,
                    Email = employee.Email,
                    PasswordHash = BCrypt.Net.BCrypt.HashPassword(tempPassword, workFactor: 11),
                    IsActive = true,
                    MustChangePassword = autoRules.ForceChangePasswordFirstLogin,
                    CreatedAt = DateTime.UtcNow
                };
                _dbContext.Users.Add(newUser);
                await _dbContext.SaveChangesAsync(cancellationToken);

                if (_emailService is not null)
                {
                    await _emailService.SendEmailAsync(
                        employee.Email,
                        "[QTNSHRM] Thông tin tài khoản đăng nhập hệ thống",
                        $"<p>Xin chào <b>{employee.FullName}</b>,</p><p>Tài khoản của bạn đã được tạo:</p><p>Email: <b>{employee.Email}</b><br/>Mật khẩu tạm thời: <b>{tempPassword}</b></p><p>Vui lòng đổi mật khẩu ngay sau lần đăng nhập đầu tiên.</p>",
                        cancellationToken);
                }

                provisioned = new ProvisionedAccountDto(newUser.Id, newUser.Email, tempPassword, true);

                if (_chatService is not null)
                    await _chatService.SyncEmployeeDepartmentRoomAsync(newUser.Id, employee.FullName, null, employee.DepartmentId, cancellationToken);
            }
        }
        else
        {
            await _dbContext.SaveChangesAsync(cancellationToken);
        }

        if (_onboarding is not null)
            await _onboarding.StartOnboardingForNewHireAsync(employee.Id, _currentUser.UserId, cancellationToken);

        var dto = await GetByIdAsync(employee.Id, cancellationToken);
        return dto with { ProvisionedAccount = provisioned };
    }

    public async Task<Employee360Dto> UpdateAsync(int id, UpdateEmployeeRequest request, CancellationToken cancellationToken = default)
    {
        var employee = await _dbContext.Employees
            .Include(e => e.User)
            .FirstOrDefaultAsync(e => e.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy nhân viên mã {id}.");

        if (request.ManagerId == id)
            throw new BusinessValidationException("managerId", "Nhân viên không thể là quản lý trực tiếp của chính mình.");

        await EnsureNoManagerCycleAsync(id, request.ManagerId, cancellationToken);
        await ValidateEmployeeFieldsAsync(
            id,
            employee.EmployeeCode,
            employee.Email,
            request.PhoneNumber,
            request.IdentityNumber ?? request.IdentityCardNumber,
            request.DateOfBirth,
            employee.HireDate,
            request.OfficialDate,
            request.BaseSalary,
            request.InsuranceSalary,
            cancellationToken);

        var today = DateOnly.FromDateTime(VietnamTimeHelper.Now());
        var nowUtc = DateTime.UtcNow;

        var oldDepartmentId = employee.DepartmentId;
        if (employee.DepartmentId != request.DepartmentId)
        {
            _dbContext.EmployeeHistories.Add(new EmployeeHistory
            {
                EmployeeId = id,
                EventType = "Transferred",
                EffectiveDate = today,
                OldValueJson = JsonSerializer.Serialize(new { employee.DepartmentId }),
                NewValueJson = JsonSerializer.Serialize(new { request.DepartmentId }),
                Note = "Điều chuyển phòng ban",
                CreatedBy = _currentUser.UserId,
                CreatedAt = nowUtc
            });
        }

        if (employee.PositionId != request.PositionId)
        {
            _dbContext.EmployeeHistories.Add(new EmployeeHistory
            {
                EmployeeId = id,
                EventType = "Promoted",
                EffectiveDate = today,
                OldValueJson = JsonSerializer.Serialize(new { employee.PositionId }),
                NewValueJson = JsonSerializer.Serialize(new { request.PositionId }),
                Note = "Thay đổi chức danh / Bổ nhiệm",
                CreatedBy = _currentUser.UserId,
                CreatedAt = nowUtc
            });
        }

        if (employee.BaseSalary != request.BaseSalary)
        {
            _dbContext.EmployeeHistories.Add(new EmployeeHistory
            {
                EmployeeId = id,
                EventType = "SalaryChanged",
                EffectiveDate = today,
                OldValueJson = JsonSerializer.Serialize(new { employee.BaseSalary }),
                NewValueJson = JsonSerializer.Serialize(new { request.BaseSalary }),
                Note = "Điều chỉnh lương cơ bản",
                CreatedBy = _currentUser.UserId,
                CreatedAt = nowUtc
            });
        }

        if (!string.Equals(employee.Status, request.Status, StringComparison.OrdinalIgnoreCase))
        {
            var eventType = request.Status == "Official" ? "ProbationPassed"
                : request.Status == "Resigned" ? "Resigned" : "StatusChanged";
            _dbContext.EmployeeHistories.Add(new EmployeeHistory
            {
                EmployeeId = id,
                EventType = eventType,
                EffectiveDate = today,
                OldValueJson = JsonSerializer.Serialize(new { employee.Status }),
                NewValueJson = JsonSerializer.Serialize(new { request.Status }),
                Note = $"Cập nhật trạng thái: {employee.Status} → {request.Status}",
                CreatedBy = _currentUser.UserId,
                CreatedAt = nowUtc
            });
        }

        employee.FullName = request.FullName.Trim();
        employee.PhoneNumber = request.PhoneNumber?.Trim();
        employee.DateOfBirth = request.DateOfBirth;
        employee.Gender = request.Gender;
        employee.IdentityCardNumber = request.IdentityCardNumber?.Trim();
        employee.IdentityNumber = request.IdentityNumber?.Trim() ?? request.IdentityCardNumber?.Trim() ?? employee.IdentityNumber;
        employee.IdentityIssueDate = request.IdentityIssueDate ?? employee.IdentityIssueDate;
        employee.IdentityIssuePlace = request.IdentityIssuePlace?.Trim() ?? employee.IdentityIssuePlace;
        employee.EmergencyContactJson = request.EmergencyContactJson ?? employee.EmergencyContactJson;
        employee.DependentsJson = request.DependentsJson ?? employee.DependentsJson;
        employee.OnboardingChecklistJson = request.OnboardingChecklistJson ?? employee.OnboardingChecklistJson;
        employee.TaxCode = request.TaxCode?.Trim();
        employee.SocialInsuranceNo = request.SocialInsuranceNo?.Trim();
        employee.DependentCount = request.DependentCount;
        employee.Address = request.Address?.Trim();
        employee.DepartmentId = request.DepartmentId;
        employee.PositionId = request.PositionId;
        employee.ManagerId = request.ManagerId;
        employee.DefaultShiftId = request.DefaultShiftId;
        employee.OfficialDate = request.OfficialDate;
        employee.TerminationDate = request.TerminationDate;
        employee.Status = request.Status;
        employee.BaseSalary = request.BaseSalary;
        if (!string.IsNullOrWhiteSpace(request.EmploymentType))
            employee.EmploymentType = request.EmploymentType;
        if (!string.IsNullOrWhiteSpace(request.SalaryType))
            employee.SalaryType = request.SalaryType;
        employee.InsuranceSalary = request.InsuranceSalary;
        if (request.ProbationRate > 0)
            employee.ProbationRate = request.ProbationRate;
        employee.HourlyRate = request.HourlyRate;
        employee.HasTaxCommitment08 = request.HasTaxCommitment08;
        employee.BankAccountNo = request.BankAccountNo?.Trim();
        employee.BankName = request.BankName?.Trim();
        employee.UpdatedAt = nowUtc;

        var autoRules = _settingService is not null
            ? await _settingService.GetAsync<AutomationRulesSettings>(SettingKeys.AutomationRules, cancellationToken)
            : new AutomationRulesSettings();

        if (autoRules.AutoDisableAccountOnResign &&
            string.Equals(employee.Status, "Resigned", StringComparison.OrdinalIgnoreCase) &&
            employee.User is not null)
        {
            await EnsureNotLastActiveSuperAdminAsync(employee.User, cancellationToken);
            employee.User.IsActive = false;
            employee.User.TokenVersion++;
            employee.User.RefreshToken = null;
            employee.User.RefreshTokenExpiry = null;
            employee.User.UpdatedAt = nowUtc;
        }

        await _dbContext.SaveChangesAsync(cancellationToken);

        if (_chatService is not null && employee.User is not null && oldDepartmentId != request.DepartmentId)
            await _chatService.SyncEmployeeDepartmentRoomAsync(employee.User.Id, employee.FullName, oldDepartmentId, request.DepartmentId, cancellationToken);

        var dto = await GetByIdAsync(employee.Id, cancellationToken);

        if (string.Equals(employee.Status, "Resigned", StringComparison.OrdinalIgnoreCase))
        {
            var unreturned = (dto.Assets ?? Array.Empty<EmployeeAssetDto>())
                .Where(a => string.Equals(a.Status, "Assigned", StringComparison.OrdinalIgnoreCase))
                .ToList();
            if (unreturned.Count > 0)
            {
                return dto with { UnreturnedAssetWarnings = unreturned };
            }
        }

        return dto;
    }

    public async Task DeleteAsync(int id, CancellationToken cancellationToken = default)
    {
        var employee = await _dbContext.Employees
            .Include(e => e.User)
            .FirstOrDefaultAsync(e => e.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy nhân viên mã {id}.");

        var today = DateOnly.FromDateTime(VietnamTimeHelper.Now());
        employee.Status = "Resigned";
        employee.TerminationDate ??= today;
        employee.UpdatedAt = DateTime.UtcNow;

        if (employee.User is not null)
        {
            await EnsureNotLastActiveSuperAdminAsync(employee.User, cancellationToken);
            employee.User.IsActive = false;
            employee.User.TokenVersion++;
            employee.User.RefreshToken = null;
            employee.User.RefreshTokenExpiry = null;
            employee.User.UpdatedAt = DateTime.UtcNow;
        }

        _dbContext.EmployeeHistories.Add(new EmployeeHistory
        {
            EmployeeId = id,
            EventType = "Resigned",
            EffectiveDate = today,
            NewValueJson = JsonSerializer.Serialize(new { Status = "Resigned" }),
            Note = "Nghỉ việc / Vô hiệu hóa tài khoản",
            CreatedBy = _currentUser.UserId,
            CreatedAt = DateTime.UtcNow
        });

        await _dbContext.SaveChangesAsync(cancellationToken);
    }

    private async Task ValidateEmployeeFieldsAsync(
        int? excludeEmployeeId,
        string employeeCode,
        string email,
        string? phoneNumber,
        string? identityNumber,
        DateOnly? dateOfBirth,
        DateOnly hireDate,
        DateOnly? officialDate,
        decimal baseSalary,
        decimal? insuranceSalary,
        CancellationToken ct)
    {
        var today = DateOnly.FromDateTime(VietnamTimeHelper.Now());
        if (dateOfBirth.HasValue)
        {
            if (dateOfBirth.Value > today || dateOfBirth.Value > today.AddYears(-18))
                throw new BusinessValidationException("dateOfBirth", "Nhân viên phải đủ từ 18 tuổi trở lên và ngày sinh không được ở tương lai.");
        }

        var trimmedEmail = (email ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(trimmedEmail) || !System.Net.Mail.MailAddress.TryCreate(trimmedEmail, out _))
            throw new BusinessValidationException("email", "Email không đúng định dạng.");

        if (!string.IsNullOrWhiteSpace(phoneNumber) && !System.Text.RegularExpressions.Regex.IsMatch(phoneNumber.Trim(), @"^0\d{9}$"))
            throw new BusinessValidationException("phoneNumber", "Số điện thoại phải gồm đúng 10 chữ số Việt Nam.");

        if (!string.IsNullOrWhiteSpace(identityNumber) && !System.Text.RegularExpressions.Regex.IsMatch(identityNumber.Trim(), @"^\d{12}$"))
            throw new BusinessValidationException("identityNumber", "CCCD/CMND phải gồm đúng 12 chữ số.");

        if (baseSalary < 0 || (insuranceSalary.HasValue && insuranceSalary.Value < 0))
            throw new BusinessValidationException("baseSalary", "Lương cơ bản và lương đóng BHXH phải >= 0.");

        if (insuranceSalary.HasValue && insuranceSalary.Value > baseSalary)
            throw new BusinessValidationException("insuranceSalary", "Lương đóng BHXH không được vượt quá lương cơ bản.");

        if (officialDate.HasValue && officialDate.Value <= hireDate)
            throw new BusinessValidationException("officialDate", "Ngày kết thúc thử việc/chính thức phải sau ngày nhận việc.");

        var trimmedCode = (employeeCode ?? string.Empty).Trim();
        if (!excludeEmployeeId.HasValue && await _dbContext.Employees.AnyAsync(e => e.EmployeeCode == trimmedCode, ct))
            throw new BusinessValidationException("employeeCode", $"Mã nhân viên '{trimmedCode}' đã tồn tại.");

        if (await _dbContext.Employees.AnyAsync(e => e.Email == trimmedEmail && (!excludeEmployeeId.HasValue || e.Id != excludeEmployeeId.Value), ct))
            throw new BusinessValidationException("email", $"Email '{trimmedEmail}' đã tồn tại.");

        if (!string.IsNullOrWhiteSpace(identityNumber))
        {
            var idNum = identityNumber.Trim();
            if (await _dbContext.Employees.AnyAsync(e =>
                (e.IdentityNumber == idNum || e.IdentityCardNumber == idNum) &&
                (!excludeEmployeeId.HasValue || e.Id != excludeEmployeeId.Value), ct))
                throw new BusinessValidationException("identityNumber", "Số CCCD/CMND đã tồn tại.");
        }
    }

    private async Task EnsureNoManagerCycleAsync(int employeeId, int? managerId, CancellationToken ct)
    {
        var visited = new HashSet<int> { employeeId };
        var cursor = managerId;
        while (cursor.HasValue)
        {
            if (!visited.Add(cursor.Value))
                throw new BusinessValidationException("managerId", "Không thể thiết lập vòng lặp quản lý trực tiếp.");
            cursor = await _dbContext.Employees.AsNoTracking()
                .Where(e => e.Id == cursor.Value)
                .Select(e => e.ManagerId)
                .FirstOrDefaultAsync(ct);
        }
    }

    private async Task EnsureNotLastActiveSuperAdminAsync(User user, CancellationToken ct)
    {
        var account = await _dbContext.Users.AsNoTracking().Include(u => u.Role).FirstAsync(u => u.Id == user.Id, ct);
        var access = await UserAccessResolver.ResolveAsync(_dbContext, account, ct);
        if (access.PrimaryRole != UserAccessResolver.SuperAdmin && !access.Permissions.Contains(Permissions.SystemRolesManage)) return;
        if (!await UserAccessResolver.HasAnotherAdminAsync(_dbContext, user.Id, ct))
            throw new BusinessValidationException("userId", "Không thể khóa hoặc xóa tài khoản quản trị duy nhất đang hoạt động.");
    }

    public async Task<Employee360Dto> RegisterFaceAsync(int id, RegisterFaceRequest request, CancellationToken cancellationToken = default)
    {
        var isPrivileged = _currentUser.IsHr();
        if (!isPrivileged && _currentUser.EmployeeId != id)
            throw new ForbiddenException("Bạn chỉ có thể đăng ký khuôn mặt cho chính mình.");

        if (request.Shots is not { Length: FaceTemplates.RequiredAngles })
            throw new AppException("Cần chụp đủ các góc nhìn thẳng, quay trái và quay phải. Vui lòng chụp lại.");
        var faces = _faces ?? throw new InvalidOperationException("Chưa cấu hình bộ nhận diện khuôn mặt.");
        var photos = request.Shots.Select(s => FacePhotos.Decode(s.PhotoBase64)).ToArray();
        var angles = photos.Select((photo, i) => faces.Describe(photo, request.Shots[i].Box)).ToArray();
        if (angles.Skip(1).Any(a => FaceTemplates.Distance(angles[0], a) > FaceTemplates.SamePersonDistance))
            throw new AppException("Các góc chụp không khớp là cùng một người. Vui lòng chụp lại.");

        var employee = await _dbContext.Employees.FirstOrDefaultAsync(e => e.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy nhân viên mã {id}.");

        var others = await _dbContext.Employees.AsNoTracking()
            .Where(e => e.Id != id && e.FaceDescriptorJson != null)
            .Select(e => new { e.FullName, e.EmployeeCode, e.FaceDescriptorJson })
            .ToListAsync(cancellationToken);
        var duplicate = others.FirstOrDefault(o => FaceTemplates.Parse(o.FaceDescriptorJson)
            .Any(t => FaceTemplates.Distance(angles[0], t) < FaceTemplates.DuplicateDistance));
        if (duplicate is not null)
            throw new AppException(isPrivileged
                ? $"Khuôn mặt này trùng với {duplicate.FullName} ({duplicate.EmployeeCode})."
                : "Khuôn mặt này trùng với một nhân viên khác. Vui lòng liên hệ bộ phận Nhân sự.");

        employee.FacePendingPhotoUrl = _env is null
            ? $"/uploads/faces/{Guid.NewGuid():N}.jpg"
            : await FacePhotos.SaveAsync(photos[0], _env, "faces", $"face_{id}", cancellationToken);
        employee.FacePendingDescriptorJson = JsonSerializer.Serialize(angles);
        employee.FaceReviewNote = null;
        employee.UpdatedAt = DateTime.UtcNow;
        if (isPrivileged && _currentUser.EmployeeId != id) UsePendingFace(employee);
        else await NotifyFaceReviewersAsync(employee, cancellationToken);
        await _dbContext.SaveChangesAsync(cancellationToken);

        return await GetByIdAsync(id, cancellationToken);
    }

    private static void UsePendingFace(Employee employee)
    {
        employee.FacePhotoUrl = employee.FacePendingPhotoUrl;
        employee.FaceDescriptorJson = employee.FacePendingDescriptorJson;
        employee.FacePendingPhotoUrl = null;
        employee.FacePendingDescriptorJson = null;
    }

    private async Task NotifyFaceReviewersAsync(Employee employee, CancellationToken cancellationToken)
    {
        // Không ai được duyệt ảnh của chính mình, nên nếu chỉ có một người làm Nhân sự thì báo cho quản trị viên.
        var others = _dbContext.Users.AsNoTracking().Where(u => u.IsActive && u.EmployeeId != employee.Id);
        var userIds = await others.InRole("HR").Select(u => u.Id).ToListAsync(cancellationToken);
        if (userIds.Count == 0) userIds = await others.InRole(UserAccessResolver.SuperAdmin).Select(u => u.Id).ToListAsync(cancellationToken);
        foreach (var userId in userIds)
            AddFaceNotification(userId, employee.Id, "Ảnh khuôn mặt chờ duyệt",
                $"{employee.FullName} ({employee.EmployeeCode}) vừa gửi ảnh khuôn mặt chấm công.", "/hr/documents");
    }

    private void AddFaceNotification(int userId, int employeeId, string title, string message, string url) =>
        _dbContext.Notifications.Add(new Notification
        {
            UserId = userId,
            Title = title,
            Message = message,
            Type = "FaceReview",
            ReferenceId = employeeId,
            ActionUrl = url,
            CreatedAt = DateTime.UtcNow
        });

    public async Task<IReadOnlyList<FaceReviewItemDto>> GetFaceReviewsAsync(CancellationToken cancellationToken = default) =>
        await _dbContext.Employees.AsNoTracking()
            .Where(e => e.FacePendingDescriptorJson != null && e.FacePendingPhotoUrl != null && e.Id != _currentUser.EmployeeId)
            .OrderBy(e => e.UpdatedAt)
            .Select(e => new FaceReviewItemDto(
                e.Id, e.EmployeeCode, e.FullName, e.Department.DepartmentName, e.AvatarUrl, e.FacePendingPhotoUrl!, e.FacePhotoUrl))
            .ToListAsync(cancellationToken);

    public async Task ReviewFaceAsync(int id, ReviewFaceRequest request, CancellationToken cancellationToken = default)
    {
        if (!_currentUser.IsHr()) throw new ForbiddenException("Chỉ Nhân sự được duyệt ảnh khuôn mặt.");
        if (_currentUser.EmployeeId == id) throw new ForbiddenException("Bạn không thể tự duyệt ảnh khuôn mặt của mình.");
        var note = request.Note?.Trim();
        if (!request.Approve && string.IsNullOrEmpty(note))
            throw new BusinessValidationException("note", "Vui lòng nhập lý do từ chối để nhân viên biết cách chụp lại.");
        if (note?.Length > 300) throw new BusinessValidationException("note", "Lý do tối đa 300 ký tự.");

        var employee = await _dbContext.Employees.FirstOrDefaultAsync(e => e.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy nhân viên mã {id}.");
        if (employee.FacePendingPhotoUrl is null || request.PhotoUrl.Split('?')[0] != employee.FacePendingPhotoUrl)
            throw new AppException("Ảnh này đã được xử lý hoặc nhân viên vừa gửi ảnh khác. Vui lòng làm mới danh sách.");

        if (request.Approve) UsePendingFace(employee);
        else
        {
            employee.FacePendingPhotoUrl = null;
            employee.FacePendingDescriptorJson = null;
        }
        employee.FaceReviewNote = request.Approve ? null : note;
        employee.UpdatedAt = DateTime.UtcNow;

        var userId = await _dbContext.Users.Where(u => u.EmployeeId == id).Select(u => u.Id).FirstOrDefaultAsync(cancellationToken);
        if (userId > 0)
            AddFaceNotification(userId, id,
                request.Approve ? "Ảnh khuôn mặt đã được duyệt" : "Ảnh khuôn mặt bị từ chối",
                request.Approve ? "Bạn có thể dùng khuôn mặt để chấm công." : $"Lý do: {note}. Vui lòng chụp lại.",
                "/profile#face-registration");
        await _dbContext.SaveChangesAsync(cancellationToken);
    }

    public async Task<string?> SetAvatarAsync(int id, IFormFile? file, CancellationToken cancellationToken = default)
    {
        if (!_currentUser.IsHr() && _currentUser.EmployeeId != id)
            throw new ForbiddenException("Bạn chỉ có thể đổi ảnh đại diện của chính mình.");

        var employee = await _dbContext.Employees.FirstOrDefaultAsync(e => e.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy nhân viên mã {id}.");

        var webRoot = _env?.WebRootPath ?? Path.Combine(_env?.ContentRootPath ?? AppContext.BaseDirectory, "wwwroot");
        var oldUrl = employee.AvatarUrl;
        employee.AvatarUrl = file is null ? null : await ImageFiles.SaveAsync(file, webRoot, cancellationToken);
        employee.UpdatedAt = DateTime.UtcNow;
        await _dbContext.SaveChangesAsync(cancellationToken);
        ImageFiles.TryDelete(oldUrl, webRoot);
        return employee.AvatarUrl;
    }

    public async Task<FaceRegistrationStatusDto> GetMyFaceStatusAsync(CancellationToken cancellationToken = default)
    {
        var empId = _currentUser.EmployeeId
            ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");

        var employee = await _dbContext.Employees
            .AsNoTracking()
            .Where(e => e.Id == empId)
            .Select(e => new { e.FaceDescriptorJson, e.FacePhotoUrl, e.FacePendingPhotoUrl, e.FaceReviewNote })
            .FirstOrDefaultAsync(cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy hồ sơ nhân viên.");

        return new FaceRegistrationStatusDto(
            FaceTemplates.IsRegistered(employee.FaceDescriptorJson),
            employee.FacePhotoUrl,
            employee.FacePendingPhotoUrl,
            employee.FaceReviewNote);
    }

    public async Task<Employee360Dto> UpdateChecklistAsync(int id, UpdateChecklistRequest request, CancellationToken cancellationToken = default)
    {
        var employee = await _dbContext.Employees.FirstOrDefaultAsync(e => e.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy nhân viên mã {id}.");

        employee.OnboardingChecklistJson = request.OnboardingChecklistJson;
        employee.UpdatedAt = DateTime.UtcNow;
        await _dbContext.SaveChangesAsync(cancellationToken);

        return await GetByIdAsync(id, cancellationToken);
    }

    private static string DefaultOnboardingChecklistJson() => JsonSerializer.Serialize(new[]
    {
        new { id = "doc_id", group = "Onboarding", title = "Thu hồ sơ cá nhân & CCCD", completed = false },
        new { id = "contract", group = "Onboarding", title = "Ký hợp đồng thử việc / chính thức", completed = false },
        new { id = "account", group = "Onboarding", title = "Cấp email & tài khoản nội bộ", completed = false },
        new { id = "device", group = "Onboarding", title = "Bàn giao máy tính xách tay & thiết bị làm việc", completed = false },
        new { id = "face", group = "Onboarding", title = "Đăng ký khuôn mặt chấm công", completed = false },
        new { id = "handover", group = "Offboarding", title = "Bàn giao công việc & tài liệu", completed = false },
        new { id = "revoke", group = "Offboarding", title = "Thu hồi thiết bị & khóa tài khoản", completed = false }
    });

    private async Task<HashSet<int>> GetManagedDepartmentIdsAsync(CancellationToken cancellationToken)
    {
        if (!_currentUser.EmployeeId.HasValue)
            return new HashSet<int>();

        var allDepts = await _dbContext.Departments
            .AsNoTracking()
            .Select(d => new { d.Id, d.ParentId, d.ManagerId })
            .ToListAsync(cancellationToken);

        var result = new HashSet<int>();
        var queue = new Queue<int>(allDepts.Where(d => d.ManagerId == _currentUser.EmployeeId.Value).Select(d => d.Id));

        while (queue.Count > 0)
        {
            var current = queue.Dequeue();
            if (!result.Add(current)) continue;

            foreach (var child in allDepts.Where(d => d.ParentId == current))
            {
                queue.Enqueue(child.Id);
            }
        }

        return result;
    }

    private string GetEffectiveDataScope()
    {
        var scope = _currentUser.DataScope;
        if (!string.IsNullOrWhiteSpace(scope))
            return scope.Trim();

        // Tương thích token cũ chưa có claim DataScope
        var role = _currentUser.Role ?? string.Empty;
        if (role.Equals("Employee", StringComparison.OrdinalIgnoreCase)) return "Self";
        if (role.Equals("Manager", StringComparison.OrdinalIgnoreCase)) return "DepartmentSubtree";
        return "All";
    }

    public async Task<IReadOnlyList<EmployeeAssetDto>> GetAssetsAsync(int employeeId, CancellationToken cancellationToken = default)
    {
        return await _dbContext.EmployeeAssets
            .AsNoTracking()
            .Where(a => a.EmployeeId == employeeId)
            .OrderByDescending(a => a.AssignedDate)
            .Select(a => new EmployeeAssetDto(
                a.Id, a.EmployeeId, a.AssetCode, a.AssetName, a.Category,
                a.SerialNumber, a.AssignedDate, a.ReturnedDate, a.Status, a.Note))
            .ToListAsync(cancellationToken);
    }

    public async Task<EmployeeAssetDto> CreateAssetAsync(int employeeId, UpsertEmployeeAssetRequest request, CancellationToken cancellationToken = default)
    {
        if (!await _dbContext.Employees.AnyAsync(e => e.Id == employeeId, cancellationToken))
            throw new NotFoundException($"Không tìm thấy nhân viên mã {employeeId}.");

        var entity = new EmployeeAsset
        {
            EmployeeId = employeeId,
            AssetCode = request.AssetCode.Trim(),
            AssetName = request.AssetName.Trim(),
            Category = string.IsNullOrWhiteSpace(request.Category) ? "Laptop" : request.Category.Trim(),
            SerialNumber = request.SerialNumber?.Trim(),
            AssignedDate = request.AssignedDate,
            ReturnedDate = request.ReturnedDate,
            Status = string.IsNullOrWhiteSpace(request.Status) ? "Assigned" : request.Status.Trim(),
            Note = request.Note?.Trim(),
            CreatedAt = DateTime.UtcNow
        };
        _dbContext.EmployeeAssets.Add(entity);
        await _dbContext.SaveChangesAsync(cancellationToken);

        return new EmployeeAssetDto(
            entity.Id, entity.EmployeeId, entity.AssetCode, entity.AssetName, entity.Category,
            entity.SerialNumber, entity.AssignedDate, entity.ReturnedDate, entity.Status, entity.Note);
    }

    public async Task<EmployeeAssetDto> UpdateAssetAsync(int employeeId, int assetId, UpsertEmployeeAssetRequest request, CancellationToken cancellationToken = default)
    {
        var entity = await _dbContext.EmployeeAssets
            .FirstOrDefaultAsync(a => a.Id == assetId && a.EmployeeId == employeeId, cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy tài sản của nhân viên.");

        entity.AssetCode = request.AssetCode.Trim();
        entity.AssetName = request.AssetName.Trim();
        entity.Category = string.IsNullOrWhiteSpace(request.Category) ? entity.Category : request.Category.Trim();
        entity.SerialNumber = request.SerialNumber?.Trim();
        entity.AssignedDate = request.AssignedDate;
        entity.ReturnedDate = request.ReturnedDate;
        entity.Status = string.IsNullOrWhiteSpace(request.Status) ? entity.Status : request.Status.Trim();
        if (entity.Status == "Returned" && !entity.ReturnedDate.HasValue)
            entity.ReturnedDate = DateOnly.FromDateTime(VietnamTimeHelper.Now());
        entity.Note = request.Note?.Trim();
        entity.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);
        return new EmployeeAssetDto(
            entity.Id, entity.EmployeeId, entity.AssetCode, entity.AssetName, entity.Category,
            entity.SerialNumber, entity.AssignedDate, entity.ReturnedDate, entity.Status, entity.Note);
    }

    public async Task DeleteAssetAsync(int employeeId, int assetId, CancellationToken cancellationToken = default)
    {
        var entity = await _dbContext.EmployeeAssets
            .FirstOrDefaultAsync(a => a.Id == assetId && a.EmployeeId == employeeId, cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy tài sản của nhân viên.");

        _dbContext.EmployeeAssets.Remove(entity);
        await _dbContext.SaveChangesAsync(cancellationToken);
    }

    private async Task<HashSet<int>> GetSubtreeDepartmentIdsAsync(int rootDeptId, CancellationToken cancellationToken)
    {
        var allDepts = await _dbContext.Departments
            .AsNoTracking()
            .Select(d => new { d.Id, d.ParentId })
            .ToListAsync(cancellationToken);

        var result = new HashSet<int>();
        var queue = new Queue<int>();
        queue.Enqueue(rootDeptId);

        while (queue.Count > 0)
        {
            var current = queue.Dequeue();
            if (!result.Add(current)) continue;

            foreach (var child in allDepts.Where(d => d.ParentId == current))
            {
                queue.Enqueue(child.Id);
            }
        }

        return result;
    }
}
