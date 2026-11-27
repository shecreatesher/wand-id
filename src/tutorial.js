// The walkthrough, in two parts. 1, How to draw: the two moves (OK sign to
// start, two fingers up to draw). 2, Make it yours: pick a shape and colour
// right there, then open Make it yours or just start. It plays once when the
// camera first turns on and again from the info button (i) in the corner.
// The first part plays on by itself; the arrows, the dots, swiping or the
// arrow keys step through it by hand. Skip or Esc closes it at any time, and
// once closed it doesn't play on its own again.

const SEEN = 'wand-tutorial-seen';
const STEP_MS = 3600;
const PARTS = { 1: 'Step 1 of 2 · How to draw', 2: 'Step 2 of 2 · Make it yours' };

const $ = (id) => document.getElementById(id);

export function initTutorial(getOutline) {
  const box = $('tut');
  const steps = [...box.querySelectorAll('.tut-step')];
  const dots = [...box.querySelectorAll('.tut-dots button')];
  const back = $('tutBack'), next = $('tutNext');
  let i = 0, timer = null, auto = true;

  function go(n) {
    i = Math.max(0, Math.min(steps.length - 1, n));
    steps.forEach((s, k) => {
      s.classList.remove('on');
      void s.offsetWidth; // restarts the drawing animation
      s.classList.toggle('on', k === i);
    });
    dots.forEach((d, k) => {
      d.classList.toggle('on', k === i);
      d.setAttribute('aria-selected', String(k === i));
    });
    $('tutTitle').textContent = PARTS[steps[i].dataset.part || 1];
    back.hidden = i === 0;
    // The last step has its own buttons (Make it yours / Let's go).
    next.hidden = i === steps.length - 1;
    if (steps[i].querySelector('#tutStyle')) drawStyle();
    clearTimeout(timer);
    // The first part plays on by itself until the person steps through it;
    // it stops at the style picker, where they choose.
    const pickerAt = steps.findIndex((s) => s.querySelector('#tutStyle'));
    if (auto && i < pickerAt) timer = setTimeout(() => go(i + 1), STEP_MS);
  }
  // Stepping by hand stops the automatic advance.
  const step = (n) => { auto = false; go(n); };

  function open() {
    drawShape();
    box.hidden = false;
    auto = true;
    go(0);
    next.focus({ preventScroll: true });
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
  $('tutMine').addEventListener('click', () => { close(); $('openMine').click(); });

  // The style step: copies of the shape and colour buttons from the bottom
  // bar; picking one presses the real button, so the choice sticks.
  function drawStyle() {
    const box2 = $('tutStyle');
    box2.textContent = '';
    for (const id of ['shapes', 'swatches']) {
      const copy = $(id).cloneNode(true);
      copy.removeAttribute('id');
      copy.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        const sel = b.dataset.shape ? `#shapes [data-shape="${CSS.escape(b.dataset.shape)}"]` : `#swatches [data-theme="${CSS.escape(b.dataset.theme)}"]`;
        const real = document.querySelector(sel);
        if (real) real.click();
        drawStyle();
        drawShape();
      });
      box2.appendChild(copy);
    }
  }
  next.addEventListener('click', () => step(i + 1));
  back.addEventListener('click', () => step(i - 1));
  dots.forEach((d, k) => d.addEventListener('click', () => step(k)));

  // Swipe left for the next step, right for the previous one.
  let sx = null, sy = 0;
  const stage = box.querySelector('.tut-stage');
  stage.addEventListener('pointerdown', (e) => { sx = e.clientX; sy = e.clientY; });
  stage.addEventListener('pointerup', (e) => {
    if (sx === null) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    sx = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) step(i + (dx < 0 ? 1 : -1));
  });
  stage.addEventListener('pointercancel', () => { sx = null; });
  $('help').addEventListener('click', open);
  window.addEventListener('keydown', (e) => {
    if (box.hidden) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowRight') step(i + 1);
    else if (e.key === 'ArrowLeft') step(i - 1);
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
