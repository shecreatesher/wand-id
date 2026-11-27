// Records the stage canvas (camera + effects) with the app's sound and the mic.

const TYPES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

export class Recorder {
  constructor(canvas) {
    this.canvas = canvas;
    this.rec = null;
  }

  static get supported() {
    return typeof MediaRecorder !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream;
  }

  get active() {
    return !!this.rec && this.rec.state === 'recording';
  }

  start(audioStream) {
    const stream = this.canvas.captureStream(30);
    if (audioStream) audioStream.getAudioTracks().forEach((t) => stream.addTrack(t));
    const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    this.chunks = [];
    this.rec = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: 6e6 } : undefined);
    this.rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.rec.start(500);
  }

  // Resolves { url, filename } for the finished clip.
  stop() {
    return new Promise((resolve) => {
      const rec = this.rec;
      rec.onstop = () => {
        const type = rec.mimeType || 'video/webm';
        const blob = new Blob(this.chunks, { type });
        const ext = type.includes('mp4') ? 'mp4' : 'webm';
        resolve({ url: URL.createObjectURL(blob), filename: `wand-id.${ext}`, size: blob.size });
      };
      rec.stop();
    });
  }
}
