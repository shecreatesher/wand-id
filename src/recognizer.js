// $1 Unistroke Recognizer (Wobbrock, Wilson, Li 2007), trimmed to one shape:
// the outline you configured, stored from several start points and in both
// drawing directions. Plus the small geometry helpers the app shares.

const N = 64;
const SIZE = 250;
const HALF_DIAG = 0.5 * Math.hypot(SIZE, SIZE);
const PHI = 0.5 * (-1 + Math.sqrt(5));
const RANGE = Math.PI / 4;
const PRECISION = Math.PI / 90;

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function pathLength(pts) {
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += dist(pts[i - 1], pts[i]);
  return d;
}

export function bbox(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) {
    if (p.x < x0) x0 = p.x;
    if (p.x > x1) x1 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.y > y1) y1 = p.y;
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

// n points evenly spaced along the path.
export function resample(points, n) {
  const pts = points.map((p) => ({ x: p.x, y: p.y }));
  const step = pathLength(pts) / (n - 1);
  if (!(step > 0)) return Array.from({ length: n }, () => ({ ...pts[0] }));
  const out = [{ ...pts[0] }];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = dist(pts[i - 1], pts[i]);
    if (d > 0 && acc + d >= step) {
      const t = (step - acc) / d;
      const q = {
        x: pts[i - 1].x + t * (pts[i].x - pts[i - 1].x),
        y: pts[i - 1].y + t * (pts[i].y - pts[i - 1].y),
      };
      out.push(q);
      pts.splice(i, 0, q);
      acc = 0;
    } else {
      acc += d;
    }
  }
  while (out.length < n) out.push({ ...pts[pts.length - 1] });
  out.length = n;
  return out;
}

function centroid(pts) {
  let x = 0, y = 0;
  for (const p of pts) { x += p.x; y += p.y; }
  return { x: x / pts.length, y: y / pts.length };
}

function rotateBy(pts, angle) {
  const c = centroid(pts);
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return pts.map((p) => ({
    x: (p.x - c.x) * cos - (p.y - c.y) * sin + c.x,
    y: (p.x - c.x) * sin + (p.y - c.y) * cos + c.y,
  }));
}

function normalize(points) {
  let pts = resample(points, N);
  const c = centroid(pts);
  pts = rotateBy(pts, -Math.atan2(c.y - pts[0].y, c.x - pts[0].x));
  const b = bbox(pts);
  pts = pts.map((p) => ({ x: (p.x * SIZE) / (b.w || 1), y: (p.y * SIZE) / (b.h || 1) }));
  const c2 = centroid(pts);
  return pts.map((p) => ({ x: p.x - c2.x, y: p.y - c2.y }));
}

function pathDistance(a, b) {
  let d = 0;
  for (let i = 0; i < a.length; i++) d += dist(a[i], b[i]);
  return d / a.length;
}

function distanceAtBestAngle(pts, tpl) {
  const at = (angle) => pathDistance(rotateBy(pts, angle), tpl);
  let a = -RANGE, b = RANGE;
  let x1 = PHI * a + (1 - PHI) * b, f1 = at(x1);
  let x2 = (1 - PHI) * a + PHI * b, f2 = at(x2);
  while (Math.abs(b - a) > PRECISION) {
    if (f1 < f2) {
      b = x2; x2 = x1; f2 = f1;
      x1 = PHI * a + (1 - PHI) * b; f1 = at(x1);
    } else {
      a = x1; x1 = x2; f1 = f2;
      x2 = (1 - PHI) * a + PHI * b; f2 = at(x2);
    }
  }
  return Math.min(f1, f2);
}

// Templates come from the configured shape (setShape), stored from several
// start points and in both drawing directions.
let templates = [];
export function setShape(outline) {
  const out = [];
  // Mirrored too: a lopsided shape (like a speech bubble) is drawn facing the
  // other way on the other side of the screen.
  const mirrored = outline.map((p) => ({ x: -p.x, y: p.y }));
  for (const [dir, src] of [[1, outline], [-1, outline], [1, mirrored], [-1, mirrored]]) {
    const n = src.length;
    for (let k = 0; k < 8; k++) {
      const start = Math.floor((k * n) / 8);
      const pts = [];
      for (let i = 0; i <= n; i++) pts.push(src[(((start + dir * i) % n) + n) % n]);
      out.push(normalize(pts));
    }
  }
  templates = out;
}

// 0..1, how closely the stroke resembles the shape.
export function recognize(stroke) {
  if (stroke.length < 8 || !templates.length) return 0;
  const pts = normalize(stroke);
  let best = Infinity;
  for (const t of templates) best = Math.min(best, distanceAtBestAngle(pts, t));
  return Math.max(0, 1 - best / HALF_DIAG);
}
