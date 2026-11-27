// "Make it yours": upload a logo, a shape (SVG) and music, and set where the
// music loops. Saved in this browser only; main.js re-reads it on
// 'wand-settings'.

import { loadSettings, saveSettings } from './settings.js';
import { shapeFromSvg } from './shape.js';

const $ = (id) => document.getElementById(id);

export function initPanel(sound) {
  const dlg = $('mine');
  const f = {
    logo: $('mLogo'), shape: $('mShape'), music: $('mMusic'),
    bpm: $('mBpm'), start: $('mStart'), end: $('mEnd'),
    startN: $('mStartN'), endN: $('mEndN'), snap: $('mSnap'),
    cuts: $('mCuts'), msg: $('mMsg'), preview: $('mPreview'),
  };
  let draft = {};     // what Save will store
  let grid = null;    // { beat, phase } of the current music, for snapping
  let duration = 0;

  const say = (text) => { f.msg.textContent = text; };

  $('openMine').addEventListener('click', async () => {
    sound.init();
    draft = await loadSettings();
    f.logo.value = f.shape.value = f.music.value = '';
    f.cuts.hidden = !draft.music;
    if (draft.music) await useMusic(draft.music, draft.cuts);
    say(describe());
    dlg.showModal();
  });

  const describe = () => {
    const parts = [];
    parts.push(draft.logo ? 'your logo' : 'the default logo');
    parts.push(draft.shape ? 'your shape' : 'the default shape');
    parts.push(draft.music ? 'your music' : 'the default music');
    return `Using ${parts.join(', ')}.`;
  };

  f.logo.addEventListener('change', () => {
    const file = f.logo.files[0];
    if (file) { draft.logo = file; say(describe()); }
  });

  f.shape.addEventListener('change', async () => {
    const file = f.shape.files[0];
    if (!file) return;
    const text = await file.text();
    try {
      shapeFromSvg(text);
      draft.shape = text;
      say(describe());
    } catch (err) {
      say(err.message);
      f.shape.value = '';
    }
  });

  f.music.addEventListener('change', async () => {
    const file = f.music.files[0];
    if (!file) return;
    say('Listening for the beat…');
    try {
      await useMusic(file, null);
      draft.music = file;
      say(`${describe()} Found about ${Math.round(Number(f.bpm.value))} BPM. Press "Hear the seam" to check the cut.`);
    } catch {
      say("Couldn't read that file. Try an MP3, M4A or WAV.");
      f.music.value = '';
    }
  });

  // Decodes the track, finds its beat and sets up the sliders. With no saved
  // cuts, it suggests the ending so its big hit (the strongest onset in the
  // second half) lands on beat 4, where the logo pops, and a 4-beat loop
  // before that.
  async function useMusic(blob, cuts) {
    const buf = await sound.ctx.decodeAudioData(await blob.arrayBuffer());
    duration = buf.duration;
    grid = findBeat(buf);
    if (cuts) grid.beat = 60 / cuts.bpm;
    const bpm = cuts ? cuts.bpm : 60 / grid.beat;
    let end = cuts ? cuts.loopEnd : snap(Math.max(grid.beat * 4, grid.hit - 3 * grid.beat));
    let start = cuts ? cuts.loopStart : snap(end - 4 * grid.beat);
    f.bpm.value = bpm.toFixed(1);
    for (const r of [f.start, f.end]) { r.max = duration.toFixed(3); r.step = '0.001'; }
    set(start, end);
    f.cuts.hidden = false;
    sound.setCuts(readCuts());
    // Plays the uploaded track in previews before it is saved.
    sound.music = buf;
  }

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
  const onCut = (src) => () => {
    let start = Number(src === 'n' ? f.startN.value : f.start.value);
    let end = Number(src === 'n' ? f.endN.value : f.end.value);
    start = snap(start); end = snap(end);
    if (end <= start) end = start + (grid ? grid.beat : 0.5);
    set(start, end);
    sound.setCuts(readCuts());
  };
  for (const el of [f.start, f.end]) el.addEventListener('input', onCut('r'));
  for (const el of [f.startN, f.endN]) el.addEventListener('change', onCut('n'));
  f.bpm.addEventListener('change', () => {
    if (grid) grid.beat = 60 / (Number(f.bpm.value) || 90);
    sound.setCuts(readCuts());
  });

  f.preview.addEventListener('click', () => {
    sound.setCuts(readCuts());
    if (!sound.preview()) say('Upload music first (or wait for it to load).');
  });
  $('mStop').addEventListener('click', () => sound.stopMusic());

  $('mSave').addEventListener('click', async () => {
    sound.stopMusic();
    if (draft.music) draft.cuts = readCuts();
    const ok = await saveSettings(draft);
    say(ok ? 'Saved in this browser.' : "This browser won't store files (private window?). It works until you reload.");
    window.dispatchEvent(new Event('wand-settings'));
    if (ok) dlg.close();
  });

  $('mReset').addEventListener('click', async () => {
    sound.stopMusic();
    draft = {};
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
  return { beat: 60 / bpm, phase: bestPhase / 100, hit: hit / 100 };
}
