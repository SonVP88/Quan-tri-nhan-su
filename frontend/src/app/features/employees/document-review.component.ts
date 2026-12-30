import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { LucideAngularModule, RefreshCw } from 'lucide-angular';
import { EmployeeDocumentItem } from '../../core/models/self-service.model';
import { FaceReviewItem } from '../../core/models/core-hr.model';
import { CoreHrService } from '../../core/services/core-hr.service';
import { SelfServiceService } from '../../core/services/self-service.service';
import { ToastService } from '../../core/services/toast.service';
import { LarkAvatarComponent, LarkBadgeComponent, LarkButtonComponent, LarkDrawerComponent, LarkEmptyStateComponent, LarkPageHeaderComponent, LarkTabsComponent, LarkSkeletonComponent } from '../../shared/lark-ui';
import { VnDatePipe } from '../../shared/pipes/vn-date.pipe';

type DocumentStatusFilter = 'Pending' | 'Approved' | 'Rejected' | 'All';

@Component({
  selector: 'app-document-review',
  standalone: true,
  imports: [LarkAvatarComponent, LarkEmptyStateComponent, LarkSkeletonComponent, LarkTabsComponent, LarkPageHeaderComponent, VnDatePipe, CommonModule, FormsModule, LucideAngularModule, LarkBadgeComponent, LarkButtonComponent, LarkDrawerComponent],
  template: `
    <div class="space-y-5">
      <lark-page-header heading="Duyệt tài liệu nhân viên" description="Duyệt ảnh khuôn mặt và tài liệu nhân viên gửi lên. Xem trước rồi duyệt hoặc từ chối; tra cứu lại được tài liệu đã xử lý">
      @if (lastLoadedAt(); as time) {
        <span class="text-[12px] text-lark-muted whitespace-nowrap">Cập nhật lúc {{ time | date:'HH:mm:ss' }}</span>
      }
      <lark-button variant="secondary" [loading]="refreshing()" [disabled]="loading()" (click)="refresh()">
        @if (!refreshing()) {
          <lucide-icon [img]="RefreshIcon" class="w-4 h-4"></lucide-icon>
        }
        <span class="whitespace-nowrap">Làm mới danh sách</span>
      </lark-button>
      </lark-page-header>

      @if (faceItems().length > 0) {
        <section data-testid="face-reviews" class="bg-lark-surface border border-lark-border rounded-[8px] p-4 space-y-3">
          <div>
            <h2 class="text-[14px] font-semibold text-lark-text">Ảnh khuôn mặt chờ duyệt ({{ faceItems().length }})</h2>
            <p class="text-[12px] text-lark-subtext">Chỉ duyệt khi đúng là nhân viên này, mặt rõ và không bị che. Ảnh được dùng để so khi chấm công.</p>
          </div>
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
            @for (item of faceItems(); track item.photoUrl) {
              <div class="border border-lark-border rounded-[8px] p-3 space-y-3">
                <div class="flex items-center gap-3">
                  <lark-avatar [name]="item.fullName" [url]="item.avatarUrl" [size]="36"></lark-avatar>
                  <div class="min-w-0">
                    <div class="text-[14px] font-semibold text-lark-text truncate">{{ item.fullName }}</div>
                    <div class="text-[12px] text-lark-subtext truncate">{{ item.employeeCode }} · {{ item.departmentName || '—' }}</div>
                  </div>
                </div>
                <div class="flex gap-3">
                  <figure class="flex-1 min-w-0">
                    <img [src]="item.photoUrl" [alt]="'Ảnh mới của ' + item.fullName" class="w-full h-44 object-contain rounded-[6px] bg-lark-canvas" />
                    <figcaption class="mt-1 text-center text-[12px] text-lark-subtext">Ảnh mới</figcaption>
                  </figure>
                  @if (item.currentPhotoUrl) {
                    <figure class="flex-1 min-w-0">
                      <img [src]="item.currentPhotoUrl" [alt]="'Ảnh đang dùng của ' + item.fullName" class="w-full h-44 object-contain rounded-[6px] bg-lark-canvas" />
                      <figcaption class="mt-1 text-center text-[12px] text-lark-subtext">Ảnh đang dùng</figcaption>
                    </figure>
                  }
                </div>
                <div class="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    maxlength="300"
                    [(ngModel)]="faceNotes[item.employeeId]"
                    [attr.aria-label]="'Lý do từ chối ảnh của ' + item.fullName"
                    placeholder="Lý do (bắt buộc khi từ chối)"
                    class="flex-1 min-w-[180px] h-[36px] px-3 border border-lark-border rounded-[6px] text-[13px]"
                  />
                  <lark-button variant="primary" [disabled]="faceActing() !== null" [loading]="faceActing() === item.employeeId" (click)="reviewFace(item, true)">Duyệt</lark-button>
                  <lark-button variant="secondary" [disabled]="faceActing() !== null" (click)="reviewFace(item, false)">Từ chối</lark-button>
                </div>
              </div>
            }
          </div>
        </section>
      }

      <div class="bg-lark-surface border border-lark-border rounded-[8px] p-3 space-y-3">
        <lark-tabs kind="filter" [tabs]="statusTabs()" [active]="statusFilter()" (activeChange)="statusFilter.set($event)"></lark-tabs>
        <div class="relative">
          <input
            type="text"
            [ngModel]="searchTerm()"
            (ngModelChange)="searchTerm.set($event)"
            placeholder="Tìm theo tên nhân viên, mã NV, phòng ban, tên tệp..."
            class="w-full h-[36px] px-3 border border-lark-border rounded-[6px] text-[13px]"
          />
        </div>
      </div>

      @if (loading()) {
        <div class="bg-lark-surface border border-lark-border rounded-[8px]"><lark-skeleton [rows]="5"></lark-skeleton></div>
      } @else if (filteredDocuments().length === 0) {
        <div class="bg-lark-surface border border-lark-border rounded-[8px]">
          @if (allDocuments().length === 0) {
            <lark-empty-state title="Chưa có tài liệu nào" description="Tài liệu nhân viên tải lên ở trang Hồ sơ cá nhân sẽ hiện tại đây để duyệt."></lark-empty-state>
          } @else if (statusFilter() === 'Pending' && !searchTerm()) {
            <lark-empty-state title="Đã xử lý hết tài liệu" description="Không còn tài liệu nào chờ duyệt." actionLabel="Xem tất cả tài liệu" (actionClick)="statusFilter.set('All')"></lark-empty-state>
          } @else {
            <lark-empty-state title="Không có tài liệu phù hợp" description="Thử đổi trạng thái hoặc xóa từ khóa tìm kiếm." actionLabel="Xóa bộ lọc" (actionClick)="searchTerm.set(''); statusFilter.set('All')"></lark-empty-state>
          }
        </div>
      } @else {
        <div class="text-[13px] text-lark-subtext">{{ filteredDocuments().length }} tài liệu</div>
        <div class="space-y-3">
          @for (doc of filteredDocuments(); track doc.id) {
            <div class="bg-lark-surface border border-lark-border rounded-[8px] p-4 space-y-3">
              <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div class="flex items-start gap-3 min-w-0">
                  <lark-avatar [name]="doc.employeeName" [url]="doc.employeeAvatarUrl" [size]="40"></lark-avatar>
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="text-[14px] font-semibold text-lark-text">{{ doc.employeeName || 'Nhân viên' }}</span>
                      <span class="text-[12px] text-lark-muted">{{ doc.employeeCode }}</span>
                      <lark-badge variant="info">{{ documentTypeLabel(doc.documentType) }}</lark-badge>
                      <lark-badge [variant]="statusVariant(doc.status)">{{ statusLabel(doc.status) }}</lark-badge>
                      @if (isExpiringSoon(doc)) {
                        <lark-badge variant="warning">Sắp hết hạn</lark-badge>
                      }
                    </div>
                    <div class="text-[12px] text-lark-subtext">{{ doc.departmentName || '—' }} · gửi lúc {{ doc.uploadedAt | date:'dd/MM/yyyy HH:mm' }}</div>
                    <div class="text-[13px] font-medium text-lark-text mt-1 truncate">{{ doc.fileName }}</div>
                    <div class="text-[12px] text-lark-muted">
                      {{ fileSizeLabel(doc.fileSize) }}
                      @if (doc.expiryDate) { · Hết hạn: {{ doc.expiryDate | vnDate }} }
                    </div>
                    @if (doc.status !== 'Pending') {
                      <div class="mt-1.5 text-[12px] text-lark-subtext">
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
                      class="w-full h-[36px] px-3 border border-lark-border rounded-[6px] text-[13px]"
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
  private readonly coreHrService = inject(CoreHrService);
  private readonly toastService = inject(ToastService);
  private readonly sanitizer = inject(DomSanitizer);

  readonly RefreshIcon = RefreshCw;
  readonly allDocuments = signal<EmployeeDocumentItem[]>([]);
  readonly loading = signal(true);
  readonly refreshing = signal(false);
  readonly lastLoadedAt = signal<Date | null>(null);
  readonly actingId = signal<number | null>(null);
  readonly statusFilter = signal<DocumentStatusFilter>('Pending');
  readonly searchTerm = signal('');
  readonly previewDoc = signal<EmployeeDocumentItem | null>(null);
  readonly previewUrl = signal<SafeResourceUrl | null>(null);
  private previewObjectUrl: string | null = null;
  notes: Record<number, string> = {};
  readonly faceItems = signal<FaceReviewItem[]>([]);
  readonly faceActing = signal<number | null>(null);
  faceNotes: Record<number, string> = {};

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

  refresh(): void {
    if (this.loading() || this.refreshing()) return;
    this.refreshing.set(true);
    this.load(true);
  }

  private loadFaces(): void {
    this.coreHrService.getFaceReviews().subscribe({
      next: (res) => this.faceItems.set(res.data ?? []),
      error: (err) => this.toastService.show('Lỗi', err?.error?.message || 'Không thể tải ảnh khuôn mặt chờ duyệt.', 'danger')
    });
  }

  reviewFace(item: FaceReviewItem, approve: boolean): void {
    const note = (this.faceNotes[item.employeeId] || '').trim();
    if (!approve && !note) {
      this.toastService.show('Thiếu lý do', 'Vui lòng nhập lý do để nhân viên biết cách chụp lại.', 'warning');
      return;
    }
    this.faceActing.set(item.employeeId);
    this.coreHrService.reviewFace(item, approve, note || undefined).subscribe({
      next: (res) => {
        this.faceActing.set(null);
        delete this.faceNotes[item.employeeId];
        this.toastService.show('Đã cập nhật', res.message, 'success');
        this.loadFaces();
      },
      error: (err) => {
        this.faceActing.set(null);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể duyệt ảnh khuôn mặt.', 'danger');
        this.loadFaces();
      }
    });
  }

  private load(announce = false): void {
    this.loadFaces();
    this.selfService.getReviewQueue().subscribe({
      next: (res) => {
        this.loading.set(false);
        this.refreshing.set(false);
        if (res.success) {
          this.allDocuments.set(res.data);
          this.lastLoadedAt.set(new Date());
          // Giữ lại ghi chú đang nhập dở của các tài liệu còn chờ duyệt.
          const typed = this.notes;
          this.notes = {};
          res.data.filter((d) => d.status === 'Pending').forEach((d) => (this.notes[d.id] = typed[d.id] ?? ''));
          if (announce) {
            const pending = this.countByStatus('Pending');
            this.toastService.show('Đã làm mới', pending > 0 ? `Có ${pending} tài liệu chờ duyệt.` : 'Không có tài liệu nào chờ duyệt.', 'success');
          }
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.refreshing.set(false);
        this.toastService.show('Lỗi', err?.error?.message || 'Không thể tải danh sách tài liệu.', 'danger');
      }
    });
  }

  readonly statusTabs = computed(() => [
    { key: 'Pending' as const, label: 'Chờ duyệt', count: this.countByStatus('Pending') },
    { key: 'Approved' as const, label: 'Đã duyệt', count: this.countByStatus('Approved') },
    { key: 'Rejected' as const, label: 'Từ chối', count: this.countByStatus('Rejected') },
    { key: 'All' as const, label: 'Tất cả', count: this.countByStatus('All') }
  ]);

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
          this.load();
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
