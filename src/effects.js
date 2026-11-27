// Neon lines, sparkle particles and the logo, all painted with normal
// blending so they read on a white studio background.

export const THEMES = {
  pink: { outer: '#a012ff', mid: '#e14dff', inner: '#ffb8ff', spark: '#ffd6ff', midRgb: '225,77,255', outerRgb: '160,18,255' },
  blue: { outer: '#2a7bff', mid: '#58b8ff', inner: '#a8e4ff', spark: '#d6f1ff', midRgb: '88,184,255', outerRgb: '42,123,255' },
  green: { outer: '#00b84a', mid: '#3dff8a', inner: '#b5ffcf', spark: '#dcffe8', midRgb: '61,255,138', outerRgb: '0,184,74' },
  gold: { outer: '#d08a00', mid: '#ffc42e', inner: '#fff0b3', spark: '#fff7dc', midRgb: '255,196,46', outerRgb: '208,138,0' },
};

// A neon tube: a solid coloured body (so it keeps its colour over a bright
// room), a soft halo, and a white-hot core.
export const quality = { softBloom: true };

// A glossy neon tube. From the outside in: a soft diffused aura, a deep
// coloured edge, a brighter body, a pale band and a white-hot highlight. The
// inner layers are nudged up and to the left of the edge, which is what makes
// it read as a lit, rounded tube rather than a flat stripe.
// `widths` (optional, one multiplier per point) makes the tube thicker or
// thinner along its length; each segment is then drawn on its own.
export function glowPath(ctx, pts, theme, alpha = 1, closed = false, scale = 1, widths = null) {
  if (pts.length < 2 || alpha <= 0) return;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const n = pts.length, segs = closed ? n : n - 1;
  const stroke = (width, color, a, shift = 0) => {
    const o = -shift * scale;
    // Only the solid layers go segment by segment: overlapping round caps
    // would show as beads in the see-through aura layers, which stay uniform.
    if (widths && a >= 0.9) {
      ctx.strokeStyle = color;
      ctx.globalAlpha = a * alpha;
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % n, p = pts[i], q = pts[j];
        // The highlight shift follows the local thickness too.
        const k = (widths[i] + widths[j]) / 2, oo = o * k;
        ctx.beginPath();
        ctx.moveTo(p.x + oo, p.y + oo);
        ctx.lineTo(q.x + oo, q.y + oo);
        ctx.lineWidth = width * scale * k;
        ctx.stroke();
      }
      return;
    }
    ctx.beginPath();
    ctx.moveTo(pts[0].x + o, pts[0].y + o);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x + o, pts[i].y + o);
    if (closed) ctx.closePath();
    ctx.lineWidth = width * scale;
    ctx.strokeStyle = color;
    ctx.globalAlpha = a * alpha;
    ctx.stroke();
  };

  if (quality.softBloom) {
    ctx.save();
    ctx.shadowColor = theme.mid;
    ctx.shadowBlur = 34 * scale;
    stroke(14, theme.mid, 0.6);
    ctx.restore();
  }
  stroke(52, theme.mid, 0.05);
  stroke(34, theme.mid, 0.09);
  stroke(22, theme.mid, 0.14);
  stroke(15, theme.outer, 1);
  stroke(11.5, theme.mid, 1, 0.7);
  stroke(6.5, theme.inner, 0.95, 1.5);
  stroke(2.8, '#ffffff', 1, 2.3);
  ctx.globalAlpha = 1;
}

export function tipGlow(ctx, p, theme, scale = 1) {
  const r = 34 * scale;
  const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.2, `rgba(${theme.midRgb},0.9)`);
  g.addColorStop(1, `rgba(${theme.midRgb},0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
}

export class Sparkles {
  constructor(max) {
    this.max = max;
    this.items = [];
  }

  spawn(x, y, count, speed, scale = 1) {
    for (let i = 0; i < count; i++) {
      if (this.items.length >= this.max) this.items.shift();
      const a = Math.random() * Math.PI * 2;
      const pick = Math.random();
      // Three kinds: twinkling starbursts, soft floating bokeh dots, and
      // fine pixie dust that drifts down.
      const kind = pick < 0.4 ? 'star' : pick < 0.6 ? 'bokeh' : 'dust';
      const v = speed * (0.2 + Math.random() * 0.8) * (kind === 'bokeh' ? 0.35 : 1);
      const life = (kind === 'bokeh' ? 1.2 : 0.5) + Math.random() * 0.9;
      const size =
        kind === 'star' ? 5 + Math.random() * 11 : kind === 'bokeh' ? 5 + Math.random() * 12 : 0.8 + Math.random() * 1.8;
      this.items.push({
        kind, x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life, max: life,
        size: size * scale,
        white: Math.random() < 0.4,
        phase: Math.random() * 6.28,
      });
    }
  }

  update(dt) {
    const drag = Math.pow(0.12, dt);
    for (const p of this.items) {
      p.life -= dt;
      p.vx *= drag;
      p.vy = p.vy * drag + (p.kind === 'bokeh' ? -12 : p.kind === 'dust' ? 70 : 30) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.items = this.items.filter((p) => p.life > 0);
  }

  draw(ctx, now, theme) {
    const art = spritesFor(theme);
    for (const p of this.items) {
      const fade = Math.min(1, (p.life / p.max) * 1.6);
      if (p.kind === 'star') {
        const twinkle = 0.45 + 0.55 * Math.abs(Math.sin(now * 7 + p.phase));
        const s = p.size * (0.5 + 0.7 * twinkle);
        ctx.globalAlpha = fade * (0.5 + 0.5 * twinkle);
        ctx.drawImage(art.star, p.x - s, p.y - s, s * 2, s * 2);
      } else if (p.kind === 'bokeh') {
        ctx.globalAlpha = fade * 0.75;
        ctx.drawImage(art.bokeh, p.x - p.size, p.y - p.size, p.size * 2, p.size * 2);
      } else {
        ctx.globalAlpha = fade;
        ctx.fillStyle = p.white ? theme.inner : theme.mid;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
}

// Sparkle artwork is painted once per colour theme and then stamped, which
// is far cheaper than drawing gradients for every particle every frame.
const spriteCache = new Map();

function spritesFor(theme) {
  let art = spriteCache.get(theme);
  if (!art) {
    art = { star: starSprite(theme), bokeh: bokehSprite(theme) };
    spriteCache.set(theme, art);
  }
  return art;
}

function sprite(size, paint) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.translate(size / 2, size / 2);
  paint(g, size / 2);
  return c;
}

// A white four-point starburst with a smaller diagonal cross, sitting in a
// coloured halo so it still reads against a white background.
function starSprite(theme) {
  return sprite(128, (g, r) => {
    const halo = g.createRadialGradient(0, 0, 0, 0, 0, r);
    halo.addColorStop(0, `rgba(${theme.midRgb},0.75)`);
    halo.addColorStop(0.35, `rgba(${theme.midRgb},0.3)`);
    halo.addColorStop(1, `rgba(${theme.midRgb},0)`);
    g.fillStyle = halo;
    g.fillRect(-r, -r, r * 2, r * 2);
    const burst = (long, waist) => {
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const d = i % 2 ? waist : long;
        g.lineTo(Math.cos(a) * d, Math.sin(a) * d);
      }
      g.closePath();
    };
    g.fillStyle = '#ffffff';
    g.strokeStyle = theme.mid;
    g.lineWidth = 1.5;
    burst(r * 0.95, r * 0.07);
    g.stroke();
    g.fill();
    g.rotate(Math.PI / 4);
    burst(r * 0.4, r * 0.06);
    g.fill();
    g.beginPath();
    g.arc(0, 0, r * 0.12, 0, Math.PI * 2);
    g.fill();
  });
}

// A soft translucent disc with a slightly brighter rim, like an out-of-focus light.
function bokehSprite(theme) {
  return sprite(64, (g, r) => {
    const disc = g.createRadialGradient(0, 0, 0, 0, 0, r);
    disc.addColorStop(0, `rgba(${theme.midRgb},0.22)`);
    disc.addColorStop(0.7, `rgba(${theme.midRgb},0.28)`);
    disc.addColorStop(0.86, `rgba(${theme.midRgb},0.5)`);
    disc.addColorStop(1, `rgba(${theme.midRgb},0)`);
    g.fillStyle = disc;
    g.fillRect(-r, -r, r * 2, r * 2);
  });
}

export const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const easeOutBack = (t) => {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
export const clamp01 = (t) => Math.max(0, Math.min(1, t));
export const lerpPts = (a, b, t) =>
  a.map((p, i) => ({ x: p.x + (b[i].x - p.x) * t, y: p.y + (b[i].y - p.y) * t }));

// Loads the logo image (any URL, including an uploaded file's object URL).
// Resolves null if it can't be loaded, and a text placeholder is drawn.
export function loadLogo(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// Draws the logo centred at (cx, cy), fitted into maxW x maxH, at `scale`.
export function drawLogo(ctx, img, cx, cy, maxW, maxH, scale, alpha) {
  if (scale <= 0 || alpha <= 0) return;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  if (img) {
    const s = Math.min(maxW / img.width, maxH / img.height);
    const w = img.width * s, h = img.height * s;
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
  } else {
    ctx.fillStyle = '#000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(maxH * 0.3)}px -apple-system, "Segoe UI", sans-serif`;
    ctx.fillText('YOUR LOGO HERE', 0, 0);
  }
  ctx.restore();
}
