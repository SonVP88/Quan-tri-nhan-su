namespace QTNSHRM.Models;

public class ApprovalSettings
{
    public const string SectionName = "ApprovalSettings";
    public int LeaveTwoTierDaysThreshold { get; set; } = 2;
    public decimal Tier1AmountLimit { get; set; } = 5_000_000m;
    public decimal Tier2AmountLimit { get; set; } = 20_000_000m;
    public decimal BusinessTripAmountThreshold { get; set; } = 5_000_000m;
    public int BusinessTripDaysThreshold { get; set; } = 3;
}

public record ApprovalDelegationDto(
    int Id,
    int FromUserId,
    string FromUserName,
    int ToUserId,
    string ToUserName,
    DateOnly StartDate,
    DateOnly EndDate,
    bool IsActive
);

public record UpsertDelegationRequest(
    int ToUserId,
    DateOnly StartDate,
    DateOnly EndDate,
    bool IsActive = true
);

public record AttachmentItemDto(
    string FileName,
    string FileUrl,
    long FileSize,
    string ContentType
);

public record ExpenseLineItemDto(
    string Description,
    decimal Quantity,
    decimal UnitPrice,
    decimal Amount
);

public record CreateApprovalRequestDto(
    string RequestType, // Leave, OT, LateEarly, AttendanceFix, FaceCheck, BusinessTrip, WFH, Payment, Reimbursement, CashAdvance, Recruitment, Resignation, Purchase, General
    string Title,
    string? Reason,
    // Leave / BusinessTrip / WFH fields
    int? LeaveTypeId = null,
    DateOnly? StartDate = null,
    DateOnly? EndDate = null,
    decimal? TotalDays = null,
    string? Session = "FullDay", // FullDay | Morning | Afternoon
    // OT / LateEarly / AttendanceFix fields
    DateOnly? WorkDate = null,
    string? StartTime = null,
    string? EndTime = null,
    decimal? OtHours = null,
    string? CompensationType = "Paid", // Paid | CompOff
    string? SubType = null, // Late | EarlyLeave
    int? Minutes = null,
    IReadOnlyList<int>? CcUserIds = null,
    // Finance / Purchase / BusinessTrip / HR / General fields
    decimal? TotalAmount = null,
    IReadOnlyList<AttachmentItemDto>? Attachments = null,
    IReadOnlyList<ExpenseLineItemDto>? Items = null,
    string? Destination = null,
    string? VendorName = null,
    string? InvoiceNumber = null,
    DateOnly? DueDate = null,
    string? BankName = null,
    string? BankAccountNo = null,
    string? AccountHolder = null,
    string? PositionTitle = null,
    int? Headcount = null,
    string? ExpectedOnboardDate = null,
    DateOnly? LastWorkingDate = null,
    string? HandoverNote = null,
    DateOnly? ExpectedDate = null,
    int? OptionalSecondApproverId = null,
    string? Details = null,
    Dictionary<string, string?>? ExtraFields = null,
    string? LeaveTypeCode = null,
    TimeOnly? LeaveStartTime = null,
    TimeOnly? LeaveEndTime = null,
    bool? ConfirmProfilePayload = null,
    /// <summary>Đơn hoàn ứng: khoản tạm ứng được quyết toán.</summary>
    int? AdvanceRequestId = null,
    /// <summary>Đơn xác minh chấm công: ảnh chụp lúc máy không nhận ra khuôn mặt.</summary>
    string? PhotoBase64 = null,
    /// <summary>Gửi lại chính đơn đã bị trả về để sửa.</summary>
    int? ResubmitRequestId = null,
    /// <summary>Sửa một đơn đã duyệt: đơn mới duyệt xong sẽ thay đơn này.</summary>
    int? ModifyOfRequestId = null,
    /// <summary>Người duyệt do người gửi chọn, theo mã bước.</summary>
    Dictionary<string, List<int>>? ChosenApprovers = null
);

public record PreviewApprovalFlowRequest(
    string RequestType,
    decimal? TotalAmount = null,
    DateOnly? StartDate = null,
    DateOnly? EndDate = null,
    string? Session = "FullDay",
    decimal? OtHours = null,
    int? OptionalSecondApproverId = null,
    string? LeaveTypeCode = null,
    Dictionary<string, string?>? ExtraFields = null,
    Dictionary<string, List<int>>? ChosenApprovers = null
);

public record PreviewApprovalStepDto(
    int StepOrder,
    int ApproverId,
    string ApproverName,
    string? AvatarUrl,
    string StepRole,
    string Mode = "All"
);

public record PreviewApprovalFlowResponse(
    string Category,
    IReadOnlyList<PreviewApprovalStepDto> Steps,
    IReadOnlyList<CcUserDto> CcUsers,
    /// <summary>Vì sao đơn đi theo luồng này: ngưỡng nào được áp dụng, bước nào được bỏ qua hoặc gộp.</summary>
    IReadOnlyList<string>? Notes = null,
    IReadOnlyList<ApproverChoiceDto>? Choices = null
);

/// <summary>Chạy thử luồng duyệt cho một nhân viên, với cấu hình đang sửa mà chưa lưu.</summary>
public record SimulateApprovalFlowRequest(
    int EmployeeId,
    string RequestType,
    decimal? TotalAmount = null,
    decimal? Days = null,
    decimal? OtHours = null,
    ApprovalWorkflowRulesSettings? Rules = null,
    string? LeaveTypeCode = null,
    Dictionary<string, string?>? ExtraFields = null
);

public record MarkPaidRequest(string? PaymentProofUrl, string? Note);

public record FinanceSummaryItemDto(
    string RequestType,
    decimal ApprovedTotal,
    decimal PaidTotal,
    decimal UnpaidTotal,
    int Count
);

public record FinanceSummaryResponse(
    int Month,
    int Year,
    decimal TotalApproved,
    decimal TotalPaid,
    decimal TotalUnpaid,
    IReadOnlyList<FinanceSummaryItemDto> ByType
);

public record CcUserDto(int UserId, string FullName, string RoleCode, int? EmployeeId = null);

public record ApprovalActionRequest(string? Comment, string? ApprovedCheckIn = null, string? ApprovedCheckOut = null, int? ApprovedMinutes = null,
    Dictionary<string, string?>? ExtraFields = null, string? SignatureBase64 = null);

/// <summary>Giờ vào/ra do người duyệt chốt cho đơn sửa công (HH:mm). Để trống nghĩa là giữ mức đang có trên đơn.</summary>
public record ApprovedAttendanceTimes(string? CheckIn, string? CheckOut, int? Minutes = null);

/// <summary>
/// Tình trạng quyết toán của một khoản tạm ứng đã chi.
/// Open: chưa hoàn ứng; Submitted: đơn hoàn ứng chờ duyệt; WaitingRefund: chờ thu lại tiền thừa;
/// WaitingPayout: chờ chi thêm phần vượt; Settled: đã tất toán.
/// </summary>
public record AdvanceSettlementDto(
    string State,
    DateOnly? DueDate,
    bool IsOverdue,
    int? SettlementRequestId = null,
    string? SettlementCode = null,
    decimal? SpentAmount = null,
    decimal? NetAmount = null
);

public record RequestRevokeDto(string Reason);

public record ProcessRevokeDto(bool Approved, string? Note = null);

public record TransferApprovalStepRequest(int TargetEmployeeId, string? Comment = null);

/// <summary>TargetStepOrder: 0 là trả về người gửi. ResumeHere: bước được trả duyệt xong thì quay thẳng về bước hiện tại.</summary>
public record ReturnApprovalStepRequest(int? TargetStepOrder = null, string? Comment = null, bool ResumeHere = false);

/// <summary>Position: Before (duyệt trước tôi), With (cùng duyệt với tôi), After (duyệt sau tôi, bước của tôi được duyệt luôn).</summary>
public record AddApprovalApproverRequest(
    IReadOnlyList<int> EmployeeIds,
    string Position = "After",
    string Mode = "All",
    string? Comment = null);

public record RemoveApprovalApproverRequest(int StepId, string? Comment = null);

public record HandoverApprovalRequest(int FromEmployeeId, int ToEmployeeId);

public record HandoverApprovalResponse(int TransferredSteps, int AffectedRequests);

public record ApproverCandidateDto(int EmployeeId, int UserId, string FullName, string? DepartmentName);

public record ApprovalStepDto(
    int Id,
    int StepOrder,
    int ApproverId,
    string ApproverCode,
    string ApproverName,
    string? StepRole,
    string Status,
    string? Comment,
    DateTime? ActionAt,
    string? ApproverAvatarUrl = null,
    string Mode = "All",
    ApprovalStepOptions? Options = null,
    bool IsAdded = false,
    [property: System.Text.Json.Serialization.JsonConverter(typeof(Common.SignedPhotoUrlConverter))] string? SignatureUrl = null,
    DateTime? RevokeAgreedAt = null
);

public record ApprovalRequestDto(
    int Id,
    string RequestCode,
    int RequesterId,
    string RequesterCode,
    string RequesterName,
    string DepartmentName,
    string RequestType,
    string Category,
    string Title,
    string? Reason,
    string PayloadJson,
    decimal? TotalAmount,
    string? AttachmentsJson,
    IReadOnlyList<AttachmentItemDto> Attachments,
    string? CcUserIdsJson,
    IReadOnlyList<CcUserDto> CcUsers,
    int CurrentStep,
    string Status,
    string PaymentStatus,
    int? PaidBy,
    DateTime? PaidAt,
    string? PaymentProofUrl,
    DateTime SubmittedAt,
    DateTime? CompletedAt,
    IReadOnlyList<ApprovalStepDto> Steps,
    string RevokeStatus = "None",
    string? RevokeReason = null,
    DateTime? RevokeRequestedAt = null,
    string? RevokeProcessorNote = null,
    string? RequesterAvatarUrl = null,
    AdvanceSettlementDto? Advance = null,
    int? ModifyOfRequestId = null,
    ApprovalRequestActionsDto? Actions = null,
    /// <summary>Các ô đã ẩn với người đang xem theo cấu hình của bước duyệt.</summary>
    IReadOnlyList<string>? HiddenFields = null
);

public record ApprovalCenterResponse(
    int PendingApprovalCount,
    IReadOnlyList<ApprovalRequestDto> MyRequests,
    IReadOnlyList<ApprovalRequestDto> PendingMyApproval,
    IReadOnlyList<ApprovalRequestDto> ProcessedByMe,
    IReadOnlyList<ApprovalRequestDto> WaitingPayment,
    IReadOnlyList<ApprovalRequestDto> PendingRevokes,
    /// <summary>Tạm ứng đã chi mà chưa tất toán: của mình, hoặc của cả công ty với người chi tiền.</summary>
    IReadOnlyList<ApprovalRequestDto> OpenAdvances,
    IReadOnlyList<ApprovalRequestDto> CcToMe
);

public record NotificationDto(
    int Id,
    string Title,
    string Message,
    string Type,
    int? ReferenceId,
    string? ActionUrl,
    bool IsRead,
    DateTime CreatedAt
);

public record BatchApprovalActionRequest(
    IReadOnlyList<int> RequestIds,
    string Action, // Approve | Reject
    string? Comment = null
);

public record BatchApprovalItemResult(
    int RequestId,
    string RequestCode,
    bool Success,
    string Message
);

public record BatchApprovalActionResponse(
    int TotalRequested,
    int SuccessCount,
    int FailedCount,
    IReadOnlyList<BatchApprovalItemResult> Results
);
