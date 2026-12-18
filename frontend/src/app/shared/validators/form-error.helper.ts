import { HttpErrorResponse } from '@angular/common/http';
import { FormGroup } from '@angular/forms';

export function applyServerValidationErrors(form: FormGroup, httpError: unknown): boolean {
  if (!(httpError instanceof HttpErrorResponse)) return false;
  const body = httpError.error;
  const errors = body?.errors as Record<string, string[] | string> | undefined;
  if (!errors || typeof errors !== 'object') return false;

  const controlNames = Object.keys(form.controls);
  let firstMappedName: string | null = null;

  for (const [serverKey, messages] of Object.entries(errors)) {
    const msg = Array.isArray(messages) ? messages[0] : String(messages);
    if (!msg) continue;

    const matchedKey = controlNames.find(
      (k) => k.toLowerCase() === serverKey.toLowerCase()
    );
    if (matchedKey) {
      const ctrl = form.get(matchedKey);
      if (ctrl) {
        ctrl.setErrors({ ...(ctrl.errors || {}), serverError: msg });
        ctrl.markAsTouched();
        if (!firstMappedName) firstMappedName = matchedKey;
      }
    }
  }

  if (firstMappedName && typeof document !== 'undefined') {
    setTimeout(() => {
      const el = document.querySelector(`[formControlName="${firstMappedName}"]`) as HTMLElement | null;
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el?.focus?.();
    }, 30);
  }

  return firstMappedName !== null;
}

