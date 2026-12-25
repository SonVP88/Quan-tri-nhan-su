import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { FileText, LucideAngularModule } from 'lucide-angular';
import { EmployeeDocumentItem } from '../../core/models/self-service.model';
import { SelfServiceService } from '../../core/services/self-service.service';
import { ToastService } from '../../core/services/toast.service';
import { LarkBadgeComponent, LarkButtonComponent, LarkDrawerComponent } from '../../shared/lark-ui';
import { VnDatePipe } from '../../shared/pipes/vn-date.pipe';

type DocumentStatusFilter = 'Pending' | 'Approved' | 'Rejected' | 'All';

@Component({
  selector: 'app-document-review',
  standalone: true,
  imports: [VnDatePipe, CommonModule, FormsModule, LucideAngularModule, LarkBadgeComponent, LarkButtonComponent, LarkDrawerComponent],
  template: `
    <div class="space-y-5">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 class="text-[18px] font-semibold text-lark-text">Duyệt tài liệu nhân viên</h1>
          <p class="text-[13px] text-lark-subtext mt-0.5">
            Kiểm tra, xem trước và duyệt hoặc từ chối tài liệu. Có thể tra cứu lại lịch sử đã xử lý.
          </p>
        </div>
        <lark-button variant="secondary" [loading]="loading()" (click)="load()">
          <lucide-icon [img]="FileIcon" class="w-4 h-4"></lucide-icon>
          Tải lại danh sách
        </lark-button>
      </div>

      <div class="bg-lark-surface border border-lark-border rounded-[8px] p-3 space-y-3">
        <div class="flex flex-wrap items-center gap-1">
          <button type="button" (click)="statusFilter.set('Pending')"
            class="h-[32px] px-3 rounded-[6px] text-[12.5px] font-medium"
            [ngClass]="statusFilter() === 'Pending' ? 'bg-lark-light text-lark-primary' : 'text-lark-subtext hover:bg-lark-rowHover'">
            Chờ duyệt ({{ countByStatus('Pending') }})
          </button>
          <button type="button" (click)="statusFilter.set('Approved')"
            class="h-[32px] px-3 rounded-[6px] text-[12.5px] font-medium"
            [ngClass]="statusFilter() === 'Approved' ? 'bg-lark-successBg text-lark-success' : 'text-lark-subtext hover:bg-lark-rowHover'">
            Đã duyệt ({{ countByStatus('Approved') }})
          </button>
          <button type="button" (click)="statusFilter.set('Rejected')"
            class="h-[32px] px-3 rounded-[6px] text-[12.5px] font-medium"
            [ngClass]="statusFilter() === 'Rejected' ? 'bg-lark-dangerBg text-lark-danger' : 'text-lark-subtext hover:bg-lark-rowHover'">
            Từ chối ({{ countByStatus('Rejected') }})
          </button>
          <button type="button" (click)="statusFilter.set('All')"
            class="h-[32px] px-3 rounded-[6px] text-[12.5px] font-medium"
            [ngClass]="statusFilter() === 'All' ? 'bg-lark-canvas text-lark-text' : 'text-lark-subtext hover:bg-lark-rowHover'">
            Tất cả ({{ countByStatus('All') }})
          </button>
        </div>
        <div class="relative">
          <input
            type="text"
            [ngModel]="searchTerm()"
            (ngModelChange)="searchTerm.set($event)"
            placeholder="Tìm theo tên nhân viên, mã NV, phòng ban, tên tệp..."
            class="w-full h-[36px] px-3 border border-lark-border rounded-[6px] text-[12.5px]"
          />
        </div>
      </div>

      @if (loading()) {
        <div class="p-8 text-center text-[13px] text-lark-subtext bg-lark-surface border border-lark-border rounded-[8px]">
          Đang tải danh sách tài liệu...
        </div>
      } @else if (filteredDocuments().length === 0) {
        <div class="p-8 text-center bg-lark-surface border border-dashed border-lark-border rounded-[8px]">
          <div class="text-[14px] font-semibold text-lark-text">Không có tài liệu phù hợp</div>
          <div class="text-[12.5px] text-lark-muted mt-1">
            Thử đổi trạng thái hoặc xóa từ khóa tìm kiếm.
          </div>
        </div>
      } @else {
        <div class="text-[12.5px] text-lark-subtext">{{ filteredDocuments().length }} tài liệu</div>
        <div class="space-y-3">
          @for (doc of filteredDocuments(); track doc.id) {
            <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4 space-y-3">
              <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div class="flex items-start gap-3 min-w-0">
                  <div class="w-10 h-10 rounded-full bg-lark-light text-lark-primary text-[12px] font-semibold flex items-center justify-center shrink-0">
                    {{ initials(doc.employeeName) }}
                  </div>
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="text-[13.5px] font-semibold text-lark-text">{{ doc.employeeName || 'Nhân viên' }}</span>
                      <span class="text-[12px] text-lark-muted">{{ doc.employeeCode }}</span>
                      <lark-badge variant="info">{{ documentTypeLabel(doc.documentType) }}</lark-badge>
                      <lark-badge [variant]="statusVariant(doc.status)">{{ statusLabel(doc.status) }}</lark-badge>
                      @if (isExpiringSoon(doc)) {
                        <lark-badge variant="warning">Sắp hết hạn</lark-badge>
                      }
                    </div>
                    <div class="text-[12px] text-lark-subtext">{{ doc.departmentName || '—' }} · gửi lúc {{ doc.uploadedAt | date:'dd/MM/yyyy HH:mm' }}</div>
                    <div class="text-[12.5px] font-medium text-lark-text mt-1 truncate">{{ doc.fileName }}</div>
                    <div class="text-[11.5px] text-lark-muted">
                      {{ fileSizeLabel(doc.fileSize) }}
                      @if (doc.expiryDate) { · Hết hạn: {{ doc.expiryDate | vnDate }} }
                    </div>
                    @if (doc.status !== 'Pending') {
                      <div class="mt-1.5 text-[11.5px] text-lark-subtext">
                        {{ doc.reviewedByName ? 'Người duyệt: ' + doc.reviewedByName : 'Đã xử lý' }}
                        @if (doc.reviewedAt) { · {{ doc.reviewedAt | date:'dd/MM/yyyy HH:mm' }} }
                      </div>
                      @if (doc.reviewNote) {
                        <div class="mt-1 text-[12px] text-lark-subtext">Ghi chú: {{ doc.reviewNote }}</div>
                      }
                    }
                  </div>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                  <button type="button" class="text-[12px] font-medium text-lark-primary hover:underline" (click)="openPreview(doc)">
                    Xem trước
                  </button>
                  <button type="button" class="text-[12px] font-medium text-lark-primary hover:underline" (click)="download(doc)">
                    Tải tài liệu
                  </button>
                </div>
              </div>

              @if (doc.status === 'Pending') {
                <div class="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-2.5 items-end">
                  <div>
                    <label class="block text-[12px] font-medium text-lark-subtext mb-1">Ghi chú duyệt / lý do từ chối</label>
                    <input
                      type="text"
                      [(ngModel)]="notes[doc.id]"
                      placeholder="Nhập ghi chú cho nhân viên (bắt buộc khi từ chối)"
                      class="w-full h-[36px] px-3 border border-lark-border rounded-[6px] text-[12.5px]"
                    />
                  </div>
                  <div class="flex items-center gap-2">
                    <lark-button variant="primary" [loading]="actingId() === doc.id" (click)="review(doc, 'Approved')">
                      Duyệt
                    </lark-button>
                    <lark-button variant="secondary" [loading]="actingId() === doc.id" (click)="review(doc, 'Rejected')">
                      Từ chối
                    </lark-button>
                  </div>
                </div>
              }
            </div>
          }
        </div>
      }

      <lark-drawer
        [open]="previewDoc() !== null"
        [title]="'Xem trước: ' + (previewDoc()?.fileName || '')"
        [subtitle]="previewDoc()?.employeeName || ''"
        size="720px"
        (closed)="closePreview()"
      >
        @if (previewUrl(); as url) {
          @if (previewDoc()?.contentType?.startsWith('image/')) {
            <img [src]="url" [alt]="previewDoc()?.fileName || 'Tài liệu'" class="w-full max-h-[72vh] object-contain rounded-[6px] border border-lark-border" />
          } @else {
            <iframe [src]="url" title="Xem trước tài liệu" class="w-full h-[72vh] border-0 rounded-[6px]"></iframe>
          }
        } @else {
          <div class="p-8 text-center text-[13px] text-lark-subtext">Đang tải bản xem trước...</div>
        }
      </lark-drawer>
    </div>
  `
})
export class DocumentReviewComponent implements OnInit, OnDestroy {
  private readonly selfService = inject(SelfServiceService);
  private readonly toastService = inject(ToastService);
  private readonly sanitizer = inject(DomSanitizer);

  readonly FileIcon = FileText;
  readonly allDocuments = signal<EmployeeDocumentItem[]>([]);
  readonly loading = signal(true);
  readonly actingId = signal<number | null>(null);
  readonly statusFilter = signal<DocumentStatusFilter>('Pending');
  readonly searchTerm = signal('');
  readonly previewDoc = signal<EmployeeDocumentItem | null>(null);
  readonly previewUrl = signal<SafeResourceUrl | null>(null);
  private previewObjectUrl: string | null = null;
  notes: Record<number, string> = {};

  readonly filteredDocuments = computed(() => {
    const status = this.statusFilter();
    const term = this.searchTerm().trim().toLowerCase();
    return this.allDocuments().filter((doc) => {
      if (status !== 'All' && doc.status !== status) return false;
      if (!term) return true;
      return [doc.employeeName, doc.employeeCode, doc.departmentName, doc.fileName, doc.documentType]
        .some((value) => (value || '').toLowerCase().includes(term));
    });
  });

  ngOnInit(): void {
    this.load();
  }

  ngOnDestroy(): void {
    this.closePreview();
  }

  load(showSpinner = true): void {
    if (showSpinner) this.loading.set(true);
    this.selfService.getReviewQueue().subscribe({
      next: (res) => {
        this.loading.set(false);
        if (res.success) {
          this.allDocuments.set(res.data);
          this.notes = {};
          res.data.filter((d) => d.status === 'Pending').forEach((d) => (this.notes[d.id] = ''));
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể tải danh sách tài liệu.', 'danger');
      }
    });
  }

  countByStatus(status: DocumentStatusFilter): number {
    const list = this.allDocuments();
    return status === 'All' ? list.length : list.filter((d) => d.status === status).length;
  }

  download(doc: EmployeeDocumentItem): void {
    this.selfService.downloadEmployeeDocument(doc.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = doc.fileName;
        link.click();
        URL.revokeObjectURL(url);
      },
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể tải tài liệu.', 'danger')
    });
  }

  openPreview(doc: EmployeeDocumentItem): void {
    this.closePreview();
    this.previewDoc.set(doc);
    this.previewUrl.set(null);
    this.selfService.downloadEmployeeDocument(doc.id).subscribe({
      next: (blob) => {
        const objectUrl = URL.createObjectURL(blob);
        this.previewObjectUrl = objectUrl;
        this.previewUrl.set(this.sanitizer.bypassSecurityTrustResourceUrl(objectUrl));
      },
      error: (err) => {
        this.previewDoc.set(null);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể tải bản xem trước.', 'danger');
      }
    });
  }

  closePreview(): void {
    if (this.previewObjectUrl) {
      URL.revokeObjectURL(this.previewObjectUrl);
      this.previewObjectUrl = null;
    }
    this.previewUrl.set(null);
    this.previewDoc.set(null);
  }

  review(doc: EmployeeDocumentItem, status: 'Approved' | 'Rejected'): void {
    const note = (this.notes[doc.id] || '').trim();
    if (status === 'Rejected' && !note) {
      this.toastService.show('Thiếu lý do', 'Vui lòng nhập lý do từ chối tài liệu.', 'warning');
      return;
    }
    this.actingId.set(doc.id);
    this.selfService.reviewDocument(doc.id, status, note || undefined).subscribe({
      next: (res) => {
        this.actingId.set(null);
        if (res.success) {
          this.toastService.show('Đã cập nhật', res.message, 'success');
          this.load(false);
        }
      },
      error: (err) => {
        this.actingId.set(null);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể duyệt tài liệu.', 'danger');
      }
    });
  }

  isExpiringSoon(doc: EmployeeDocumentItem): boolean {
    if (doc.status !== 'Approved' || !doc.expiryDate) return false;
    const expiry = new Date(doc.expiryDate);
    if (Number.isNaN(expiry.getTime())) return false;
    const days = (expiry.getTime() - Date.now()) / (24 * 60 * 60 * 1000);
    return days >= 0 && days <= 30;
  }

  fileSizeLabel(bytes: number): string {
    if (!bytes || bytes < 1024) return `${bytes || 0} B`;
    return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  }

  initials(name?: string): string {
    const parts = (name || 'NV').trim().split(/\s+/);
    return parts.length >= 2 ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase() : (name || 'NV').slice(0, 2).toUpperCase();
  }

  documentTypeLabel(type: string): string {
    const labels: Record<string, string> = {
      Identity: 'CCCD/CMND',
      Insurance: 'BHXH',
      Degree: 'Bằng cấp',
      Contract: 'Hợp đồng',
      Decision: 'Quyết định nhân sự',
      Certificate: 'Chứng chỉ',
      Medical: 'Giấy khám sức khỏe',
      Other: 'Khác'
    };
    return labels[type] || type;
  }

  statusLabel(status: string): string {
    return status === 'Approved' ? 'Đã duyệt' : status === 'Rejected' ? 'Từ chối' : 'Chờ duyệt';
  }

  statusVariant(status: string): 'success' | 'danger' | 'warning' {
    return status === 'Approved' ? 'success' : status === 'Rejected' ? 'danger' : 'warning';
  }
}
