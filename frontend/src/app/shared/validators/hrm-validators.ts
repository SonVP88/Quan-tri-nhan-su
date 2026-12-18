import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

export function minAgeValidator(minAge = 18): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const raw = control.value;
    if (!raw) return null;
    const dob = new Date(raw);
    if (Number.isNaN(dob.getTime())) return { invalidDate: true };
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (dob > today) return { minAge: { requiredAge: minAge } };
    let age = today.getFullYear() - dob.getFullYear();
    const m = today.getMonth() - dob.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
      age--;
    }
    return age < minAge ? { minAge: { requiredAge: minAge } } : null;
  };
}

export function vnPhoneValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const val = String(control.value ?? '').trim();
    if (!val) return null;
    return /^0\d{9}$/.test(val) ? null : { vnPhone: true };
  };
}

export function vnCccdValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const val = String(control.value ?? '').trim();
    if (!val) return null;
    return /^\d{12}$/.test(val) ? null : { vnCccd: true };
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

export function notPastDateValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const raw = control.value;
    if (!raw) return null;
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    return target < today ? { notPastDate: true } : null;
  };
}

export function halfDaySingleDateValidator(sessionKey: string, startKey: string, endKey: string): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const session = group.get(sessionKey)?.value;
    const start = group.get(startKey)?.value;
    const end = group.get(endKey)?.value;
    if ((session === 'Morning' || session === 'Afternoon') && start && end && start !== end) {
      group.get(endKey)?.setErrors({ ...(group.get(endKey)?.errors || {}), halfDaySingleDate: true });
      return { halfDaySingleDate: true };
    }
    return null;
  };
}

