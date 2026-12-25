
export type AdminTab = 'company' | 'accounts' | 'rbac' | 'attendance' | 'leaveTypes' | 'approval' | 'payroll' | 'taxPolicies' | 'automation' | 'ai';

export interface AuditLogItem {
  id: number;
  userEmail: string;
  action: string;
  entityName: string;
  entityId?: string;
  oldValues?: string;
  newValues?: string;
  ipAddress?: string;
  createdAt: string;
}

export type AuditDiffKind = 'changed' | 'added' | 'removed';

export interface AuditDiffRow {
  label: string;
  oldValue: string;
  newValue: string;
  changeType: AuditDiffKind;
}

export interface RawAuditDiff {
  labels: string[];
  oldValue: string;
  newValue: string;
  changeType: AuditDiffKind;
}

export interface TaxBracketFormRow {
  from: number;
  to: number | null;
  ratePercent: number;
}

export interface EmployeeRateForm {
  bhxh: number;
  bhyt: number;
  bhtn: number;
}

export interface EmployerRateForm extends EmployeeRateForm {
  unionFee: number;
}

export function isAuditRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function defaultTaxBracketRows(): TaxBracketFormRow[] {
  return [
    { from: 0, to: 10_000_000, ratePercent: 5 },
    { from: 10_000_000, to: 30_000_000, ratePercent: 10 },
    { from: 30_000_000, to: 60_000_000, ratePercent: 20 },
    { from: 60_000_000, to: 100_000_000, ratePercent: 30 },
    { from: 100_000_000, to: null, ratePercent: 35 }
  ];
}

export function defaultTaxEmployeeRates(): EmployeeRateForm {
  return { bhxh: 8, bhyt: 1.5, bhtn: 1 };
}

export function defaultTaxEmployerRates(): EmployerRateForm {
  return { bhxh: 17.5, bhyt: 3, bhtn: 1, unionFee: 2 };
}
