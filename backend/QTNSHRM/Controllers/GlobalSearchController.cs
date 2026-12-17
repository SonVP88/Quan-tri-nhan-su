using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Context;
using QTNSHRM.Models;
using QTNSHRM.Provider;
using QTNSHRM.Services;

namespace QTNSHRM.Controllers;

[ApiController]
[Route("api/search")]
[Authorize]
public class GlobalSearchController : ControllerBase
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ICurrentUserProvider _currentUser;

    public GlobalSearchController(IServiceScopeFactory scopeFactory, ICurrentUserProvider currentUser)
    {
        _scopeFactory = scopeFactory;
        _currentUser = currentUser;
    }

    [HttpGet("global")]
    public async Task<ActionResult<ApiResponse<GlobalSearchResponse>>> GlobalSearch(
        [FromQuery] string? q,
        CancellationToken ct = default)
    {
        var userId = _currentUser.UserId ?? throw new UnauthorizedException();
        var employeeId = _currentUser.EmployeeId;
        var role = _currentUser.Role ?? "Employee";
        var permissions = _currentUser.Permissions;

        var kw = (q ?? string.Empty).Trim();
        if (kw.Length < 2)
        {
            return Ok(ApiResponse<GlobalSearchResponse>.Ok(
                new GlobalSearchResponse([], [], [], [])));
        }

        var employeesTask = SearchEmployeesAsync(kw, employeeId, role, permissions, ct);
        var approvalsTask = SearchApprovalsAsync(kw, employeeId, role, permissions, ct);
        var tasksTask = SearchTasksAsync(kw, userId, employeeId, role, ct);
        var chatRoomsTask = SearchChatRoomsAsync(kw, userId, ct);

        await Task.WhenAll(employeesTask, approvalsTask, tasksTask, chatRoomsTask);

        return Ok(ApiResponse<GlobalSearchResponse>.Ok(new GlobalSearchResponse(
            await employeesTask,
            await approvalsTask,
            await tasksTask,
            await chatRoomsTask
        )));
    }

    private async Task<List<GlobalSearchEmployeeItem>> SearchEmployeesAsync(
        string kw,
        int? employeeId,
        string role,
        IReadOnlyList<string> permissions,
        CancellationToken ct)
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<QTNSHRMDbContext>();

        var isAll = role.Equals("SuperAdmin", StringComparison.OrdinalIgnoreCase)
            || role.Equals("HR", StringComparison.OrdinalIgnoreCase)
            || role.Equals("CB", StringComparison.OrdinalIgnoreCase)
            || permissions.Contains(Permissions.EmployeesView, StringComparer.OrdinalIgnoreCase);

        var query = db.Employees
            .AsNoTracking()
            .Include(e => e.Department)
            .Include(e => e.Position)
            .Where(e => e.Status != "Resigned" && (
                e.EmployeeCode.Contains(kw) ||
                e.FullName.Contains(kw) ||
                e.Email.Contains(kw) ||
                (e.PhoneNumber != null && e.PhoneNumber.Contains(kw))));

        if (!isAll)
        {
            if (role.Equals("Manager", StringComparison.OrdinalIgnoreCase) && employeeId.HasValue)
            {
                var managedDeptIds = await db.Departments
                    .AsNoTracking()
                    .Where(d => d.ManagerId == employeeId.Value && d.IsActive)
                    .Select(d => d.Id)
                    .ToListAsync(ct);

                query = query.Where(e =>
                    e.Id == employeeId.Value ||
                    e.ManagerId == employeeId.Value ||
                    managedDeptIds.Contains(e.DepartmentId));
            }
            else if (employeeId.HasValue)
            {
                query = query.Where(e => e.Id == employeeId.Value);
            }
            else
            {
                return [];
            }
        }

        return await query
            .OrderBy(e => e.FullName)
            .Take(5)
            .Select(e => new GlobalSearchEmployeeItem(
                e.Id,
                e.EmployeeCode,
                e.FullName,
                e.Department.DepartmentName,
                e.Position.PositionName,
                e.AvatarUrl
            ))
            .ToListAsync(ct);
    }

    private async Task<List<GlobalSearchApprovalItem>> SearchApprovalsAsync(
        string kw,
        int? employeeId,
        string role,
        IReadOnlyList<string> permissions,
        CancellationToken ct)
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<QTNSHRMDbContext>();

        var isAdminOrHr = role.Equals("SuperAdmin", StringComparison.OrdinalIgnoreCase)
            || role.Equals("HR", StringComparison.OrdinalIgnoreCase)
            || permissions.Contains(Permissions.ApprovalsApprove, StringComparer.OrdinalIgnoreCase);

        var normalizedKw = kw.TrimStart('#');
        var query = db.ApprovalRequests
            .AsNoTracking()
            .Include(r => r.Requester)
            .Include(r => r.Steps)
            .Where(r => r.RequestCode.Contains(normalizedKw) || r.Title.Contains(kw));

        if (!isAdminOrHr)
        {
            if (!employeeId.HasValue) return [];
            query = query.Where(r =>
                r.RequesterId == employeeId.Value ||
                r.Steps.Any(s => s.ApproverId == employeeId.Value));
        }

        return await query
            .OrderByDescending(r => r.SubmittedAt)
            .Take(5)
            .Select(r => new GlobalSearchApprovalItem(
                r.Id,
                r.RequestCode,
                r.Title,
                r.Category,
                r.Status,
                r.Requester.FullName
            ))
            .ToListAsync(ct);
    }

    private async Task<List<GlobalSearchTaskItem>> SearchTasksAsync(
        string kw,
        int userId,
        int? employeeId,
        string role,
        CancellationToken ct)
    {
        using var scope = _scopeFactory.CreateScope();
        var taskService = scope.ServiceProvider.GetRequiredService<IChatTaskService>();
        var res = await taskService.GetTasksForAgentAsync(userId, role, employeeId, null, false, ct);

        return res.Items
            .Where(t => t.Title.Contains(kw, StringComparison.OrdinalIgnoreCase))
            .Take(5)
            .Select(t => new GlobalSearchTaskItem(
                t.Id,
                t.Title,
                t.Status,
                t.Priority,
                t.AssigneeName,
                t.DueDate
            ))
            .ToList();
    }

    private async Task<List<GlobalSearchChatRoomItem>> SearchChatRoomsAsync(
        string kw,
        int userId,
        CancellationToken ct)
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<QTNSHRMDbContext>();

        var rooms = await db.ChatRooms
            .AsNoTracking()
            .Include(r => r.Members).ThenInclude(m => m.User).ThenInclude(u => u.Employee)
            .Where(r => !r.IsDissolved && r.Members.Any(m => m.UserId == userId))
            .OrderByDescending(r => r.LastMessageAt ?? r.CreatedAt)
            .ToListAsync(ct);

        var matches = new List<GlobalSearchChatRoomItem>();
        foreach (var r in rooms)
        {
            var peer = r.RoomType == "Direct"
                ? r.Members.FirstOrDefault(m => m.UserId != userId)
                : null;
            var displayName = r.RoomType == "Direct"
                ? (peer?.User.Employee?.FullName ?? peer?.User.Email ?? "Trò chuyện 1-1")
                : (r.Name ?? $"Nhóm #{r.Id}");

            if (displayName.Contains(kw, StringComparison.OrdinalIgnoreCase))
            {
                matches.Add(new GlobalSearchChatRoomItem(
                    r.Id,
                    r.RoomType,
                    displayName,
                    r.RoomType == "Direct" ? peer?.User.Employee?.AvatarUrl : r.AvatarUrl,
                    r.Members.Count
                ));
                if (matches.Count >= 5) break;
            }
        }

        return matches;
    }
}
