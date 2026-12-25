import { Component, inject, signal, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Building2, Mail, LucideAngularModule } from 'lucide-angular';
import { AdminSettingsService } from '../../core/services/admin-settings.service';
import { ToastService } from '../../core/services/toast.service';
import { LarkButtonComponent } from '../../shared/lark-ui';
import { ImageUploadComponent } from '../../shared/components/image-upload/image-upload.component';
import type { SystemSettingsComponent } from './system-settings.component';

/** Cài đặt: thông tin doanh nghiệp và email. Phần dùng chung với các phần khác nằm ở màn cha (`host`). */
@Component({
  selector: 'app-settings-company',
  standalone: true,
  imports: [ImageUploadComponent, FormsModule, LucideAngularModule, LarkButtonComponent],
  host: { class: 'contents' },
  template: `
    <!-- TAB 1: Doanh nghiệp & Email -->
    @if (host.activeTab() === 'company') {
      <div class="space-y-6 max-w-4xl text-[13px]">
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <!-- Company Profile Form -->
          <div class="p-5 rounded-[8px] border border-lark-border space-y-3.5">
            <h3 class="text-[14px] font-semibold text-lark-text flex items-center gap-2 pb-2 border-b border-lark-border">
              <lucide-icon [img]="BuildingIcon" class="w-4 h-4 text-lark-primary"></lucide-icon>
              Thông tin Doanh nghiệp
            </h3>
            <div>
              <label class="block font-medium mb-1">Tên công ty *</label>
              <input [(ngModel)]="host.company.companyName" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block font-medium mb-1">Mã số thuế (MST)</label>
                <input [(ngModel)]="host.company.taxCode" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
              </div>
              <div>
                <label class="block font-medium mb-1">Đường dây nóng</label>
                <input [(ngModel)]="host.company.hotline" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
              </div>
            </div>
            <div>
              <label class="block font-medium mb-1">Địa chỉ trụ sở</label>
              <input [(ngModel)]="host.company.address" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <div class="font-medium mb-1">Logo công ty</div>
              <app-image-upload label="Logo công ty" [contain]="true" [(ngModel)]="host.company.logoUrl" (ngModelChange)="host.markDirty()" />
            </div>
          </div>

          <!-- Mini PDF Header Preview -->
          <div class="p-5 rounded-[8px] border border-lark-border bg-lark-canvas/40 flex flex-col justify-between space-y-4">
            <div>
              <div class="text-[12px] font-semibold uppercase tracking-wider text-lark-muted mb-3">Xem trước đầu trang Phiếu lương / Chứng từ PDF</div>
              <div class="p-4 rounded-[8px] bg-white border border-lark-border shadow-sm space-y-1.5">
                <div class="flex items-center gap-3">
                  @if (host.company.logoUrl) {
                    <img [src]="host.company.logoUrl" alt="Logo" class="w-10 h-10 object-contain rounded border border-lark-border" />
                  }
                  <div>
                    <div class="text-[13.5px] font-bold text-lark-primary">{{ host.company.companyName || 'TÊN CÔNG TY' }}</div>
                    <div class="text-[11px] text-lark-subtext">MST: {{ host.company.taxCode || '—' }} · Đường dây nóng: {{ host.company.hotline || '—' }}</div>
                  </div>
                </div>
                <div class="text-[11px] text-lark-muted">{{ host.company.address || 'Địa chỉ công ty' }}</div>
                <div class="pt-2 border-t border-lark-border text-[13px] font-bold text-lark-text">PHIẾU LƯƠNG NHÂN VIÊN - THÁNG 12/2026</div>
              </div>
            </div>
            <div class="text-[11.5px] text-lark-muted">
              Mọi phiếu lương và phiếu phê duyệt PDF sẽ tự động sử dụng thông tin doanh nghiệp này.
            </div>
          </div>
        </div>

        <!-- SMTP Config -->
        <div class="p-5 rounded-[8px] border border-lark-border space-y-4">
          <div class="flex items-center justify-between pb-2 border-b border-lark-border">
            <h3 class="text-[14px] font-semibold text-lark-text flex items-center gap-2">
              <lucide-icon [img]="MailIcon" class="w-4 h-4 text-lark-primary"></lucide-icon>
              Cấu hình SMTP &amp; Thông báo Email
            </h3>
            <label class="inline-flex items-center gap-2 font-medium cursor-pointer">
              <input type="checkbox" [(ngModel)]="host.smtp.enableEmail" (change)="host.markDirty()" class="rounded border-lark-border text-lark-primary" />
              Bật gửi Email tự động
            </label>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label class="block font-medium mb-1">Máy chủ SMTP</label>
              <input [(ngModel)]="host.smtp.host" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Cổng</label>
              <input type="number" [(ngModel)]="host.smtp.port" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
            </div>
            <div class="flex items-end pb-2">
              <label class="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" [(ngModel)]="host.smtp.enableSsl" (change)="host.markDirty()" class="rounded border-lark-border text-lark-primary" />
                Bật SSL/TLS
              </label>
            </div>
            <div>
              <label class="block font-medium mb-1">Tài khoản SMTP</label>
              <input [(ngModel)]="host.smtp.username" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Mật khẩu SMTP (Đã mã hóa)</label>
              <input type="password" [(ngModel)]="host.smtp.password" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
            </div>
            <div>
              <label class="block font-medium mb-1">Email người gửi</label>
              <input [(ngModel)]="host.smtp.fromEmail" (input)="host.markDirty()" class="w-full px-3 border border-lark-border" />
            </div>
          </div>

          <div class="flex flex-wrap gap-5 pt-2 border-t border-lark-border">
            <label class="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" [(ngModel)]="host.smtp.notifyOnPayslip" (change)="host.markDirty()" class="rounded border-lark-border text-lark-primary" />
              Gửi email khi phát hành phiếu lương
            </label>
            <label class="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" [(ngModel)]="host.smtp.notifyOnContractExpiry" (change)="host.markDirty()" class="rounded border-lark-border text-lark-primary" />
              Gửi email nhắc hết hạn hợp đồng
            </label>
            <label class="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" [(ngModel)]="host.smtp.notifyOnApproval" (change)="host.markDirty()" class="rounded border-lark-border text-lark-primary" />
              Gửi email khi có đơn phê duyệt
            </label>
          </div>

          <div class="pt-3 border-t border-lark-border flex flex-col sm:flex-row sm:items-center gap-2.5">
            <input [(ngModel)]="testSmtpEmail" placeholder="Nhập email nhận thử (VD: admin@qtnshrm.vn)" class="sm:w-72 px-3 border border-lark-border" />
            <lark-button variant="secondary" [loading]="testingSmtp()" (click)="sendTestSmtp()">
              Gửi email thử
            </lark-button>
          </div>
        </div>
      </div>
    }
  `
})
export class SettingsCompanyComponent {
  @Input({ required: true }) host!: SystemSettingsComponent;

  private readonly adminSettingsService = inject(AdminSettingsService);
  private readonly toastService = inject(ToastService);
  readonly BuildingIcon = Building2;
  readonly MailIcon = Mail;

  readonly testingSmtp = signal(false);
  testSmtpEmail = '';

  sendTestSmtp(): void {
    if (!this.testSmtpEmail.trim()) return;
    this.testingSmtp.set(true);
    this.adminSettingsService.testSmtp(this.testSmtpEmail.trim()).subscribe({
      next: (res) => {
        this.testingSmtp.set(false);
        this.toastService.show('Gửi email thành công', res.message, 'success');
      },
      error: () => this.testingSmtp.set(false)
    });
  }
}
