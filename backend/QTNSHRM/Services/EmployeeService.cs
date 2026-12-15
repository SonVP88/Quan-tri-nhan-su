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
        CancellationToken cancellationToken = default);

    Task<Employee360Dto> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<Employee360Dto> CreateAsync(CreateEmployeeRequest request, CancellationToken cancellationToken = default);
    Task<Employee360Dto> UpdateAsync(int id, UpdateEmployeeRequest request, CancellationToken cancellationToken = default);
    Task DeleteAsync(int id, CancellationToken cancellationToken = default);
}

public class EmployeeService : IEmployeeService
{
    private readonly QTNSHRMDbContext _dbContext;
    private readonly ICurrentUserProvider _currentUser;

    public EmployeeService(QTNSHRMDbContext dbContext, ICurrentUserProvider currentUser)
    {
        _dbContext = dbContext;
        _currentUser = currentUser;
    }

    public async Task<PagedResult<EmployeeListDto>> GetPagedAsync(
        int page,
        int pageSize,
        string? search,
        int? departmentId,
        string? status,
        CancellationToken cancellationToken = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var isManagerOnly = string.Equals(_currentUser.Role, "Manager", StringComparison.OrdinalIgnoreCase);

        var query = _dbContext.Employees
            .AsNoTracking()
            .Include(e => e.Department)
            .Include(e => e.Position)
            .Include(e => e.Manager)
            .AsQueryable();

        if (isManagerOnly)
        {
            var managedDeptIds = await GetManagedDepartmentIdsAsync(cancellationToken);
            var empId = _currentUser.EmployeeId;
            query = query.Where(e =>
                managedDeptIds.Contains(e.DepartmentId) ||
                (empId.HasValue && (e.ManagerId == empId.Value || e.Id == empId.Value)));
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(e =>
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

        var totalCount = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderBy(e => e.EmployeeCode)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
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
                isManagerOnly ? null : e.BaseSalary
            ))
            .ToListAsync(cancellationToken);

        return new PagedResult<EmployeeListDto>
        {
            Items = items,
            Page = page,
            PageSize = pageSize,
            TotalCount = totalCount
        };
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
            .Include(e => e.LeaveBalances)
                .ThenInclude(lb => lb.LeaveType)
            .FirstOrDefaultAsync(e => e.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy nhân viên với Id = {id}.");

        var isManagerOnly = string.Equals(_currentUser.Role, "Manager", StringComparison.OrdinalIgnoreCase);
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
        var hideSalary = isManagerOnly;

        return new Employee360Dto(
            employee.Id,
            employee.EmployeeCode,
            employee.FullName,
            employee.Email,
            employee.PhoneNumber,
            employee.DateOfBirth,
            employee.Gender,
            employee.IdentityCardNumber,
            employee.TaxCode,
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
            hideSalary ? null : employee.BaseSalary,
            hideSalary ? null : employee.BankAccountNo,
            hideSalary ? null : employee.BankName,
            employee.DirectReports
                .Where(r => r.Status != "Resigned")
                .Select(r => new EmployeeDirectReportDto(r.Id, r.EmployeeCode, r.FullName, r.Position.PositionName, r.Status))
                .ToList(),
            employee.Contracts
                .OrderByDescending(c => c.StartDate)
                .Select(c => new EmployeeContractSummaryDto(
                    c.Id, c.ContractNumber, c.ContractType, c.StartDate, c.EndDate,
                    hideSalary ? null : c.BaseSalary,
                    hideSalary ? null : c.AllowanceAmount,
                    c.Status, c.FileUrl))
                .ToList(),
            employee.LeaveBalances
                .Where(lb => lb.Year == currentYear)
                .Select(lb => new EmployeeLeaveBalanceDto(
                    lb.Id, lb.LeaveType.LeaveTypeCode, lb.LeaveType.LeaveTypeName,
                    lb.Year, lb.TotalDays, lb.UsedDays, lb.PendingDays, lb.RemainingDays))
                .ToList()
        );
    }

    public async Task<Employee360Dto> CreateAsync(CreateEmployeeRequest request, CancellationToken cancellationToken = default)
    {
        if (await _dbContext.Employees.AnyAsync(e => e.EmployeeCode == request.EmployeeCode.Trim(), cancellationToken))
            throw new AppException($"Mã nhân viên '{request.EmployeeCode}' đã tồn tại.", 409);

        if (await _dbContext.Employees.AnyAsync(e => e.Email == request.Email.Trim(), cancellationToken))
            throw new AppException($"Email '{request.Email}' đã tồn tại.", 409);

        var employee = new Employee
        {
            EmployeeCode = request.EmployeeCode.Trim(),
            FullName = request.FullName.Trim(),
            Email = request.Email.Trim(),
            PhoneNumber = request.PhoneNumber?.Trim(),
            DateOfBirth = request.DateOfBirth,
            Gender = request.Gender,
            IdentityCardNumber = request.IdentityCardNumber?.Trim(),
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

        return await GetByIdAsync(employee.Id, cancellationToken);
    }

    public async Task<Employee360Dto> UpdateAsync(int id, UpdateEmployeeRequest request, CancellationToken cancellationToken = default)
    {
        var employee = await _dbContext.Employees.FirstOrDefaultAsync(e => e.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy nhân viên với Id = {id}.");

        if (request.ManagerId == id)
            throw new AppException("Nhân viên không thể là quản lý trực tiếp của chính mình.");

        employee.FullName = request.FullName.Trim();
        employee.PhoneNumber = request.PhoneNumber?.Trim();
        employee.DateOfBirth = request.DateOfBirth;
        employee.Gender = request.Gender;
        employee.IdentityCardNumber = request.IdentityCardNumber?.Trim();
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
        employee.BankAccountNo = request.BankAccountNo?.Trim();
        employee.BankName = request.BankName?.Trim();
        employee.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);
        return await GetByIdAsync(employee.Id, cancellationToken);
    }

    public async Task DeleteAsync(int id, CancellationToken cancellationToken = default)
    {
        var employee = await _dbContext.Employees.FirstOrDefaultAsync(e => e.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy nhân viên với Id = {id}.");

        employee.Status = "Resigned";
        employee.TerminationDate ??= DateOnly.FromDateTime(DateTime.UtcNow);
        employee.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);
    }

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

