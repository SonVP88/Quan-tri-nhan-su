import { Pipe, PipeTransform } from '@angular/core';

/** Đổi ngày dạng "yyyy-MM-dd" sang "dd/MM/yyyy"; giá trị khác (kể cả chữ thay thế) giữ nguyên. */
@Pipe({ name: 'vnDate', standalone: true })
export class VnDatePipe implements PipeTransform {
  transform(value?: string | null): string {
    if (!value) return '';
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : value;
  }
}
