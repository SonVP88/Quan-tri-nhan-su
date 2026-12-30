import { CommonModule } from '@angular/common';
import { AfterViewInit, Component, ElementRef, EventEmitter, Input, OnDestroy, OnInit, Output, ViewChild, computed, inject, signal } from '@angular/core';
import { FaceMeasure, FaceVerificationService, eyeSimilarity } from '../../../core/services/face-verification.service';
import { LarkButtonComponent } from '../../lark-ui';

type Step = 'align' | 'left' | 'right' | 'eyes' | 'mouth' | 'hold' | 'done';
type Action = 'left' | 'right' | 'mouth';
const ACTIONS: Action[] = ['left', 'right', 'mouth'];

export interface FaceShot {
  photoBase64: string;
  box: number[];
}

export interface FaceCapture extends FaceShot {
  /** Khi đăng ký: ảnh quay trái và quay phải. */
  turned: FaceShot[];
}

function cameraMessage(error: unknown): string {
  switch ((error as DOMException)?.name) {
    case 'NotFoundError':
      return 'Thiết bị này không có máy ảnh.';
    case 'NotReadableError':
      return 'Máy ảnh đang được ứng dụng khác dùng. Hãy đóng ứng dụng đó rồi thử lại.';
    default:
      return 'Chưa được phép dùng máy ảnh. Hãy cho phép trong cài đặt của trình duyệt; nếu đang mở từ Zalo hoặc Facebook, hãy mở lại bằng Chrome hoặc Safari.';
  }
}

/** Trung bình trên mức này thì mũi, miệng hoặc mắt đang bị che (mặt thoáng thường 0,02–0,055). */
const MAX_INSTABILITY = 0.06;
/** Một khung hình lẻ dao động nhiều nên phải lấy trung bình vài khung liên tiếp. */
const INSTABILITY_FRAMES = 4;
/** Số khung hình liên tiếp phải đạt, để một khung đo nhầm không làm qua bước. */
const FRAMES = 2;
const MOUTH_FRAMES = 3;
/** Quay ít nhất chừng này so với lúc nhìn thẳng. Mặt quay thì phép đo che mặt dao động hơn một chút. */
const TURN = 0.18;
const MAX_INSTABILITY_TURNED = 0.09;
/** Số ảnh nhìn thẳng lấy trung bình, và mức lệch tối đa giữa chúng để chắc là cùng một người. */
const SHOTS = 3;
const MAX_SHOT_DISTANCE = 0.4;
const MOUTH_OPEN = 0.25;
/** So với lúc mắt mở: dưới mức đầu là đang nhắm, trên mức sau là đã mở lại. */
const EYES_CLOSED = 0.7;
const EYES_OPEN = 0.8;
/** Khi chấm công: thời gian để làm động tác, và số lần sai liên tiếp thì dừng. */
const ACTION_MS = 6000;
const MAX_FAILS = 3;
/** Quét lâu mà chưa được thì mời gửi quản lý, để người đang băng mặt hoặc máy ảnh kém không bị kẹt. */
const STUCK_MS = 30000;

/**
 * Khung máy ảnh dùng chung cho đăng ký khuôn mặt và chấm công, tự chụp khi đủ điều kiện.
 * Đăng ký: chụp đủ ba góc, nhắm mắt và há miệng để chắc không vùng nào bị che.
 * Chấm công: chỉ một động tác, chọn ngẫu nhiên mỗi lần. Ảnh in không làm được; video quay sẵn dễ làm
 * sai động tác hoặc quá giờ. Khuôn mặt trước và sau động tác phải là một người.
 */
@Component({
  selector: 'app-face-capture',
  standalone: true,
  imports: [CommonModule, LarkButtonComponent],
  template: `
    <div class="space-y-3 text-[13px]" data-testid="face-capture">
      @if (error || cameraError()) {
        <div role="alert" class="p-2.5 rounded-[6px] bg-lark-dangerBg text-lark-danger flex items-center justify-between gap-3">
          <span>{{ error || cameraError() }}</span>
          <lark-button variant="secondary" class="shrink-0 whitespace-nowrap" (click)="restart()">Thử lại</lark-button>
        </div>
      }
      <!-- Khung theo đúng tỉ lệ máy ảnh (điện thoại cầm dọc cho hình dọc) và luôn thấp hơn màn hình để còn thấy hướng dẫn. -->
      <div
        class="relative mx-auto w-full rounded-[10px] overflow-hidden bg-black border border-lark-border"
        [style.aspect-ratio]="ratio()"
        [style.max-width]="'min(380px, ' + ratio() * 50 + 'dvh)'"
        data-testid="face-frame"
      >
        <!-- Không nhận chạm: chạm hoặc chụm tay lên video làm iPhone mở trình phát toàn màn hình. -->
        <video
          #video
          autoplay
          muted
          playsinline
          webkit-playsinline
          disablepictureinpicture
          (loadedmetadata)="fitFrame()"
          (resize)="fitFrame()"
          (playing)="needsTap.set(false)"
          (pause)="resume()"
          (webkitbeginfullscreen)="leaveFullscreen()"
          class="w-full h-full object-cover -scale-x-100 pointer-events-none"
        ></video>
        <div class="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div
            class="h-[82%] max-w-[86%] aspect-[4/5] rounded-full border-2 border-dashed shadow-[0_0_0_9999px_rgba(0,0,0,0.35)] transition-colors"
            [ngClass]="problem() ? 'border-lark-warning' : 'border-lark-success'"
          ></div>
        </div>
        @if (review(); as shot) {
          <img [src]="shot.photoBase64" alt="Ảnh vừa chụp" data-testid="face-review" class="absolute inset-0 w-full h-full object-cover" />
        }
        @if (needsTap() && !cameraError()) {
          <button type="button" (click)="resume()" class="absolute inset-0 w-full h-full bg-black/60 text-white text-[15px] font-medium">Chạm để bật hình</button>
        }
      </div>
      <p aria-live="polite" data-testid="face-hint" class="min-h-[40px] text-center text-[14px] font-medium" [ngClass]="problem() ? 'text-lark-warning' : 'text-lark-text'">
        {{ problem() || hint() }}
      </p>
      @if (review() && !sent()) {
        <div class="flex justify-center gap-2">
          <lark-button variant="secondary" (click)="restart()">Chụp lại</lark-button>
          <lark-button variant="primary" (click)="send()">Lưu ảnh này</lark-button>
        </div>
      } @else if (step() !== 'done' && !cameraError() && !managerOnly) {
        <p class="text-center text-[12px] text-lark-subtext">Ảnh tự chụp, không cần bấm nút.</p>
      }
      @if (canAskManager()) {
        <div data-testid="face-ask-manager" class="p-3 rounded-[8px] bg-lark-canvas text-center space-y-2">
          <p class="text-lark-subtext">Ảnh và giờ hiện tại được gửi cho quản lý. Công chỉ được tính sau khi quản lý xác minh.</p>
          <lark-button variant="secondary" [loading]="asking" [disabled]="asking" (click)="askManager()">Chụp và gửi quản lý xác minh</lark-button>
        </div>
      }
      @if (mode === 'register') {
        <ol class="flex flex-wrap justify-center gap-2 text-[12px]">
          @for (s of steps; track s.key) {
            <li
              class="px-2.5 py-1 rounded-full"
              [ngClass]="stepIndex() > $index ? 'bg-lark-successBg text-lark-success' : stepIndex() === $index ? 'bg-lark-light text-lark-primary font-medium' : 'bg-lark-canvas text-lark-subtext'"
            >{{ s.label }}</li>
          }
        </ol>
      }
    </div>
  `
})
export class FaceCaptureComponent implements OnInit, AfterViewInit, OnDestroy {
  /** register: chụp đủ các góc làm ảnh gốc. verify: chỉ chụp nhìn thẳng để so với ảnh gốc. */
  @Input() mode: 'register' | 'verify' = 'verify';
  /** Bắt làm động tác trước khi chụp để chứng minh là người thật. */
  @Input() challenge = true;
  /** Lỗi từ máy chủ sau khi gửi ảnh. */
  @Input() error: string | null = null;
  /** Chưa so mặt được (ảnh gốc chờ duyệt): chỉ mở máy ảnh để chụp gửi quản lý. */
  @Input() managerOnly = false;
  /** Máy chủ đã từ chối nhiều lần: hiện nút gửi quản lý. */
  @Input() offerManager = false;
  /** Đang gửi ảnh cho quản lý. */
  @Input() asking = false;
  @Output() captured = new EventEmitter<FaceCapture>();
  @Output() managerPhoto = new EventEmitter<string>();
  @Output() retry = new EventEmitter<void>();

  @ViewChild('video') private videoRef!: ElementRef<HTMLVideoElement>;
  private readonly faces = inject(FaceVerificationService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private static readonly LABELS: Partial<Record<Step, string>> = {
    align: 'Nhìn thẳng', left: 'Quay trái', right: 'Quay phải', eyes: 'Nhắm mắt', mouth: 'Há miệng', hold: 'Chụp'
  };
  steps: { key: Step; label: string }[] = [];
  private fails = 0;
  private wrong = 0;
  /** Đã về tư thế bình thường trước khi làm động tác; nhờ vậy động tác trước không bị tính cho động tác sau. */
  private neutral = false;
  private eyesClosed = false;
  readonly step = signal<Step>('align');
  readonly problem = signal('');
  readonly cameraError = signal('');
  private readonly loading = signal(true);
  readonly ratio = signal(4 / 3);
  /** Trình duyệt chặn tự phát hình, cần người dùng chạm vào (iPhone ở chế độ nguồn điện thấp). */
  readonly needsTap = signal(false);
  private readonly cameraReady = signal(false);
  /** Ảnh đăng ký vừa chụp, chờ người dùng xem lại rồi lưu. */
  readonly review = signal<FaceCapture | null>(null);
  readonly sent = signal(false);
  readonly stepIndex = computed(() => (this.step() === 'done' ? this.steps.length : this.steps.findIndex((s) => s.key === this.step())));
  readonly hint = computed(() => {
    if (this.cameraError()) return '';
    if (this.needsTap()) return 'Chạm vào khung hình để bật máy ảnh.';
    if (this.managerOnly && this.cameraReady()) return 'Nhìn thẳng vào máy ảnh rồi bấm gửi.';
    if (this.loading()) return this.cameraReady() ? 'Đang chuẩn bị nhận diện khuôn mặt…' : 'Đang mở máy ảnh…';
    switch (this.step()) {
      case 'align': return 'Nhìn thẳng, để lộ rõ cả khuôn mặt.';
      case 'left': return this.mode === 'verify' ? 'Quay mặt sang TRÁI rồi nhìn thẳng lại.' : 'Từ từ quay mặt sang trái một chút rồi giữ yên.';
      case 'right': return this.mode === 'verify' ? 'Quay mặt sang PHẢI rồi nhìn thẳng lại.' : 'Từ từ quay mặt sang phải một chút rồi giữ yên.';
      case 'eyes': return 'Nhắm cả hai mắt khoảng 1 giây rồi mở ra.';
      case 'mouth': return this.mode === 'verify' ? 'HÁ TO miệng rồi ngậm lại.' : 'Há to miệng và giữ khoảng 1 giây.';
      case 'hold': return 'Nhìn thẳng, ngậm miệng để chụp.';
      case 'done': return this.review() && !this.sent() ? 'Xem lại ảnh rồi bấm “Lưu ảnh này”.' : 'Đã chụp, đang gửi…';
    }
  });

  private readonly stuck = signal(false);
  private stuckTimer = 0;

  canAskManager(): boolean {
    return this.mode === 'verify' && this.cameraReady() && (this.managerOnly || this.offerManager || this.stuck());
  }

  askManager(): void {
    if (this.asking) return;
    this.run++;
    const frame = this.faces.snapshot(this.videoRef.nativeElement);
    const photo = frame.toDataURL('image/jpeg', 0.9);
    frame.width = frame.height = 0;
    this.managerPhoto.emit(photo);
  }

  private stream: MediaStream | null = null;
  private fullscreenCount = 0;
  /** Đổi giá trị để dừng vòng quét cũ khi chụp lại hoặc đóng khung. */
  private run = 0;
  private passed = 0;
  private lost = 0;
  private instability: number[] = [];
  private stepStartedAt = 0;
  /** Mắt và miệng lúc nhìn thẳng bình thường. */
  private rest: FaceMeasure | null = null;
  private turned: FaceShot[] = [];
  private shots: number[][] = [];

  ngOnInit(): void {
    this.planSteps();
  }

  private planSteps(): void {
    let actions: Exclude<Step, 'align' | 'hold' | 'done'>[] = [];
    if (this.mode === 'register') actions = this.challenge ? ['left', 'right', 'eyes', 'mouth'] : ['left', 'right'];
    else if (this.challenge) {
      // Đã sai một lần thì phải làm đúng hai động tác khác nhau, để video quay sẵn khó trúng hơn.
      const rest = [...ACTIONS];
      for (let n = this.fails > 0 ? 2 : 1; n > 0; n--) actions.push(rest.splice(randomInt(rest.length), 1)[0]);
    }
    const keys: Step[] = ['align', ...actions, 'hold'];
    this.steps = keys.map((key) => ({ key, label: FaceCaptureComponent.LABELS[key]! }));
  }

  ngAfterViewInit(): void {
    // Angular chỉ gắn thuộc tính HTML; iPhone xét giá trị thật của video để cho phát ngay trong trang.
    const video = this.videoRef.nativeElement;
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    void this.start();
  }

  ngOnDestroy(): void {
    this.run = -1;
    clearTimeout(this.stuckTimer);
    this.stopCamera();
  }

  /** Xoay máy thì máy ảnh đổi chiều hình, khung phải đổi theo. */
  fitFrame(): void {
    const { videoWidth, videoHeight } = this.videoRef.nativeElement;
    if (videoWidth && videoHeight) this.ratio.set(videoWidth / videoHeight);
    this.showWhole();
  }

  /** Màn hình điện thoại thấp: cuộn để thấy cả khung hình, hướng dẫn và nút. */
  private showWhole(): void {
    setTimeout(() => this.host.nativeElement.firstElementChild?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
  }

  /** Phát tiếp khi hình bị dừng; nếu trình duyệt không cho thì mời người dùng chạm. */
  async resume(): Promise<void> {
    const stream = this.stream;
    if (!stream) return;
    try {
      await this.videoRef.nativeElement.play();
      this.needsTap.set(false);
    } catch {
      if (this.stream === stream && this.videoRef.nativeElement.paused) this.needsTap.set(true);
    }
  }

  /** Trình phát toàn màn hình che hết hướng dẫn: thoát ra, nếu vẫn bị mở lại thì trình duyệt này không dùng được. */
  leaveFullscreen(): void {
    const video = this.videoRef.nativeElement as HTMLVideoElement & { webkitExitFullscreen?: () => void };
    video.webkitExitFullscreen?.();
    if (++this.fullscreenCount < 2) return;
    this.run++;
    this.stopCamera();
    video.srcObject = null;
    this.cameraError.set('Trình duyệt này chỉ mở máy ảnh toàn màn hình nên không chụp được. Hãy mở lại trang bằng Safari hoặc Chrome.');
  }

  send(): void {
    this.sent.set(true);
    this.captured.emit(this.review()!);
  }

  restart(): void {
    this.retry.emit();
    void this.start();
  }

  private async start(): Promise<void> {
    const run = ++this.run;
    this.cameraError.set('');
    this.loading.set(true);
    this.cameraReady.set(false);
    this.needsTap.set(false);
    this.review.set(null);
    this.sent.set(false);
    this.fullscreenCount = 0;
    // Bấm “Thử lại” vẫn giữ yêu cầu hai động tác.
    this.fails = Math.min(this.fails, 1);
    this.goTo('align');
    // Tải bộ nhận diện cùng lúc với mở máy ảnh cho nhanh; lỗi tải được báo ở bước chờ bên dưới.
    if (!this.managerOnly) this.faces.ensureModelsLoaded().catch(() => undefined);
    try {
      if (!navigator.mediaDevices) {
        this.cameraError.set('Trình duyệt này không mở được máy ảnh. Hãy vào bằng địa chỉ https và mở bằng Chrome hoặc Safari.');
        return;
      }
      // Khóa màn hình hoặc chuyển ứng dụng làm điện thoại ngắt máy ảnh.
      if (this.stream?.getTracks().some((t) => t.readyState === 'ended')) this.stopCamera();
      if (!this.stream) {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 480, height: 360 } });
        // Khung có thể đã đóng trong lúc chờ người dùng cho phép máy ảnh.
        if (run !== this.run) return stream.getTracks().forEach((t) => t.stop());
        this.stream = stream;
        this.videoRef.nativeElement.srcObject = stream;
        stream.getVideoTracks()[0]?.addEventListener('ended', () => {
          if (this.stream !== stream) return;
          this.run++;
          this.cameraError.set('Máy ảnh đã bị ngắt. Bấm “Thử lại” để mở lại.');
        });
      }
      await this.resume();
      if (run !== this.run) return;
      this.cameraReady.set(true);
      if (this.managerOnly) {
        this.loading.set(false);
        return;
      }
      this.stuckTimer ||= window.setTimeout(() => this.stuck.set(true), STUCK_MS);
    } catch (e) {
      if (run === this.run) this.cameraError.set(cameraMessage(e));
      return;
    }
    try {
      await this.faces.ensureModelsLoaded();
      if (run === this.run) this.loading.set(false);
      while (run === this.run && this.step() !== 'done') {
        const video = this.videoRef.nativeElement;
        if (video.readyState >= 2 && !video.paused) await this.scan(run);
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
    } catch {
      if (run === this.run) this.cameraError.set('Không thể nhận diện khuôn mặt trên thiết bị này. Vui lòng thử lại.');
    }
  }

  private async scan(run: number): Promise<void> {
    const frame = this.faces.snapshot(this.videoRef.nativeElement);
    try {
      await this.check(frame, run);
    } finally {
      // Safari trên iPhone giữ bộ nhớ của canvas rất lâu, phải trả lại ngay.
      frame.width = frame.height = 0;
    }
  }

  private async check(frame: HTMLCanvasElement, run: number): Promise<void> {
    const { problem, face } = await this.faces.analyze(frame, this.step() === 'left' || this.step() === 'right' || (this.mode === 'verify' && this.step() === 'mouth'));
    if (run !== this.run) return;
    if (problem || !face) {
      this.problem.set(problem);
      this.passed = 0;
      this.instability = [];
      // Mất mặt lâu hơn vài khung thì có thể đã đổi người hoặc che lại: làm từ đầu.
      if (!face && ++this.lost >= 3 && this.step() !== 'align') {
        if (this.mode === 'verify' && this.challenge) this.failAction('Mất khuôn mặt giữa chừng.');
        else this.goTo('align', problem);
      }
      return;
    }
    this.lost = 0;
    if (this.mode === 'verify' && this.step() !== 'align' && this.step() !== 'hold') {
      this.checkAction(this.step() as Action, face);
      return;
    }

    switch (this.step()) {
      case 'align': {
        if (!(await this.isUncovered(frame, face, run))) return;
        if (this.mode === 'verify') {
          const before = await this.faces.extract(frame);
          if (run !== this.run || !before) return;
          this.shots = [before.descriptor];
        }
        this.rest = face;
        this.next();
        return;
      }
      case 'left':
      case 'right': {
        const turn = face.yaw - this.rest!.yaw;
        if (this.step() === 'left' ? turn < TURN : turn > -TURN) {
          this.instability = [];
          this.remind(Math.abs(turn) > TURN ? 'Bạn đang quay nhầm hướng.' : 'Hãy quay mặt thêm một chút.');
          return;
        }
        if (!(await this.isUncovered(frame, face, run, MAX_INSTABILITY_TURNED))) return;
        const angle = await this.faces.extract(frame);
        if (run !== this.run || !angle) return;
        this.turned.push({ photoBase64: angle.photoBase64, box: angle.box });
        this.next();
        return;
      }
      case 'eyes': {
        const { left, right } = this.compareEyes(face);
        this.remind('Chưa thấy cả hai mắt nhắm lại. Hãy bỏ kính râm và không che mắt.');
        if (this.eyesClosed) {
          if (left > EYES_OPEN && right > EYES_OPEN) this.next();
        } else {
          this.passed = left < EYES_CLOSED && right < EYES_CLOSED ? this.passed + 1 : 0;
          if (this.passed >= FRAMES) this.eyesClosed = true;
        }
        return;
      }
      case 'mouth': {
        this.remind('Chưa thấy miệng mở. Hãy bỏ khẩu trang hoặc tay khỏi miệng rồi há to.');
        this.passed = face.mouth > this.rest!.mouth + MOUTH_OPEN ? this.passed + 1 : 0;
        if (this.passed >= MOUTH_FRAMES) this.next();
        return;
      }
      case 'hold': {
        const { left, right } = this.compareEyes(face);
        // Chấm công vừa quay mặt xong nên vùng mắt lệch hơn một chút.
        const open = this.mode === 'verify' ? EYES_CLOSED : EYES_OPEN;
        const relaxed = face.mouth < this.rest!.mouth + 0.12 && left > open && right > open;
        if (!relaxed) {
          this.remind('Hãy ngậm miệng, mở mắt và nhìn thẳng vào máy ảnh.');
          this.instability = [];
          return;
        }
        if (!(await this.isUncovered(frame, face, run))) return;
        const result = await this.faces.extract(frame);
        if (run !== this.run || !result) return;
        if (this.shots.some((s) => descriptorDistance(s, result.descriptor) > MAX_SHOT_DISTANCE)) {
          if (this.mode === 'verify' && this.challenge) this.failAction('Khuôn mặt thay đổi trong lúc chụp.');
          else this.goTo('align', 'Khuôn mặt thay đổi trong lúc chụp. Vui lòng làm lại.');
          return;
        }
        this.shots.push(result.descriptor);
        // Khi chấm công, ảnh trước động tác đã là một ảnh nên chỉ cần thêm một ảnh sau động tác.
        const count = this.mode === 'verify' ? 2 : SHOTS;
        if (this.shots.length < count) return;
        const capture = { photoBase64: result.photoBase64, box: result.box, turned: this.turned };
        this.goTo('done');
        if (this.mode === 'register') {
          this.review.set(capture);
          this.showWhole();
        } else this.captured.emit(capture);
      }
    }
  }

  /** Chấm công: phải làm đúng động tác được chọn, trong thời gian cho phép; làm động tác khác là không đạt. */
  private checkAction(action: Action, face: FaceMeasure): void {
    const turn = face.yaw - this.rest!.yaw;
    const turned = turn > TURN ? 'left' : turn < -TURN ? 'right' : null;
    // Mặt quay làm phép đo miệng lệch, nên chỉ xét miệng khi đang nhìn thẳng.
    const done: Action | null = turned ?? (face.mouth > this.rest!.mouth + MOUTH_OPEN ? 'mouth' : null);
    if (!done) this.neutral = true;
    this.passed = this.neutral && done === action ? this.passed + 1 : 0;
    this.wrong = this.neutral && done && done !== action ? this.wrong + 1 : 0;
    this.problem.set('');
    if (this.passed >= FRAMES) this.next();
    else if (this.wrong >= FRAMES) this.failAction('Chưa đúng động tác.');
    else if (performance.now() - this.stepStartedAt > ACTION_MS) this.failAction('Chưa thấy động tác.');
  }

  private failAction(reason: string): void {
    if (++this.fails >= MAX_FAILS) {
      this.run++;
      this.stuck.set(true);
      this.cameraError.set('Chưa xác nhận được người thật trước máy ảnh. Ảnh chụp và video không dùng được để chấm công.');
      return;
    }
    this.goTo('align', reason + ' Nhìn thẳng để làm lại.');
  }

  private compareEyes(face: FaceMeasure): { left: number; right: number } {
    return { left: eyeSimilarity(this.rest!.leftEye, face.leftEye), right: eyeSimilarity(this.rest!.rightEye, face.rightEye) };
  }

  private async isUncovered(frame: HTMLCanvasElement, face: FaceMeasure, run: number, limit = MAX_INSTABILITY): Promise<boolean> {
    const value = await this.faces.measureInstability(frame, face);
    if (run !== this.run) return false;
    this.instability = [...this.instability, value].slice(-INSTABILITY_FRAMES);
    if (this.instability.length < INSTABILITY_FRAMES) return false;
    const clear = this.instability.reduce((sum, v) => sum + v, 0) / INSTABILITY_FRAMES <= limit;
    this.problem.set(clear ? '' : 'Khuôn mặt đang bị che. Hãy bỏ tay, khẩu trang hoặc kính râm.');
    return clear;
  }

  /** Nhắc nguyên nhân khi một động tác mãi chưa nhận được. */
  private remind(text: string): void {
    this.problem.set(performance.now() - this.stepStartedAt > 8000 ? text : '');
  }

  private next(): void {
    this.goTo(this.steps[this.stepIndex() + 1].key);
  }

  private goTo(step: Step, problem = ''): void {
    this.wrong = 0;
    this.neutral = false;
    this.eyesClosed = false;
    if (step === 'align') {
      this.planSteps();
      this.turned = [];
      this.shots = [];
    }
    this.step.set(step);
    this.problem.set(problem);
    this.passed = 0;
    this.lost = 0;
    this.instability = [];
    this.stepStartedAt = performance.now();
  }

  private stopCamera(): void {
    const stream = this.stream;
    this.stream = null;
    stream?.getTracks().forEach((t) => t.stop());
  }
}

function randomInt(max: number): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] % max;
}

function descriptorDistance(a: number[], b: number[]): number {
  return Math.hypot(...a.map((v, i) => v - b[i]));
}
