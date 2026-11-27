// "Make it yours": upload a logo, a shape (SVG) and music, and set where the
// music loops. Saved in this browser only; main.js re-reads it on
// 'wand-settings'.

import { loadSettings, saveSettings } from './settings.js';
import { shapeFromSvg } from './shape.js';
import { pickShape } from './pick.js';

const $ = (id) => document.getElementById(id);

export function initPanel(sound) {
  const dlg = $('mine');
  const f = {
    logo: $('mLogo'), shape: $('mShape'), music: $('mMusic'), message: $('mMessage'),
    bpm: $('mBpm'), start: $('mStart'), end: $('mEnd'),
    startN: $('mStartN'), endN: $('mEndN'), snap: $('mSnap'),
    cuts: $('mCuts'), msg: $('mMsg'), preview: $('mPreview'),
  };
  let draft = {};     // what Save will store
  let savedShape = null;
  let grid = null;    // { beat, phase } of the current music, for snapping
  let duration = 0;

  const say = (text) => { f.msg.textContent = text; };

  $('openMine').addEventListener('click', async () => {
    sound.init();
    draft = await loadSettings();
    savedShape = draft.shape || null;
    f.logo.value = f.shape.value = f.music.value = '';
    f.message.value = draft.message || '';
    setWhat(draft.show || (draft.message && !draft.logo ? 'message' : 'logo'));
    picBox.hidden = true;
    f.cuts.hidden = !draft.music;
    if (draft.music) await useMusic(draft.music, draft.cuts);
    say(describe());
    dlg.showModal();
  });

  const describe = () => {
    const parts = [];
    if (draft.show === 'message') parts.push(draft.message ? 'your message' : 'no message yet (type one)');
    else parts.push(draft.logo ? 'your image' : 'the default image');
    parts.push(draft.shape ? 'your shape' : 'the shape you pick on the home screen');
    parts.push(draft.music ? 'your music' : 'the default music');
    return `Using ${parts.join(', ')}.`;
  };

  f.message.addEventListener('input', () => {
    const text = f.message.value.trim();
    if (text) draft.message = text; else delete draft.message;
    say(describe());
  });

  // Logo or message: exactly one of them shows inside the shape.
  const whatBtns = [...dlg.querySelectorAll('#mWhat [data-what]')];
  function setWhat(what) {
    draft.show = what;
    for (const b of whatBtns) {
      b.classList.toggle('on', b.dataset.what === what);
      b.setAttribute('aria-checked', String(b.dataset.what === what));
    }
    $('mInsideTitle').textContent = what === 'message' ? 'Add message inside' : 'Add image inside';
    $('mLogoBox').hidden = what !== 'logo';
    $('mMessageBox').hidden = what !== 'message';
  }
  for (const b of whatBtns) {
    b.addEventListener('click', () => {
      setWhat(b.dataset.what);
      if (b.dataset.what === 'message') f.message.focus();
      say(describe());
    });
  }

  f.logo.addEventListener('change', () => {
    const file = f.logo.files[0];
    if (file) { draft.logo = file; say(describe()); }
  });

  f.shape.addEventListener('change', async () => {
    const file = f.shape.files[0];
    picBox.hidden = true;
    if (!file) return;
    if (/svg/.test(file.type) || /\.svg$/i.test(file.name)) {
      const text = await file.text();
      try {
        shapeFromSvg(text);
        draft.shape = text;
        say(describe());
      } catch (err) {
        say(err.message);
        f.shape.value = '';
      }
      return;
    }
    // A picture: show it and let them tap the shape.
    try {
      const bmp = await createImageBitmap(file);
      const s = Math.min(1, 480 / Math.max(bmp.width, bmp.height));
      pic.width = Math.round(bmp.width * s);
      pic.height = Math.round(bmp.height * s);
      const g = pic.getContext('2d', { willReadFrequently: true });
      g.fillStyle = '#fff';
      g.fillRect(0, 0, pic.width, pic.height);
      g.drawImage(bmp, 0, 0, pic.width, pic.height);
      picData = g.getImageData(0, 0, pic.width, pic.height);
      picBox.hidden = false;
      sayPic('Now tap the shape in the picture (on its line, if it is an outline).');
    } catch {
      say("Couldn't open that picture. Try a PNG, JPG or SVG.");
      f.shape.value = '';
    }
  });

  // Tapping the picture finds the shape there and outlines it in pink.
  const pic = $('mPic'), picBox = $('mPicBox'), picMsg = $('mPicMsg');
  // Messages about the picture go right under it, where the person is looking.
  const sayPic = (text, bad = false) => {
    picMsg.textContent = text;
    picMsg.classList.toggle('bad', bad);
    say(text);
  };
  let picData = null;
  pic.addEventListener('pointerdown', (e) => {
    if (!picData) return;
    const r = pic.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * pic.width;
    const y = ((e.clientY - r.top) / r.height) * pic.height;
    const g = pic.getContext('2d');
    g.putImageData(picData, 0, 0);
    try {
      const svg = pickShape(picData, x, y);
      shapeFromSvg(svg);
      draft.shape = svg;
      const pts = svg.match(/points="([^"]+)"/)[1].split(' ').map((p) => p.split(',').map(Number));
      g.beginPath();
      pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
      g.closePath();
      g.lineWidth = Math.max(3, pic.width / 120);
      g.strokeStyle = '#ff2fb9';
      g.stroke();
      sayPic('Got it: the pink line is your shape. Press Save to use it, or tap somewhere else to pick again.');
    } catch (err) {
      sayPic(err.message, true);
    }
  });

  f.music.addEventListener('change', async () => {
    const file = f.music.files[0];
    if (!file) return;
    say('Listening for the beat…');
    try {
      await useMusic(file, null);
      draft.music = file;
      say(`${describe()} The pink line is where your image or message appears: tap the song to move it, then press "Hear it".`);
    } catch (err) {
      console.error(err);
      say("Couldn't read that file. Try an MP3, M4A or WAV.");
      f.music.value = '';
    }
  });

  // The simple controls: you pick where the logo pops (the song's big hit)
  // and a short or long loop; the cut points follow. The ending starts 3
  // beats before the pop (the shape lands on beat 3, the logo on beat 4) and
  // the loop is 1 or 2 bars of 4 beats before that.
  let peaks = null;   // the waveform, one [min, max] pair per column
  let env = null;     // onset strength, 100 a second, for snapping taps
  let bars = 1;

  async function useMusic(blob, cuts) {
    const buf = await sound.ctx.decodeAudioData(await blob.arrayBuffer());
    duration = buf.duration;
    resumeAt = 0;
    grid = findBeat(buf);
    env = grid.env;
    peaks = wavePeaks(buf, 600);
    if (cuts) grid.beat = 60 / cuts.bpm;
    f.bpm.value = (cuts ? cuts.bpm : 60 / grid.beat).toFixed(1);
    for (const r of [f.start, f.end]) { r.max = duration.toFixed(3); r.step = '0.001'; }
    if (cuts) {
      set(cuts.loopStart, cuts.loopEnd);
      bars = Math.round((cuts.loopEnd - cuts.loopStart) / (4 * grid.beat));
    } else {
      bars = 1;
      fromPop(grid.hit);
    }
    f.cuts.hidden = false;
    showBars();
    sound.setCuts(readCuts());
    // Plays the uploaded track in previews before it is saved.
    sound.music = buf;
    requestAnimationFrame(draw);
  }

  // Sets the cuts from where the logo should pop.
  // Listening: the whole song (Play), or a few seconds around the pink line
  // after each tap or nudge, with a white playhead on the waveform.
  let listening = null; // { voice, at, from } while something plays
  let resumeAt = 0;     // where Play carries on after a pause
  const playBtn = $('mPlay');
  const headAt = () => listening && listening.from + Math.max(0, sound.ctx.currentTime - listening.at);
  let followId = 0;
  function listenFrom(t, dur) {
    listening = sound.listen(t, dur);
    playBtn.textContent = listening && !dur ? '❚❚ Pause' : '▶ Play song';
    const id = ++followId;
    requestAnimationFrame(() => follow(id));
  }
  function follow(id) {
    if (id !== followId) return; // a newer playback took over
    if (listening && sound.playing.includes(listening.voice)) {
      draw();
      requestAnimationFrame(() => follow(id));
    } else {
      // Played to the end: Play starts from the top next time.
      if (listening && !listening.snippet && !listening.paused) resumeAt = 0;
      listening = null;
      playBtn.textContent = '▶ Play song';
      draw();
    }
  }
  playBtn.addEventListener('click', () => {
    if (listening && playBtn.textContent.startsWith('❚❚')) {
      resumeAt = headAt();
      listening.paused = true;
      sound.stopMusic(0.05);
      return;
    }
    listenFrom(resumeAt >= duration - 0.2 ? 0 : resumeAt);
  });
  const hear = () => {
    listenFrom(Math.max(0, pop() - 2.5), 4);
    if (listening) listening.snippet = true;
  };

  function fromPop(at) {
    const b = grid.beat, need = (3 + 4 * bars) * b;
    at = Math.min(Math.max(at, need), duration);
    const end = snap(at - 3 * b);
    set(Math.max(0, end - 4 * bars * b), end);
    sound.setCuts(readCuts());
    draw();
  }
  const pop = () => Number(f.end.value) + 3 * grid.beat;

  function showBars() {
    for (const btn of dlg.querySelectorAll('[data-bars]')) {
      btn.classList.toggle('on', Number(btn.dataset.bars) === bars);
    }
  }
  for (const btn of dlg.querySelectorAll('[data-bars]')) {
    btn.addEventListener('click', () => { bars = Number(btn.dataset.bars); showBars(); fromPop(pop()); });
  }
  $('mEarlier').addEventListener('click', () => { fromPop(pop() - grid.beat); hear(); });
  $('mLater').addEventListener('click', () => { fromPop(pop() + grid.beat); hear(); });

  // A tap picks the strongest onset within a quarter second, so it lands on
  // the hit itself rather than wherever the finger was.
  const wave = $('mWave');
  wave.addEventListener('pointerdown', (e) => {
    if (!grid) return;
    const r = wave.getBoundingClientRect();
    let t = ((e.clientX - r.left) / r.width) * duration;
    const i0 = Math.round(t * 100);
    let best = i0;
    for (let i = Math.max(0, i0 - 25); i < Math.min(env.length, i0 + 25); i++) {
      if (env[i] > (env[best] || 0)) best = i;
    }
    fromPop(best / 100);
    hear();
  });

  function draw() {
    if (!peaks || f.cuts.hidden) return;
    const dpr = window.devicePixelRatio || 1;
    const w = wave.clientWidth, h = wave.clientHeight;
    if (!w) return;
    wave.width = w * dpr; wave.height = h * dpr;
    const g = wave.getContext('2d');
    g.scale(dpr, dpr);
    const x = (t) => (t / duration) * w;
    const { loopStart, loopEnd } = readCuts();
    g.fillStyle = 'rgba(80, 160, 255, 0.35)';
    g.fillRect(x(loopStart), 0, x(loopEnd) - x(loopStart), h);
    g.fillStyle = 'rgba(255, 255, 255, 0.55)';
    const n = peaks.length / 2;
    for (let i = 0; i < n; i++) {
      const lo = peaks[2 * i], hi = peaks[2 * i + 1];
      const px = (i / n) * w;
      g.fillRect(px, h / 2 - hi * h * 0.45, Math.max(1, w / n), (hi - lo) * h * 0.45 || 1);
    }
    if (listening) {
      const hx = x(headAt());
      g.fillStyle = '#fff';
      g.fillRect(hx - 1, 0, 2, h);
    }
    const px = x(pop());
    g.fillStyle = '#ff5fd2';
    g.fillRect(px - 1.5, 0, 3, h);
    g.font = '600 11px system-ui, sans-serif';
    g.textAlign = px > w - 50 ? 'right' : 'left';
    g.fillText('reveal', px + (px > w - 50 ? -5 : 5), 12);
  }
  new ResizeObserver(draw).observe(wave);

  const snap = (t) => {
    if (!grid || !f.snap.checked) return t;
    const k = Math.round((t - grid.phase) / grid.beat);
    return Math.max(0, grid.phase + k * grid.beat);
  };
  const set = (start, end) => {
    f.start.value = f.startN.value = start.toFixed(3);
    f.end.value = f.endN.value = end.toFixed(3);
  };
  const readCuts = () => ({
    bpm: Number(f.bpm.value) || 90,
    loopStart: Number(f.start.value),
    loopEnd: Number(f.end.value),
  });
  // The exact numbers, for anyone who wants them.
  const onCut = (src) => () => {
    let start = Number(src === 'n' ? f.startN.value : f.start.value);
    let end = Number(src === 'n' ? f.endN.value : f.end.value);
    start = snap(start); end = snap(end);
    if (end <= start) end = start + (grid ? grid.beat : 0.5);
    set(start, end);
    sound.setCuts(readCuts());
    draw();
  };
  for (const el of [f.start, f.end]) el.addEventListener('input', onCut('r'));
  for (const el of [f.startN, f.endN]) el.addEventListener('change', onCut('n'));
  f.bpm.addEventListener('change', () => {
    if (grid) grid.beat = 60 / (Number(f.bpm.value) || 90);
    sound.setCuts(readCuts());
    draw();
  });

  f.preview.addEventListener('click', () => {
    sound.setCuts(readCuts());
    if (!sound.preview()) say('Upload music first (or wait for it to load).');
  });
  $('mStop').addEventListener('click', () => sound.stopMusic());

  $('mSave').addEventListener('click', async () => {
    sound.stopMusic();
    if (draft.music) draft.cuts = readCuts();
    // A newly picked shape becomes the one in use.
    if (draft.shape && draft.shape !== savedShape) try { localStorage.setItem('wand-shape', 'Your shape'); } catch { /* private mode */ }
    const ok = await saveSettings(draft);
    say(ok ? 'Saved in this browser.' : "This browser won't store files (private window?). It works until you reload.");
    window.dispatchEvent(new Event('wand-settings'));
    if (ok) dlg.close();
  });

  $('mReset').addEventListener('click', async () => {
    sound.stopMusic();
    draft = {};
    picBox.hidden = true;
    f.message.value = '';
    setWhat('logo');
    await saveSettings({});
    f.cuts.hidden = true;
    window.dispatchEvent(new Event('wand-settings'));
    say(describe());
  });

  $('mClose').addEventListener('click', () => {
    sound.stopMusic();
    // Put back whatever was saved (previews may have changed the music).
    window.dispatchEvent(new Event('wand-settings'));
    dlg.close();
  });
}

// Tempo and beat phase from the track's energy: an onset envelope at 100
// frames a second, the lag (60–180 BPM) where it best matches itself, then
// the offset where the beats land on the strongest onsets.
export function findBeat(buf) {
  const rate = buf.sampleRate, hop = Math.round(rate / 100);
  const ch = buf.getChannelData(0);
  const n = Math.floor(ch.length / hop);
  const env = new Float32Array(n);
  let prev = 0;
  for (let i = 0; i < n; i++) {
    let e = 0;
    for (let j = i * hop; j < (i + 1) * hop; j++) e += ch[j] * ch[j];
    e = Math.sqrt(e / hop);
    env[i] = Math.max(0, e - prev); // only rises count
    prev = e;
  }
  let bestLag = 67, bestScore = -1;
  for (let lag = 33; lag <= 100; lag++) {
    let s = 0;
    for (let i = lag; i < n; i++) s += env[i] * env[i - lag];
    // A gentle preference for 80–130 BPM, where most songs sit.
    const bpm = 6000 / lag;
    s *= Math.exp(-0.5 * ((bpm - 105) / 40) ** 2);
    if (s > bestScore) { bestScore = s; bestLag = lag; }
  }
  let bestPhase = 0, best = -1;
  for (let ph = 0; ph < bestLag; ph++) {
    let s = 0;
    for (let i = ph; i < n; i += bestLag) s += env[i];
    if (s > best) { best = s; bestPhase = ph; }
  }
  // The big hit: the strongest onset in the second half (not the last 0.5 s).
  let hit = Math.floor(n / 2);
  for (let i = Math.floor(n / 2); i < n - 50; i++) if (env[i] > env[hit]) hit = i;
  // The lag is only measured to 10 ms (coarser than 1 BPM), and most music
  // sits on a whole BPM, so round to the nearest one.
  const bpm = Math.round(6000 / bestLag);
  return { beat: 60 / bpm, phase: bestPhase / 100, hit: hit / 100, env };
}

// Min and max of the first channel in each of n columns, for drawing.
function wavePeaks(buf, n) {
  const ch = buf.getChannelData(0), per = Math.max(1, Math.floor(ch.length / n));
  const out = new Float32Array(2 * n);
  let top = 1e-6;
  for (let i = 0; i < n; i++) {
    let lo = 0, hi = 0;
    for (let j = i * per; j < (i + 1) * per && j < ch.length; j += 4) {
      const v = ch[j];
      if (v < lo) lo = v; else if (v > hi) hi = v;
    }
    out[2 * i] = lo; out[2 * i + 1] = hi;
    top = Math.max(top, hi, -lo);
  }
  for (let i = 0; i < out.length; i++) out[i] /= top;
  return out;
}
