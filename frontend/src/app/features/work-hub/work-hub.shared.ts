
export interface TaskFormModel {
  title: string;
  description: string;
  projectId: number | null;
  phaseId: number | null;
  parentTaskId: number | null;
  parentTaskTitle: string;
  taskType: string;
  status: string;
  priority: string;
  assigneeIds: number[];
  ccUserIds: number[];
  createdBy: number | null;
  startDate: string;
  endDate: string;
  deadline: string;
  estimatedHours: number | null;
  actualHours: number | null;
  recurrenceRule: string;
  customFieldsJson: string;
}

export interface ProjectFormModel {
  id: number | null;
  projectCode: string;
  name: string;
  description: string;
  status: string;
  managerUserId: number | null;
  departmentId: number | null;
  startDate: string;
  endDate: string;
  memberUserIds: number[];
  initialPhasesText: string;
}
