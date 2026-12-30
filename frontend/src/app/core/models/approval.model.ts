import { ApprovalFormFieldRule } from '../services/admin-settings.service';

export interface ApprovalStepItem {
  id: number;
  stepOrder: number;
  approverId: number;
  approverCode: string;
  approverName: string;
  approverAvatarUrl?: string | null;
  stepRole?: string;
  status: 'Waiting' | 'Pending' | 'Approved' | 'Rejected' | 'Skipped' | string;
  comment?: string;
  actionAt?: string;
  /** All: tất cả cùng bước đồng ý; Any: một người bất kỳ; Sequential: lần lượt. */
  mode?: string;
  options?: ApprovalStepOptions | null;
  /** Người duyệt được thêm trong lúc duyệt nên bỏ được. */
  isAdded?: boolean;
  signatureUrl?: string | null;
  revokeAgreedAt?: string | null;
}

/** Quyền của người duyệt ở một bước, theo cấu hình lúc gửi đơn. */
export interface ApprovalStepOptions {
  allowTransfer: boolean;
  allowAddApprover: boolean;
  allowReturn: boolean;
  requireComment: boolean;
  requireSignature: boolean;
  hiddenFields?: string[] | null;
  editableFields?: string[] | null;
}

export interface ApprovalEventItem {
  id: number;
  kind: string;
  employeeId?: number | null;
  actorName: string;
  actorAvatarUrl?: string | null;
  content?: string | null;
  createdAt: string;
}

/** Mẫu đơn kèm việc người đang đăng nhập có được gửi hay không. */
export interface ApprovalTemplateInfo {
  requestType: string;
  canSubmit: boolean;
  formFields: ApprovalFormFieldRule[];
}

export interface CcUserItem {
  userId: number;
  fullName: string;
  roleCode: string;
  employeeId?: number | null;
}

export interface AttachmentItem {
  fileName: string;
  fileUrl: string;
  fileSize: number;
  contentType: string;
}

export interface ExpenseLineItem {
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface PreviewApprovalStep {
  stepOrder: number;
  approverId: number;
  approverName: string;
  avatarUrl?: string;
  stepRole: string;
  mode?: string;
}

export interface PreviewApprovalFlowResponse {
  category: string;
  steps: PreviewApprovalStep[];
  ccUsers: CcUserItem[];
  notes?: string[] | null;
  /** Các bước người gửi phải tự chọn người duyệt. */
  choices?: { nodeId: string; stepNumber: number }[] | null;
}

/** Tình trạng quyết toán của khoản tạm ứng đã chi. */
export interface AdvanceSettlement {
  state: 'Open' | 'Submitted' | 'WaitingRefund' | 'WaitingPayout' | 'Settled';
  dueDate?: string | null;
  isOverdue: boolean;
  settlementRequestId?: number | null;
  settlementCode?: string | null;
  spentAmount?: number | null;
  netAmount?: number | null;
}

export interface ApprovalRequestItem {
  id: number;
  requestCode: string;
  requesterId: number;
  requesterCode: string;
  requesterName: string;
  requesterAvatarUrl?: string | null;
  departmentName: string;
  requestType: string;
  category: 'Attendance' | 'Finance' | 'HR' | 'Admin' | string;
  title: string;
  reason?: string;
  payloadJson: string;
  totalAmount?: number;
  attachmentsJson?: string;
  attachments?: AttachmentItem[];
  ccUserIdsJson?: string;
  ccUsers?: CcUserItem[];
  currentStep: number;
  status: 'Pending' | 'Returned' | 'Approved' | 'Rejected' | 'Withdrawn' | 'Cancelled' | 'Replaced' | string;
  paymentStatus: 'None' | 'Unpaid' | 'Paid' | string;
  paidBy?: number;
  paidAt?: string;
  paymentProofUrl?: string;
  submittedAt: string;
  completedAt?: string;
  steps: ApprovalStepItem[];
  /** Người gửi xin hủy đơn đã duyệt. */
  revokeStatus?: 'None' | 'PendingRevoke' | 'Revoked' | 'RevokeRejected' | string;
  revokeReason?: string | null;
  revokeRequestedAt?: string | null;
  revokeProcessorNote?: string | null;
  advance?: AdvanceSettlement | null;
  /** Đơn đã duyệt mà đơn này sẽ thay thế. */
  modifyOfRequestId?: number | null;
  /** Người gửi còn làm được gì với đơn. */
  actions?: { canWithdraw: boolean; canRevoke: boolean; canModify: boolean; canResubmit: boolean } | null;
  /** Các ô đã ẩn với người đang xem. */
  hiddenFields?: string[] | null;
}

export interface ApprovalCenterResponse {
  pendingApprovalCount: number;
  myRequests: ApprovalRequestItem[];
  pendingMyApproval: ApprovalRequestItem[];
  processedByMe: ApprovalRequestItem[];
  waitingPayment: ApprovalRequestItem[];
  pendingRevokes: ApprovalRequestItem[];
  /** Tạm ứng đã chi mà chưa tất toán. */
  openAdvances: ApprovalRequestItem[];
  ccToMe: ApprovalRequestItem[];
}

export interface ApproverCandidateItem {
  employeeId: number;
  userId: number;
  fullName: string;
  departmentName?: string;
}

export interface ApprovalDelegation {
  id: number;
  fromUserId: number;
  fromUserName: string;
  toUserId: number;
  toUserName: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
}

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  type: string;
  referenceId?: number;
  actionUrl?: string;
  isRead: boolean;
  createdAt: string;
}
