import { Plus } from 'lucide-angular';
import { AdvanceSettlement, ApprovalRequestItem } from '../../core/models/approval.model';

export type ApprovalTab = 'pending' | 'my' | 'processed' | 'waitingPayment' | 'revoke' | 'advance';
export type CategoryFilter = 'ALL' | 'Attendance' | 'Finance' | 'HR' | 'Admin';

export interface ApprovalTemplate {
  type: string;
  category: 'Attendance' | 'Finance' | 'HR' | 'Admin';
  title: string;
  desc: string;
  icon: typeof Plus;
  iconBg: string;
  iconColor: string;
}

/** Phần liên kết tạm ứng ghi trong đơn hoàn ứng. */
export interface SettlementPayload {
  advanceRequestId: number;
  advanceRequestCode: string;
  advanceTitle: string;
  advanceAmount: number;
  /** Đã tiêu trừ tạm ứng: dương là chi thêm cho nhân viên, âm là thu lại. */
  netAmount: number;
}

export function settlementOf(req: ApprovalRequestItem | null | undefined): SettlementPayload | null {
  if (req?.requestType !== 'Reimbursement' || !req.payloadJson.includes('advanceRequestId')) return null;
  const payload = JSON.parse(req.payloadJson) as SettlementPayload;
  return payload.advanceRequestId ? payload : null;
}

export function advanceLabel(advance: AdvanceSettlement): { text: string; variant: 'success' | 'warning' | 'danger' | 'info' } {
  switch (advance.state) {
    case 'Submitted': return { text: 'Chờ duyệt hoàn ứng', variant: 'info' };
    case 'WaitingRefund': return { text: 'Chờ thu tiền thừa', variant: 'warning' };
    case 'WaitingPayout': return { text: 'Chờ chi thêm', variant: 'warning' };
    case 'Settled': return { text: 'Đã tất toán', variant: 'success' };
    default: return advance.isOverdue ? { text: 'Quá hạn hoàn ứng', variant: 'danger' } : { text: 'Chưa hoàn ứng', variant: 'warning' };
  }
}
