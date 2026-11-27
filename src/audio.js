// The take's music (config.js, or uploaded in the page): intro, a loop held
// while drawing, then the ending on the reveal. Without music, the
// synthesised sounds below stand in. Output goes to the speakers and to a
// stream the recorder can capture.

const MUSIC_VOL = 0.9;
const MIC_VOL = 1.0; // the voice in the recording, next to the music

const SHIMMER = [1568, 1760, 2093, 2349, 2637, 3136, 3520, 4186];
const CHIME = [1046.5, 1318.5, 1568, 2093, 2637, 3136];

export class Sound {
  constructor() {
    this.ctx = null;
    this.lastPing = 0;
    this.musicBytes = null;
    this.music = null;   // decoded AudioBuffer
    this.playing = [];   // { src, gain } currently sounding
    this.loopAt = 0;     // ctx time at which track position 0 played
    this.setCuts({ bpm: 90, loopStart: 0, loopEnd: 0 });
  }

  // Cut points in seconds, on the track's beat grid: the loop repeats
  // loopStart..loopEnd and the ending starts at loopEnd. `reveal` is when
  // the image or message appears (default: 3 beats into the ending).
  setCuts({ bpm, loopStart, loopEnd, reveal }) {
    this.beat = 60 / (bpm || 90);
    this.loopStart = loopStart;
    this.loopEnd = loopEnd;
    this.reveal = reveal > loopEnd ? reveal : loopEnd + 3 * this.beat + 0.06;
  }

  // Fetches the track now (a URL, or the bytes of an uploaded file); it is
  // decoded once there is an audio context. null switches the music off.
  loadMusic(source) {
    this.stopMusic(0.02);
    this.music = null;
    this.musicBytes = null;
    if (!source) return;
    const bytes = typeof source === 'string'
      ? fetch(source).then((r) => (r.ok ? r.arrayBuffer() : null))
      : Promise.resolve(source);
    bytes
      .then((b) => { this.musicBytes = b; this.decodeMusic(); })
      .catch(() => {});
  }

  decodeMusic() {
    if (!this.ctx || !this.musicBytes || this.music || this.decoding) return;
    this.decoding = true;
    this.ctx.decodeAudioData(this.musicBytes.slice(0))
      .then((buf) => {
        if (!this.musicBytes) return; // switched off meanwhile
        this.music = buf;
        if (this.wanted) this.startMusic(); // a take began before decoding finished
      })
      .catch(() => {})
      .finally(() => { this.decoding = false; });
  }

  get hasMusic() {
    return !!this.music;
  }

  play(offset, when, loop) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.music;
    if (loop) {
      src.loop = true;
      src.loopStart = this.loopStart;
      src.loopEnd = this.loopEnd;
    }
    const gain = this.ctx.createGain();
    gain.gain.value = MUSIC_VOL;
    src.connect(gain).connect(this.master);
    src.start(when, offset);
    const voice = { src, gain };
    this.playing.push(voice);
    src.onended = () => { this.playing = this.playing.filter((v) => v !== voice); };
    return voice;
  }

  // Intro and the whole phrase once, then its second half until finishMusic().
  startMusic() {
    this.wanted = !this.music;
    if (!this.music || !(this.loopEnd > this.loopStart)) return;
    this.stopMusic(0.02);
    const t = this.ctx.currentTime + 0.02;
    this.loopAt = t;
    this.loop = this.play(0, t, true);
  }

  // Lets the guitar phrase play to its end and run straight into the ending,
  // exactly as in the original track: the loop is simply switched off, so the
  // same sound carries on past LOOP_END into the ending, with no cut.
  // Returns the seconds until the ending starts, so the animation can start
  // on it (0 without music).
  finishMusic() {
    // A take that ends before the track has decoded must not start it later.
    this.wanted = false;
    if (!this.music || !this.loop) return 0;
    const now = this.ctx.currentTime;
    let pos = now - this.loopAt; // position in the track, unwrapped
    const LOOP_START = this.loopStart, LOOP_END = this.loopEnd;
    const len = LOOP_END - LOOP_START;
    // The first pass runs from 0 to LOOP_END; every later pass is the loop.
    if (pos > LOOP_END) pos = LOOP_START + ((pos - LOOP_END) % len);
    const src = this.loop.src;
    this.loop = null;
    let wait = LOOP_END - pos;
    if (wait > 0.1) {
      src.loop = false;
    } else {
      // Too close to the seam to be sure it hasn't wrapped yet: let it wrap
      // once more and switch off the loop early in the next pass.
      setTimeout(() => { src.loop = false; }, 300);
      wait += len;
    }
    return wait;
  }

  // For the settings panel: plays the track from `offset` for `duration`
  // seconds (or to the end), and says when it starts so a playhead can
  // follow it.
  listen(offset, duration) {
    if (!this.music) return null;
    this.stopMusic(0.02);
    const at = this.ctx.currentTime + 0.03;
    const from = Math.max(0, offset);
    const voice = this.play(from, at, false);
    if (duration) {
      voice.gain.gain.setValueAtTime(MUSIC_VOL, at + duration - 0.15);
      voice.gain.gain.linearRampToValueAtTime(0, at + duration);
      voice.src.stop(at + duration + 0.02);
    }
    return { voice, at, from };
  }

  // For the settings panel: the last two seconds of the loop, the seam
  // (once), then the ending, so the cut points can be judged by ear.
  preview() {
    if (!this.music || !(this.loopEnd > this.loopStart)) return false;
    this.stopMusic(0.02);
    const from = Math.max(this.loopStart, this.loopEnd - 2);
    const voice = this.play(from, this.ctx.currentTime + 0.03, true);
    const firstPass = this.loopEnd - from;
    setTimeout(() => { voice.src.loop = false; }, (firstPass + 0.3) * 1000);
    return true;
  }

  stopMusic(fade = 0.2) {
    this.wanted = false;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const { src, gain } of this.playing) {
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(gain.gain.value, t);
      gain.gain.linearRampToValueAtTime(0, t + fade);
      try { src.stop(t + fade + 0.02); } catch { /* already stopped */ }
    }
    this.playing = [];
    this.loop = null;
  }

  // Must be called from a tap/click.
  init() {
    if (this.ctx) {
      this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.7;
    this.master.connect(this.ctx.destination);
    this.dest = this.ctx.createMediaStreamDestination();
    this.master.connect(this.dest);
    this.decodeMusic();
  }

  // Adds the microphone to the recording (only the recording: it is not
  // played through the speakers, which would howl). Resolves true if the mic
  // is on; a refused or missing mic just leaves the clip without it.
  async enableMic() {
    if (!this.ctx || this.mic || !navigator.mediaDevices?.getUserMedia) return !!this.mic;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        // Echo cancellation keeps the music from the speakers out of the mic;
        // the music is already in the clip directly.
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      const gain = this.ctx.createGain();
      gain.gain.value = MIC_VOL;
      this.ctx.createMediaStreamSource(stream).connect(gain).connect(this.dest);
      this.mic = { stream, gain };
      return true;
    } catch {
      return false;
    }
  }

  get stream() {
    return this.dest ? this.dest.stream : null;
  }

  ping(freq, dur, vol, delay = 0, type = 'sine') {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  // Call every frame while the wand moves; intensity 0..1.
  shimmer(intensity) {
    if (!this.ctx || this.hasMusic) return;
    const now = this.ctx.currentTime;
    if (now - this.lastPing < 0.11 - 0.07 * intensity) return;
    this.lastPing = now;
    const f = SHIMMER[Math.floor(Math.random() * SHIMMER.length)];
    this.ping(f, 0.35, 0.03 + 0.05 * intensity);
  }

  tick(high = false) {
    if (this.hasMusic) return;
    this.ping(high ? 1320 : 880, 0.18, 0.15, 0, 'triangle');
  }

  chime() {
    if (this.hasMusic) return;
    CHIME.forEach((f, i) => {
      this.ping(f, 1.8, 0.14, i * 0.07);
      this.ping(f / 2, 1.2, 0.05, i * 0.07, 'triangle');
    });
    for (let i = 0; i < 14; i++) {
      this.ping(2500 + Math.random() * 3500, 0.5, 0.03, 0.45 + i * 0.06);
    }
  }
}
