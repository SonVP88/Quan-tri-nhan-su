import { CommonModule } from '@angular/common';
import { Component, Input, inject } from '@angular/core';
import { AbstractControl } from '@angular/forms';
import { TranslateService } from '@ngx-translate/core';

@Component({
  selector: 'app-field-error',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (errorMessage(); as msg) {
      <p class="mt-1 text-[11.5px] text-red-500 leading-tight">{{ msg }}</p>
    }
  `
})
export class FieldErrorComponent {
  private readonly translate = inject(TranslateService);

  @Input() control: AbstractControl | null = null;
  @Input() submitted = false;

  errorMessage(): string | null {
    const c = this.control;
    if (!c || !c.errors) return null;
    if (!c.touched && !c.dirty && !this.submitted) return null;

    const errs = c.errors;
    if (errs['serverError']) return String(errs['serverError']);
    if (errs['required']) return this.translate.instant('VALIDATION.REQUIRED');
    if (errs['email']) return this.translate.instant('VALIDATION.EMAIL');
    if (errs['minAge']) return this.translate.instant('VALIDATION.MIN_AGE', { age: errs['minAge'].requiredAge ?? 18 });
    if (errs['vnPhone']) return this.translate.instant('VALIDATION.VN_PHONE');
    if (errs['vnCccd']) return this.translate.instant('VALIDATION.VN_CCCD');
    if (errs['dateRange']) return this.translate.instant('VALIDATION.DATE_RANGE');
    if (errs['insuranceSalary']) return this.translate.instant('VALIDATION.INSURANCE_SALARY');
    if (errs['notPastDate']) return this.translate.instant('VALIDATION.NOT_PAST_DATE');
    if (errs['halfDaySingleDate']) return this.translate.instant('VALIDATION.HALF_DAY_SINGLE_DATE');
    if (errs['minlength']) return this.translate.instant('VALIDATION.MIN_LENGTH', { min: errs['minlength'].requiredLength });
    if (errs['min']) return this.translate.instant('VALIDATION.MIN', { min: errs['min'].min });
    if (errs['max']) return this.translate.instant('VALIDATION.MAX', { max: errs['max'].max });
    return this.translate.instant('VALIDATION.INVALID');
  }
}

