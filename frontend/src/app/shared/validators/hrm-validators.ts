import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

export function vnPhoneValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const val = String(control.value ?? '').trim();
    if (!val) return null;
    return /^0\d{9}$/.test(val) ? null : { vnPhone: true };
  };
}

export function dateRangeValidator(startKey: string, endKey: string): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const start = group.get(startKey)?.value;
    const end = group.get(endKey)?.value;
    if (!start || !end) return null;
    const startDate = new Date(start);
    const endDate = new Date(end);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) return null;
    if (endDate < startDate) {
      group.get(endKey)?.setErrors({ ...(group.get(endKey)?.errors || {}), dateRange: true });
      return { dateRange: true };
    }
    return null;
  };
}

export function insuranceSalaryValidator(baseKey: string, insKey: string): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const base = Number(group.get(baseKey)?.value ?? 0);
    const ins = group.get(insKey)?.value;
    if (ins === null || ins === undefined || ins === '') return null;
    const insNum = Number(ins);
    if (insNum < 0 || insNum > base) {
      group.get(insKey)?.setErrors({ ...(group.get(insKey)?.errors || {}), insuranceSalary: true });
      return { insuranceSalary: true };
    }
    return null;
  };
}
