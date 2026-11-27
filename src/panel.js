// "Make it yours": upload a logo, a shape (SVG) and music, and set where the
// music loops. Saved in this browser only; main.js re-reads it on
// 'wand-settings'.

import { loadSettings, saveSettings, myShapes, MAX_SHAPES } from './settings.js';
import { shapeFromSvg, outlineIcon } from './shape.js';
import { pickShape } from './pick.js';
import CONFIG from '../config.js';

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
  let newShape = null;  // a shape picked in this visit, added on Save
  let grid = null;    // { beat, phase } of the current music, for snapping
  let duration = 0;

  const say = (text) => { f.msg.textContent = text; };

  $('openMine').addEventListener('click', async () => {
    sound.init();
    draft = await loadSettings();
    draft.shapes = myShapes(draft).slice();
    delete draft.shape;
    newShape = null;
    drawMyShapes();
    f.logo.value = f.shape.value = f.music.value = '';
    f.message.value = draft.message || '';
    f.message.placeholder = CONFIG.message || 'Hello!';
    setWhat(draft.show || (draft.message && !draft.logo ? 'message' : 'logo'));
    picBox.hidden = true;
    f.cuts.hidden = !draft.music;
    if (draft.music) await useMusic(draft.music, draft.cuts);
    say(describe());
    dlg.showModal();
  });

  // Your own shapes, each with a ✕ to remove it (saved on Save).
  const myBox = $('mMyShapes');
  function drawMyShapes() {
    myBox.textContent = '';
    (draft.shapes || []).forEach((m, i) => {
      let d = '';
      let box = '-1 -1 2 2';
      try {
        const o = shapeFromSvg(m.svg, 64);
        const xs = o.map((p) => p.x), ys = o.map((p) => p.y);
        const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
        const side = Math.max(x1 - x0, y1 - y0);
        box = `${(x0 + x1) / 2 - side / 2} ${(y0 + y1) / 2 - side / 2} ${side} ${side}`;
        d = o.map((p, k) => `${k ? 'L' : 'M'}${p.x.toFixed(3)} ${p.y.toFixed(3)}`).join(' ') + 'Z';
      } catch { /* unreadable: shown empty, can still be removed */ }
      const item = document.createElement('div');
      item.className = 'mine-myshape';
      item.setAttribute('role', 'listitem');
      item.appendChild(outlineIcon(box, d, Number(box.split(' ')[2]) * 0.08));
      const del = document.createElement('button');
      del.textContent = '✕';
      del.setAttribute('aria-label', `Remove your shape ${i + 1}`);
      del.addEventListener('click', () => {
        draft.shapes = draft.shapes.filter((s) => s !== m);
        drawMyShapes();
        say(`${describe()} Press Save to keep the change.`);
      });
      item.appendChild(del);
      myBox.appendChild(item);
    });
  }
  function roomForShape(tell = say) {
    if ((draft.shapes || []).length < MAX_SHAPES) return true;
    tell(`You have ${MAX_SHAPES} shapes of your own. Remove one (✕) to add another.`);
    return false;
  }

  const describe = () => {
    const parts = [];
    const mine = draft.show === 'message' ? draft.message && 'your message' : draft.logo && 'your image';
    parts.push(mine || `the default "${CONFIG.message || 'Hello!'}"`);
    const n = draft.shapes ? draft.shapes.length : 0;
    if (newShape) parts.push('a new shape (added when you save)');
    else parts.push(n ? `${n} shape${n > 1 ? 's' : ''} of your own` : 'the shape you pick on the home screen');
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
        if (!roomForShape()) return;
        newShape = text;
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
      if (!roomForShape((t) => sayPic(t, true))) return;
      newShape = svg;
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
      say(`${describe()} Press Play, then drag the blue loop and the pink pin if you want them somewhere else.`);
    } catch (err) {
      console.error(err);
      say("Couldn't read that file. Try an MP3, M4A or WAV.");
      f.music.value = '';
    }
  });

  // The song as a picture you work on directly, like a video editor's
  // audio track: the blue loop (drag either edge, or the middle to move it)
  // and the pink pin where the image or message appears (drag it, or tap
  // anywhere outside the loop). Loop edges snap to the beat and the pin to
  // the nearest hit; letting go plays that part so it is chosen by ear.
  let peaks = null;   // the waveform, one [min, max] pair per column
  let env = null;     // onset strength, 100 a second, for snapping the pin
  let reveal = 0;     // seconds: when the image or message appears
  const MIN_GAP = 1.2, MAX_GAP = 6; // from the end of the loop to the reveal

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
      reveal = cuts.reveal > cuts.loopEnd ? cuts.reveal : cuts.loopEnd + 3 * grid.beat + 0.06;
    } else {
      // Suggestion: the reveal on the song's big hit, the ending starting
      // 3 beats before it, and a one-bar loop before that.
      const end = snap(Math.max(4 * grid.beat, grid.hit - 3 * grid.beat));
      set(Math.max(0, snap(end - 4 * grid.beat)), end);
      reveal = grid.hit;
    }
    reveal = fitReveal(reveal);
    showReveal();
    f.cuts.hidden = false;
    sound.setCuts(readCuts());
    // Plays the uploaded track in previews before it is saved.
    sound.music = buf;
    requestAnimationFrame(draw);
  }

  // The reveal stays 1.2 to 6 s after the loop ends (the animation fills
  // that time), and inside the song.
  function fitReveal(t) {
    const end = Number(f.end.value);
    return Math.min(duration - 0.05, Math.max(end + MIN_GAP, Math.min(t, end + MAX_GAP)));
  }
  // The strongest hit within 0.15 s, so the pin lands on the hit itself.
  function snapHit(t) {
    const i0 = Math.round(t * 100);
    let best = i0;
    for (let i = Math.max(0, i0 - 15); i < Math.min(env.length, i0 + 15); i++) {
      if (env[i] > (env[best] || 0)) best = i;
    }
    return best / 100;
  }

  // Listening: the whole song (Play), or a few seconds around the pin after
  // it is moved, with a white playhead on the waveform.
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
  const hearReveal = () => {
    listenFrom(Math.max(0, reveal - 2.5), 4);
    if (listening) listening.snippet = true;
  };
  const hearSeam = () => {
    sound.setCuts(readCuts());
    sound.preview();
    followId++; listening = null; playBtn.textContent = '▶ Play song';
  };

  // Dragging. What a press grabs depends on where it lands: the pin (its
  // line or the dot on top), a loop edge, the inside of the loop, or
  // anywhere else (the pin jumps there).
  const wave = $('mWave');
  let drag = null; // { kind: 'start' | 'end' | 'move' | 'pin', off }
  const timeAt = (e) => {
    const r = wave.getBoundingClientRect();
    return Math.min(duration, Math.max(0, ((e.clientX - r.left) / r.width) * duration));
  };
  function grab(e) {
    const r = wave.getBoundingClientRect();
    const px = (t) => (t / duration) * r.width;
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const tol = e.pointerType === 'touch' ? 18 : 9;
    const { loopStart, loopEnd } = readCuts();
    if (Math.abs(x - px(reveal)) <= tol || (y < 24 && Math.abs(x - px(reveal)) <= tol + 6)) return { kind: 'pin' };
    if (Math.abs(x - px(loopStart)) <= tol) return { kind: 'start' };
    if (Math.abs(x - px(loopEnd)) <= tol) return { kind: 'end' };
    if (x > px(loopStart) && x < px(loopEnd)) return { kind: 'move', off: timeAt(e) - loopStart };
    return null;
  }
  function dragTo(e) {
    const t = timeAt(e), b = grid.beat;
    let { loopStart: s, loopEnd: en } = readCuts();
    if (drag.kind === 'start') {
      s = Math.max(0, Math.min(snap(t), en - b));
    } else if (drag.kind === 'end') {
      en = Math.min(Math.max(snap(t), s + b), duration - MIN_GAP - 0.05);
    } else if (drag.kind === 'move') {
      const len = en - s;
      s = Math.max(0, Math.min(snap(t - drag.off), duration - MIN_GAP - 0.05 - len));
      en = s + len;
    }
    set(s, en);
    reveal = fitReveal(drag.kind === 'pin' ? snapHit(t) : reveal);
    showReveal();
    draw();
  }
  wave.addEventListener('pointerdown', (e) => {
    if (!grid) return;
    drag = grab(e) || { kind: 'pin' };
    wave.setPointerCapture(e.pointerId);
    dragTo(e);
  });
  wave.addEventListener('pointermove', (e) => {
    if (drag) return dragTo(e);
    if (!grid) return;
    const g = grab(e);
    wave.style.cursor = !g ? 'pointer' : g.kind === 'move' ? 'grab' : 'ew-resize';
  });
  const release = () => {
    if (!drag) return;
    const kind = drag.kind;
    drag = null;
    sound.setCuts(readCuts());
    if (kind === 'pin') hearReveal(); else hearSeam();
  };
  wave.addEventListener('pointerup', release);
  wave.addEventListener('pointercancel', () => { drag = null; });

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
    // Beat marks (every bar a little brighter), so snapping makes sense.
    if (grid) {
      for (let k = Math.ceil(-grid.phase / grid.beat); ; k++) {
        const t = grid.phase + k * grid.beat;
        if (t > duration) break;
        if (t < 0) continue;
        g.fillStyle = k % 4 === 0 ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.06)';
        g.fillRect(x(t), 0, 1, h);
      }
    }
    // The ending's run-up to the reveal (the animation plays over it).
    g.fillStyle = 'rgba(255, 95, 210, 0.12)';
    g.fillRect(x(loopEnd), 0, x(reveal) - x(loopEnd), h);
    // The loop.
    g.fillStyle = 'rgba(80, 160, 255, 0.35)';
    g.fillRect(x(loopStart), 0, x(loopEnd) - x(loopStart), h);
    // The song.
    g.fillStyle = 'rgba(255, 255, 255, 0.55)';
    const n = peaks.length / 2;
    for (let i = 0; i < n; i++) {
      const lo = peaks[2 * i], hi = peaks[2 * i + 1];
      const px = (i / n) * w;
      g.fillRect(px, h / 2 - hi * h * 0.42, Math.max(1, w / n), (hi - lo) * h * 0.42 || 1);
    }
    // Loop edges with grips.
    for (const t of [loopStart, loopEnd]) {
      g.fillStyle = '#6fb2ff';
      g.fillRect(x(t) - 1.5, 0, 3, h);
      g.beginPath();
      g.roundRect(x(t) - 5, h / 2 - 15, 10, 30, 5);
      g.fill();
      g.fillStyle = 'rgba(16, 20, 46, 0.7)';
      g.fillRect(x(t) - 1.5, h / 2 - 7, 1, 14);
      g.fillRect(x(t) + 0.5, h / 2 - 7, 1, 14);
    }
    if (listening) {
      g.fillStyle = '#fff';
      g.fillRect(x(headAt()) - 1, 0, 2, h);
    }
    // The pin.
    const px = x(reveal);
    g.fillStyle = '#ff5fd2';
    g.fillRect(px - 1.5, 8, 3, h - 8);
    g.beginPath();
    g.arc(px, 9, 7, 0, Math.PI * 2);
    g.fill();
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
  const revealN = $('mRevealN');
  const showReveal = () => { revealN.value = reveal.toFixed(3); };
  const readCuts = () => ({
    bpm: Number(f.bpm.value) || 90,
    loopStart: Number(f.start.value),
    loopEnd: Number(f.end.value),
    reveal,
  });
  // The exact numbers, for anyone who wants them.
  const onCut = (src) => () => {
    let start = Number(src === 'n' ? f.startN.value : f.start.value);
    let end = Number(src === 'n' ? f.endN.value : f.end.value);
    start = snap(start); end = snap(end);
    if (end <= start) end = start + (grid ? grid.beat : 0.5);
    set(start, end);
    reveal = fitReveal(reveal);
    showReveal();
    sound.setCuts(readCuts());
    draw();
  };
  for (const el of [f.start, f.end]) el.addEventListener('input', onCut('r'));
  for (const el of [f.startN, f.endN]) el.addEventListener('change', onCut('n'));
  revealN.addEventListener('change', () => {
    reveal = fitReveal(Number(revealN.value) || reveal);
    showReveal();
    sound.setCuts(readCuts());
    draw();
  });
  f.bpm.addEventListener('change', () => {
    if (grid) grid.beat = 60 / (Number(f.bpm.value) || 90);
    sound.setCuts(readCuts());
    draw();
  });

  f.preview.addEventListener('click', () => {
    if (!sound.music) return say('Upload music first (or wait for it to load).');
    hearSeam();
  });
  $('mStop').addEventListener('click', () => sound.stopMusic());

  $('mSave').addEventListener('click', async () => {
    sound.stopMusic();
    if (draft.music) draft.cuts = readCuts();
    // A newly picked shape joins the list and becomes the one in use.
    if (newShape) {
      const id = Date.now().toString(36);
      draft.shapes = [...(draft.shapes || []), { id, svg: newShape }];
      newShape = null;
      try { localStorage.setItem('wand-shape', `mine:${id}`); } catch { /* private mode */ }
    }
    const ok = await saveSettings(draft);
    say(ok ? 'Saved in this browser.' : "This browser won't store files (private window?). It works until you reload.");
    window.dispatchEvent(new Event('wand-settings'));
    if (ok) dlg.close();
  });

  $('mReset').addEventListener('click', async () => {
    sound.stopMusic();
    draft = {};
    newShape = null;
    drawMyShapes();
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
