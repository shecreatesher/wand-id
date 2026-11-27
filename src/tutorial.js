// "How to draw": a short demo of the two moves (OK sign to start, two
// fingers up to draw), played once before the first take and again from
// the "How to draw" button. Skip or Esc closes it at any time, and once it
// has been closed it doesn't play on its own again.

const SEEN = 'wand-tutorial-seen';
const STEP_MS = 3600;

const $ = (id) => document.getElementById(id);

export function initTutorial(getOutline) {
  const box = $('tut');
  const steps = [...box.querySelectorAll('.tut-step')];
  const dots = [...box.querySelectorAll('.tut-dots b')];
  let i = 0, timer = null;

  function go(n) {
    i = n;
    steps.forEach((s, k) => {
      s.classList.remove('on');
      void s.offsetWidth; // restarts the drawing animation
      s.classList.toggle('on', k === i);
    });
    dots.forEach((d, k) => d.classList.toggle('on', k === i));
    clearTimeout(timer);
    // Stays on the last step until they choose.
    if (i < steps.length - 1) timer = setTimeout(() => go(i + 1), STEP_MS);
  }

  function open() {
    drawShape();
    box.hidden = false;
    go(0);
    $('tutGo').focus({ preventScroll: true });
  }

  function close() {
    clearTimeout(timer);
    box.hidden = true;
    try { localStorage.setItem(SEEN, '1'); } catch { /* private mode */ }
  }

  // The demo draws the shape this page is set up with.
  function drawShape() {
    const o = getOutline();
    if (!o || !o.length) return;
    const d = o.map((p, k) => `${k ? 'L' : 'M'}${p.x.toFixed(3)} ${p.y.toFixed(3)}`).join(' ') + ' Z';
    const path = $('tutShape');
    path.setAttribute('d', d);
    path.setAttribute('pathLength', '1');
    // Fit any shape, wide or tall, in the same box.
    const xs = o.map((p) => p.x), ys = o.map((p) => p.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const side = Math.max(x1 - x0, y1 - y0) * 1.2;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    path.ownerSVGElement.setAttribute('viewBox', `${cx - side / 2} ${cy - side / 2} ${side} ${side}`);
    path.style.strokeWidth = (side * 0.04).toFixed(3);
  }

  $('tutSkip').addEventListener('click', close);
  $('tutGo').addEventListener('click', close);
  $('tutAgain').addEventListener('click', () => go(0));
  $('howTo').addEventListener('click', open);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !box.hidden) close();
  });

  let seen = false;
  try { seen = localStorage.getItem(SEEN) === '1'; } catch { /* private mode */ }

  return {
    get open() { return !box.hidden; },
    // Called once the camera is on: shows it the first time only.
    maybeShow() { if (!seen) { seen = true; open(); } },
    show: open,
  };
}
