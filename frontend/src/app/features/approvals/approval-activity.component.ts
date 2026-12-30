import { DatePipe } from '@angular/common';
import { Component, Input, OnChanges, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApprovalEventItem, ApprovalRequestItem } from '../../core/models/approval.model';
import { ApprovalService } from '../../core/services/approval.service';
import { AuthService } from '../../core/services/auth.service';
import { LarkAvatarComponent, LarkButtonComponent } from '../../shared/lark-ui';
import { normalizeText } from '../../shared/utils/download';

const EVENT_LABELS: Record<string, string> = {
  Submit: 'gửi đơn',
  Resubmit: 'sửa và gửi lại đơn',
  Approved: 'đồng ý',
  Rejected: 'từ chối',
  Comment: 'bình luận',
  Transfer: 'chuyển người duyệt',
  Return: 'trả lại đơn',
  AddApprover: 'thêm người duyệt',
  RemoveApprover: 'bỏ người duyệt',
  Withdrawn: 'thu hồi đơn',
  Cc: 'gửi bản sao',
  Edit: 'sửa nội dung',
  Escalate: 'chuyển lên cấp trên',
  Modify: 'xin sửa đơn đã duyệt',
  Replaced: 'thay đơn',
  RevokeRequest: 'xin hủy đơn',
  RevokeAgree: 'đồng ý hủy đơn',
  RevokeRefuse: 'không đồng ý hủy đơn'
};

/** Phê duyệt: mọi thao tác trên đơn theo thời gian và phần trao đổi có nhắc tên. */
@Component({
  selector: 'app-approval-activity',
  standalone: true,
  imports: [DatePipe, FormsModule, LarkAvatarComponent, LarkButtonComponent],
  host: { class: 'block text-[13px]', 'data-testid': 'approval-activity' },
  template: `
    <h3 class="text-[14px] font-semibold text-lark-text mb-3">Lịch sử và trao đổi</h3>
    <ol class="space-y-3.5">
      @for (e of events(); track $index) {
        <li class="flex gap-2.5">
          <lark-avatar [name]="e.actorName" [url]="e.actorAvatarUrl" [size]="28"></lark-avatar>
          <div class="flex-1 min-w-0">
            <div class="flex flex-wrap items-baseline gap-x-1.5">
              <strong class="font-semibold text-lark-text">{{ e.actorName }}</strong>
              <span [class]="tone(e.kind)">{{ label(e.kind) }}</span>
              <span class="text-[12px] text-lark-muted">{{ e.createdAt | date: 'dd/MM/yyyy HH:mm' }}</span>
            </div>
            @if (e.content) {
              <div class="mt-1 whitespace-pre-line break-words" [class]="e.kind === 'Comment' ? 'px-3 py-2 rounded-[8px] bg-lark-canvas text-lark-text' : 'text-lark-subtext'">{{ e.content }}</div>
            }
          </div>
        </li>
      }
    </ol>
    @if (loadError()) {
      <p class="text-lark-danger">{{ loadError() }}</p>
    }

    <div class="relative mt-4">
      <textarea
        #box
        rows="2"
        maxlength="1000"
        [ngModel]="draft"
        (ngModelChange)="onType($event, box)"
        (keydown.escape)="suggestions.set([])"
        aria-label="Viết bình luận"
        placeholder="Viết bình luận, gõ @ để nhắc người trong đơn"
        class="w-full p-2.5 rounded-[6px] border border-lark-border bg-white text-[13px]"
      ></textarea>
      @if (suggestions().length > 0) {
        <div role="listbox" class="absolute left-0 bottom-full mb-1 z-10 w-64 max-w-full max-h-48 overflow-y-auto bg-lark-surface border border-lark-border rounded-[8px] shadow-lg py-1">
          @for (p of suggestions(); track p.id) {
            <button type="button" role="option" aria-selected="false" (mousedown)="$event.preventDefault()" (click)="mention(p, box)" class="w-full text-left px-3 py-2 text-[13px] text-lark-text hover:bg-lark-rowHover">{{ p.name }}</button>
          }
        </div>
      }
      <div class="mt-1.5 flex items-center justify-between gap-3">
        <span class="text-[12px] text-lark-danger">{{ sendError() }}</span>
        <lark-button variant="secondary" [loading]="sending()" [disabled]="!draft.trim()" (click)="send()">Gửi bình luận</lark-button>
      </div>
    </div>
  `
})
export class ApprovalActivityComponent implements OnChanges {
  @Input({ required: true }) request!: ApprovalRequestItem;

  private readonly approvalService = inject(ApprovalService);
  private readonly auth = inject(AuthService);
  readonly events = signal<ApprovalEventItem[]>([]);
  readonly loadError = signal('');
  readonly sendError = signal('');
  readonly sending = signal(false);
  readonly suggestions = signal<{ id: number; name: string }[]>([]);
  draft = '';
  private shownId = 0;

  ngOnChanges(): void {
    const id = this.request.id;
    if (id !== this.shownId) {
      this.shownId = id;
      this.events.set([]);
      this.draft = '';
      this.suggestions.set([]);
      this.sendError.set('');
    }
    this.approvalService.getEvents(id).subscribe({
      next: (res) => {
        if (id !== this.request.id) return;
        this.loadError.set('');
        this.events.set(res.data ?? []);
      },
      error: () => this.loadError.set('Không tải được lịch sử đơn. Vui lòng mở lại đơn.')
    });
  }

  label(kind: string): string { return EVENT_LABELS[kind] ?? ''; }

  tone(kind: string): string {
    if (kind === 'Approved' || kind === 'RevokeAgree') return 'font-medium text-lark-success';
    if (kind === 'Rejected' || kind === 'RevokeRefuse') return 'font-medium text-lark-danger';
    if (kind === 'Return' || kind === 'RevokeRequest') return 'font-medium text-lark-warning';
    return 'text-lark-subtext';
  }

  /** Chỉ nhắc được người đang tham gia đơn vì người ngoài không mở được đơn. */
  private people(): { id: number; name: string }[] {
    const all = new Map<number, string>([[this.request.requesterId, this.request.requesterName]]);
    for (const s of this.request.steps) all.set(s.approverId, s.approverName);
    for (const c of this.request.ccUsers ?? []) if (c.employeeId) all.set(c.employeeId, c.fullName);
    all.delete(this.auth.currentUser()?.employeeId ?? 0);
    return [...all].map(([id, name]) => ({ id, name }));
  }

  onType(text: string, box: HTMLTextAreaElement): void {
    this.draft = text;
    const typed = /@([^@\n]{0,30})$/.exec(text.slice(0, box.selectionStart ?? text.length));
    const q = typed ? normalizeText(typed[1]) : '';
    this.suggestions.set(typed ? this.people().filter((p) => normalizeText(p.name).includes(q)) : []);
  }

  mention(p: { id: number; name: string }, box: HTMLTextAreaElement): void {
    const at = box.selectionStart ?? this.draft.length;
    const before = this.draft.slice(0, at).replace(/@[^@\n]{0,30}$/, `@${p.name} `);
    this.draft = before + this.draft.slice(at);
    this.suggestions.set([]);
    setTimeout(() => { box.focus(); box.setSelectionRange(before.length, before.length); });
  }

  send(): void {
    const text = this.draft.trim();
    if (!text || this.sending()) return;
    this.sending.set(true);
    this.sendError.set('');
    const mentions = this.people().filter((p) => text.includes(`@${p.name}`)).map((p) => p.id);
    this.approvalService.addComment(this.request.id, text, mentions).subscribe({
      next: (res) => {
        this.sending.set(false);
        this.draft = '';
        this.suggestions.set([]);
        this.events.set(res.data ?? []);
      },
      error: (err) => {
        this.sending.set(false);
        this.sendError.set(err?.error?.message || 'Không gửi được bình luận. Vui lòng thử lại.');
      }
    });
  }
}
