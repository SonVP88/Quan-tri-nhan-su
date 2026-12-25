using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using QTNSHRM.Common;
using QTNSHRM.Models;
using QTNSHRM.Services;

namespace QTNSHRM.Controllers;

[ApiController]
[Route("api/chat")]
[Authorize]
public class ChatController : ControllerBase
{
    private readonly IChatService _chatService;

    public ChatController(IChatService chatService)
    {
        _chatService = chatService;
    }

    [HttpGet("contacts")]
    public async Task<ActionResult<ApiResponse<List<ChatMemberDto>>>> GetContacts(CancellationToken ct)
        => Ok(ApiResponse<List<ChatMemberDto>>.Ok(await _chatService.GetContactsAsync(ct)));

    [HttpGet("rooms")]
    public async Task<ActionResult<ApiResponse<List<ChatRoomDto>>>> GetRooms(CancellationToken ct)
        => Ok(ApiResponse<List<ChatRoomDto>>.Ok(await _chatService.GetMyRoomsAsync(ct)));

    [HttpPost("rooms/direct/{targetUserId:int}")]
    public async Task<ActionResult<ApiResponse<ChatRoomDto>>> GetOrCreateDirect(int targetUserId, CancellationToken ct)
        => Ok(ApiResponse<ChatRoomDto>.Ok(await _chatService.GetOrCreateDirectRoomAsync(targetUserId, ct)));

    [HttpPost("rooms/direct/by-employee/{employeeId:int}")]
    public async Task<ActionResult<ApiResponse<ChatRoomDto>>> GetOrCreateDirectByEmployee(int employeeId, CancellationToken ct)
        => Ok(ApiResponse<ChatRoomDto>.Ok(await _chatService.GetOrCreateDirectRoomByEmployeeAsync(employeeId, ct)));

    [HttpPost("rooms/group")]
    public async Task<ActionResult<ApiResponse<ChatRoomDto>>> CreateGroup([FromBody] CreateGroupRoomRequest request, CancellationToken ct)
        => Ok(ApiResponse<ChatRoomDto>.Ok(await _chatService.CreateGroupRoomAsync(request, ct), "Đã tạo nhóm trò chuyện mới."));

    [HttpPut("rooms/{roomId:int}")]
    public async Task<ActionResult<ApiResponse<ChatRoomDto>>> UpdateRoom(int roomId, [FromBody] UpdateGroupRoomRequest request, CancellationToken ct)
        => Ok(ApiResponse<ChatRoomDto>.Ok(await _chatService.UpdateGroupRoomAsync(roomId, request, ct), "Đã cập nhật thông tin nhóm."));

    [HttpPost("rooms/{roomId:int}/members")]
    public async Task<ActionResult<ApiResponse<ChatRoomDto>>> AddMembers(int roomId, [FromBody] AddGroupMembersRequest request, CancellationToken ct)
        => Ok(ApiResponse<ChatRoomDto>.Ok(await _chatService.AddGroupMembersAsync(roomId, request, ct), "Đã thêm thành viên vào nhóm."));

    [HttpDelete("rooms/{roomId:int}/members/{targetUserId:int}")]
    public async Task<ActionResult<ApiResponse<object>>> KickMember(int roomId, int targetUserId, CancellationToken ct)
    {
        await _chatService.KickMemberAsync(roomId, targetUserId, ct);
        return Ok(ApiResponse<object>.Ok(new { ok = true }, "Đã mời thành viên ra khỏi nhóm."));
    }

    [HttpPut("rooms/{roomId:int}/members/{targetUserId:int}/role")]
    public async Task<ActionResult<ApiResponse<ChatRoomDto>>> UpdateMemberRole(
        int roomId,
        int targetUserId,
        [FromBody] UpdateMemberRoleRequest request,
        CancellationToken ct)
        => Ok(ApiResponse<ChatRoomDto>.Ok(await _chatService.UpdateMemberRoleAsync(roomId, targetUserId, request.MemberRole, ct), "Đã cập nhật vai trò thành viên."));

    [HttpPost("rooms/{roomId:int}/transfer-owner/{targetUserId:int}")]
    public async Task<ActionResult<ApiResponse<ChatRoomDto>>> TransferOwner(int roomId, int targetUserId, CancellationToken ct)
        => Ok(ApiResponse<ChatRoomDto>.Ok(await _chatService.TransferOwnerAsync(roomId, targetUserId, ct), "Đã chuyển quyền Trưởng nhóm."));

    [HttpPost("rooms/{roomId:int}/leave")]
    public async Task<ActionResult<ApiResponse<object>>> LeaveRoom(int roomId, CancellationToken ct)
    {
        await _chatService.LeaveRoomAsync(roomId, ct);
        return Ok(ApiResponse<object>.Ok(new { ok = true }, "Đã rời khỏi nhóm trò chuyện."));
    }

    [HttpDelete("rooms/{roomId:int}")]
    public async Task<ActionResult<ApiResponse<object>>> DissolveRoom(int roomId, CancellationToken ct)
    {
        await _chatService.DissolveRoomAsync(roomId, ct);
        return Ok(ApiResponse<object>.Ok(new { ok = true }, "Đã giải tán nhóm trò chuyện."));
    }

    [HttpPost("rooms/{roomId:int}/pin/{messageId:int}")]
    public async Task<ActionResult<ApiResponse<ChatMessageDto>>> PinMessage(int roomId, int messageId, CancellationToken ct)
        => Ok(ApiResponse<ChatMessageDto>.Ok(await _chatService.PinMessageAsync(roomId, messageId, ct), "Đã ghim tin nhắn."));

    [HttpDelete("rooms/{roomId:int}/pin")]
    public async Task<ActionResult<ApiResponse<object>>> UnpinMessage(int roomId, CancellationToken ct)
    {
        await _chatService.UnpinMessageAsync(roomId, ct);
        return Ok(ApiResponse<object>.Ok(new { ok = true }, "Đã bỏ ghim tin nhắn."));
    }

    [HttpPost("rooms/{roomId:int}/mute")]
    public async Task<ActionResult<ApiResponse<object>>> ToggleMute(int roomId, CancellationToken ct)
    {
        var isMuted = await _chatService.ToggleMuteAsync(roomId, ct);
        return Ok(ApiResponse<object>.Ok(new { isMuted }, isMuted ? "Đã tắt thông báo phòng." : "Đã bật thông báo phòng."));
    }

    [HttpGet("rooms/{roomId:int}/messages")]
    public async Task<ActionResult<ApiResponse<List<ChatMessageDto>>>> GetMessages(
        int roomId,
        [FromQuery] int? beforeId = null,
        [FromQuery] int pageSize = 30,
        CancellationToken ct = default)
        => Ok(ApiResponse<List<ChatMessageDto>>.Ok(await _chatService.GetMessagesAsync(roomId, beforeId, pageSize, ct)));

    [HttpPost("rooms/{roomId:int}/read")]
    public async Task<ActionResult<ApiResponse<object>>> MarkAsRead(
        int roomId,
        [FromBody] MarkChatReadRequest? request,
        [FromServices] QTNSHRM.Provider.ICurrentUserProvider currentUser,
        CancellationToken ct)
    {
        var userId = currentUser.UserId ?? throw new UnauthorizedException();
        await _chatService.MarkAsReadAsync(userId, roomId, request?.LastMessageId, ct);
        return Ok(ApiResponse<object>.Ok(new { ok = true }));
    }

    [HttpPost("upload")]
    [RequestSizeLimit(16 * 1024 * 1024)]
    public async Task<ActionResult<ApiResponse<ChatUploadResultDto>>> Upload(IFormFile file, CancellationToken ct)
        => Ok(ApiResponse<ChatUploadResultDto>.Ok(await _chatService.UploadAttachmentAsync(file, ct)));

    [HttpDelete("messages/{messageId:int}/recall")]
    public async Task<ActionResult<ApiResponse<ChatMessageDto>>> Recall(int messageId, CancellationToken ct)
        => Ok(ApiResponse<ChatMessageDto>.Ok(await _chatService.RecallMessageAsync(messageId, ct), "Đã thu hồi tin nhắn."));

    [HttpPost("messages/{messageId:int}/confirm-action")]
    public async Task<ActionResult<ApiResponse<object>>> ConfirmAction(int messageId, CancellationToken ct)
        => Ok(ApiResponse<object>.Ok(await _chatService.ConfirmMessageActionAsync(messageId, ct), "Đã thực thi hành động thành công."));

    [HttpPost("messages/{messageId:int}/cancel-action")]
    public async Task<ActionResult<ApiResponse<object>>> CancelAction(int messageId, CancellationToken ct)
        => Ok(ApiResponse<object>.Ok(await _chatService.CancelMessageActionAsync(messageId, ct), "Đã hủy thẻ hành động."));

    [HttpPost("messages/{messageId:int}/reactions")]
    public async Task<ActionResult<ApiResponse<List<ChatMessageReactionDto>>>> ToggleReaction(
        int messageId,
        [FromBody] ToggleReactionRequest request,
        CancellationToken ct)
        => Ok(ApiResponse<List<ChatMessageReactionDto>>.Ok(await _chatService.ToggleReactionAsync(messageId, request.Emoji, ct)));

    [HttpGet("rooms/{roomId:int}/messages/{messageId:int}/thread")]
    public async Task<ActionResult<ApiResponse<ChatThreadResponse>>> GetThread(
        int roomId,
        int messageId,
        CancellationToken ct)
        => Ok(ApiResponse<ChatThreadResponse>.Ok(await _chatService.GetThreadAsync(roomId, messageId, ct)));

    [HttpGet("rooms/{roomId:int}/search")]
    public async Task<ActionResult<ApiResponse<List<ChatMessageDto>>>> SearchMessages(
        int roomId,
        [FromQuery] string q,
        CancellationToken ct)
        => Ok(ApiResponse<List<ChatMessageDto>>.Ok(await _chatService.SearchMessagesAsync(roomId, q, ct)));

    [HttpPost("rooms/{roomId:int}/ai-summary")]
    public async Task<ActionResult<ApiResponse<ChatAiSummaryResponse>>> SummarizeRoom(
        int roomId,
        CancellationToken ct)
        => Ok(ApiResponse<ChatAiSummaryResponse>.Ok(await _chatService.SummarizeRoomAsync(roomId, ct)));
}

