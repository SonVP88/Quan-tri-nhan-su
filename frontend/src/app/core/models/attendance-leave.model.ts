export interface AttendanceLogItem {
  id: number;
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  workShiftId: number;
  shiftName: string;
  workDate: string;
  checkInTime?: string;
  checkOutTime?: string;
  checkInSource?: string;
  checkOutSource?: string;
  checkInPhotoUrl?: string;
  checkOutPhotoUrl?: string;
  faceMatchScore?: number;
  checkInIp?: string;
  officeLocationId?: number;
  officeLocationName?: string;
  wifiLabel?: string;
  lateMinutes: number;
  earlyLeaveMins: number;
  workHours: number;
  overtimeHours: number;
  status: 'Present' | 'Late' | 'EarlyLeave' | 'WFH' | 'Absent' | 'OnLeave' | 'Holiday' | string;
  notes?: string;
}

export interface MyTimesheetResponse {
  month: number;
  year: number;
  todayLog?: AttendanceLogItem | null;
  presentDays: number;
  lateDays: number;
  wfhDays: number;
  totalWorkHours: number;
  totalOvertimeHours: number;
  logs: AttendanceLogItem[];
  today?: string;
  standardWorkDays?: number;
  missingDays?: number;
  days?: MyTimesheetDayItem[];
}

export interface MyTimesheetDayItem {
  workDate: string;
  isWorkingDay: boolean;
  isHoliday: boolean;
  isEmploymentDay: boolean;
  holidayName?: string | null;
  hasPendingExplanation: boolean;
  correction?: AttendanceCorrection | null;
  permits?: LateEarlyPermit[] | null;
}

/** Đơn đi muộn/về sớm trong ngày: số phút được duyệt, hoặc đang xin nếu chưa duyệt. */
export interface LateEarlyPermit {
  requestCode: string;
  subType: 'Late' | 'EarlyLeave' | string;
  minutes: number;
  isApproved: boolean;
}

/** Giờ chấm công ban đầu của ngày đã được duyệt sửa công. */
export interface AttendanceCorrection {
  requestCode: string;
  originalCheckIn?: string | null;
  originalCheckOut?: string | null;
  originalLateMinutes: number;
  originalEarlyLeaveMins: number;
  originalCheckInSource?: string | null;
  originalCheckOutSource?: string | null;
  approvedAt?: string | null;
}

export interface AttendancePunchItem {
  checkInTime?: string | null;
  checkOutTime?: string | null;
  checkInSource?: string | null;
  checkOutSource?: string | null;
  checkInPhotoUrl?: string | null;
  checkOutPhotoUrl?: string | null;
  faceMatchScore?: number | null;
  checkInIp?: string | null;
  officeName?: string | null;
}

export interface AttendanceDayDetail {
  employeeId: number;
  workDate: string;
  shiftName: string;
  shiftStart: string;
  shiftEnd: string;
  graceMinutes: number;
  log?: AttendanceLogItem | null;
  punches: AttendancePunchItem[];
  correction?: AttendanceCorrection | null;
  hasPendingCorrection: boolean;
  permits?: LateEarlyPermit[] | null;
}

export interface AttendanceDayCell {
  day: number;
  status: string;
  workHours: number;
  lateMinutes: number;
  checkInTime?: string;
  checkOutTime?: string;
  checkInPhotoUrl?: string;
  checkOutPhotoUrl?: string;
  faceMatchScore?: number;
  checkInIp?: string;
  wifiLabel?: string;
  isCorrected?: boolean;
}

export interface OfficeLocationItem {
  id: number;
  name: string;
  allowedIps: string[];
  wifiLabel?: string;
  latitude?: number;
  longitude?: number;
  radiusMeters: number;
  requireFaceMatch: boolean;
  faceMatchThreshold: number;
  isActive: boolean;
  wifiBssids?: string[];
}

export interface NetworkCheckItem {
  clientIp: string;
  isOfficeWifi: boolean;
  hasApprovedRemoteToday: boolean;
  officeLocationId?: number;
  officeName?: string;
  wifiLabel?: string;
  requireFaceMatch: boolean;
  faceMatchThreshold: number;
  hasRegisteredFace: boolean;
  facePendingReview?: boolean;
  shiftName?: string | null;
  shiftStart?: string | null;
  shiftEnd?: string | null;
}

export interface AttendanceGroupShiftItem {
  id: number;
  workShiftId: number;
  shiftCode: string;
  shiftName: string;
  startTime: string;
  endTime: string;
  isDefault: boolean;
}

export interface AttendanceGroupMemberItem {
  employeeId: number;
  employeeCode: string;
  fullName: string;
  departmentName: string;
}

export interface AttendanceGroupItem {
  id: number;
  groupCode: string;
  groupName: string;
  description?: string;
  timezone: string;
  requireFaceMatch?: boolean;
  faceMatchThreshold?: number;
  requireOfficeNetwork?: boolean;
  allowWfhBypassNetwork?: boolean;
  allowGps?: boolean;
  allowWifi?: boolean;
  allowMultiplePunches: boolean;
  requireOvertimeApproval: boolean;
  isActive: boolean;
  shifts: AttendanceGroupShiftItem[];
  schedule?: AttendanceGroupScheduleDayItem[];
  members: AttendanceGroupMemberItem[];
}

export interface AttendanceGroupScheduleDayItem {
  dayOfWeek: number;
  isWorkingDay: boolean;
  workShiftId?: number | null;
  shiftName?: string | null;
}

export interface AttendanceAnomalyItem {
  employeeId: number;
  employeeCode: string;
  fullName: string;
  workDate: string;
  type: string;
  detail: string;
  status: string;
}

export interface EmployeeAttendanceSummary {
  employeeId: number;
  employeeCode: string;
  fullName: string;
  departmentName: string;
  presentDays: number;
  lateDays: number;
  wfhDays: number;
  totalWorkHours: number;
  totalOvertimeHours: number;
  days: AttendanceDayCell[];
  avatarUrl?: string | null;
}

export interface AttendanceSummaryResponse {
  month: number;
  year: number;
  daysInMonth: number;
  employees: EmployeeAttendanceSummary[];
}

export interface LeaveTypeItem {
  id: number;
  leaveTypeCode: string;
  leaveTypeName: string;
  defaultDaysPerYear: number;
  isPaid: boolean;
  requiresAttachment: boolean;
  description?: string;
  isActive: boolean;
}

export interface LeaveBalanceItem {
  id: number;
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  leaveTypeId: number;
  leaveTypeCode: string;
  leaveTypeName: string;
  isPaid: boolean;
  year: number;
  totalDays: number;
  usedDays: number;
  pendingDays: number;
  remainingDays: number;
  carriedOverDays: number;
  carriedOverExpireDate?: string | null;
  /** Định mức cả năm; `totalDays` của phép năm chỉ là phần tích luỹ đến tháng này. */
  annualQuotaDays: number;
}

export interface LeaveCalendarItem {
  employeeId: number;
  employeeName: string;
  departmentName: string;
  startDate: string;
  endDate: string;
  session: string;
  leaveTypeName?: string | null;
  isPending: boolean;
}

export interface LeaveRolloverPreview {
  fromYear: number;
  toYear: number;
  carryMode: 'All' | 'Limited' | 'None';
  maxCarryOverDays: number | null;
  expireDate: string | null;
  rows: {
    employeeId: number;
    employeeCode: string;
    employeeName: string;
    departmentName: string;
    unusedDays: number;
    carryDays: number;
    lostDays: number;
    newQuotaDays: number;
    alreadyOpened: boolean;
  }[];
}

export interface ValidateLeaveBalanceResponse {
  isValid: boolean;
  message: string;
  remainingDays: number;
}

export interface LeaveTypeConfigItem {
  id: number;
  code: string;
  nameVi: string;
  nameEn: string;
  minUnit: 'Day' | 'HalfDay' | 'Hour' | string;
  countMethod: 'WorkingDays' | 'CalendarDays' | string;
  isPaid: boolean;
  deductsLeaveBalance: boolean;
  balanceType: 'None' | 'Annual' | 'Compensatory' | string;
  allowProbation: boolean;
  genderRestriction: 'All' | 'Male' | 'Female' | string;
  maxDaysPerRequest?: number | null;
  maxDaysPerYear?: number | null;
  requireDocThresholdDays?: number | null;
  allowRetroactiveDays: number;
  displayOrder: number;
  isActive: boolean;
}

export interface UpsertLeaveTypeConfigPayload {
  code: string;
  nameVi: string;
  nameEn: string;
  minUnit: string;
  countMethod: string;
  isPaid: boolean;
  deductsLeaveBalance: boolean;
  balanceType: string;
  allowProbation: boolean;
  genderRestriction: string;
  maxDaysPerRequest?: number | null;
  maxDaysPerYear?: number | null;
  requireDocThresholdDays?: number | null;
  allowRetroactiveDays: number;
  displayOrder: number;
}

export interface AvailableLeaveTypeItem {
  id: number;
  code: string;
  nameVi: string;
  nameEn: string;
  minUnit: 'Day' | 'HalfDay' | 'Hour' | string;
  countMethod: 'WorkingDays' | 'CalendarDays' | string;
  isPaid: boolean;
  deductsLeaveBalance: boolean;
  balanceType: string;
  availableDays?: number | null;
  maxDaysPerRequest?: number | null;
  maxDaysPerYear?: number | null;
  requireDocThresholdDays?: number | null;
  allowRetroactiveDays: number;
}

export interface AttendanceLeaveContext {
  hasCheckedIn: boolean;
  hasCheckedOut: boolean;
  workHours: number;
  allowedSessions: string[];
  blockReason?: string | null;
}

export interface AvailableLeaveTypesResponse {
  leaveTypes: AvailableLeaveTypeItem[];
  attendanceContext: AttendanceLeaveContext;
}

export interface CalculateLeaveDurationPayload {
  leaveTypeCode: string;
  startDate: string;
  endDate: string;
  leaveSession: string;
  startTime?: string | null;
  endTime?: string | null;
}

export interface CalculateLeaveDurationResponse {
  durationDays: number;
  durationHours: number;
  requireDocument: boolean;
  countMethod: string;
}

export interface AttendancePeriodSummary {
  id: number;
  month: number;
  year: number;
  status: 'Open' | 'Confirming' | 'Locked' | string;
  confirmDeadline?: string | null;
  lockedAt?: string | null;
  lockedByName?: string | null;
  totalActiveEmployees: number;
  confirmedCount: number;
  disputedCount: number;
  pendingCount: number;
  myConfirmationStatus?: 'Pending' | 'Confirmed' | 'Disputed' | string | null;
  myDisputeNote?: string | null;
  /** Đơn nghỉ, làm thêm, sửa công trong tháng còn chờ duyệt. */
  pendingRequestCount: number;
}

export interface AttendanceConfirmationItem {
  employeeId: number;
  employeeCode: string;
  fullName: string;
  avatarUrl?: string | null;
  departmentName: string;
  status: 'Pending' | 'Confirmed' | 'Disputed' | string;
  disputeNote?: string | null;
  confirmedAt?: string | null;
}
