// Camera + MediaPipe hand tracking. detect() returns the 21 hand landmarks
// (normalised 0..1 in video space) or null.

const VERSION = '0.10.14';
const BUNDLE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/vision_bundle.mjs`;
const WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/wasm`;
const SEG_MODEL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';
const MODEL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

// Some phones never finish setting up the GPU version (no error, it just
// hangs), so each GPU attempt gets a time limit before the CPU version is
// tried instead.
// Whichever worked is remembered, so a phone that needed the CPU version
// goes straight to it next time.
const GPU_WAIT_MS = 8000;
const PREF = 'wand-delegate';
const prefers = () => { try { return localStorage.getItem(PREF); } catch { return null; } };
const remember = (d) => { try { localStorage.setItem(PREF, d); } catch { /* private mode */ } };
const withTimeout = (promise, ms) =>
  Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timed out')), ms))]);

export class Tracker {
  constructor(video) {
    this.video = video;
    this.landmarker = null;
    this.lastVideoTime = -1;
    this.last = null;
    this.segmenter = null;
    this.hasMask = false;
    this.lastSegTime = -1;
    this.small = document.createElement('canvas');
    this.smallCtx = this.small.getContext('2d', { willReadFrequently: true });
    this.mask = document.createElement('canvas');
    this.maskCtx = this.mask.getContext('2d');
  }

  async startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera needs HTTPS or localhost in this browser.');
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      // 60 frames a second halves the camera's own delay; cameras that can't
      // do it simply give their best (usually 30).
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } },
      audio: false,
    });
    const s = stream.getVideoTracks()[0]?.getSettings?.() || {};
    this.fps = s.frameRate || 0;
    console.info(`camera: ${s.width}x${s.height} at ${Math.round(this.fps)} fps`);
    this.video.srcObject = stream;
    await this.video.play();
  }

  // Person cut-out for the white studio background. Optional: if it fails to
  // load, the app carries on with the plain camera picture.
  async loadSegmenter(ImageSegmenter, fileset, pref) {
    const make = (delegate) =>
      ImageSegmenter.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: SEG_MODEL, delegate },
        runningMode: 'VIDEO',
        outputCategoryMask: false,
        outputConfidenceMasks: true,
      });
    try {
      if (pref === 'CPU') throw new Error('this device uses the CPU version');
      this.segmenter = await withTimeout(make('GPU'), GPU_WAIT_MS);
    } catch {
      try { this.segmenter = await withTimeout(make('CPU'), GPU_WAIT_MS * 2); } catch { this.segmenter = null; }
    }
  }

  // Refreshes this.mask (a canvas whose alpha is "this pixel is a person").
  // Returns true once a mask is available.
  updateMask(nowMs) {
    const v = this.video;
    if (!this.segmenter || v.readyState < 2) return this.hasMask;
    if (v.currentTime === this.lastSegTime) return this.hasMask;
    this.lastSegTime = v.currentTime;
    const W = 384, H = Math.max(2, Math.round((W * v.videoHeight) / v.videoWidth));
    if (this.small.width !== W || this.small.height !== H) {
      this.small.width = this.mask.width = W;
      this.small.height = this.mask.height = H;
      this.maskData = this.maskCtx.createImageData(W, H);
    }
    this.smallCtx.drawImage(v, 0, 0, W, H);
    this.segmenter.segmentForVideo(this.small, nowMs, (res) => {
      const m = res.confidenceMasks && res.confidenceMasks[0];
      if (!m) return;
      const a = m.getAsFloat32Array();
      const px = this.maskData.data;
      for (let i = 0; i < a.length; i++) {
        // Generous edge: arms and fingers at the body edge stay in; main.js feathers it.
        const t = Math.max(0, Math.min(1, (a[i] - 0.15) / 0.45));
        px[i * 4 + 3] = t * t * (3 - 2 * t) * 255;
      }
      this.maskCtx.putImageData(this.maskData, 0, 0);
      this.hasMask = true;
    });
    return this.hasMask;
  }

  // The hand tracker first (the app needs it); the person cut-out loads
  // afterwards in the background, since the app works without it.
  async loadModel() {
    const { FilesetResolver, HandLandmarker, ImageSegmenter } = await import(BUNDLE);
    const fileset = await FilesetResolver.forVisionTasks(WASM);
    const make = (delegate) =>
      HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL, delegate },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.4,
        minHandPresenceConfidence: 0.4,
        minTrackingConfidence: 0.4,
      });
    if (prefers() !== 'CPU') {
      try {
        this.landmarker = await withTimeout(make('GPU'), GPU_WAIT_MS);
        remember('GPU');
      } catch { /* falls through to the CPU version */ }
    }
    if (!this.landmarker) {
      this.landmarker = await make('CPU');
      remember('CPU');
    }
    this.loadSegmenter(ImageSegmenter, fileset, prefers());
  }

  detect(nowMs) {
    const v = this.video;
    if (!this.landmarker || v.readyState < 2) return null;
    if (v.currentTime === this.lastVideoTime) return this.last;
    this.lastVideoTime = v.currentTime;
    const res = this.landmarker.detectForVideo(v, nowMs);
    this.last = res.landmarks && res.landmarks.length ? res.landmarks[0] : null;
    return this.last;
  }
}

// One Euro filter: heavy smoothing when slow (kills jitter), light when fast
// (keeps up with swings).
class LowPass {
  constructor() { this.y = null; }
  filter(x, alpha) {
    this.y = this.y === null ? x : alpha * x + (1 - alpha) * this.y;
    return this.y;
  }
}

const alphaFor = (cutoff, dt) => {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
};

class OneEuro {
  constructor(minCutoff, beta) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.x = new LowPass();
    this.dx = new LowPass();
    this.prev = null;
  }
  filter(value, dt) {
    const rate = this.prev === null ? 0 : (value - this.prev) / dt;
    this.prev = value;
    const edx = this.dx.filter(rate, alphaFor(1, dt));
    return this.x.filter(value, alphaFor(this.minCutoff + this.beta * Math.abs(edx), dt));
  }
}

export class PointFilter {
  constructor(minCutoff = 1.4, beta = 0.012) {
    this.args = [minCutoff, beta];
    this.reset();
  }
  reset() {
    this.fx = new OneEuro(...this.args);
    this.fy = new OneEuro(...this.args);
  }
  filter(p, dt) {
    const d = Math.max(dt, 1 / 120);
    return { x: this.fx.filter(p.x, d), y: this.fy.filter(p.y, d) };
  }
}
