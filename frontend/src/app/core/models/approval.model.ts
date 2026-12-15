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

export interface ApprovalRequestItem {
  id: number;
  requestCode: string;
  requesterId: number;
  requesterCode: string;
  requesterName: string;
  departmentName: string;
  requestType: 'Leave' | 'OT' | 'LateEarly' | 'AttendanceFix' | string;
  title: string;
  reason?: string;
  payloadJson: string;
  currentStep: number;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Cancelled' | string;
  submittedAt: string;
  completedAt?: string;
  steps: ApprovalStepItem[];
}

export interface ApprovalCenterResponse {
  pendingApprovalCount: number;
  myRequests: ApprovalRequestItem[];
  pendingMyApproval: ApprovalRequestItem[];
  processedByMe: ApprovalRequestItem[];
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

