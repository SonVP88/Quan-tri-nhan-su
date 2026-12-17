export interface ChatMember {
  userId: number;
  employeeId?: number | null;
  fullName: string;
  email: string;
  avatarUrl?: string | null;
  positionName?: string | null;
  departmentName?: string | null;
  memberRole: 'Owner' | 'Admin' | 'Member' | string;
  isOnline: boolean;
}

export interface ChatRoom {
  id: number;
  roomType: 'Direct' | 'Department' | 'Group';
  name: string;
  description?: string | null;
  departmentId?: number | null;
  avatarUrl?: string | null;
  onlyAdminCanSend: boolean;
  allowMemberInvite: boolean;
  pinnedMessageId?: number | null;
  pinnedMessage?: ChatMessage | null;
  isDissolved: boolean;
  myRole: 'Owner' | 'Admin' | 'Member' | string;
  lastMessagePreview?: string | null;
  lastMessageAt?: string | null;
  unreadCount: number;
  peerUserId?: number | null;
  isOnline: boolean;
  isMuted: boolean;
  memberCount: number;
  members: ChatMember[];
}

export interface UpdateGroupRoomPayload {
  name?: string | null;
  description?: string | null;
  avatarUrl?: string | null;
  onlyAdminCanSend?: boolean;
  allowMemberInvite?: boolean;
}

export interface ChatAttachment {
  url: string;
  fileName: string;
  contentType: string;
  size: number;
}

export interface ChatMessage {
  id: number;
  roomId: number;
  senderUserId?: number | null;
  senderName: string;
  senderAvatarUrl?: string | null;
  isBotMessage: boolean;
  messageType: 'Text' | 'Image' | 'File' | 'System' | 'AiActionCard' | 'TaskCard';
  content: string;
  attachmentsJson?: string | null;
  mentionedUserIdsJson?: string | null;
  replyToMessageId?: number | null;
  actionCardJson?: string | null;
  actionRequestedByUserId?: number | null;
  actionStatus?: 'Pending' | 'Confirmed' | 'Cancelled' | null;
  isRecalled: boolean;
  createdAt: string;
}

