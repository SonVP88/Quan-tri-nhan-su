export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  errors?: Record<string, string[]> | unknown;
}

export interface UserProfile {
  userId: number;
  employeeId?: number;
  email: string;
  fullName: string;
  employeeCode?: string;
  avatarUrl?: string;
  role: 'SuperAdmin' | 'HR' | 'CB' | 'Manager' | 'Employee' | string;
  roleName: string;
  departmentName?: string;
  positionName?: string;
  mustChangePassword?: boolean;
  permissions: string[];
  preferredLanguage?: 'vi' | 'en' | string;
}

export interface AdminResetPasswordResponse {
  userId: number;
  email: string;
  temporaryPassword: string;
  mustChangePassword: boolean;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  user: UserProfile;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

