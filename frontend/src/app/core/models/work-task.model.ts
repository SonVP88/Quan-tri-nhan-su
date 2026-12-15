export interface WorkUser {
  id: number;
  employeeId?: number | null;
  fullName: string;
  email: string;
  roleCode: string;
  departmentName?: string | null;
  positionName?: string | null;
  avatarUrl?: string | null;
}

export interface WorkPhase {
  id: number;
  projectId: number;
  name: string;
  sortOrder: number;
  status: string; // Active, Completed
  startDate?: string | null;
  endDate?: string | null;
  taskCount: number;
  doneCount: number;
}

export interface WorkProject {
  id: number;
  projectCode: string;
  name: string;
  description?: string | null;
  status: string; // Active, On Hold, Completed
  active: boolean;
  managerUserId?: number | null;
  managerName?: string | null;
  departmentId?: number | null;
  departmentName?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  memberUserIds: number[];
  members: WorkUser[];
  phases: WorkPhase[];
  taskCount: number;
  doneTaskCount: number;
  createdAt: string;
}

export interface WorkTask {
  id: number;
  title: string;
  description: string;
  assigneeId?: number | null;
  assigneeName?: string | null;
  assignees: WorkUser[];
  ccUsers: WorkUser[];
  createdBy: number;
  createdByName: string;
  status: string;
  taskType: string;
  priority: string;
  startDate?: string | null;
  endDate?: string | null;
  deadline?: string | null;
  deadlineState: 'none' | 'ok' | 'soon' | 'overdue' | 'done';
  estimatedHours: number;
  actualHours: number;
  parentTaskId?: number | null;
  parentTaskTitle?: string | null;
  projectId?: number | null;
  projectCode?: string | null;
  projectName?: string | null;
  phaseId?: number | null;
  phaseName?: string | null;
  source: string;
  subTaskCount: number;
  subTaskDoneCount: number;
  commentCount: number;
  checklistCount: number;
  checklistDoneCount: number;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
}

export interface WorkTaskComment {
  id: number;
  taskId: number;
  userId: number;
  userName: string;
  avatarUrl?: string | null;
  content: string;
  createdAt: string;
}

export interface WorkTaskChecklistItem {
  id: number;
  taskId: number;
  title: string;
  isDone: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface WorkTaskHistory {
  id: number;
  taskId: number;
  action: string;
  oldValue?: string | null;
  newValue?: string | null;
  changedBy: number;
  changedByName: string;
  createdAt: string;
}

export interface WorkTaskDetail {
  task: WorkTask;
  subTasks: WorkTask[];
  comments: WorkTaskComment[];
  checklist: WorkTaskChecklistItem[];
  history: WorkTaskHistory[];
}

export interface WorkHubLookups {
  users: WorkUser[];
  projects: WorkProject[];
  departments: { id: number; departmentCode: string; departmentName: string }[];
  canManage: boolean;
  currentUserId: number;
}

export interface WorkTaskRequest {
  title: string;
  description?: string;
  assigneeId?: number | null;
  assigneeIds?: number[];
  ccUserIds?: number[];
  createdBy?: number | null;
  status?: string;
  taskType?: string;
  priority?: string;
  startDate?: string | null;
  endDate?: string | null;
  deadline?: string | null;
  estimatedHours?: number | null;
  actualHours?: number | null;
  parentTaskId?: number | null;
  projectId?: number | null;
  phaseId?: number | null;
  source?: string;
}

export interface WorkProjectRequest {
  projectCode: string;
  name: string;
  description?: string | null;
  status?: string;
  active?: boolean;
  managerUserId?: number | null;
  departmentId?: number | null;
  startDate?: string | null;
  endDate?: string | null;
  memberUserIds?: number[];
  initialPhases?: string[];
}

export const WORK_TASK_TYPES = ['Task', 'Bug', 'Feature', 'Support'] as const;
export const WORK_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'] as const;
export const WORK_STANDARD_STATUSES = ['Todo', 'InProgress', 'Review', 'Done', 'Cancelled'] as const;
export const WORK_BUG_STATUSES = ['Todo', 'InProgress', 'Fixed', 'Testing', 'Reopened', 'Done', 'Cancelled'] as const;

export function statusesForTaskType(taskType: string): readonly string[] {
  return taskType === 'Bug' ? WORK_BUG_STATUSES : WORK_STANDARD_STATUSES;
}

export const STATUS_LABELS: Record<string, string> = {
  Todo: 'Chờ làm',
  InProgress: 'Đang làm',
  Review: 'Chờ duyệt',
  Fixed: 'Đã sửa',
  Testing: 'Đang test',
  Reopened: 'Mở lại',
  Done: 'Hoàn thành',
  Cancelled: 'Đã huỷ'
};

export const TASK_TYPE_LABELS: Record<string, string> = {
  Task: 'Công việc',
  Bug: 'Lỗi (Bug)',
  Feature: 'Tính năng',
  Support: 'Hỗ trợ'
};

export const PRIORITY_LABELS: Record<string, string> = {
  Low: 'Thấp',
  Medium: 'Trung bình',
  High: 'Cao',
  Urgent: 'Khẩn cấp'
};

export const PROJECT_STATUS_LABELS: Record<string, string> = {
  Active: 'Đang triển khai',
  'On Hold': 'Tạm dừng',
  Completed: 'Hoàn thành'
};

