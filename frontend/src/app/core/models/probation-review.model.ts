export type ProbationReviewStatus =
  | 'PendingSelfReview'
  | 'PendingManager'
  | 'PendingHRApproval'
  | 'Approved'
  | 'Rejected';

export type ProbationResult = 'Pass' | 'Extend' | 'Fail';

export interface SelfReviewPayload {
  achievements: string;
  challenges: string;
  expectations: string;
}

export interface ManagerEvaluationPayload {
  technical: number;
  delivery: number;
  proactivity: number;
  teamwork: number;
  compliance: number;
  comment: string;
}

export interface ProbationReview {
  id: number;
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  employeeEmail: string;
  employeeAvatarUrl?: string | null;
  departmentName: string;
  positionName: string;
  currentBaseSalary: number;
  currentInsuranceSalary?: number | null;
  reviewerUserId: number;
  reviewerName: string;
  probationStartDate: string;
  probationEndDate: string;
  selfReview?: SelfReviewPayload | null;
  managerEvaluation?: ManagerEvaluationPayload | null;
  overallScore?: number | null;
  result?: ProbationResult | null;
  proposedBaseSalary?: number | null;
  proposedInsuranceSalary?: number | null;
  extendDays?: number | null;
  status: ProbationReviewStatus;
  approvedByUserId?: number | null;
  approvedByName?: string | null;
  approvedAt?: string | null;
  hrNote?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateProbationReviewPayload {
  employeeId: number;
  reviewerUserId?: number | null;
  probationStartDate?: string | null;
  probationEndDate?: string | null;
}

export interface SubmitSelfReviewPayload {
  achievements: string;
  challenges: string;
  expectations: string;
}

export interface SubmitManagerEvaluationPayload {
  technical: number;
  delivery: number;
  proactivity: number;
  teamwork: number;
  compliance: number;
  comment: string;
  result: ProbationResult;
  proposedBaseSalary?: number | null;
  proposedInsuranceSalary?: number | null;
  extendDays?: number | null;
}

export interface HrFinalizeProbationPayload {
  approved: boolean;
  finalBaseSalary?: number | null;
  finalInsuranceSalary?: number | null;
  lastWorkingDate?: string | null;
  hrNote?: string | null;
}

