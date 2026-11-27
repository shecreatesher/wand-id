// Turns an SVG file into the outline the app works with: n evenly spaced
// points, centred on its bounding box, scaled so the half-height is 1
// (y points down, as on screen).

import { resample, bbox } from './recognizer.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const KINDS = 'path, polygon, polyline, circle, ellipse, rect';
const GEOMETRY = {
  path: ['d'],
  polygon: ['points'],
  polyline: ['points'],
  circle: ['cx', 'cy', 'r'],
  ellipse: ['cx', 'cy', 'rx', 'ry'],
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
};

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
  // A fresh element with only the geometry copied over: nothing else from
  // the file (event handlers, links, styles, children) reaches the page.
  const el = document.createElementNS(SVG_NS, src.localName);
  for (const name of GEOMETRY[src.localName] || []) {
    const v = src.getAttribute(name);
    if (v !== null) el.setAttribute(name, v);
  }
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

// A small SVG showing an outline (built with DOM calls, not HTML text).
export function outlineIcon(viewBox, d, strokeWidth) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', d);
  path.setAttribute('stroke-width', strokeWidth.toFixed(3));
  svg.appendChild(path);
  return svg;
}
