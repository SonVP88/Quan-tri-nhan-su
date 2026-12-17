export type ChatTaskPriority = 'Low' | 'Medium' | 'High' | 'Urgent';
export type ChatTaskStatus = 'Todo' | 'InProgress' | 'Done' | 'Cancelled';
export type ChatTaskScope = '' | 'assigned_to_me' | 'created_by_me' | 'following' | 'team';

export interface ChatTask {
  id: number;
  title: string;
  description?: string | null;
  creatorUserId: number;
  creatorName: string;
  assigneeUserId: number;
  assigneeName: string;
  followerUserIds: number[];
  sourceRoomId?: number | null;
  sourceMessageId?: number | null;
  priority: ChatTaskPriority;
  status: ChatTaskStatus;
  dueDate?: string | null;
  completedAt?: string | null;
  reminderSentAt?: string | null;
  isOverdue: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ChatTaskSummary {
  todoCount: number;
  inProgressCount: number;
  overdueCount: number;
  doneCount: number;
}

export interface ChatTaskListResponse {
  items: ChatTask[];
  summary: ChatTaskSummary;
}

export interface CreateChatTaskPayload {
  title: string;
  description?: string | null;
  assigneeUserId: number;
  followerUserIds?: number[] | null;
  sourceRoomId?: number | null;
  sourceMessageId?: number | null;
  priority?: ChatTaskPriority;
  dueDate?: string | null;
}

export interface UpdateChatTaskPayload {
  title?: string | null;
  description?: string | null;
  assigneeUserId?: number | null;
  followerUserIds?: number[] | null;
  priority?: ChatTaskPriority | null;
  dueDate?: string | null;
}

