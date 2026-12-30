import { Component, Input, forwardRef, signal } from '@angular/core';
import { ControlValueAccessor, FormsModule, NG_VALUE_ACCESSOR } from '@angular/forms';
import { LucideAngularModule, X } from 'lucide-angular';
import { EmployeePickerComponent, PickerOption } from '../employee-picker/employee-picker.component';

/** Chọn nhiều người: gõ để tìm, mỗi người đã chọn là một nhãn có nút bỏ. */
@Component({
  selector: 'app-people-select',
  standalone: true,
  imports: [EmployeePickerComponent, FormsModule, LucideAngularModule],
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => PeopleSelectComponent), multi: true }],
  template: `
    @if (value().length > 0) {
      <div class="flex flex-wrap gap-1.5 mb-2">
        @for (id of value(); track id) {
          <span class="inline-flex items-center gap-1 pl-2.5 pr-1 py-0.5 rounded-full bg-lark-light text-[12px] font-medium text-lark-text">
            {{ nameOf(id) }}
            <button type="button" (click)="remove(id)" [attr.aria-label]="'Bỏ ' + nameOf(id)" class="p-0.5 rounded-full text-lark-subtext hover:text-lark-danger">
              <lucide-icon [img]="XIcon" class="w-3.5 h-3.5"></lucide-icon>
            </button>
          </span>
        }
      </div>
    }
    <app-employee-picker [options]="remaining()" [placeholder]="placeholder" [ngModel]="picked" (ngModelChange)="add($event)" />
  `
})
export class PeopleSelectComponent implements ControlValueAccessor {
  readonly XIcon = X;
  @Input() placeholder = 'Gõ tên để thêm người...';
  @Input() set options(list: PickerOption[]) {
    this.all = list ?? [];
    this.refresh();
  }

  readonly value = signal<number[]>([]);
  readonly remaining = signal<PickerOption[]>([]);
  picked: number | null = null;
  private all: PickerOption[] = [];
  private onChange: (v: number[]) => void = () => {};

  writeValue(v: number[] | null): void { this.value.set([...(v ?? [])]); this.refresh(); }
  registerOnChange(fn: (v: number[]) => void): void { this.onChange = fn; }
  registerOnTouched(): void { /* ô tìm kiếm tự xử lý */ }

  nameOf(id: number): string { return this.all.find((o) => o.id === id)?.label ?? `Nhân viên ${id}`; }

  add(id: number | null): void {
    if (!id) return;
    this.picked = id;
    this.update([...this.value().filter((x) => x !== id), id]);
    // Trả ô tìm kiếm về trống để chọn người tiếp theo
    setTimeout(() => (this.picked = null));
  }

  remove(id: number): void { this.update(this.value().filter((x) => x !== id)); }

  private update(next: number[]): void {
    this.value.set(next);
    this.refresh();
    this.onChange(next);
  }

  private refresh(): void { this.remaining.set(this.all.filter((o) => !this.value().includes(o.id))); }
}
