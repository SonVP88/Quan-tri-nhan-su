import { Injectable } from '@angular/core';

export interface FaceDetectionResult {
  descriptor: number[];
  photoBase64: string;
  /** Khung khuôn mặt trong ảnh (x, y, rộng, cao) để máy chủ cắt đúng chỗ rồi tự so mặt. */
  box: number[];
}

interface Point {
  x: number;
  y: number;
}

export interface FaceMeasure {
  box: { x: number; y: number; width: number; height: number };
  points: Point[];
  /** Vùng ảnh nhỏ quanh từng mắt, dùng để so với lúc mắt mở. */
  leftEye: Float32Array;
  rightEye: Float32Array;
  /** Độ quay mặt: dương là quay sang trái, âm là quay sang phải, tính theo khoảng cách hai mắt. */
  yaw: number;
  /** Độ mở miệng, tính theo bề ngang của miệng. */
  mouth: number;
}

export interface FaceFrame {
  problem: string;
  face: FaceMeasure | null;
}

/** Cỡ ảnh đưa vào bộ dò khuôn mặt. */
const DETECT_SIZE = 320;

@Injectable({ providedIn: 'root' })
export class FaceVerificationService {
  private modelsLoaded = false;
  private loadingPromise: Promise<void> | null = null;
  private faceApiModule: typeof import('@vladmandic/face-api') | null = null;

  private async getFaceApi(): Promise<typeof import('@vladmandic/face-api')> {
    if (!this.faceApiModule) {
      this.faceApiModule = await import('@vladmandic/face-api');
    }
    return this.faceApiModule;
  }

  async ensureModelsLoaded(): Promise<void> {
    if (this.modelsLoaded) return;
    if (this.loadingPromise) return this.loadingPromise;

    this.loadingPromise = (async () => {
      const faceapi = await this.getFaceApi();
      const modelPath = '/assets/models';
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(modelPath),
        faceapi.nets.faceLandmark68Net.loadFromUri(modelPath),
        faceapi.nets.faceRecognitionNet.loadFromUri(modelPath)
      ]);
      await this.warmUp(faceapi);
      this.modelsLoaded = true;
    })();
    // Mạng điện thoại chập chờn: lần thử lại phải tải lại, không dùng kết quả hỏng cũ.
    this.loadingPromise.catch(() => (this.loadingPromise = null));

    return this.loadingPromise;
  }

  /**
   * Lần chạy đầu, trình duyệt phải biên dịch hàng trăm chương trình đồ hoạ, làm lần lượt mất 10–20 giây và đứng trang.
   * Gửi biên dịch song song trước khi quét thì chỉ còn khoảng 1 giây. Không làm được thì bỏ qua, chỉ chậm hơn.
   */
  private async warmUp(faceapi: typeof import('@vladmandic/face-api')): Promise<void> {
    const tf = faceapi.tf as any;
    await tf.ready();
    if (tf.getBackend() !== 'webgl') return;
    tf.env().set('WEBGL_USE_SHAPES_UNIFORMS', true);
    const { tinyFaceDetector, faceLandmark68Net, faceRecognitionNet } = faceapi.nets;
    const nets: [number, (input: import('@vladmandic/face-api').NetInput) => unknown][] = [
      [DETECT_SIZE, (input) => tinyFaceDetector.forwardInput(input, DETECT_SIZE)],
      [112, (input) => faceLandmark68Net.forwardInput(input)],
      [150, (input) => faceRecognitionNet.forwardInput(input)]
    ];
    try {
      tf.env().set('ENGINE_COMPILE_ONLY', true);
      for (const [size, forward] of nets) {
        const blank = document.createElement('canvas');
        blank.width = blank.height = size;
        blank.getContext('2d')!.fillRect(0, 0, size, size);
        const input = await faceapi.toNetInput(blank);
        tf.dispose(tf.tidy(() => forward(input)));
      }
      await tf.backend().checkCompileCompletionAsync();
      tf.backend().getUniformLocations();
    } catch {
      // Lúc quét sẽ tự biên dịch.
    } finally {
      tf.env().set('ENGINE_COMPILE_ONLY', false);
    }
  }

  /** Giữ lại khung hình hiện tại để mọi phép kiểm tra và ảnh lưu đều dùng đúng một khung. */
  snapshot(video: HTMLVideoElement): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 480;
    canvas.height = video.videoHeight || 360;
    canvas.getContext('2d', { willReadFrequently: true })!.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  /** Đo khuôn mặt trong khung hình. problem là lý do chưa dùng được, rỗng nếu khung hình đạt. */
  async analyze(frame: HTMLCanvasElement, turning = false): Promise<FaceFrame> {
    await this.ensureModelsLoaded();
    const faceapi = await this.getFaceApi();
    const faces = withoutBackground(await faceapi
      .detectAllFaces(frame, new faceapi.TinyFaceDetectorOptions({ inputSize: DETECT_SIZE, scoreThreshold: 0.4 }))
      .withFaceLandmarks());
    if (faces.length === 0) return { problem: 'Chưa thấy rõ khuôn mặt. Hãy nhìn thẳng và bỏ khẩu trang, kính râm.', face: null };
    if (faces.length > 1) return { problem: 'Chỉ để một người trong khung hình.', face: null };

    const box = faces[0].detection.box;
    const p = faces[0].landmarks.positions;
    const left = center(p.slice(36, 42));
    const right = center(p.slice(42, 48));
    const eyeGap = distance(left, right);
    const roll = Math.atan2(right.y - left.y, right.x - left.x);
    const nose = { x: p[30].x - (left.x + right.x) / 2, y: p[30].y - (left.y + right.y) / 2 };
    const yaw = (nose.x * Math.cos(roll) + nose.y * Math.sin(roll)) / eyeGap;
    const face: FaceMeasure = {
      yaw,
      box: { x: box.x, y: box.y, width: box.width, height: box.height },
      points: p.map((q) => ({ x: q.x, y: q.y })),
      leftEye: eyePatch(frame, p, 36, roll),
      rightEye: eyePatch(frame, p, 42, roll),
      mouth: (distance(p[61], p[67]) + distance(p[62], p[66]) + distance(p[63], p[65])) / 3 / distance(p[60], p[64])
    };

    const cx = (box.x + box.width / 2) / frame.width;
    const cy = (box.y + box.height / 2) / frame.height;
    let problem = '';
    if (box.width / frame.width < 0.2) problem = 'Hãy lại gần máy ảnh hơn.';
    else if (cx < 0.25 || cx > 0.75 || cy < 0.2 || cy > 0.85) problem = 'Đưa khuôn mặt vào giữa khung hình.';
    else if (Math.abs(yaw) > (turning ? 0.6 : 0.22) || Math.abs(roll) > 0.3) problem = 'Hãy nhìn thẳng vào máy ảnh.';
    else {
      const light = this.brightness(frame, face.box);
      if (light < 45) problem = 'Khuôn mặt quá tối. Hãy ra chỗ sáng hơn.';
      else if (light > 230) problem = 'Khuôn mặt quá chói. Hãy tránh nguồn sáng mạnh.';
      else if (this.sharpness(frame, face.box) < 25) problem = 'Hình đang bị mờ. Hãy giữ yên và lau ống kính.';
    }
    return { problem, face };
  }

  /**
   * Mặt bị che thì bộ nhận diện phải đoán vị trí mũi, miệng nên kết quả nhảy khi lật hoặc dịch nhẹ khung hình;
   * mặt thoáng thì gần như đứng yên. Trả về độ lệch lớn nhất, tính theo khoảng cách hai mắt.
   */
  async measureInstability(frame: HTMLCanvasElement, face: FaceMeasure): Promise<number> {
    const faceapi = await this.getFaceApi();
    const { x, y, width, height } = face.box;
    const eyeGap = distance(center(face.points.slice(36, 42)), center(face.points.slice(42, 48)));
    const landmarks = async (source: HTMLCanvasElement, bx: number, by: number): Promise<Point[]> => {
      const [crop] = await faceapi.extractFaces(source, [new faceapi.Rect(bx, by, width, height)]);
      const found = (await faceapi.nets.faceLandmark68Net.detectLandmarks(crop)) as import('@vladmandic/face-api').FaceLandmarks68;
      return found.positions.map((q) => ({ x: (q.x / crop.width) * width + bx, y: (q.y / crop.height) * height + by }));
    };
    const base = await landmarks(frame, x, y);
    const shift = (other: Point[], from: number, to: number): number => {
      let sum = 0;
      for (let i = from; i < to; i++) sum += distance(base[i], other[i]);
      return sum / (to - from) / eyeGap;
    };

    const flipped = document.createElement('canvas');
    flipped.width = frame.width;
    flipped.height = frame.height;
    const ctx = flipped.getContext('2d')!;
    ctx.translate(frame.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(frame, 0, 0);
    const mirrored = await landmarks(flipped, frame.width - x - width, y);
    flipped.width = flipped.height = 0;
    const back = MIRROR.map((i) => ({ x: frame.width - mirrored[i].x, y: mirrored[i].y }));
    let worst = Math.max(shift(back, 27, 36), shift(back, 36, 48), shift(back, 48, 68));

    let whole = 0;
    let eyes = 0;
    for (const [dx, dy] of [[0.08, 0], [-0.08, 0], [0, 0.08], [0, -0.08]]) {
      const moved = await landmarks(frame, x + dx * width, y + dy * height);
      whole += shift(moved, 27, 68) / 4;
      eyes += shift(moved, 36, 48) / 4;
    }
    worst = Math.max(worst, whole, eyes);
    return worst;
  }

  /** Trích đặc trưng khuôn mặt và ảnh từ đúng khung hình đã kiểm tra. */
  async extract(frame: HTMLCanvasElement): Promise<FaceDetectionResult | null> {
    await this.ensureModelsLoaded();
    const faceapi = await this.getFaceApi();
    const faces = withoutBackground(await faceapi
      .detectAllFaces(frame, new faceapi.TinyFaceDetectorOptions({ inputSize: DETECT_SIZE, scoreThreshold: 0.4 }))
      .withFaceLandmarks()
      .withFaceDescriptors());
    if (faces.length !== 1) return null;
    const { x, y, width, height } = faces[0].landmarks.align(null, { useDlibAlignment: true });
    return { descriptor: Array.from(faces[0].descriptor), photoBase64: frame.toDataURL('image/jpeg', 0.9), box: [x, y, width, height] };
  }

  /** Độ nét: phương sai của biên cạnh sau khi đưa khuôn mặt về cùng cỡ và cùng độ tương phản. */
  sharpness(frame: HTMLCanvasElement, box: FaceMeasure['box']): number {
    const N = 96;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = N;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(frame, box.x, box.y, box.width, box.height, 0, 0, N, N);
    const { data } = ctx.getImageData(0, 0, N, N);
    const gray = new Float32Array(N * N);
    let mean = 0;
    for (let i = 0; i < gray.length; i++) {
      gray[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
      mean += gray[i] / gray.length;
    }
    let spread = 0;
    for (const g of gray) spread += (g - mean) ** 2 / gray.length;
    let edges = 0;
    for (let y = 1; y < N - 1; y++) {
      for (let x = 1; x < N - 1; x++) {
        const i = y * N + x;
        edges += (4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - N] - gray[i + N]) ** 2;
      }
    }
    return spread > 0 ? (1000 * edges) / (N - 2) ** 2 / spread : 0;
  }

  private brightness(frame: HTMLCanvasElement, box: FaceMeasure['box']): number {
    const x = Math.max(0, Math.round(box.x));
    const y = Math.max(0, Math.round(box.y));
    const { data } = frame.getContext('2d', { willReadFrequently: true })!
      .getImageData(x, y, Math.max(1, Math.round(Math.min(box.width, frame.width - x))), Math.max(1, Math.round(Math.min(box.height, frame.height - y))));
    let sum = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 16) {
      sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      count++;
    }
    return sum / count;
  }
}

/** Vị trí đối xứng của từng điểm trong bộ 68 điểm khi lật ngang ảnh. */
const MIRROR = [
  16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0,
  26, 25, 24, 23, 22, 21, 20, 19, 18, 17,
  27, 28, 29, 30, 35, 34, 33, 32, 31,
  45, 44, 43, 42, 47, 46, 39, 38, 37, 36, 41, 40,
  54, 53, 52, 51, 50, 49, 48, 59, 58, 57, 56, 55, 64, 63, 62, 61, 60, 67, 66, 65
];

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Bỏ người ở xa phía sau, chỉ giữ những mặt lớn ít nhất bằng nửa mặt gần nhất. */
function withoutBackground<T extends { detection: { box: { width: number } } }>(faces: T[]): T[] {
  const largest = Math.max(0, ...faces.map((f) => f.detection.box.width));
  return faces.filter((f) => f.detection.box.width >= largest / 2);
}

function center(points: Point[]): Point {
  return {
    x: points.reduce((s, q) => s + q.x, 0) / points.length,
    y: points.reduce((s, q) => s + q.y, 0) / points.length
  };
}

const EYE_W = 24;
const EYE_H = 14;

/** Cắt vùng quanh một mắt về cùng cỡ, cùng hướng, ảnh xám. */
function eyePatch(frame: HTMLCanvasElement, p: Point[], i: number, roll: number): Float32Array {
  const eye = center([p[i], p[i + 3]]);
  const scale = EYE_W / (distance(p[i], p[i + 3]) * 1.5);
  const canvas = document.createElement('canvas');
  canvas.width = EYE_W;
  canvas.height = EYE_H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(EYE_W / 2, EYE_H / 2);
  ctx.scale(scale, scale);
  ctx.rotate(-roll);
  ctx.translate(-eye.x, -eye.y);
  ctx.drawImage(frame, 0, 0);
  const { data } = ctx.getImageData(0, 0, EYE_W, EYE_H);
  const gray = new Float32Array(EYE_W * EYE_H);
  for (let k = 0; k < gray.length; k++) gray[k] = 0.299 * data[k * 4] + 0.587 * data[k * 4 + 1] + 0.114 * data[k * 4 + 2];
  return gray;
}

/**
 * Độ giống nhau của hai vùng mắt, 1 là giống hệt. Bộ 68 điểm hầu như không đổi khi nhắm mắt nên phải so ảnh.
 * Cho lệch vài điểm ảnh vì vị trí mắt đo được luôn rung nhẹ.
 */
export function eyeSimilarity(a: Float32Array, b: Float32Array): number {
  const M = 3;
  let best = -1;
  for (let dy = -M; dy <= M; dy++) {
    for (let dx = -M; dx <= M; dx++) {
      let n = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
      for (let y = M; y < EYE_H - M; y++) {
        for (let x = M; x < EYE_W - M; x++) {
          const u = a[y * EYE_W + x];
          const v = b[(y + dy) * EYE_W + x + dx];
          n++; sa += u; sb += v; saa += u * u; sbb += v * v; sab += u * v;
        }
      }
      const spread = Math.sqrt((saa - (sa * sa) / n) * (sbb - (sb * sb) / n));
      if (spread > 0) best = Math.max(best, (sab - (sa * sb) / n) / spread);
    }
  }
  return best;
}
