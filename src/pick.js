// Finds a shape in a picture from one tap: grows the region of similar
// colour around the tapped pixel (small steps, so shading and gradients
// stay in), fills its holes, and traces the outer edge. Returns an SVG
// string the rest of the app already understands, or throws a message for
// the person.

const STEP = 30;   // how different two neighbouring pixels may be
const RANGE = 150; // how far from the tapped colour the region may drift

export function pickShape(img, tx, ty) {
  const { width: w, height: h, data } = img;
  const at = (x, y) => (y * w + x) * 4;
  const dist = (i, j) => {
    // Transparent pixels count as white.
    const a = data[i + 3] / 255, b = data[j + 3] / 255;
    let s = 0;
    for (let k = 0; k < 3; k++) {
      const u = data[i + k] * a + 255 * (1 - a), v = data[j + k] * b + 255 * (1 - b);
      s += (u - v) ** 2;
    }
    return Math.sqrt(s);
  };

  tx = Math.round(tx); ty = Math.round(ty);
  const seed = at(tx, ty);
  const region = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0, tail = 0;
  region[ty * w + tx] = 1; queue[tail++] = ty * w + tx;
  while (head < tail) {
    const p = queue[head++], x = p % w, y = (p / w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const q = ny * w + nx;
      if (region[q]) continue;
      if (dist(q * 4, p * 4) < STEP && dist(q * 4, seed) < RANGE) { region[q] = 1; queue[tail++] = q; }
    }
  }
  if (tail < 50) throw new Error('That spot is too small. Tap right on the line or the shape.');
  const frac = tail / (w * h);
  if (frac > 0.6) throw new Error('That looks like the background. Tap right on the shape.');

  // Everything the outside can reach without crossing the region.
  const outside = new Uint8Array(w * h);
  head = tail = 0;
  for (let x = 0; x < w; x++) for (const y of [0, h - 1]) seedOut(y * w + x);
  for (let y = 0; y < h; y++) for (const x of [0, w - 1]) seedOut(y * w + x);
  function seedOut(p) { if (!region[p] && !outside[p]) { outside[p] = 1; queue[tail++] = p; } }
  while (head < tail) {
    const p = queue[head++], x = p % w, y = (p / w) | 0;
    if (x > 0) seedOut(p - 1);
    if (x < w - 1) seedOut(p + 1);
    if (y > 0) seedOut(p - w);
    if (y < h - 1) seedOut(p + w);
  }

  // A shape that runs off the picture can't be closed: we don't know the
  // missing part.
  let touches = 0;
  for (let x = 0; x < w; x++) touches += region[x] + region[(h - 1) * w + x];
  for (let y = 0; y < h; y++) touches += region[y * w] + region[y * w + w - 1];
  if (touches > 3) throw new Error("That part reaches the edge of the picture. Tap on the shape itself. If you did, the shape is cut off: use a picture where all of it is visible, with a little space around it.");

  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h && !outside[y * w + x];
  const pts = trace(inside, w, h);
  if (pts.length < 20) throw new Error("Couldn't find an outline there. Tap right on the shape.");

  // Smooth the pixel steps a little, then write it as a polygon.
  const n = pts.length, k = 3, out = [];
  for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 600))) {
    let sx = 0, sy = 0;
    for (let j = -k; j <= k; j++) { const p = pts[(i + j + n) % n]; sx += p.x; sy += p.y; }
    out.push(`${(sx / (2 * k + 1)).toFixed(1)},${(sy / (2 * k + 1)).toFixed(1)}`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><polygon points="${out.join(' ')}"/></svg>`;
}

// Moore-neighbour tracing of the outer edge, clockwise on screen.
function trace(inside, w, h) {
  let sx = -1, sy = -1;
  find: for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inside(x, y)) { sx = x; sy = y; break find; }
  if (sx < 0) return [];
  // E, SE, S, SW, W, NW, N, NE
  const D = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const pts = [{ x: sx, y: sy }];
  let x = sx, y = sy, dir = 6; // came from above: nothing is inside there
  for (let guard = 0; guard < 4 * w * h; guard++) {
    let moved = false;
    for (let k = 0; k < 8; k++) {
      const d = (dir + 6 + k) % 8; // start just left of where we came from
      const nx = x + D[d][0], ny = y + D[d][1];
      if (inside(nx, ny)) { x = nx; y = ny; dir = d; moved = true; break; }
    }
    if (!moved || (x === sx && y === sy)) break;
    pts.push({ x, y });
  }
  return pts;
}
