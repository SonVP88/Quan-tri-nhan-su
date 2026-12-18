using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Models;

namespace QTNSHRM.Services;

public interface IDepartmentService
{
    Task<IReadOnlyList<DepartmentDto>> GetAllAsync(CancellationToken cancellationToken = default);
    Task<IReadOnlyList<DepartmentTreeDto>> GetTreeAsync(CancellationToken cancellationToken = default);
    Task<DepartmentDto> GetByIdAsync(int id, CancellationToken cancellationToken = default);
    Task<DepartmentDto> CreateAsync(CreateDepartmentRequest request, CancellationToken cancellationToken = default);
    Task<DepartmentDto> UpdateAsync(int id, UpdateDepartmentRequest request, CancellationToken cancellationToken = default);
    Task DeleteAsync(int id, CancellationToken cancellationToken = default);
}

public class DepartmentService : IDepartmentService
{
    private readonly QTNSHRMDbContext _dbContext;
    private readonly IChatService? _chatService;

    public DepartmentService(QTNSHRMDbContext dbContext, IChatService? chatService = null)
    {
        _dbContext = dbContext;
        _chatService = chatService;
    }

    public async Task<IReadOnlyList<DepartmentDto>> GetAllAsync(CancellationToken cancellationToken = default)
    {
        var departments = await _dbContext.Departments
            .AsNoTracking()
            .Include(d => d.Parent)
            .Include(d => d.Manager)
            .OrderBy(d => d.Level)
            .ThenBy(d => d.SortOrder)
            .ToListAsync(cancellationToken);

        var empCounts = await _dbContext.Employees
            .AsNoTracking()
            .Where(e => e.Status != "Resigned")
            .GroupBy(e => e.DepartmentId)
            .Select(g => new { DepartmentId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.DepartmentId, x => x.Count, cancellationToken);

        return departments.Select(d => new DepartmentDto(
            d.Id,
            d.DepartmentCode,
            d.DepartmentName,
            d.ParentId,
            d.Parent?.DepartmentName,
            d.ManagerId,
            d.Manager?.FullName,
            d.Manager?.EmployeeCode,
            d.Level,
            d.SortOrder,
            d.IsActive,
            empCounts.GetValueOrDefault(d.Id, 0)
        )).ToList();
    }

    public async Task<IReadOnlyList<DepartmentTreeDto>> GetTreeAsync(CancellationToken cancellationToken = default)
    {
        var departments = await _dbContext.Departments
            .AsNoTracking()
            .Include(d => d.Manager)
            .Where(d => d.IsActive)
            .OrderBy(d => d.Level)
            .ThenBy(d => d.SortOrder)
            .ToListAsync(cancellationToken);

        var empCounts = await _dbContext.Employees
            .AsNoTracking()
            .Where(e => e.Status != "Resigned")
            .GroupBy(e => e.DepartmentId)
            .Select(g => new { DepartmentId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.DepartmentId, x => x.Count, cancellationToken);

        var lookup = departments.ToDictionary(
            d => d.Id,
            d => new DepartmentTreeDto
            {
                Id = d.Id,
                DepartmentCode = d.DepartmentCode,
                DepartmentName = d.DepartmentName,
                ParentId = d.ParentId,
                ManagerId = d.ManagerId,
                ManagerName = d.Manager?.FullName,
                ManagerCode = d.Manager?.EmployeeCode,
                Level = d.Level,
                SortOrder = d.SortOrder,
                DirectEmployeeCount = empCounts.GetValueOrDefault(d.Id, 0)
            });

        var roots = new List<DepartmentTreeDto>();
        foreach (var node in lookup.Values)
        {
            if (node.ParentId.HasValue && lookup.TryGetValue(node.ParentId.Value, out var parent))
            {
                parent.Children.Add(node);
            }
            else
            {
                roots.Add(node);
            }
        }

        foreach (var root in roots)
        {
            ComputeTotalEmployees(root);
        }

        return roots;
    }

    public async Task<DepartmentDto> GetByIdAsync(int id, CancellationToken cancellationToken = default)
    {
        var d = await _dbContext.Departments
            .AsNoTracking()
            .Include(x => x.Parent)
            .Include(x => x.Manager)
            .FirstOrDefaultAsync(x => x.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy phòng ban với Id = {id}.");

        var empCount = await _dbContext.Employees
            .CountAsync(e => e.DepartmentId == id && e.Status != "Resigned", cancellationToken);

        return new DepartmentDto(
            d.Id, d.DepartmentCode, d.DepartmentName, d.ParentId, d.Parent?.DepartmentName,
            d.ManagerId, d.Manager?.FullName, d.Manager?.EmployeeCode, d.Level, d.SortOrder, d.IsActive, empCount
        );
    }

    public async Task<DepartmentDto> CreateAsync(CreateDepartmentRequest request, CancellationToken cancellationToken = default)
    {
        var exists = await _dbContext.Departments.AnyAsync(d => d.DepartmentCode == request.DepartmentCode.Trim(), cancellationToken);
        if (exists)
            throw new AppException($"Mã phòng ban '{request.DepartmentCode}' đã tồn tại.", 409);

        int level = 1;
        if (request.ParentId.HasValue)
        {
            var parent = await _dbContext.Departments.FindAsync(new object[] { request.ParentId.Value }, cancellationToken)
                ?? throw new NotFoundException("Phòng ban cha không tồn tại.");
            level = parent.Level + 1;
        }

        var entity = new Department
        {
            DepartmentCode = request.DepartmentCode.Trim(),
            DepartmentName = request.DepartmentName.Trim(),
            ParentId = request.ParentId,
            ManagerId = request.ManagerId,
            Level = level,
            SortOrder = request.SortOrder,
            IsActive = true,
            CreatedAt = DateTime.UtcNow
        };

        _dbContext.Departments.Add(entity);
        await _dbContext.SaveChangesAsync(cancellationToken);

        if (_chatService is not null)
            await _chatService.EnsureDepartmentRoomAsync(entity.Id, entity.DepartmentName, null, cancellationToken);

        return await GetByIdAsync(entity.Id, cancellationToken);
    }

    public async Task<DepartmentDto> UpdateAsync(int id, UpdateDepartmentRequest request, CancellationToken cancellationToken = default)
    {
        var entity = await _dbContext.Departments.FirstOrDefaultAsync(d => d.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy phòng ban với Id = {id}.");

        if (request.ParentId == id)
            throw new BusinessValidationException("parentId", "Phòng ban không thể là cha của chính nó.");

        int level = 1;
        if (request.ParentId.HasValue)
        {
            var visited = new HashSet<int> { id };
            int? cursor = request.ParentId;
            while (cursor.HasValue)
            {
                if (!visited.Add(cursor.Value))
                    throw new BusinessValidationException("parentId", "Không thể chọn phòng ban con làm phòng ban cha.");
                cursor = await _dbContext.Departments.AsNoTracking()
                    .Where(d => d.Id == cursor.Value)
                    .Select(d => d.ParentId)
                    .FirstOrDefaultAsync(cancellationToken);
            }

            var parent = await _dbContext.Departments.FindAsync(new object[] { request.ParentId.Value }, cancellationToken)
                ?? throw new NotFoundException("Phòng ban cha không tồn tại.");
            level = parent.Level + 1;
        }

        entity.DepartmentName = request.DepartmentName.Trim();
        entity.ParentId = request.ParentId;
        entity.ManagerId = request.ManagerId;
        entity.Level = level;
        entity.SortOrder = request.SortOrder;
        entity.IsActive = request.IsActive;
        entity.UpdatedAt = DateTime.UtcNow;

        await _dbContext.SaveChangesAsync(cancellationToken);
        return await GetByIdAsync(entity.Id, cancellationToken);
    }

    public async Task DeleteAsync(int id, CancellationToken cancellationToken = default)
    {
        var entity = await _dbContext.Departments.FirstOrDefaultAsync(d => d.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Không tìm thấy phòng ban với Id = {id}.");

        var hasChildren = await _dbContext.Departments.AnyAsync(d => d.ParentId == id, cancellationToken);
        if (hasChildren)
            throw new BusinessValidationException("departmentId", "Không thể xóa phòng ban đang có phòng ban con.");

        var hasEmployees = await _dbContext.Employees.AnyAsync(e => e.DepartmentId == id && e.Status != "Resigned", cancellationToken);
        if (hasEmployees)
            throw new BusinessValidationException("departmentId", "Không thể xóa phòng ban khi vẫn còn nhân viên đang hoạt động.");

        _dbContext.Departments.Remove(entity);
        await _dbContext.SaveChangesAsync(cancellationToken);
    }

    private static int ComputeTotalEmployees(DepartmentTreeDto node)
    {
        int total = node.DirectEmployeeCount;
        foreach (var child in node.Children)
        {
            total += ComputeTotalEmployees(child);
        }
        node.TotalEmployeeCount = total;
        return total;
    }
}

