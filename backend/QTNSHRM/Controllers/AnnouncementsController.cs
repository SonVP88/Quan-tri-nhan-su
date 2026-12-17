using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Provider;

namespace QTNSHRM.Controllers;

public record AnnouncementDto(
    int Id,
    string Title,
    string Content,
    string? AttachmentUrl,
    bool IsPinned,
    int? TargetDepartmentId,
    string? TargetDepartmentName,
    int CreatedBy,
    string CreatedByName,
    DateTime CreatedAt,
    DateTime? ExpiresAt
);

public record UpsertAnnouncementRequest(
    string Title,
    string Content,
    string? AttachmentUrl,
    bool IsPinned,
    int? TargetDepartmentId,
    DateTime? ExpiresAt
);

[ApiController]
[Route("api/announcements")]
[Authorize]
public class AnnouncementsController : ControllerBase
{
    private readonly QTNSHRMDbContext _dbContext;
    private readonly ICurrentUserProvider _currentUser;
    private readonly IWebHostEnvironment _env;

    public AnnouncementsController(
        QTNSHRMDbContext dbContext,
        ICurrentUserProvider currentUser,
        IWebHostEnvironment env)
    {
        _dbContext = dbContext;
        _currentUser = currentUser;
        _env = env;
    }

    [HttpGet]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<AnnouncementDto>>>> GetAll(
        [FromQuery] bool includeExpired = false,
        CancellationToken cancellationToken = default)
    {
        var isHrAdmin = _currentUser.Role is "SuperAdmin"
            || _currentUser.Permissions.Contains(Permissions.EmployeesManage, StringComparer.OrdinalIgnoreCase);
        int? myDeptId = null;
        if (_currentUser.EmployeeId.HasValue)
        {
            myDeptId = await _dbContext.Employees
                .AsNoTracking()
                .Where(e => e.Id == _currentUser.EmployeeId.Value)
                .Select(e => (int?)e.DepartmentId)
                .FirstOrDefaultAsync(cancellationToken);
        }

        var nowUtc = DateTime.UtcNow;
        var query = _dbContext.CompanyAnnouncements
            .AsNoTracking()
            .Include(a => a.TargetDepartment)
            .Include(a => a.CreatedByUser)
                .ThenInclude(u => u.Employee)
            .AsQueryable();

        if (!includeExpired || !isHrAdmin)
        {
            query = query.Where(a => !a.ExpiresAt.HasValue || a.ExpiresAt.Value >= nowUtc);
        }

        if (!isHrAdmin)
        {
            query = query.Where(a => !a.TargetDepartmentId.HasValue || a.TargetDepartmentId == myDeptId);
        }

        var list = await query
            .OrderByDescending(a => a.IsPinned)
            .ThenByDescending(a => a.CreatedAt)
            .Take(50)
            .Select(a => new AnnouncementDto(
                a.Id,
                a.Title,
                a.Content,
                a.AttachmentUrl,
                a.IsPinned,
                a.TargetDepartmentId,
                a.TargetDepartment != null ? a.TargetDepartment.DepartmentName : null,
                a.CreatedBy,
                a.CreatedByUser.Employee != null ? a.CreatedByUser.Employee.FullName : a.CreatedByUser.Email,
                a.CreatedAt,
                a.ExpiresAt
            ))
            .ToListAsync(cancellationToken);

        return Ok(ApiResponse<IReadOnlyList<AnnouncementDto>>.Ok(list));
    }

    [HttpPost]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<AnnouncementDto>>> Create(
        [FromBody] UpsertAnnouncementRequest request,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Title) || string.IsNullOrWhiteSpace(request.Content))
            throw new AppException("Vui lòng nhập đầy đủ tiêu đề và nội dung thông báo.");

        var userId = _currentUser.UserId ?? throw new UnauthorizedException();
        var entity = new CompanyAnnouncement
        {
            Title = request.Title.Trim(),
            Content = request.Content.Trim(),
            AttachmentUrl = request.AttachmentUrl?.Trim(),
            IsPinned = request.IsPinned,
            TargetDepartmentId = request.TargetDepartmentId,
            CreatedBy = userId,
            CreatedAt = DateTime.UtcNow,
            ExpiresAt = request.ExpiresAt
        };
        _dbContext.CompanyAnnouncements.Add(entity);
        await _dbContext.SaveChangesAsync(cancellationToken);

        var created = await _dbContext.CompanyAnnouncements
            .AsNoTracking()
            .Include(a => a.TargetDepartment)
            .Include(a => a.CreatedByUser).ThenInclude(u => u.Employee)
            .Where(a => a.Id == entity.Id)
            .Select(a => new AnnouncementDto(
                a.Id, a.Title, a.Content, a.AttachmentUrl, a.IsPinned,
                a.TargetDepartmentId, a.TargetDepartment != null ? a.TargetDepartment.DepartmentName : null,
                a.CreatedBy,
                a.CreatedByUser.Employee != null ? a.CreatedByUser.Employee.FullName : a.CreatedByUser.Email,
                a.CreatedAt, a.ExpiresAt))
            .FirstAsync(cancellationToken);

        return Ok(ApiResponse<AnnouncementDto>.Ok(created, "Đăng thông báo nội bộ thành công."));
    }

    [HttpPut("{id:int}")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<AnnouncementDto>>> Update(
        int id,
        [FromBody] UpsertAnnouncementRequest request,
        CancellationToken cancellationToken)
    {
        var entity = await _dbContext.CompanyAnnouncements.FirstOrDefaultAsync(a => a.Id == id, cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy thông báo.");

        entity.Title = request.Title.Trim();
        entity.Content = request.Content.Trim();
        entity.AttachmentUrl = request.AttachmentUrl?.Trim();
        entity.IsPinned = request.IsPinned;
        entity.TargetDepartmentId = request.TargetDepartmentId;
        entity.ExpiresAt = request.ExpiresAt;

        await _dbContext.SaveChangesAsync(cancellationToken);

        var updated = await _dbContext.CompanyAnnouncements
            .AsNoTracking()
            .Include(a => a.TargetDepartment)
            .Include(a => a.CreatedByUser).ThenInclude(u => u.Employee)
            .Where(a => a.Id == entity.Id)
            .Select(a => new AnnouncementDto(
                a.Id, a.Title, a.Content, a.AttachmentUrl, a.IsPinned,
                a.TargetDepartmentId, a.TargetDepartment != null ? a.TargetDepartment.DepartmentName : null,
                a.CreatedBy,
                a.CreatedByUser.Employee != null ? a.CreatedByUser.Employee.FullName : a.CreatedByUser.Email,
                a.CreatedAt, a.ExpiresAt))
            .FirstAsync(cancellationToken);

        return Ok(ApiResponse<AnnouncementDto>.Ok(updated, "Cập nhật thông báo thành công."));
    }

    [HttpDelete("{id:int}")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<object>>> Delete(int id, CancellationToken cancellationToken)
    {
        var entity = await _dbContext.CompanyAnnouncements.FirstOrDefaultAsync(a => a.Id == id, cancellationToken)
            ?? throw new NotFoundException("Không tìm thấy thông báo.");

        _dbContext.CompanyAnnouncements.Remove(entity);
        await _dbContext.SaveChangesAsync(cancellationToken);
        return Ok(ApiResponse<object>.Ok(new { }, "Đã xóa thông báo."));
    }

    [HttpPost("upload")]
    [RequirePermission(Permissions.EmployeesManage)]
    public async Task<ActionResult<ApiResponse<object>>> UploadAttachment(IFormFile file, CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
            throw new AppException("Vui lòng chọn file đính kèm.");
        if (file.Length > 10 * 1024 * 1024)
            throw new AppException("Dung lượng file không vượt quá 10MB.");

        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (ext is not (".pdf" or ".png" or ".jpg" or ".jpeg" or ".docx" or ".xlsx"))
            throw new AppException("Chỉ hỗ trợ file PDF, ảnh hoặc tài liệu Office.");

        var webRoot = string.IsNullOrWhiteSpace(_env.WebRootPath)
            ? Path.Combine(Directory.GetCurrentDirectory(), "wwwroot")
            : _env.WebRootPath;
        var folder = Path.Combine(webRoot, "uploads", "announcements");
        Directory.CreateDirectory(folder);

        var fileName = $"{Guid.NewGuid():N}{ext}";
        var fullPath = Path.Combine(folder, fileName);
        await using (var stream = System.IO.File.Create(fullPath))
        {
            await file.CopyToAsync(stream, cancellationToken);
        }

        return Ok(ApiResponse<object>.Ok(new { fileUrl = $"/uploads/announcements/{fileName}", fileName = file.FileName }));
    }
}
