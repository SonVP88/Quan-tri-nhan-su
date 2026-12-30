import { AfterViewInit, Component, ElementRef, EventEmitter, OnDestroy, Output, ViewChild } from '@angular/core';

/** Ô ký bằng chuột, bút hoặc ngón tay. Phát ảnh JPEG sau mỗi nét, null khi chưa ký. */
@Component({
  selector: 'app-signature-pad',
  standalone: true,
  template: `
    <canvas
      #pad
      aria-label="Ô ký tên"
      class="w-full h-[180px] rounded-[8px] border border-dashed border-lark-border bg-white touch-none cursor-crosshair"
      (pointerdown)="start($event)"
      (pointermove)="move($event)"
      (pointerup)="end()"
      (pointercancel)="end()"
    ></canvas>
    <div class="mt-1.5 flex items-center justify-between gap-3 text-[12px] text-lark-subtext">
      <span>Ký bằng ngón tay, bút hoặc chuột vào khung trên.</span>
      <button type="button" (click)="clear()" class="font-medium text-lark-primary hover:underline">Ký lại</button>
    </div>
  `
})
export class SignaturePadComponent implements AfterViewInit, OnDestroy {
  @ViewChild('pad', { static: true }) private pad!: ElementRef<HTMLCanvasElement>;
  @Output() signed = new EventEmitter<string | null>();
  private drawing = false;
  private length = 0;
  private last = { x: 0, y: 0 };

  private width = 0;
  /** Trong hộp thoại, khung chỉ có kích thước sau khi hiện ra; xoay máy thì kích thước đổi và phải ký lại. */
  private readonly resize = new ResizeObserver(() => {
    const width = this.pad.nativeElement.clientWidth;
    if (width === 0 || width === this.width) return;
    this.width = width;
    this.clear();
  });

  ngAfterViewInit(): void { this.resize.observe(this.pad.nativeElement); }
  ngOnDestroy(): void { this.resize.disconnect(); }

  clear(): void {
    const canvas = this.pad.nativeElement;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.2;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = '#1F2329';
    this.length = 0;
    this.signed.emit(null);
  }

  start(e: PointerEvent): void {
    this.pad.nativeElement.setPointerCapture(e.pointerId);
    this.drawing = true;
    this.last = { x: e.offsetX, y: e.offsetY };
  }

  move(e: PointerEvent): void {
    if (!this.drawing) return;
    const ctx = this.pad.nativeElement.getContext('2d')!;
    ctx.beginPath();
    ctx.moveTo(this.last.x, this.last.y);
    ctx.lineTo(e.offsetX, e.offsetY);
    ctx.stroke();
    this.length += Math.hypot(e.offsetX - this.last.x, e.offsetY - this.last.y);
    this.last = { x: e.offsetX, y: e.offsetY };
  }

  end(): void {
    if (!this.drawing) return;
    this.drawing = false;
    // Chạm nhầm một chấm thì chưa tính là chữ ký
    if (this.length > 30) this.signed.emit(this.pad.nativeElement.toDataURL('image/jpeg', 0.85));
  }
}
