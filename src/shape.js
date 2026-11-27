// Turns an SVG file into the outline the app works with: n evenly spaced
// points, centred on its bounding box, scaled so the half-height is 1
// (y points down, as on screen).

import { resample, bbox } from './recognizer.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const KINDS = 'path, polygon, polyline, circle, ellipse, rect';

export async function loadShapeUrl(url, n) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Couldn't load the shape (${url})`);
  return shapeFromSvg(await res.text(), n);
}

export function shapeFromSvg(text, n = 128) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const src = doc.querySelector(KINDS);
  if (!src) throw new Error('The SVG has no shape in it (path, polygon, circle, ellipse or rect).');

  // Geometry methods only work on elements that are in the page.
  const host = document.createElementNS(SVG_NS, 'svg');
  host.setAttribute('width', '0');
  host.setAttribute('height', '0');
  host.style.position = 'absolute';
  const el = document.importNode(src, true);
  el.removeAttribute('transform');
  host.appendChild(el);
  document.body.appendChild(host);
  try {
    const len = el.getTotalLength();
    if (!(len > 0)) throw new Error('The shape in the SVG has no length.');
    const dense = [];
    for (let i = 0; i <= 600; i++) {
      const p = el.getPointAtLength((len * i) / 600);
      dense.push({ x: p.x, y: p.y });
    }
    // Close it: the outline always ends where it starts.
    dense.push({ ...dense[0] });
    const pts = resample(dense, n + 1).slice(0, n);
    const b = bbox(pts);
    const s = 2 / (b.h || 1);
    return pts.map((p) => ({ x: (p.x - b.cx) * s, y: (p.y - b.cy) * s }));
  } finally {
    host.remove();
  }
}
