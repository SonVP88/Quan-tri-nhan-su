using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.SignalR;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Data;
using QTNSHRM.Hubs;
using QTNSHRM.Models;
using QTNSHRM.Provider;

namespace QTNSHRM.Services;

public interface IEmployeeSelfService
{
    Task EnsureSchemaAsync(CancellationToken ct = default);
    Task<EmployeeSelfProfileDto> GetMyProfileAsync(CancellationToken ct = default);
    Task<IReadOnlyList<EmployeeDocumentDto>> GetMyDocumentsAsync(CancellationToken ct = default);
    Task<IReadOnlyList<EmployeeDocumentDto>> GetEmployeeDocumentsAsync(int employeeId, CancellationToken ct = default);
    Task<EmployeeDocumentDto> UploadMyDocumentAsync(IFormFile file, string documentType, DateOnly? expiryDate, CancellationToken ct = default);
    Task<EmployeeDocumentDto> UploadEmployeeDocumentAsync(int employeeId, IFormFile file, string documentType, DateOnly? expiryDate, CancellationToken ct = default);
    Task WithdrawMyDocumentAsync(int documentId, CancellationToken ct = default);
    Task<(EmployeeDocumentDto Document, string Path)> GetDocumentForDownloadAsync(int documentId, CancellationToken ct = default);
    Task<EmployeeDocumentDto> ReviewDocumentAsync(int documentId, EmployeeDocumentReviewRequest request, CancellationToken ct = default);
    Task<IReadOnlyList<EmployeeDocumentDto>> GetPendingDocumentsAsync(CancellationToken ct = default);
    Task<IReadOnlyList<EmployeeDocumentDto>> GetReviewQueueAsync(CancellationToken ct = default);
    Task<int> RemindExpiringDocumentsAsync(CancellationToken ct = default);
}

public sealed class EmployeeSelfService : IEmployeeSelfService
{
    private const long MaxUploadBytes = 10 * 1024 * 1024;
    private static readonly HashSet<string> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase) { ".pdf", ".jpg", ".jpeg", ".png" };
    private readonly QTNSHRMDbContext _db;
    private readonly ICurrentUserProvider _currentUser;
    private readonly IWebHostEnvironment _env;
    private readonly IHubContext<NotificationHub>? _hubContext;

    public EmployeeSelfService(
        QTNSHRMDbContext db,
        ICurrentUserProvider currentUser,
        IWebHostEnvironment env,
        IHubContext<NotificationHub>? hubContext = null)
    {
        _db = db;
        _currentUser = currentUser;
        _env = env;
        _hubContext = hubContext;
    }

    public async Task EnsureSchemaAsync(CancellationToken ct = default)
    {
        const string sql = """
            IF OBJECT_ID('dbo.EmployeeDocuments', 'U') IS NULL
            BEGIN
                CREATE TABLE dbo.EmployeeDocuments (
                    Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_EmployeeDocuments PRIMARY KEY,
                    EmployeeId INT NOT NULL,
                    DocumentType NVARCHAR(50) NOT NULL,
                    FileName NVARCHAR(255) NOT NULL,
                    StoredFileName NVARCHAR(100) NOT NULL,
                    ContentType NVARCHAR(150) NOT NULL,
                    FileSize BIGINT NOT NULL,
                    ExpiryDate DATE NULL,
                    Status NVARCHAR(30) NOT NULL CONSTRAINT DF_EmployeeDocuments_Status DEFAULT N'Pending',
                    UploadedByUserId INT NOT NULL,
                    UploadedAt DATETIME2 NOT NULL CONSTRAINT DF_EmployeeDocuments_UploadedAt DEFAULT SYSUTCDATETIME(),
                    ReviewedByUserId INT NULL,
                    ReviewedAt DATETIME2 NULL,
                    ReviewNote NVARCHAR(1000) NULL,
                    CONSTRAINT FK_EmployeeDocuments_Employees FOREIGN KEY (EmployeeId) REFERENCES dbo.Employees(Id) ON DELETE CASCADE,
                    CONSTRAINT FK_EmployeeDocuments_UploadedBy FOREIGN KEY (UploadedByUserId) REFERENCES dbo.Users(Id),
                    CONSTRAINT FK_EmployeeDocuments_ReviewedBy FOREIGN KEY (ReviewedByUserId) REFERENCES dbo.Users(Id)
                );
                CREATE INDEX IX_EmployeeDocuments_Employee_UploadedAt ON dbo.EmployeeDocuments(EmployeeId, UploadedAt DESC);
            END
            """;
        await _db.Database.ExecuteSqlRawAsync(sql, ct);
    }

    public async Task<EmployeeSelfProfileDto> GetMyProfileAsync(CancellationToken ct = default)
    {
        var employeeId = RequireEmployeeId();
        var employee = await _db.Employees.AsNoTracking()
            .Include(e => e.Department)
            .Include(e => e.Position)
            .Include(e => e.Contracts)
            .FirstOrDefaultAsync(e => e.Id == employeeId, ct)
            ?? throw new NotFoundException("Không tìm thấy hồ sơ nhân viên.");
        return new EmployeeSelfProfileDto(
            employee.Id, employee.EmployeeCode, employee.FullName, employee.Email, employee.PhoneNumber,
            employee.DateOfBirth, employee.Gender, employee.IdentityCardNumber, employee.IdentityNumber,
            employee.IdentityIssueDate, employee.IdentityIssuePlace, employee.EmergencyContactJson,
            employee.DependentsJson, employee.TaxCode, employee.SocialInsuranceNo, employee.DependentCount,
            employee.Address, employee.BankAccountNo, employee.BankName, employee.Department.DepartmentName,
            employee.Position.PositionName, employee.HireDate,
            employee.Contracts.OrderByDescending(c => c.StartDate).Select(c => new EmployeeSelfContractDto(
                c.Id, c.ContractNumber, c.ContractType, c.StartDate, c.EndDate, c.Status, !string.IsNullOrWhiteSpace(c.FileUrl))).ToList());
    }

    public async Task<IReadOnlyList<EmployeeDocumentDto>> GetMyDocumentsAsync(CancellationToken ct = default)
    {
        var employeeId = RequireEmployeeId();
        var documents = await _db.EmployeeDocuments.AsNoTracking()
            .Include(d => d.ReviewedByUser).ThenInclude(u => u!.Employee)
            .Where(d => d.EmployeeId == employeeId)
            .OrderByDescending(d => d.UploadedAt)
            .ToListAsync(ct);
        return documents.Select(d => Map(d, reviewedByName: d.ReviewedByUser?.Employee?.FullName ?? d.ReviewedByUser?.Email)).ToList();
    }

    public async Task<EmployeeDocumentDto> UploadMyDocumentAsync(IFormFile file, string documentType, DateOnly? expiryDate, CancellationToken ct = default)
    {
        var employeeId = RequireEmployeeId();
        return await SaveDocumentAsync(employeeId, file, documentType, expiryDate, "Pending", ct);
    }

    public async Task<EmployeeDocumentDto> UploadEmployeeDocumentAsync(int employeeId, IFormFile file, string documentType, DateOnly? expiryDate, CancellationToken ct = default)
    {
        if (!_currentUser.Permissions.Contains(Permissions.EmployeesManage, StringComparer.OrdinalIgnoreCase)
            && !string.Equals(_currentUser.Role, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
            throw new ForbiddenException("Bạn không có quyền tải tài liệu cho nhân viên.");
        if (!await _db.Employees.AnyAsync(e => e.Id == employeeId, ct))
            throw new NotFoundException("Không tìm thấy nhân viên.");
        EnsureCanAccessEmployee(employeeId);
        return await SaveDocumentAsync(employeeId, file, documentType, expiryDate, "Approved", ct);
    }

    public async Task WithdrawMyDocumentAsync(int documentId, CancellationToken ct = default)
    {
        var employeeId = RequireEmployeeId();
        var document = await _db.EmployeeDocuments
            .FirstOrDefaultAsync(d => d.Id == documentId && d.EmployeeId == employeeId, ct)
            ?? throw new NotFoundException("Không tìm thấy tài liệu.");
        if (!string.Equals(document.Status, "Pending", StringComparison.OrdinalIgnoreCase))
            throw new AppException("Chỉ có thể rút tài liệu đang chờ Nhân sự duyệt.");
        var path = BuildDocumentPath(document);
        _db.EmployeeDocuments.Remove(document);
        await _db.SaveChangesAsync(ct);
        if (File.Exists(path)) File.Delete(path);
    }

    private async Task<EmployeeDocumentDto> SaveDocumentAsync(int employeeId, IFormFile file, string documentType, DateOnly? expiryDate, string status, CancellationToken ct)
    {
        var userId = _currentUser.UserId ?? throw new UnauthorizedException();
        if (file is null || file.Length <= 0) throw new AppException("Vui lòng chọn tài liệu.");
        if (file.Length > MaxUploadBytes) throw new AppException("Dung lượng tối đa cho mỗi tài liệu là 10 MB.");
        var ext = Path.GetExtension(file.FileName);
        if (!AllowedExtensions.Contains(ext)) throw new AppException("Chỉ chấp nhận PDF, JPG, JPEG hoặc PNG.");
        var header = new byte[8];
        await using (var probe = file.OpenReadStream())
        {
            var read = await probe.ReadAsync(header.AsMemory(0, header.Length), ct);
            var valid = ext.Equals(".pdf", StringComparison.OrdinalIgnoreCase)
                ? read >= 5 && header[0] == 0x25 && header[1] == 0x50 && header[2] == 0x44 && header[3] == 0x46 && header[4] == 0x2D
                : ext.Equals(".png", StringComparison.OrdinalIgnoreCase)
                    ? read == 8 && header.SequenceEqual(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A })
                    : read >= 3 && header[0] == 0xFF && header[1] == 0xD8 && header[2] == 0xFF;
            if (!valid) throw new AppException("Nội dung tệp không khớp với định dạng tệp được khai báo.");
        }
        var normalizedType = (documentType ?? "Other").Trim();
        if (normalizedType.Length is < 2 or > 50) throw new AppException("Loại giấy tờ không hợp lệ.");

        var storedName = $"{Guid.NewGuid():N}{ext.ToLowerInvariant()}";
        var dir = GetDocumentDirectory(employeeId);
        Directory.CreateDirectory(dir);
        var fullPath = Path.Combine(dir, storedName);
        await using (var stream = new FileStream(fullPath, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            await file.CopyToAsync(stream, ct);

        var entity = new EmployeeDocument
        {
            EmployeeId = employeeId,
            DocumentType = normalizedType,
            FileName = Path.GetFileName(file.FileName),
            StoredFileName = storedName,
            ContentType = ext.Equals(".pdf", StringComparison.OrdinalIgnoreCase) ? "application/pdf"
                : ext.Equals(".png", StringComparison.OrdinalIgnoreCase) ? "image/png" : "image/jpeg",
            FileSize = file.Length,
            ExpiryDate = expiryDate,
            Status = status,
            UploadedByUserId = userId,
            UploadedAt = DateTime.UtcNow,
            ReviewedByUserId = status == "Approved" ? userId : null,
            ReviewedAt = status == "Approved" ? DateTime.UtcNow : null
        };
        _db.EmployeeDocuments.Add(entity);
        await _db.SaveChangesAsync(ct);
        return Map(entity);
    }

    public async Task<(EmployeeDocumentDto Document, string Path)> GetDocumentForDownloadAsync(int documentId, CancellationToken ct = default)
    {
        var document = await _db.EmployeeDocuments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == documentId, ct)
            ?? throw new NotFoundException("Không tìm thấy tài liệu.");
        EnsureCanAccessEmployee(document.EmployeeId);
        var path = BuildDocumentPath(document);
        if (!File.Exists(path)) throw new NotFoundException("Tệp tài liệu không còn tồn tại.");
        return (Map(document), path);
    }

    public async Task<IReadOnlyList<EmployeeDocumentDto>> GetEmployeeDocumentsAsync(int employeeId, CancellationToken ct = default)
    {
        EnsureCanAccessEmployee(employeeId);
        var documents = await _db.EmployeeDocuments.AsNoTracking()
            .Include(d => d.Employee).ThenInclude(e => e.Department)
            .Include(d => d.ReviewedByUser).ThenInclude(u => u!.Employee)
            .Where(d => d.EmployeeId == employeeId)
            .OrderByDescending(d => d.UploadedAt)
            .ToListAsync(ct);
        return documents.Select(d => Map(
            d,
            employeeName: d.Employee?.FullName,
            employeeCode: d.Employee?.EmployeeCode,
            departmentName: d.Employee?.Department?.DepartmentName,
            reviewedByName: d.ReviewedByUser?.Employee?.FullName ?? d.ReviewedByUser?.Email)).ToList();
    }

    public async Task<EmployeeDocumentDto> ReviewDocumentAsync(int documentId, EmployeeDocumentReviewRequest request, CancellationToken ct = default)
    {
        if (!_currentUser.Permissions.Contains(Permissions.EmployeesManage, StringComparer.OrdinalIgnoreCase)
            && !string.Equals(_currentUser.Role, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
            throw new ForbiddenException("Bạn không có quyền duyệt tài liệu nhân viên.");
        var status = request.Status is "Approved" or "Rejected" ? request.Status : throw new AppException("Trạng thái duyệt không hợp lệ.");
        if (status == "Rejected" && string.IsNullOrWhiteSpace(request.Note))
            throw new BusinessValidationException("note", "Vui lòng nhập lý do từ chối tài liệu.");
        var document = await _db.EmployeeDocuments.FirstOrDefaultAsync(d => d.Id == documentId, ct)
            ?? throw new NotFoundException("Không tìm thấy tài liệu.");
        EnsureCanAccessEmployee(document.EmployeeId);
        document.Status = status;
        document.ReviewedByUserId = _currentUser.UserId;
        document.ReviewedAt = DateTime.UtcNow;
        document.ReviewNote = request.Note?.Trim();
        var userId = await _db.Users.AsNoTracking()
            .Where(u => u.EmployeeId == document.EmployeeId)
            .Select(u => u.Id)
            .FirstOrDefaultAsync(ct);
        Notification? notification = null;
        if (userId > 0)
        {
            var approved = status == "Approved";
            var noteSuffix = string.IsNullOrWhiteSpace(document.ReviewNote) ? "" : $" Ghi chú: {document.ReviewNote}";
            notification = new Notification
            {
                UserId = userId,
                Title = approved ? "Tài liệu đã được duyệt" : "Tài liệu bị từ chối",
                Message = $"Tài liệu \"{document.FileName}\" {(approved ? "đã được Nhân sự duyệt" : "đã bị Nhân sự từ chối")}.{noteSuffix}",
                Type = "DocumentReview",
                ReferenceId = document.Id,
                ActionUrl = "/profile?tab=documents",
                IsRead = false,
                CreatedAt = DateTime.UtcNow
            };
            _db.Notifications.Add(notification);
        }
        await _db.SaveChangesAsync(ct);
        if (notification is not null && _hubContext is not null)
        {
            await _hubContext.Clients.Group($"user_{userId}").SendAsync("ReceiveNotification", new NotificationDto(
                notification.Id, notification.Title, notification.Message, notification.Type,
                notification.ReferenceId, notification.ActionUrl, notification.IsRead, notification.CreatedAt), ct);
        }
        return Map(document);
    }

    public async Task<IReadOnlyList<EmployeeDocumentDto>> GetPendingDocumentsAsync(CancellationToken ct = default)
    {
        EnsureCanReviewDocuments();
        var documents = await _db.EmployeeDocuments.AsNoTracking()
            .Include(d => d.Employee).ThenInclude(e => e.Department)
            .Where(d => d.Status == "Pending")
            .OrderBy(d => d.UploadedAt)
            .ToListAsync(ct);
        return documents.Select(d => Map(
            d,
            employeeName: d.Employee?.FullName,
            employeeCode: d.Employee?.EmployeeCode,
            departmentName: d.Employee?.Department?.DepartmentName)).ToList();
    }

    public async Task<IReadOnlyList<EmployeeDocumentDto>> GetReviewQueueAsync(CancellationToken ct = default)
    {
        EnsureCanReviewDocuments();
        var documents = await _db.EmployeeDocuments.AsNoTracking()
            .Include(d => d.Employee).ThenInclude(e => e.Department)
            .Include(d => d.ReviewedByUser).ThenInclude(u => u!.Employee)
            .OrderByDescending(d => d.UploadedAt)
            .ToListAsync(ct);
        return documents.Select(d => Map(
            d,
            employeeName: d.Employee?.FullName,
            employeeCode: d.Employee?.EmployeeCode,
            departmentName: d.Employee?.Department?.DepartmentName,
            reviewedByName: d.ReviewedByUser?.Employee?.FullName ?? d.ReviewedByUser?.Email)).ToList();
    }

    public async Task<int> RemindExpiringDocumentsAsync(CancellationToken ct = default)
    {
        var today = DateOnly.FromDateTime(VietnamTimeHelper.Now());
        var threshold = today.AddDays(30);
        var documents = await _db.EmployeeDocuments.AsNoTracking()
            .Where(d => d.Status == "Approved" && d.ExpiryDate.HasValue &&
                        d.ExpiryDate >= today && d.ExpiryDate <= threshold)
            .Select(d => new { d.Id, d.EmployeeId, d.FileName, d.ExpiryDate })
            .ToListAsync(ct);
        if (documents.Count == 0) return 0;

        var employeeIds = documents.Select(d => d.EmployeeId).Distinct().ToList();
        var users = await _db.Users.AsNoTracking()
            .Where(u => u.EmployeeId.HasValue && employeeIds.Contains(u.EmployeeId.Value))
            .Select(u => new { u.Id, EmployeeId = u.EmployeeId!.Value })
            .ToListAsync(ct);
        var userIdsByEmployee = users.GroupBy(u => u.EmployeeId).ToDictionary(g => g.Key, g => g.Select(u => u.Id).ToList());
        var docIds = documents.Select(d => d.Id).ToList();
        var recent = await _db.Notifications.AsNoTracking()
            .Where(n => n.Type == "DocumentExpiry" && n.ReferenceId.HasValue &&
                        docIds.Contains(n.ReferenceId.Value) && n.CreatedAt >= DateTime.UtcNow.AddDays(-7))
            .Select(n => new { n.UserId, DocumentId = n.ReferenceId!.Value })
            .ToListAsync(ct);
        var recentSet = recent.Select(n => (n.UserId, n.DocumentId)).ToHashSet();
        var created = new List<Notification>();
        foreach (var document in documents)
        {
            if (!userIdsByEmployee.TryGetValue(document.EmployeeId, out var userIds)) continue;
            var daysLeft = document.ExpiryDate!.Value.DayNumber - today.DayNumber;
            foreach (var userId in userIds)
            {
                if (recentSet.Contains((userId, document.Id))) continue;
                var notification = new Notification
                {
                    UserId = userId,
                    Title = "Tài liệu sắp hết hạn",
                    Message = daysLeft <= 0
                        ? $"Tài liệu \"{document.FileName}\" đã hết hạn hôm nay. Vui lòng cập nhật tài liệu mới."
                        : $"Tài liệu \"{document.FileName}\" sẽ hết hạn sau {daysLeft} ngày ({document.ExpiryDate.Value:dd/MM/yyyy}). Vui lòng cập nhật.",
                    Type = "DocumentExpiry",
                    ReferenceId = document.Id,
                    ActionUrl = "/profile?tab=documents",
                    IsRead = false,
                    CreatedAt = DateTime.UtcNow
                };
                _db.Notifications.Add(notification);
                created.Add(notification);
                recentSet.Add((userId, document.Id));
            }
        }
        if (created.Count == 0) return 0;
        await _db.SaveChangesAsync(ct);
        if (_hubContext is not null)
        {
            foreach (var notification in created)
            {
                await _hubContext.Clients.Group($"user_{notification.UserId}").SendAsync("ReceiveNotification", new NotificationDto(
                    notification.Id, notification.Title, notification.Message, notification.Type,
                    notification.ReferenceId, notification.ActionUrl, notification.IsRead, notification.CreatedAt), ct);
            }
        }
        return created.Count;
    }

    private void EnsureCanReviewDocuments()
    {
        if (!_currentUser.Permissions.Contains(Permissions.EmployeesManage, StringComparer.OrdinalIgnoreCase)
            && !string.Equals(_currentUser.Role, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
            throw new ForbiddenException("Bạn không có quyền xem hàng đợi duyệt tài liệu.");
        if (!_currentUser.IsSuperAdmin()
            && !string.Equals(_currentUser.DataScope, "All", StringComparison.OrdinalIgnoreCase))
            throw new ForbiddenException("Hàng đợi duyệt tài liệu chỉ dành cho bộ phận Nhân sự hoặc Quản trị hệ thống.");
    }

    private int RequireEmployeeId() => _currentUser.EmployeeId ?? throw new ForbiddenException("Tài khoản chưa liên kết với hồ sơ nhân viên.");

    private void EnsureCanAccessEmployee(int targetEmployeeId)
    {
        if (targetEmployeeId == _currentUser.EmployeeId) return;
        if (!_currentUser.Permissions.Contains(Permissions.EmployeesView, StringComparer.OrdinalIgnoreCase))
            throw new ForbiddenException("Bạn không có quyền truy cập tài liệu của nhân viên này.");
        if (string.Equals(_currentUser.DataScope, "All", StringComparison.OrdinalIgnoreCase))
            return;
        if (!string.Equals(_currentUser.DataScope, "DepartmentSubtree", StringComparison.OrdinalIgnoreCase))
            throw new ForbiddenException("Bạn không có quyền truy cập tài liệu của nhân viên này.");
        var managerId = _currentUser.EmployeeId;
        var target = _db.Employees.AsNoTracking().FirstOrDefault(e => e.Id == targetEmployeeId);
        if (target is null || !managerId.HasValue) throw new ForbiddenException("Bạn không có quyền truy cập tài liệu của nhân viên này.");
        var managedDeptIds = GetManagedDepartmentIds(managerId.Value);
        if (target.Id == managerId.Value || target.ManagerId == managerId.Value || managedDeptIds.Contains(target.DepartmentId)) return;
        throw new ForbiddenException("Bạn không có quyền truy cập tài liệu của nhân viên này.");
    }

    private HashSet<int> GetManagedDepartmentIds(int managerEmployeeId)
    {
        var departments = _db.Departments.AsNoTracking().Select(d => new { d.Id, d.ParentId, d.ManagerId }).ToList();
        var result = new HashSet<int>();
        var queue = new Queue<int>(departments.Where(d => d.ManagerId == managerEmployeeId).Select(d => d.Id));
        while (queue.Count > 0)
        {
            var id = queue.Dequeue();
            if (!result.Add(id)) continue;
            foreach (var child in departments.Where(d => d.ParentId == id)) queue.Enqueue(child.Id);
        }
        return result;
    }

    private string GetDocumentDirectory(int employeeId)
    {
        var root = string.IsNullOrWhiteSpace(_env.ContentRootPath) ? AppContext.BaseDirectory : _env.ContentRootPath;
        return Path.Combine(root, "App_Data", "employee-documents", employeeId.ToString());
    }

    private string BuildDocumentPath(EmployeeDocument document)
    {
        if (!string.Equals(Path.GetFileName(document.StoredFileName), document.StoredFileName, StringComparison.Ordinal))
            throw new ForbiddenException("Đường dẫn tài liệu không hợp lệ.");
        var root = Path.GetFullPath(GetDocumentDirectory(document.EmployeeId)) + Path.DirectorySeparatorChar;
        var path = Path.GetFullPath(Path.Combine(root, document.StoredFileName));
        if (!path.StartsWith(root, StringComparison.OrdinalIgnoreCase))
            throw new ForbiddenException("Đường dẫn tài liệu không hợp lệ.");
        return path;
    }

    private static EmployeeDocumentDto Map(
        EmployeeDocument d,
        string? reviewedByName = null,
        string? employeeName = null,
        string? employeeCode = null,
        string? departmentName = null) => new(
        d.Id, d.EmployeeId, d.DocumentType, d.FileName, d.ContentType, d.FileSize,
        d.ExpiryDate, d.Status, d.ReviewNote, d.UploadedAt, d.ReviewedAt,
        reviewedByName, employeeName, employeeCode, departmentName, d.Employee?.AvatarUrl);
}
