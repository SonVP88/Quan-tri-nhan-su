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
[Route("api/users")]
[Authorize]
public class UsersController : ControllerBase
{
    private readonly QTNSHRMDbContext _dbContext;
    private readonly ICurrentUserProvider _currentUser;
    private readonly IMessageLocalizer _localizer;

    public UsersController(
        QTNSHRMDbContext dbContext,
        ICurrentUserProvider currentUser,
        IMessageLocalizer localizer)
    {
        _dbContext = dbContext;
        _currentUser = currentUser;
        _localizer = localizer;
    }

    [HttpPatch("me/language")]
    public async Task<ActionResult<ApiResponse<object>>> UpdateMyLanguage(
        [FromBody] UpdateLanguageRequest request,
        CancellationToken cancellationToken)
    {
        var userId = _currentUser.UserId ?? throw new UnauthorizedException(_localizer.Get("Auth.Unauthorized"));
        var raw = request.Language?.Trim().ToLowerInvariant();
        if (raw is not ("vi" or "en"))
            throw new AppException(_localizer.Get("Auth.InvalidLanguage"));

        var user = await _dbContext.Users.FirstOrDefaultAsync(u => u.Id == userId, cancellationToken)
            ?? throw new NotFoundException("User not found.");

        user.PreferredLanguage = raw;
        user.UpdatedAt = DateTime.UtcNow;
        await _dbContext.SaveChangesAsync(cancellationToken);

        return Ok(ApiResponse<object>.Ok(
            new { preferredLanguage = raw },
            raw == "en" ? "Language updated successfully." : "Đã cập nhật ngôn ngữ thành công."));
    }
}

