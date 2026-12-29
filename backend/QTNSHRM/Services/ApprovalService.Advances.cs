using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using QTNSHRM.Common;
using QTNSHRM.Data;
using QTNSHRM.Models;

namespace QTNSHRM.Services;

/// <summary>Vòng đời tạm ứng: duyệt → chi tiền → nhân viên gửi đơn hoàn ứng → thu lại phần thừa hoặc chi thêm phần vượt.</summary>
public partial class ApprovalService
{
    private static int? LinkedAdvanceId(ApprovalRequest request) =>
        request.RequestType == "Reimbursement" ? JsonNode.Parse(request.PayloadJson)?["advanceRequestId"]?.GetValue<int>() : null;

    /// <summary>Số tiền thật sự ra khỏi quỹ. Đơn hoàn ứng chỉ tính phần chênh lệch (âm là thu lại), vì tiền gốc đã chi ở đơn tạm ứng.</summary>
    private static decimal CashAmount(ApprovalRequest request) =>
        LinkedAdvanceId(request) is null
            ? request.TotalAmount ?? 0m
            : JsonNode.Parse(request.PayloadJson)!["netAmount"]!.GetValue<decimal>();

    /// <summary>Đơn hoàn ứng còn hiệu lực theo từng khoản tạm ứng.</summary>
    private static Dictionary<int, ApprovalRequest> MapSettlements(IEnumerable<ApprovalRequest> requests) =>
        requests
            .Where(r => r.RequestType == "Reimbursement" && r.Status is "Pending" or "Approved")
            .Select(r => (AdvanceId: LinkedAdvanceId(r), Request: r))
            .Where(x => x.AdvanceId.HasValue)
            .GroupBy(x => x.AdvanceId!.Value)
            .ToDictionary(g => g.Key, g => g.OrderByDescending(x => x.Request.Status == "Approved").First().Request);

    private async Task<Dictionary<int, ApprovalRequest>> LoadSettlementsAsync(IReadOnlyCollection<int> requesterIds, CancellationToken cancellationToken) =>
        MapSettlements(await _dbContext.ApprovalRequests.AsNoTracking()
            .Where(r => requesterIds.Contains(r.RequesterId) && r.RequestType == "Reimbursement" &&
                        (r.Status == "Pending" || r.Status == "Approved") && r.PayloadJson.Contains("advanceRequestId"))
            .ToListAsync(cancellationToken));

    private static AdvanceSettlementDto? DescribeAdvance(ApprovalRequest request, IReadOnlyDictionary<int, ApprovalRequest> settlements)
    {
        if (request is not { RequestType: "CashAdvance", Status: "Approved", PaymentStatus: "Paid" }) return null;
        DateOnly? due = DateOnly.TryParse(JsonNode.Parse(request.PayloadJson)?["expectedDate"]?.ToString(), out var d) ? d : null;
        if (!settlements.TryGetValue(request.Id, out var settlement))
            return new AdvanceSettlementDto("Open", due, due < DateOnly.FromDateTime(VietnamTimeHelper.Now()));

        var net = CashAmount(settlement);
        var state = settlement.Status == "Pending" ? "Submitted"
            : settlement.PaymentStatus != "Unpaid" ? "Settled"
            : net < 0 ? "WaitingRefund" : "WaitingPayout";
        return new AdvanceSettlementDto(state, due, false, settlement.Id, settlement.RequestCode, settlement.TotalAmount, net);
    }

    private async Task<string> BuildReimbursementPayloadAsync(
        int employeeId, CreateApprovalRequestDto request, List<ExpenseLineItemDto> items, CancellationToken cancellationToken)
    {
        var payload = new JsonObject
        {
            ["bankName"] = request.BankName?.Trim() ?? "",
            ["bankAccountNo"] = request.BankAccountNo?.Trim() ?? "",
            ["accountHolder"] = request.AccountHolder?.Trim() ?? "",
            ["items"] = System.Text.Json.JsonSerializer.SerializeToNode(items, PayloadJsonOptions)
        };
        if (request.AdvanceRequestId is not { } advanceId) return payload.ToJsonString();

        var advance = await _dbContext.ApprovalRequests.AsNoTracking().FirstOrDefaultAsync(r => r.Id == advanceId, cancellationToken);
        if (advance is not { RequestType: "CashAdvance" } || advance.RequesterId != employeeId)
            throw new BusinessValidationException("advanceRequestId", "Không tìm thấy khoản tạm ứng này trong các đơn của bạn.");
        if (advance is not { Status: "Approved", PaymentStatus: "Paid" })
            throw new BusinessValidationException("advanceRequestId", "Khoản tạm ứng này chưa được chi tiền nên chưa cần hoàn ứng.");
        if ((await LoadSettlementsAsync(new[] { employeeId }, cancellationToken)).TryGetValue(advanceId, out var existing))
            throw new BusinessValidationException("advanceRequestId", $"Khoản tạm ứng này đã có đơn hoàn ứng {existing.RequestCode}.");

        var spent = items.Sum(i => i.Amount);
        var advanced = advance.TotalAmount ?? 0m;
        payload["advanceRequestId"] = advanceId;
        payload["advanceRequestCode"] = advance.RequestCode;
        payload["advanceTitle"] = advance.Title;
        payload["advanceAmount"] = advanced;
        payload["netAmount"] = spent - advanced;
        return payload.ToJsonString();
    }

    /// <summary>Tổng tạm ứng của nhân viên chưa có đơn hoàn ứng, để người duyệt biết trước khi cho ứng tiếp.</summary>
    private async Task<decimal> GetUnsettledAdvanceTotalAsync(int employeeId, CancellationToken cancellationToken)
    {
        var advances = await _dbContext.ApprovalRequests.AsNoTracking()
            .Where(r => r.RequesterId == employeeId && r.RequestType == "CashAdvance" && r.Status == "Approved" && r.PaymentStatus == "Paid")
            .ToListAsync(cancellationToken);
        if (advances.Count == 0) return 0m;
        var settlements = await LoadSettlementsAsync(new[] { employeeId }, cancellationToken);
        return advances.Where(a => !settlements.ContainsKey(a.Id)).Sum(a => a.TotalAmount ?? 0m);
    }

    /// <summary>Nhắc mỗi ngày một lần những người đã tới hạn mà chưa gửi đơn hoàn ứng.</summary>
    public async Task<int> RemindOpenAdvancesAsync(CancellationToken cancellationToken = default)
    {
        var advances = await _dbContext.ApprovalRequests.AsNoTracking()
            .Where(r => r.RequestType == "CashAdvance" && r.Status == "Approved" && r.PaymentStatus == "Paid")
            .ToListAsync(cancellationToken);
        if (advances.Count == 0) return 0;

        var settlements = await LoadSettlementsAsync(advances.Select(a => a.RequesterId).Distinct().ToList(), cancellationToken);
        var today = DateOnly.FromDateTime(VietnamTimeHelper.Now());
        var since = DateTime.UtcNow.AddHours(-24);
        var recent = (await _dbContext.Notifications.AsNoTracking()
            .Where(n => n.Type == "AdvanceReminder" && n.ReferenceId != null && n.CreatedAt >= since)
            .Select(n => n.ReferenceId!.Value)
            .ToListAsync(cancellationToken)).ToHashSet();
        var count = 0;
        foreach (var advance in advances)
        {
            if (DescribeAdvance(advance, settlements) is not { State: "Open", DueDate: { } due } || due > today || recent.Contains(advance.Id)) continue;
            await CreateNotificationForEmployeeAsync(
                advance.RequesterId,
                "Đến hạn hoàn ứng",
                $"Khoản tạm ứng '{advance.Title}' ({advance.TotalAmount ?? 0:N0} VNĐ) có hạn hoàn ứng {due:dd/MM/yyyy}. Vui lòng gửi đơn hoàn ứng kèm chứng từ.",
                "AdvanceReminder",
                advance.Id,
                $"/approvals?requestId={advance.Id}",
                cancellationToken);
            count++;
        }
        return count;
    }

    private static readonly System.Text.Json.JsonSerializerOptions PayloadJsonOptions = new();
}
