import { Tracker, PointFilter } from './tracker.js';
import { recognize, setShape, resample, pathLength, bbox } from './recognizer.js';
import { loadShapeUrl, shapeFromSvg, outlineIcon } from './shape.js';
import { loadSettings, myShapes } from './settings.js';
import { initPanel } from './panel.js';
import { initTutorial } from './tutorial.js';
import CONFIG from '../config.js';
import {
  THEMES, quality, glowPath, tipGlow, Sparkles, drawLogo, loadLogo,
  easeInOut, easeOutBack, clamp01, lerpPts,
} from './effects.js';
import { Sound } from './audio.js';
import { Recorder } from './recorder.js';

const DEBUG = new URLSearchParams(location.search).has('debug');
const MOBILE = matchMedia('(pointer: coarse)').matches;
const $ = (id) => document.getElementById(id);

const canvas = $('stage');
const ctx = canvas.getContext('2d');
const video = $('cam');
const ui = {
  hint: $('hint'), count: $('count'), gate: $('gate'), gateMsg: $('gateMsg'),
  enable: $('enable'), start: $('start'), save: $('save'), shapes: $('shapes'), nudge: $('nudge'),
  swatches: $('swatches'),
};

const tracker = new Tracker(video);
// Tip smoothing: steady when held still, but lets go quickly on fast swings
// (the second number) so the neon doesn't trail behind.
const filter = new PointFilter(1.5, 0.03);
const LEAD = 0.035; // seconds the tip is projected ahead of where it was seen
let prevF = null;
const vel = { x: 0, y: 0 };
const sound = new Sound();
const recorder = new Recorder(canvas);
const sparkles = new Sparkles(MOBILE ? 180 : 420);
quality.softBloom = !MOBILE; // the blurred aura is too slow for phones

// Off-screen layers, all small (blurred anyway): a tiny copy used for bloom
// and for the blurred room, and the "white wash" pieces (see drawBackground).
const offscreen = () => { const c = document.createElement('canvas'); return [c, c.getContext('2d')]; };
const [bloom, bloomCtx] = offscreen();
const [wash, washCtx] = offscreen();         // pale blurred room, cut by washMask
const [washMask, washMaskCtx] = offscreen(); // alpha = how much white wash
const [handKeep, handKeepCtx] = offscreen(); // alpha = the hand (never washed)
const HAS_FILTER = typeof ctx.filter === 'string';
const MASK_SCALE = 1 / 4; // wash pieces are drawn at a quarter size

// White-wash studio look (tune these):
const WASH = 0.9;        // how white the room gets (0 = real room, 1 = pure white)
const FEATHER = 0.012;   // softness of the person edge, fraction of the short side
const HAND_PAD = 0.55;   // padding around the hand, in hand sizes
const VIGNETTE = 0.6;    // where the fade to pure white starts (0..1 from centre to corner)

const POINTS = 128;
// The outline (from config.js or an uploaded SVG), centred, half-height 1.
// Until it has loaded, a circle stands in.
let OUTLINE = Array.from({ length: POINTS }, (_, i) => {
  const a = Math.PI / 2 + (i / POINTS) * Math.PI * 2;
  return { x: Math.cos(a), y: Math.sin(a) };
});
function useOutline(outline) {
  OUTLINE = outline;
  setShape(outline);
}
useOutline(OUTLINE);

// Timings (seconds) and thresholds (fractions of the short screen side, U).
const COUNTDOWN = 3;
// The finale fills the time from the start of the music's ending to the
// reveal moment, in three equal parts: morph, glide, then the image or
// message pops. With the default reveal (3 beats into the ending, plus a
// hair where a closing chord tends to land) each part is one beat, so the
// shape lands on beat 3 and the image pops on beat 4. The gap is kept
// between 1.2 and 6 seconds.
let MORPH, GLIDE, REVEAL, LOGO_AT;
function setTimings(gap) {
  const unit = (Math.min(6, Math.max(1.2, gap)) - 0.06) / 3;
  MORPH = unit; GLIDE = unit;
  LOGO_AT = unit + 0.06;
  REVEAL = Math.max(2 * unit, LOGO_AT + 0.7);
}
setTimings(sound.reveal - sound.loopEnd);
const RING_OUT = 1.2; // seconds the clip keeps running after the logo, while the music rings out
const OK_HOLD = 0.4;  // seconds the OK sign is held to start
const DRAW_TIMEOUT = 20;
// Pen down = index and middle fingers held together, ring and pinky folded.
// The pose must hold PEN_ON seconds to start drawing and be gone PEN_OFF
// seconds to lift, so tracking flicker doesn't break the line.
const PEN_ON = 0.12, PEN_OFF = 0.25;
const TILT = CONFIG.tilt ?? 10; // degrees the finished shape leans

let cw = 0, ch = 0, U = 0, pxScale = 1;
let logo = null;
let theme = THEMES.pink;

let state = 'idle';
let stateAt = 0;
let now = 0;
let frameNo = 0;
let lastScore = 0;

let tip = null, prevTip = null, lastTipAt = -10;
let trail = [];
let stroke = [];
let pen = false, penSince = null; // pen down, and when the pose last changed
let lastCount = 0;
let finishing = false;
let shape = null; // { align, side, from, target, final, logo }
const pointer = { x: 0, y: 0, down: false, seen: false };

// ---------- layout ----------

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  pxScale = Math.min(window.devicePixelRatio || 1, MOBILE ? 1.25 : 1.5, 1280 / Math.max(w, h));
  canvas.width = cw = Math.round(w * pxScale);
  canvas.height = ch = Math.round(h * pxScale);
  U = Math.min(cw, ch);
  for (const c of [wash, washMask, handKeep]) {
    c.width = Math.max(2, Math.round(cw * MASK_SCALE));
    c.height = Math.max(2, Math.round(ch * MASK_SCALE));
  }
  bloom.width = Math.max(2, Math.round(cw / 10));
  bloom.height = Math.max(2, Math.round(ch / 10));
  if (shape) layoutShape();
}

// Final composition: the neon shape in the bottom corner on the side the
// user drew on, leaning TILT degrees, with the logo inside it.
//
// 'corner' (the default) is the TV-ident look: the shape is big and runs off
// the bottom of the screen, its box just touching the side edge. The numbers
// are measured off the original three-circle version: the box is 1.134
// screen heights tall (or 0.837 screen widths wide, if that is smaller),
// 68 % of it is on screen, and its outer side sits 1.7 % of its height past
// the edge. On a landscape screen a shape also stays within 55 % of the
// width (the original ears use 52 %), so a wide shape keeps to its side of
// the screen instead of covering the person. The logo goes where the visible
// part of the shape has the most room. 'inside' keeps the whole shape on
// screen, `size` screen heights tall.
const CORNER = { height: 1.134, width: 0.837, wideWidth: 0.55, visible: 0.682, out: 0.0166 };
function layoutShape() {
  const posed = posedOutline(shape.side);
  const pb = bbox(posed);
  if ((CONFIG.placement ?? 'corner') === 'corner') {
    const maxW = (cw > ch ? CORNER.wideWidth : CORNER.width) * cw;
    const H = Math.min(CORNER.height * ch, (maxW * pb.h) / pb.w);
    const R = H / pb.h;
    const top = ch - CORNER.visible * H;
    const left = shape.side === 'left' ? -CORNER.out * H : cw + CORNER.out * H - pb.w * R;
    const ox = left - pb.x * R, oy = top - pb.y * R;
    shape.final = reorder(posed.map((u) => ({ x: ox + u.x * R, y: oy + u.y * R })), shape.align);
    shape.widths = null;
    shape.R = R;
    const room = roomiest(shape.final);
    shape.logo = centreLogo(shape.final, room.x, room.y, R, null);
    return;
  }
  const R = Math.min(((CONFIG.size ?? 0.8) * ch) / pb.h, (0.5 * cw) / pb.w);
  // Clear of the screen edges by 4 % plus the thickest the tube gets.
  const m = 0.04 * ch + 0.5 * 15 * 2.2 * (U / 600) * 1.4;
  const left = shape.side === 'left' ? m : cw - m - pb.w * R; // left edge on screen
  const ox = left - pb.x * R, oy = ch - m - (pb.y + pb.h) * R; // where (0,0) lands
  shape.final = reorder(posed.map((u) => ({ x: ox + u.x * R, y: oy + u.y * R })), shape.align);
  shape.widths = null;
  shape.R = R;
  shape.logo = centreLogo(shape.final, ox + pb.cx * R, oy + pb.cy * R, R, null);
}

// Where a logo has the most room inside the visible part of the shape: row
// by row, the widest gap between the tube's inner edges (and the screen
// edges); then the height where a logo-shaped band fits widest. Logos are
// wide, so this finds the broad part of a shape (the visible head, say)
// rather than the roundest one.
function roomiest(outline) {
  const half = 0.5 * 15 * (U / 600) * 2.2;
  const aspect = logo ? logo.height / logo.width : 0.43;
  const b = bbox(outline);
  const y0 = Math.max(0, b.y), y1 = Math.min(ch, b.y + b.h);
  const n = 120, dy = (y1 - y0) / n;
  const rows = [];
  for (let k = 0; k <= n; k++) {
    const y = y0 + k * dy;
    const xs = [];
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i], c = outline[(i + 1) % outline.length];
      if ((a.y - y) * (c.y - y) > 0 || a.y === c.y) continue;
      xs.push(a.x + ((y - a.y) / (c.y - a.y)) * (c.x - a.x));
    }
    xs.sort((u, v) => u - v);
    let best = { l: 0, r: 0 };
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const l = Math.max(0, xs[i] + half), r = Math.min(cw, xs[i + 1] - half);
      if (r - l > best.r - best.l) best = { l, r };
    }
    rows.push({ y, ...best });
  }
  let pick = { x: b.cx, y: (y0 + y1) / 2, w: -1 };
  for (let k = 0; k <= n; k++) {
    // The widest logo whose band, centred on this row, fits every row in it.
    let lo = 0, hi = cw;
    for (let it = 0; it < 18; it++) {
      const w = (lo + hi) / 2, dh = Math.min(w, (w * 0.43) / aspect) * aspect;
      const k0 = Math.round((rows[k].y - dh / 2 - y0) / dy), k1 = Math.round((rows[k].y + dh / 2 - y0) / dy);
      let ok = k0 >= 0 && k1 <= n && rows[k].y + dh / 2 <= ch - 0.03 * ch;
      let L = -Infinity, R = Infinity;
      for (let j = Math.max(0, k0); ok && j <= Math.min(n, k1); j++) { L = Math.max(L, rows[j].l); R = Math.min(R, rows[j].r); }
      ok = ok && R - L >= w;
      if (ok) lo = w; else hi = w;
    }
    if (lo > pick.w) {
      let L = -Infinity, R = Infinity;
      const dh = Math.min(lo, (lo * 0.43) / aspect) * aspect;
      for (let j = 0; j <= n; j++) if (Math.abs(rows[j].y - rows[k].y) <= dh / 2) { L = Math.max(L, rows[j].l); R = Math.min(R, rows[j].r); }
      pick = { x: (L + R) / 2, y: rows[k].y, w: lo };
    }
  }
  return pick;
}

// Logo in the middle of the shape, as big as fits while keeping clear of
// the neon line all round. (hx, hy) is the centre of the shape's box and R
// its half-height.
const LOGO_MAX = 1.6; // largest logo width tried, in R
const LOGO_GAP = 0.0;  // clearance between the letters and the neon tube
const LOGO_SCALE = 0.9;  // final size relative to the biggest that fits
function centreLogo(outline, hx, hy, R, widths) {
  const mid = hy;
  let cy = mid;
  const margin = LOGO_GAP * R;
  // Half the solid tube's thickness at outline point i.
  const half = (i) => 0.5 * 15 * (U / 600) * 2.2 * (widths ? widths[i] : 1);
  // The lines either side of the logo are rarely symmetric about the shape's
  // centre. What the eye compares is the closest letter to each line (the
  // first letter on one side, the last on the other), so: row by row, measure
  // the gap from the letters to
  // the inner edge of the tube (its thickness varies) or the screen edge, and
  // place the logo so the closest gap is the same on both sides.
  const edges = (y) => {
    let left = 0, right = cw;
    for (let i = 0; i < outline.length; i++) {
      const j = (i + 1) % outline.length, a = outline[i], b = outline[j];
      if ((a.y - y) * (b.y - y) > 0 || a.y === b.y) continue;
      const f = (y - a.y) / (b.y - a.y);
      const x = a.x + f * (b.x - a.x), hw = half(i) + f * (half(j) - half(i));
      if (x < hx) left = Math.max(left, x + hw); else right = Math.min(right, x - hw);
    }
    return [left, right];
  };
  const balance = (w) => {
    const aspect = logo ? logo.height / logo.width : 0.43;
    const dw = Math.min(w, (w * 0.43) / aspect), dh = dw * aspect;
    const rows = logoInk || [{ y: 0, l: 0, r: 1 }, { y: 0.5, l: 0, r: 1 }, { y: 1, l: 0, r: 1 }];
    // gapL = cx + A, gapR = B - cx; equal when cx = (B - A) / 2.
    let A = Infinity, B = Infinity;
    for (const row of rows) {
      const [le, re] = edges(cy - dh / 2 + row.y * dh);
      A = Math.min(A, -dw / 2 + row.l * dw - le);
      B = Math.min(B, re + dw / 2 - row.r * dw);
    }
    return (B - A) / 2;
  };
  // As big as fits, judged by the letters themselves (not the logo's
  // rectangle, whose empty corners would hit the ear curves too early): every
  // row of letters must clear the tube on both sides, and stay on screen.
  const fit = (cx) => {
    const aspect = logo ? logo.height / logo.width : 0.43;
    const rows = logoInk || [{ y: 0, l: 0, r: 1 }, { y: 1, l: 0, r: 1 }];
    const clear = (w) => {
      const dw = Math.min(w, (w * 0.43) / aspect), dh = dw * aspect;
      if (cy + dh / 2 > ch - 0.06 * R) return false; // keep off the bottom edge
      return rows.every((row) => {
        const [le, re] = edges(cy - dh / 2 + row.y * dh);
        const x0 = cx - dw / 2 + row.l * dw, x1 = cx - dw / 2 + row.r * dw;
        return x0 >= le + margin && x1 <= re - margin;
      });
    };
    let w = LOGO_MAX * R;
    while (w > 0.3 * R && !clear(w)) w -= 0.02 * R;
    return w;
  };
  // Shapes are often wider above or below the middle, so the logo may move a
  // little up or down if that lets it be bigger (nearest the middle wins ties).
  let best = null;
  for (let k = 0; k <= 20; k++) {
    const dy = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.03 * R;
    cy = mid + dy;
    let cx = hx, w = fit(cx);
    for (let i = 0; i < 3; i++) { cx = balance(w); w = fit(cx); }
    if (!best || w > best.w + 0.01 * R) best = { cx, cy, w, h: w * 0.43 };
  }
  best.w *= LOGO_SCALE;
  best.h = best.w * 0.43;
  // Shrinking moves the letters away from slanted lines unevenly: balance again.
  cy = best.cy;
  best.cx = balance(best.w);
  return best;
}

// Where the logo's letters actually are, row by row (fractions of the image),
// so it can be balanced by what you see rather than by its bounding box.
let logoInk = null;
// Uploaded images often come on a plain background (a JPG can't be
// see-through). If the picture's border is one even colour, that colour is
// made transparent everywhere (so the insides of letters clear too), with a
// soft edge. Then empty margins are trimmed, so the size and centring follow
// what you actually see. Photos (an uneven border) are only trimmed.
async function cleanLogo(img) {
  if (!img) return img;
  try {
    const s = Math.min(1, 800 / Math.max(img.width, img.height));
    const W = Math.max(1, Math.round(img.width * s)), H = Math.max(1, Math.round(img.height * s));
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, W, H);
    const im = g.getImageData(0, 0, W, H), px = im.data;
    const border = [];
    for (let x = 0; x < W; x += 2) border.push((x) * 4, ((H - 1) * W + x) * 4);
    for (let y = 0; y < H; y += 2) border.push((y * W) * 4, (y * W + W - 1) * 4);
    const clear = border.filter((i) => px[i + 3] < 20).length / border.length;
    if (clear < 0.5) {
      const avg = [0, 1, 2].map((k) => border.reduce((t, i) => t + px[i + k], 0) / border.length);
      const dist = (i) => Math.hypot(px[i] - avg[0], px[i + 1] - avg[1], px[i + 2] - avg[2]);
      const even = border.filter((i) => dist(i) < 40).length / border.length;
      if (even > 0.85) {
        for (let i = 0; i < px.length; i += 4) {
          const a = Math.min(1, Math.max(0, (dist(i) - 25) / 50));
          px[i + 3] = Math.round(px[i + 3] * a);
        }
      }
    }
    // Trim to what is visible, with a little room.
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (px[(y * W + x) * 4 + 3] > 20) {
          if (x < x0) x0 = x; if (x > x1) x1 = x;
          if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < 0) return img; // nothing visible: leave it as it was
    g.putImageData(im, 0, 0);
    const pad = Math.round(0.02 * Math.max(x1 - x0, y1 - y0));
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad);
    x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
    const out = document.createElement('canvas');
    out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
    out.getContext('2d').drawImage(cv, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    return await loadLogo(out.toDataURL('image/png'));
  } catch {
    return img;
  }
}

function measureInk(img) {
  const W = 400, H = Math.max(2, Math.round((W * img.height) / img.width));
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c2 = cv.getContext('2d', { willReadFrequently: true });
  c2.drawImage(img, 0, 0, W, H);
  const px = c2.getImageData(0, 0, W, H).data;
  const rows = [];
  for (let y = 0; y < H; y += 2) {
    let l = -1, r = -1;
    for (let x = 0; x < W; x++) if (px[(y * W + x) * 4 + 3] > 128) { if (l < 0) l = x; r = x; }
    if (l >= 0) rows.push({ y: (y + 0.5) / H, l: l / W, r: (r + 1) / W });
  }
  return rows.length ? rows : null;
}

// The outline already leaning TILT degrees (and mirrored for the right
// side), in units of R around the centre of its box. The clean shape
// at the drawing spot and the final shape both use it, so moving from one to
// the other is only a slide and a grow, never a turn.
function posedOutline(side) {
  const cos = Math.cos((TILT * Math.PI) / 180), sin = Math.sin((TILT * Math.PI) / 180);
  const m = side === 'left' ? 1 : -1;
  return OUTLINE.map((p) => ({ x: m * (p.x * cos - p.y * sin), y: p.x * sin + p.y * cos }));
}

// Where the camera image sits on the canvas (cover fit, mirrored).
function videoRect() {
  const vw = video.videoWidth || 16, vh = video.videoHeight || 9;
  const s = Math.max(cw / vw, ch / vh);
  const dw = vw * s, dh = vh * s;
  return { ox: (cw - dw) / 2, oy: (ch - dh) / 2, dw, dh };
}

// ---------- wand ----------

// The point between the index and middle fingertips is the pen; it only
// draws while the pen pose is held (see watchPen). If the hand isn't seen
// there is no tip.
let lastRaw = null, skipped = 0;
let handPts = null; // the 21 hand landmarks on screen, or null
let handLm = null;  // the same, in the camera picture (0..1), for the OK sign

function readTip(ms, dt) {
  if (DEBUG) return pointer.seen ? { x: pointer.x, y: pointer.y } : null;
  if (video.readyState < 2 || !video.videoWidth) return null;
  const lm = tracker.detect(ms);
  handLm = lm;
  const r = videoRect();
  const toScreen = (p) => ({ x: cw - (r.ox + p.x * r.dw), y: r.oy + p.y * r.dh });
  handPts = lm ? lm.map(toScreen) : null;
  if (now - lastTipAt > 0.4) { filter.reset(); lastRaw = null; prevF = null; vel.x = vel.y = 0; }

  if (!lm) return null;
  const raw = toScreen({ x: (lm[8].x + lm[12].x) / 2, y: (lm[8].y + lm[12].y) / 2 });

  // A sudden leap across the screen is a tracking glitch, not a real move.
  if (lastRaw && Math.hypot(raw.x - lastRaw.x, raw.y - lastRaw.y) > 0.3 * U && skipped < 3) {
    skipped++;
    return tip;
  }
  skipped = 0;
  lastRaw = raw;

  const f = filter.filter(raw, dt);

  // Look slightly ahead: push the tip along its current velocity by LEAD
  // seconds, which cancels most of the camera + tracking delay. Capped so a
  // sudden stop can only overshoot a little.
  if (prevF) {
    const k = 1 - Math.exp(-dt / 0.06);
    vel.x += ((f.x - prevF.x) / dt - vel.x) * k;
    vel.y += ((f.y - prevF.y) / dt - vel.y) * k;
  }
  prevF = f;
  let lx = vel.x * LEAD, ly = vel.y * LEAD;
  const ll = Math.hypot(lx, ly), cap = 0.05 * U;
  if (ll > cap) { lx *= cap / ll; ly *= cap / ll; }
  return { x: f.x + lx, y: f.y + ly };
}

// ---------- state machine ----------

const HINTS = {
  idle: '👌 to start',
  countdown: 'Get ready…',
  drawing: 'Draw the shape',
  done: 'Magic! 👌 for another take',
};

function setState(next, hint) {
  state = next;
  stateAt = now;
  ui.nudge.hidden = true;
  idleWithHand = 0;
  ui.hint.textContent = hint ?? HINTS[next] ?? '';
  ui.count.hidden = next !== 'countdown';
  ui.start.textContent = next === 'done' ? 'Again' : 'Start';
  // The buttons are hidden for the whole take, until the clip is saved.
  document.body.dataset.busy = next === 'idle' || (next === 'done' && !recorder.active) ? '' : '1';
  okSince = null;
  // Keep the on-screen buttons off the logo (they are never in the recording).
  const showing = next === 'morph' || next === 'glide' || next === 'reveal' || next === 'done';
  document.body.dataset.side = showing && shape ? shape.side : '';
  if (next === 'countdown') lastCount = 0;
  if (next === 'drawing') { stroke = []; sound.startMusic(); }
  // Music belongs to the take only: never on the idle or countdown screens.
  if (next === 'idle' || next === 'countdown') sound.stopMusic();
  // A take that didn't finish is not kept.
  if (next === 'idle' && recorder.active) recorder.stop().then((clip) => URL.revokeObjectURL(clip.url));
}

// ---------- start: the OK sign or the Start button ----------

// Starts a take: recording begins now, then the 3-second countdown.
function startTake() {
  if (state !== 'idle' && state !== 'done') return;
  sound.init();
  if (Recorder.supported) recorder.start(sound.stream);
  setState('countdown');
}

// The clip ends once the music has rung out; then Again and Save come back.
async function finishTake() {
  const clip = await recorder.stop();
  if (ui.save.href) URL.revokeObjectURL(ui.save.href);
  ui.save.href = clip.url;
  ui.save.download = clip.filename;
  ui.save.hidden = false;
  if (state === 'done') document.body.dataset.busy = '';
}

// Thumb tip touching the index tip, the other three fingers straight.
function isOkSign(lm) {
  if (!lm) return false;
  const W = video.videoWidth || 1, H = video.videoHeight || 1;
  const d = (a, b) => Math.hypot((lm[a].x - lm[b].x) * W, (lm[a].y - lm[b].y) * H);
  const size = d(0, 9);
  if (d(4, 8) > 0.35 * size) return false;
  // Straight finger: its tip is well beyond its middle joint from the wrist.
  return [[12, 10], [16, 14], [20, 18]].every(([tipJ, pip]) => d(0, tipJ) > 1.15 * d(0, pip));
}

// "Need a hand?": offered when someone seems stuck, i.e. their hand has
// been in view for 10 s without starting a take (once per visit), or two
// drawings in a row couldn't be followed.
const STUCK_AFTER = 10;
let idleWithHand = 0, failedTakes = 0, nudgedIdle = false;
function showNudge() { if (!tutorial.open) ui.nudge.hidden = false; }
function watchStuck(dt) {
  if (DEBUG || nudgedIdle || state !== 'idle' || !ui.gate.hidden || tutorial.open) return;
  if (handLm) idleWithHand += dt;
  if (idleWithHand >= STUCK_AFTER) { nudgedIdle = true; showNudge(); }
}
ui.nudge.addEventListener('click', () => { ui.nudge.hidden = true; tutorial.show(); });

let okSince = null;
function watchOkSign() {
  if ((state !== 'idle' && state !== 'done') || document.body.dataset.busy || !ui.gate.hidden || tutorial.open) return;
  if (now - stateAt < 1 || !isOkSign(handLm)) { okSince = null; return; }
  if (okSince === null) okSince = now;
  if (now - okSince >= OK_HOLD) startTake();
}

// Index and middle fingers straight with their tips together, ring and pinky
// folded. The thumb doesn't matter.
function isPenPose(lm) {
  if (!lm) return false;
  const W = video.videoWidth || 1, H = video.videoHeight || 1;
  const d = (a, b) => Math.hypot((lm[a].x - lm[b].x) * W, (lm[a].y - lm[b].y) * H);
  const size = d(0, 9);
  if (d(8, 12) > 0.32 * size) return false;
  const straight = ([tipJ, pip]) => d(0, tipJ) > 1.15 * d(0, pip);
  return [[8, 6], [12, 10]].every(straight) && ![[16, 14], [20, 18]].some(straight);
}

// Pen down / up, with a little hold either way against flicker.
function watchPen() {
  const want = DEBUG ? pointer.down : !!tip && isPenPose(handLm);
  if (want === pen) { penSince = null; return; }
  if (penSince === null) penSince = now;
  // The mouse in ?debug switches at once.
  if (DEBUG || now - penSince >= (want ? PEN_ON : PEN_OFF)) { pen = want; penSince = null; }
}

function strokeIsBig() {
  if (stroke.length < 10) return false;
  const b = bbox(stroke);
  return Math.max(b.w, b.h) > 0.28 * U && pathLength(stroke) > 1.0 * U;
}


// Finds the direction and start offset that best line the outline up with
// the drawn stroke, so the morph doesn't twist.
function alignment(from, target) {
  let best = { dir: 1, shift: 0 }, bestCost = Infinity;
  for (const dir of [1, -1]) {
    for (let shift = 0; shift < POINTS; shift++) {
      let cost = 0;
      for (let i = 0; i < POINTS && cost < bestCost; i += 2) {
        const t = target[(((shift + dir * i) % POINTS) + POINTS) % POINTS];
        cost += (from[i].x - t.x) ** 2 + (from[i].y - t.y) ** 2;
      }
      if (cost < bestCost) { bestCost = cost; best = { dir, shift }; }
    }
  }
  return best;
}

function reorder(pts, { dir, shift }) {
  return pts.map((_, i) => pts[(((shift + dir * i) % POINTS) + POINTS) % POINTS]);
}

function complete() {
  failedTakes = 0;
  lastScore = recognize(stroke); // how close the drawing was to the shape, for debugging
  const from = resample(stroke, POINTS);
  const b = bbox(stroke);
  const side = b.cx < cw / 2 ? 'left' : 'right';
  // Clean outline at the drawing spot, already in its final lean.
  const posed = posedOutline(side);
  const pb = bbox(posed);
  const s = Math.max(0.3 * U, (b.h + (b.w * pb.h) / pb.w) / 2) / pb.h;
  const target = posed.map((u) => ({ x: b.cx + (u.x - pb.cx) * s, y: b.cy + (u.y - pb.cy) * s }));
  const align = alignment(from, target);
  shape = { align, from, target: reorder(target, align), side };
  layoutShape();
  // The loop plays to its end and runs into the ending; the morph
  // waits for the ending with the drawn stroke held on screen (negative t
  // draws the stroke as is).
  const delay = sound.finishMusic();
  setState('morph', '');
  stateAt = now + delay;
}

function update(dt) {
  // Sparkle trail follows the pen while it's down, in every state.
  if (tip) lastTipAt = now;
  if (tip && pen) {
    const speed = prevTip ? Math.hypot(tip.x - prevTip.x, tip.y - prevTip.y) / dt : 0;
    trail.push({ x: tip.x, y: tip.y, t: now });
    sparkles.spawn(tip.x, tip.y, Math.min(4, 1 + Math.floor(speed / (0.6 * U))), 0.18 * U, pxScale);
    if (state === 'drawing' && speed > 0.1 * U) sound.shimmer(clamp01(speed / (2 * U)));
  }
  trail = trail.filter((p) => now - p.t < 0.6);
  const t = now - stateAt;

  if (state === 'countdown') {
    const n = COUNTDOWN - Math.floor(t);
    if (n !== lastCount && n > 0) {
      lastCount = n;
      ui.count.textContent = n;
      sound.tick();
    }
    if (t >= COUNTDOWN) {
      sound.tick(true);
      setState('drawing');
    }
  } else if (state === 'drawing') {
    if (tip && pen) {
      const last = stroke[stroke.length - 1];
      if (!last || Math.hypot(tip.x - last.x, tip.y - last.y) > 2) stroke.push({ x: tip.x, y: tip.y });
      // No early finish: the drawing ends only when the pen is lifted, so
      // the last part of the outline is never cut off.
    } else if (!pen && stroke.length) {
      // Pen lifted: a full drawing is finished; a small slip is thrown away
      // so the next pen-down starts afresh.
      if (strokeIsBig()) return complete();
      stroke = [];
    }
    if (t > DRAW_TIMEOUT) {
      if (strokeIsBig()) return complete();
      setState('idle', DEBUG ? 'Too small. Tap Start and draw bigger' : "I couldn't follow your hand. Tap Start to retry");
      if (++failedTakes >= 2) showNudge();
    }
  } else if (state === 'morph') {
    edgeSparkles(lerpPts(shape.from, shape.target, easeInOut(clamp01(t / MORPH))), 2);
    if (t >= MORPH) setState('glide', '');
  } else if (state === 'glide') {
    edgeSparkles(lerpPts(shape.target, shape.final, easeInOut(clamp01(t / GLIDE))), 3);
    if (t >= GLIDE) {
      sound.chime();
      for (const p of shape.final) sparkles.spawn(p.x, p.y, 2, 0.7 * U, pxScale);
      setState('reveal', '');
    }
  } else if (state === 'reveal') {
    edgeSparkles(shape.final, 2, 0.1 * shape.R);
    if (t >= REVEAL) setState('done');
  } else if (state === 'done') {
    edgeSparkles(shape.final, 1, 0.12 * shape.R);
    if (recorder.active && t >= RING_OUT && !finishing) {
      finishing = true;
      finishTake().finally(() => { finishing = false; });
    }
  }
}

// Scatters sparkles around a line, spread up to `spread` pixels either side.
function edgeSparkles(pts, count, spread = 0) {
  for (let i = 0; i < count; i++) {
    const p = pts[Math.floor(Math.random() * pts.length)];
    const x = p.x + (Math.random() - 0.5) * 2 * spread;
    const y = p.y + (Math.random() - 0.5) * 2 * spread;
    if (x < 0 || y < 0 || x > cw || y > ch) continue;
    sparkles.spawn(x, y, 1, 0.1 * U, pxScale);
  }
}

// ---------- drawing ----------

// High-key "white wash" studio, like a real white set lit very brightly:
// the whole camera picture stays, graded for a bright saturated TV look, and
// a pale blurred copy of the room is laid over it, fading to pure white in
// the corners. The person (soft-edged) and the hand (always) are
// kept clear of the wash, so nothing ever disappears if the cut-out is off.
function drawBackground(ms) {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, cw, ch);
  if (DEBUG || video.readyState < 2 || cw < 2 || ch < 2) return;

  const r = videoRect();
  const cut = tracker.updateMask(ms);
  const mirrored = (c, image, s = 1) => {
    c.save();
    c.scale(s, s);
    c.translate(cw, 0);
    c.scale(-1, 1);
    c.drawImage(image, r.ox, r.oy, r.dw, r.dh);
    c.restore();
  };

  // 1. The graded camera picture, full frame.
  if (HAS_FILTER) ctx.filter = 'brightness(1.1) contrast(1.06) saturate(1.45)';
  mirrored(ctx, video);
  if (HAS_FILTER) ctx.filter = 'none';

  const mw = washMask.width, mh = washMask.height, s = MASK_SCALE;
  const blurPx = Math.max(1, FEATHER * U * s);

  // 2. The hand: soft blobs that are never washed.
  handKeepCtx.clearRect(0, 0, mw, mh);
  if (HAS_FILTER) handKeepCtx.filter = `blur(${blurPx}px)`;
  handKeepCtx.fillStyle = handKeepCtx.strokeStyle = '#fff';
  if (handPts) {
    const size = Math.hypot(handPts[0].x - handPts[9].x, handPts[0].y - handPts[9].y);
    const pad = HAND_PAD * size * s;
    handKeepCtx.beginPath();
    for (const p of handPts) { handKeepCtx.moveTo(p.x * s + pad, p.y * s); handKeepCtx.arc(p.x * s, p.y * s, pad, 0, Math.PI * 2); }
    handKeepCtx.fill();
  }
  handKeepCtx.filter = 'none';

  // 3. How much wash each spot gets: all of the room, none of the person
  //    (soft edge), full white towards the corners, never the hand.
  const m = washMaskCtx;
  m.globalCompositeOperation = 'source-over';
  m.clearRect(0, 0, mw, mh);
  if (cut) {
    m.fillStyle = '#fff';
    m.fillRect(0, 0, mw, mh);
    m.globalCompositeOperation = 'destination-out';
    if (HAS_FILTER) m.filter = `blur(${blurPx}px)`;
    mirrored(m, tracker.mask, s);
    m.filter = 'none';
    m.globalCompositeOperation = 'source-over';
  }
  const half = Math.hypot(mw, mh) / 2;
  const g = m.createRadialGradient(mw / 2, mh * 0.45, VIGNETTE * half, mw / 2, mh * 0.45, half);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(255,255,255,1)');
  m.fillStyle = g;
  m.fillRect(0, 0, mw, mh);
  m.globalCompositeOperation = 'destination-out';
  m.drawImage(handKeep, 0, 0);
  m.globalCompositeOperation = 'source-over';

  // 4. The wash itself: the room shrunk (= blurred), mostly white, cut by
  //    the mask above and laid over the picture.
  bloomCtx.clearRect(0, 0, bloom.width, bloom.height);
  mirrored(bloomCtx, video, bloom.width / cw);
  washCtx.globalCompositeOperation = 'source-over';
  washCtx.drawImage(bloom, 0, 0, mw, mh);
  washCtx.globalAlpha = WASH;
  washCtx.fillStyle = '#fff';
  washCtx.fillRect(0, 0, mw, mh);
  washCtx.globalAlpha = 1;
  washCtx.globalCompositeOperation = 'destination-in';
  washCtx.drawImage(washMask, 0, 0);
  washCtx.globalCompositeOperation = 'source-over';
  ctx.drawImage(wash, 0, 0, cw, ch);

  // 5. Bloom: a blurred copy of the result screened back on top.
  bloomCtx.clearRect(0, 0, bloom.width, bloom.height);
  bloomCtx.drawImage(canvas, 0, 0, bloom.width, bloom.height);
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.4;
  ctx.drawImage(bloom, 0, 0, cw, ch);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

// Thickness profile blended in from uniform (k = 0) to the final look (k = 1).
function widthsAt(k) {
  return shape.widths ? shape.widths.map((w) => 1 + (w - 1) * k) : null;
}

function render() {
  const t = now - stateAt;
  const line = U / 600;
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  drawBackground(prevMs);

  if (state === 'idle' || state === 'countdown') glowPath(ctx, trail, theme, 0.7, false, line);
  if (state === 'drawing') glowPath(ctx, stroke, theme, 1, false, line);
  if (state === 'morph') {
    const k = clamp01(t / MORPH);
    glowPath(ctx, lerpPts(shape.from, shape.target, easeInOut(k)), theme, 1, k > 0.6, line, widthsAt(0.5 * k));
  }
  if (state === 'glide') {
    const k = easeInOut(clamp01(t / GLIDE));
    glowPath(ctx, lerpPts(shape.target, shape.final, k), theme, 1, true, line * (1 + 1.2 * k), widthsAt(0.5 + 0.5 * k));
  }
  if (state === 'reveal' || state === 'done') glowPath(ctx, shape.final, theme, 1, true, line * 2.2, shape.widths);
  sparkles.draw(ctx, now, theme);
  if (tip && state !== 'reveal' && state !== 'done') {
    // Full glow while drawing; a small faint dot shows where the pen is while it's up.
    ctx.globalAlpha = pen ? 1 : 0.45;
    tipGlow(ctx, tip, theme, pen ? line : 0.5 * line);
    ctx.globalAlpha = 1;
  }

  if (state === 'reveal' || state === 'done') {
    const k = state === 'done' ? 1 : clamp01((t - LOGO_AT) / 0.6);
    const L = shape.logo;
    drawLogo(ctx, logo, L.cx, L.cy, L.w, L.h, easeOutBack(k), clamp01(k * 2));
    if (state === 'reveal' && t < 0.45) {
      ctx.fillStyle = `rgba(255,255,255,${0.7 * (1 - t / 0.45)})`;
      ctx.fillRect(0, 0, cw, ch);
    }
  }
}

let prevMs = 0;
function frame(ms) {
  const dt = Math.min(0.05, Math.max(0.001, (ms - prevMs) / 1000));
  prevMs = ms;
  now = ms / 1000;
  frameNo++;
  prevTip = tip;
  tip = readTip(ms, dt);
  watchPen();
  watchOkSign();
  watchStuck(dt);
  update(dt);
  sparkles.update(dt);
  render();
  requestAnimationFrame(frame);
}

const tutorial = initTutorial(() => OUTLINE);

// ---------- controls ----------

ui.start.addEventListener('click', startTake);
// Escape abandons a take (there are no buttons on screen during one).
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && state !== 'idle' && state !== 'done') setState('idle');
});

function setTheme(name, remember = true) {
  if (!THEMES[name]) name = 'pink';
  theme = THEMES[name];
  for (const b of ui.swatches.children) {
    b.classList.toggle('on', b.dataset.theme === name);
    if (b.dataset.theme === name) document.body.style.setProperty('--neon', b.style.getPropertyValue('--c'));
  }
  // Only a colour picked by hand is remembered, so config.js stays the default.
  if (remember) try { localStorage.setItem('wand-theme', name); } catch { /* private mode */ }
}
ui.shapes.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) pickShape(b.dataset.shape, true);
});
ui.swatches.addEventListener('click', (e) => {
  if (e.target.dataset.theme) setTheme(e.target.dataset.theme);
});

// Mouse / touch stands in for the finger in ?debug mode.
if (DEBUG) {
  const at = (e) => {
    const r = canvas.getBoundingClientRect();
    pointer.x = (e.clientX - r.left) * (cw / r.width);
    pointer.y = (e.clientY - r.top) * (ch / r.height);
  };
  canvas.addEventListener('pointerdown', (e) => { pointer.down = pointer.seen = true; at(e); });
  canvas.addEventListener('pointermove', (e) => { pointer.seen = true; at(e); });
  window.addEventListener('pointerup', () => { pointer.down = false; });
  window.addEventListener('pointercancel', () => { pointer.down = false; });
}

// Start downloading the hand tracker as soon as the page opens, so it is
// (nearly) ready by the time the camera is allowed. A failed load is tried
// again on the button press.
let modelLoad = null;
const modelReady = () => {
  if (!modelLoad) modelLoad = tracker.loadModel().catch((err) => { modelLoad = null; throw err; });
  return modelLoad;
};
if (!DEBUG) modelReady().catch(() => { /* reported when the button is pressed */ });

ui.enable.addEventListener('click', async () => {
  ui.enable.disabled = true;
  sound.init(); // starts decoding the music while the models load
  try {
    ui.gateMsg.textContent = 'Starting camera…';
    // The hand tracker has been loading since the page opened; the camera
    // starts alongside it.
    const ready = modelReady();
    await tracker.startCamera();
    ui.gateMsg.textContent = 'Loading hand tracking…';
    // Phones can take a while the first time (the model is a few MB).
    const slow = setTimeout(() => {
      ui.gateMsg.textContent = 'Still loading hand tracking… on a phone the first time can take up to a minute.';
    }, 8000);
    try { await ready; } finally { clearTimeout(slow); }
    ui.gate.hidden = true;
    tutorial.maybeShow();
    // The mic is asked for on its own, so the app still works without it.
    sound.enableMic();
  } catch (err) {
    ui.gateMsg.textContent =
      err && err.name === 'NotAllowedError'
        ? 'Camera permission was blocked. Allow it in the browser and retry.'
        : `Couldn't start: ${err && err.message ? err.message : err}`;
    ui.enable.disabled = false;
  }
});

// ---------- boot ----------

window.addEventListener('resize', resize);
resize();
let savedTheme = null;
try { savedTheme = localStorage.getItem('wand-theme'); } catch { /* private mode */ }
setTheme(savedTheme || CONFIG.defaultTheme || 'pink', false);
document.title = CONFIG.title || 'Wand ID';
for (const el of document.querySelectorAll('[data-title]')) el.textContent = document.title;
if (DEBUG) ui.gate.hidden = true;
setState('idle', DEBUG ? 'Debug: tap Start, then drag to draw the shape' : undefined);
applySettings();
initPanel(sound);

// Image or message, shape and music: the "Make it yours" choices if there
// are any, otherwise what config.js names.
async function applySettings() {
  const saved = await loadSettings();
  // "Inside the shape" is either the logo or the typed message, as chosen in
  // Make it yours (older saves without a choice: the logo if there is one).
  // With nothing of their own: config.js's logo, or else its message.
  const show = saved.show || (saved.logo ? 'logo' : saved.message ? 'message' : 'logo');
  let logoUrl = CONFIG.logo || textLogo(CONFIG.message || 'Hello!');
  if (show === 'message' && saved.message) logoUrl = textLogo(saved.message);
  else if (show === 'logo' && saved.logo) logoUrl = URL.createObjectURL(saved.logo);
  loadLogo(logoUrl).then(cleanLogo).then((img) => {
    logo = img;
    logoInk = null;
    if (img) { try { logoInk = measureInk(img); } catch { logoInk = null; } }
    if (shape) layoutShape();
  });
  try {
    await loadShapes(saved);
    pickShape(chosenShape());
  } catch (err) {
    console.warn(err);
  }
  const cuts = saved.music ? saved.cuts : CONFIG.music;
  if (cuts) sound.setCuts(cuts);
  setTimings(sound.reveal - sound.loopEnd);
  sound.loadMusic(saved.music ? await saved.music.arrayBuffer() : CONFIG.music && CONFIG.music.url);
}
window.addEventListener('wand-settings', applySettings);

// A typed message drawn as a logo image: bold rounded letters, on two
// balanced lines if it is long.
function textLogo(text) {
  const size = 160;
  const font = `800 ${size}px ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", system-ui, sans-serif`;
  const c = document.createElement('canvas').getContext('2d');
  c.font = font;
  let lines = [text];
  const words = text.split(' ');
  if (text.length > 12 && words.length > 1) {
    let best = null;
    for (let k = 1; k < words.length; k++) {
      const a = words.slice(0, k).join(' '), b = words.slice(k).join(' ');
      const w = Math.max(c.measureText(a).width, c.measureText(b).width);
      if (!best || w < best.w) best = { w, lines: [a, b] };
    }
    lines = best.lines;
  }
  const lh = size * 1.1, pad = size * 0.1;
  const W = Math.ceil(Math.max(...lines.map((l) => c.measureText(l).width)) + 2 * pad);
  const H = Math.ceil(lines.length * lh + 2 * pad);
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.font = font;
  g.fillStyle = '#111';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, W / 2, pad + lh * (i + 0.5)));
  return cv.toDataURL('image/png');
}

// ---------- shapes ----------

// The shapes from config.js, then the person's own shapes from "Make it
// yours" (each keyed "mine:<id>"). The choice is remembered in this browser.
const SHAPES = CONFIG.shapes || (CONFIG.shape ? [{ name: 'Shape', file: CONFIG.shape }] : []);
let shapeOptions = []; // { key, name, outline }
const builtIn = {};    // name -> outline, loaded once
async function loadShapes(saved) {
  await Promise.all(SHAPES.filter((s) => !builtIn[s.name]).map(async (s) => {
    try { builtIn[s.name] = await loadShapeUrl(s.file, POINTS); } catch (err) { console.warn(err); }
  }));
  shapeOptions = SHAPES.filter((s) => builtIn[s.name])
    .map((s) => ({ key: s.name, name: s.name, outline: builtIn[s.name] }));
  myShapes(saved).forEach((m, i) => {
    try {
      shapeOptions.push({ key: `mine:${m.id}`, name: `Your shape ${i + 1}`, outline: shapeFromSvg(m.svg, POINTS) });
    } catch (err) { console.warn(err); }
  });
  drawShapePicker();
}
function chosenShape() {
  try { return localStorage.getItem('wand-shape'); } catch { return null; }
}
function pickShape(key, remember = false) {
  const opt = shapeOptions.find((o) => o.key === key) || shapeOptions[0];
  if (!opt) return;
  useOutline(opt.outline);
  for (const b of ui.shapes.children) b.classList.toggle('on', b.dataset.shape === opt.key);
  if (remember) try { localStorage.setItem('wand-shape', opt.key); } catch { /* private mode */ }
}
// Each button shows the shape's own outline.
function drawShapePicker() {
  ui.shapes.textContent = '';
  if (shapeOptions.length < 2) return;
  for (const o of shapeOptions) {
    const b = document.createElement('button');
    b.dataset.shape = o.key;
    b.setAttribute('aria-label', o.name);
    b.title = o.name;
    const bb = bbox(o.outline), side = Math.max(bb.w, bb.h);
    const d = o.outline.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(3)} ${p.y.toFixed(3)}`).join(' ') + 'Z';
    b.appendChild(outlineIcon(`${bb.cx - side / 2} ${bb.cy - side / 2} ${side} ${side}`, d, side * 0.09));
    ui.shapes.appendChild(b);
  }
}
requestAnimationFrame(frame);

// Small hook for testing from the console.
window.__wand = {
  get state() { return state; },
  get score() { return lastScore; },
  get points() { return stroke.length; },
  get layout() { return shape && { side: shape.side, logo: shape.logo, cw, ch }; },
  get shape() { return shape; },
  step: (ms) => frame(ms),
  recognize,
  get outline() { return OUTLINE; },
  get logo() { return logo; },
  isOkSign,
  isPenPose,
  get pen() { return pen; },
  get busy() { return document.body.dataset.busy; },
  sound,
};
