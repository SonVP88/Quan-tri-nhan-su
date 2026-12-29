import { Component, Input, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subject, catchError, debounceTime, of, switchMap } from 'rxjs';
import { EmployeeListItem } from '../../core/models/core-hr.model';
import { PreviewApprovalFlowResponse } from '../../core/models/approval.model';
import { ApprovalWorkflowRulesSettings } from '../../core/services/admin-settings.service';
import { ApprovalService } from '../../core/services/approval.service';
import { CoreHrService } from '../../core/services/core-hr.service';
import { ApprovalFlowComponent } from '../../shared/components/approval-flow/approval-flow.component';

/** Chạy thử cấu hình đang sửa (chưa cần lưu) để biết đơn của một người cụ thể sẽ tới tay ai. */
@Component({
  selector: 'app-flow-simulator',
  standalone: true,
  imports: [FormsModule, ApprovalFlowComponent],
  host: { class: 'block text-[13px]' },
  template: `
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
      <label class="block">
        <span class="block text-[12px] text-lark-subtext mb-1">Nhân viên gửi đơn</span>
        <select [(ngModel)]="employeeId" (ngModelChange)="run()" data-testid="sim-employee" class="w-full px-3 border border-lark-border">
          @for (e of employees(); track e.id) { <option [ngValue]="e.id">{{ e.fullName }} · {{ e.departmentName }}</option> }
        </select>
      </label>
      @if (kind === 'days' || kind === 'trip') {
        <label class="block">
          <span class="block text-[12px] text-lark-subtext mb-1">{{ kind === 'trip' ? 'Số ngày công tác' : 'Số ngày nghỉ' }}</span>
          <input type="number" min="0.5" step="0.5" [(ngModel)]="days" (ngModelChange)="run()" data-testid="sim-days" class="w-full px-3 border border-lark-border" />
        </label>
      }
      @if (kind === 'hours') {
        <label class="block">
          <span class="block text-[12px] text-lark-subtext mb-1">Số giờ làm thêm</span>
          <input type="number" min="0.5" step="0.5" [(ngModel)]="hours" (ngModelChange)="run()" data-testid="sim-hours" class="w-full px-3 border border-lark-border" />
        </label>
      }
      @if (kind === 'money' || kind === 'trip') {
        <label class="block">
          <span class="block text-[12px] text-lark-subtext mb-1">Số tiền (₫)</span>
          <input type="text" inputmode="numeric" [value]="amount.toLocaleString('vi-VN')" (change)="setAmount($event)" data-testid="sim-amount" class="w-full px-3 border border-lark-border" />
        </label>
      }
    </div>
    @if (error()) {
      <p class="text-lark-danger">{{ error() }}</p>
    } @else if (result()) {
      <app-approval-flow [requesterName]="senderName" [steps]="result()!.steps" [ccNames]="ccNames(result()!)" [notes]="result()!.notes"></app-approval-flow>
    } @else {
      <p class="text-lark-muted">Đang tính luồng duyệt...</p>
    }
  `
})
export class FlowSimulatorComponent implements OnInit {
  private readonly approvals = inject(ApprovalService);
  private readonly coreHr = inject(CoreHrService);
  private readonly runs = new Subject<void>();

  @Input({ required: true }) rules!: ApprovalWorkflowRulesSettings;
  private _type = '';
  @Input({ required: true }) set requestType(value: string) {
    this._type = value;
    this.result.set(null);
    this.run();
  }

  readonly employees = signal<EmployeeListItem[]>([]);
  readonly result = signal<PreviewApprovalFlowResponse | null>(null);
  readonly error = signal('');
  employeeId: number | null = null;
  days = 3;
  hours = 5;
  amount = 10_000_000;

  get kind(): 'days' | 'trip' | 'hours' | 'money' | '' {
    if (this._type === 'Leave') return 'days';
    if (this._type === 'OT') return 'hours';
    if (this._type === 'BusinessTrip') return 'trip';
    return ['Payment', 'Reimbursement', 'CashAdvance', 'Purchase'].includes(this._type) ? 'money' : '';
  }

  get senderName(): string {
    return this.employees().find((e) => e.id === this.employeeId)?.fullName ?? 'Nhân viên';
  }

  ngOnInit(): void {
    this.runs.pipe(
      debounceTime(300),
      switchMap(() => this.employeeId
        ? this.approvals.simulateFlow({
            employeeId: this.employeeId,
            requestType: this._type,
            totalAmount: this.kind === 'money' || this.kind === 'trip' ? this.amount || 0 : null,
            days: this.kind === 'days' || this.kind === 'trip' ? this.days || 0 : null,
            otHours: this.kind === 'hours' ? this.hours || 0 : null,
            rules: this.rules
          }).pipe(catchError((err) => of({ data: null, message: err?.error?.message || 'Chưa chạy thử được, hãy kiểm tra lại cấu hình.' })))
        : of(null))
    ).subscribe((res) => {
      if (!res) return;
      this.result.set(res.data);
      this.error.set(res.data ? '' : res.message || '');
    });
    this.coreHr.getEmployees({ pageSize: 100 }).subscribe((res) => {
      const list = res.data.items;
      this.employees.set(list);
      // Người ở cấp thấp nhất, trong nhóm đông nhất: ít khi vừa gửi vừa duyệt nên thấy được luồng đầy đủ
      const depth = (e?: EmployeeListItem, limit = 20): number => (e && limit ? 1 + depth(list.find((x) => x.id === e.managerId), limit - 1) : 0);
      const peers = (e: EmployeeListItem) => list.filter((x) => x.managerId === e.managerId).length;
      this.employeeId = [...list].sort((a, b) => depth(b) - depth(a) || peers(b) - peers(a))[0]?.id ?? null;
      this.run();
    });
  }

  setAmount(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.amount = Number(input.value.replace(/\D/g, ''));
    input.value = this.amount.toLocaleString('vi-VN');
    this.run();
  }

  run(): void {
    this.runs.next();
  }

  ccNames(r: PreviewApprovalFlowResponse): string[] {
    return r.ccUsers.map((c) => c.fullName);
  }
}
