import { Plus } from 'lucide-angular';
import { AdvanceSettlement, ApprovalRequestItem } from '../../core/models/approval.model';

export type ApprovalTab = 'pending' | 'my' | 'processed' | 'waitingPayment' | 'revoke' | 'advance' | 'cc';
/** Hộp thoại xử lý đơn; reject, withdraw và revoke chỉ hỏi lý do. */
export type StepActionMode = 'transfer' | 'add' | 'remove' | 'return' | 'cc' | 'reject' | 'withdraw' | 'revoke';
export type CategoryFilter = 'ALL' | 'Attendance' | 'Finance' | 'HR' | 'Admin';

/** Tên mẫu đơn, dùng chung cho màn tạo đơn, danh sách đơn và cài đặt luồng duyệt. */
export const REQUEST_TYPE_LABELS: Record<string, string> = {
  Leave: 'Xin nghỉ phép',
  OT: 'Làm thêm giờ',
  LateEarly: 'Đi muộn, về sớm',
  AttendanceFix: 'Giải trình công',
  FaceCheck: 'Xác minh chấm công',
  WFH: 'Làm từ xa',
  BusinessTrip: 'Đi công tác',
  Payment: 'Đề nghị thanh toán',
  Reimbursement: 'Hoàn ứng chi phí',
  CashAdvance: 'Tạm ứng tiền mặt',
  Recruitment: 'Đề xuất tuyển dụng',
  Resignation: 'Xin nghỉ việc',
  ProfileUpdate: 'Cập nhật hồ sơ',
  Purchase: 'Đề xuất mua sắm',
  General: 'Đề xuất chung'
};

const OLD_TYPE_CODES: Record<string, string> = {
  LEAVE: 'Leave', OVERTIME: 'OT', ATTENDANCE_EXPLANATION: 'AttendanceFix', BUSINESS_TRIP: 'BusinessTrip', EMPLOYEE_PROFILE_UPDATE: 'ProfileUpdate'
};

export const requestTypeLabel = (type: string): string => REQUEST_TYPE_LABELS[OLD_TYPE_CODES[type] ?? type] ?? type;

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

/** Tên và màu trạng thái đơn, dùng chung cho trang chủ và trung tâm phê duyệt. */
export function requestStatusLabel(status: string): string {
  switch (status) {
    case 'Pending': return 'Chờ duyệt';
    case 'Approved': return 'Đã duyệt';
    case 'Rejected': return 'Từ chối';
    case 'Returned': return 'Chờ sửa lại';
    case 'Replaced': return 'Đã thay đơn mới';
    case 'Withdrawn': return 'Đã thu hồi';
    case 'Cancelled':
    case 'Revoked': return 'Đã hủy';
    default: return status;
  }
}

export function requestStatusVariant(status: string): 'success' | 'warning' | 'danger' | 'neutral' {
  switch (status) {
    case 'Approved': return 'success';
    case 'Pending':
    case 'Returned': return 'warning';
    case 'Rejected': return 'danger';
    default: return 'neutral';
  }
}
