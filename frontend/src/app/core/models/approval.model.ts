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
}

export interface CcUserItem {
  userId: number;
  fullName: string;
  roleCode: string;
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
}

export interface PreviewApprovalFlowResponse {
  category: string;
  steps: PreviewApprovalStep[];
  ccUsers: CcUserItem[];
  notes?: string[] | null;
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
  status: 'Pending' | 'Approved' | 'Rejected' | 'Withdrawn' | 'Cancelled' | string;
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
