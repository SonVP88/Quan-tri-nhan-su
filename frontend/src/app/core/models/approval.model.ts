export interface ApprovalStepItem {
  id: number;
  stepOrder: number;
  approverId: number;
  approverCode: string;
  approverName: string;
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
}

export interface ApprovalRequestItem {
  id: number;
  requestCode: string;
  requesterId: number;
  requesterCode: string;
  requesterName: string;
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
}

export interface ApprovalCenterResponse {
  pendingApprovalCount: number;
  myRequests: ApprovalRequestItem[];
  pendingMyApproval: ApprovalRequestItem[];
  processedByMe: ApprovalRequestItem[];
  waitingPayment: ApprovalRequestItem[];
}

export interface ApprovalDelegationItem {
  id: number;
  fromUserId: number;
  fromUserName: string;
  toUserId: number;
  toUserName: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
}

export interface ApproverCandidateItem {
  employeeId: number;
  userId: number;
  fullName: string;
  departmentName?: string;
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
