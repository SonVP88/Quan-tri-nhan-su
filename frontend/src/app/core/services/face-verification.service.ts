import { Injectable } from '@angular/core';

export interface FaceDetectionResult {
  descriptor: number[];
  photoBase64: string;
}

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
      this.modelsLoaded = true;
    })();

    return this.loadingPromise;
  }

  async extractFromVideo(video: HTMLVideoElement): Promise<FaceDetectionResult> {
    await this.ensureModelsLoaded();
    const faceapi = await this.getFaceApi();
    const detections = await faceapi
      .detectAllFaces(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 }))
      .withFaceLandmarks()
      .withFaceDescriptors();

    if (detections.length === 0) {
      throw new Error('Không phát hiện khuôn mặt nào trong khung hình. Vui lòng nhìn thẳng vào camera.');
    }
    if (detections.length > 1) {
      throw new Error('Phát hiện nhiều hơn 1 khuôn mặt. Vui lòng chỉ để 1 người trong khung hình.');
    }

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 480;
    canvas.height = video.videoHeight || 360;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    }

    return {
      descriptor: Array.from(detections[0].descriptor),
      photoBase64: canvas.toDataURL('image/jpeg', 0.85)
    };
  }

  async extractFromImage(img: HTMLImageElement): Promise<FaceDetectionResult> {
    await this.ensureModelsLoaded();
    const faceapi = await this.getFaceApi();
    const detections = await faceapi
      .detectAllFaces(img, new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.5 }))
      .withFaceLandmarks()
      .withFaceDescriptors();

    if (detections.length === 0) {
      throw new Error('Không tìm thấy khuôn mặt rõ nét trong ảnh.');
    }
    if (detections.length > 1) {
      throw new Error('Ảnh có nhiều hơn 1 khuôn mặt. Vui lòng chọn ảnh chân dung chỉ có 1 người.');
    }

    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width || 480;
    canvas.height = img.naturalHeight || img.height || 360;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    }

    return {
      descriptor: Array.from(detections[0].descriptor),
      photoBase64: canvas.toDataURL('image/jpeg', 0.85)
    };
  }

  /**
   * Computes average Eye Aspect Ratio (EAR) from 68-point facial landmarks for blink/liveness detection.
   */
  async detectEyeAspectRatio(video: HTMLVideoElement): Promise<number | null> {
    if (!video || video.readyState < 2) return null;
    await this.ensureModelsLoaded();
    const faceapi = await this.getFaceApi();
    const detection = await faceapi
      .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.45 }))
      .withFaceLandmarks();

    if (!detection) return null;
    const leftEye = detection.landmarks.getLeftEye();
    const rightEye = detection.landmarks.getRightEye();
    return (this.computeEar(leftEye) + this.computeEar(rightEye)) / 2;
  }

  private computeEar(pts: { x: number; y: number }[]): number {
    if (pts.length < 6) return 0.3;
    const d = (a: { x: number; y: number }, b: { x: number; y: number }) =>
      Math.hypot(a.x - b.x, a.y - b.y);
    const vertical = d(pts[1], pts[5]) + d(pts[2], pts[4]);
    const horizontal = 2 * d(pts[0], pts[3]);
    return horizontal > 0 ? vertical / horizontal : 0.3;
  }
}

