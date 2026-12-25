using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using QTNSHRM.Common;

namespace QTNSHRM.Controllers;

[ApiController]
[Authorize]
[Route("api/uploads")]
public class UploadsController : ControllerBase
{
    private readonly IWebHostEnvironment _env;

    public UploadsController(IWebHostEnvironment env) => _env = env;

    [HttpPost("image")]
    [RequestSizeLimit(ImageFiles.MaxBytes + 64 * 1024)]
    public async Task<ActionResult<ApiResponse<string>>> UploadImage(IFormFile file, CancellationToken ct)
        => Ok(ApiResponse<string>.Ok(
            await ImageFiles.SaveAsync(file, _env.WebRootPath ?? Path.Combine(_env.ContentRootPath, "wwwroot"), ct), "Đã tải ảnh lên."));
}
