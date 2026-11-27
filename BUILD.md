# How Wand ID works (and how to build it yourself)

This guide explains every part of the app, the numbers that matter, and why they are what they are. It's written so that you, or an AI coding assistant, could rebuild the app from scratch with no other files. Each section ends with what "working" looks like, and the acceptance checklist at the end sums it up.

The whole app is a static web page made of plain JavaScript modules. There is no build step and no server code. Any static file server works.

```
index.html     the page: camera gate, hint, countdown, buttons, "Make it yours" dialog
style.css
config.js      title, logo, shape, music + cut points, tilt, size, default colour
               (a colour picked on the page is remembered and wins over the default)
src/main.js    state machine, finger tracking, layout, drawing
src/tracker.js camera, MediaPipe hand landmarks + person segmentation, One Euro filter
src/recognizer.js  $1 recogniser + resample / bbox helpers
src/shape.js   SVG -> outline points
src/effects.js neon tube, sparkles, logo drawing, easing
src/audio.js   music (intro / loop / ending) and synth fallbacks, output stream for recording
src/recorder.js    MediaRecorder of the canvas + audio
src/panel.js, src/settings.js   uploads, beat finder, IndexedDB storage
```

---

## 1. The experience, step by step

The app moves through these states: `idle → countdown → drawing → morph → glide → reveal → done`.

1. **Gate:** a card with **Turn on camera**. A link opens `?debug`, where the mouse replaces the hand.
2. **idle:** the camera picture is shown in the studio look (section 4). A faint neon trail follows the pen while the pen pose is held. Starting a take:
   - the OK sign, held 0.4 s (ignored in the first second after a state change), or
   - the **Start** button.
3. **countdown:** recording starts immediately, then 3-2-1. Buttons are hidden for the whole take.
4. **drawing:**
   - The music starts (intro, then the loop).
   - While the pen pose is held, the line is drawn.
   - When the pen is lifted:
     - If the stroke is big enough (bounding box larger than 0.28 U and path longer than 1.0 U, where U is the short side of the screen), the drawing is finished.
     - Otherwise it's thrown away and you can start again.
   - After 20 s with nothing big enough, the app goes back to idle.
5. **morph:**
   - The app waits for the music's ending to start, holding the drawn line on screen.
   - The drawn line then becomes the clean shape at the same spot, over one beat.
6. **glide:** the clean shape slides and grows into its final place in the bottom corner, on the side you drew, over one beat. The line gets thicker as it goes (×1 → ×2.2).
7. **reveal:**
   - There's a sparkle burst along the outline and a white flash that fades over 0.45 s.
   - The logo pops in at 1 beat + 0.06 s: it scales up with `easeOutBack` over 0.6 s.
   - The reveal lasts 2 beats.
8. **done:**
   - Sparkles keep twinkling along the outline.
   - 1.2 s later (while the music rings out) the recording stops.
   - **Save video** and **Again** appear.
   - Escape cancels a take at any point.

## 2. Camera and models

- **Camera:** `getUserMedia({ video: { facingMode: 'user', width: 1280, height: 720, frameRate: { ideal: 60 } } })`.
  - At 60 fps the camera's own delay is halved.
  - The `<video>` element is kept in the layout at 2×2 px with opacity 0, not `display:none`, so iOS keeps delivering frames.
- **Hand tracking:** MediaPipe Tasks Vision `0.10.14` (`HandLandmarker`).
  - Loaded from jsDelivr, with the `hand_landmarker` float16 model.
  - Settings: `runningMode: 'VIDEO'`, `numHands: 1`, and all three confidence thresholds at 0.4.
  - Try the GPU delegate first, then fall back to CPU.
  - Only run detection when `video.currentTime` has changed; otherwise reuse the last result.
- **Person cut-out:** MediaPipe `ImageSegmenter` with `selfie_segmenter` float16, confidence masks.
  - It runs on a 384-px-wide copy of the frame.
  - Each mask value `a` maps to alpha with a smoothstep of `(a − 0.15) / 0.45`. The edge is generous, so arms and fingers at the body edge stay in.
  - It's optional: if it fails to load, the app carries on with the plain camera picture.
- **Mirroring and screen mapping:** the picture is drawn mirrored with a "cover" fit.
  - A landmark maps to `x = cw − (ox + p.x·dw)` and `y = oy + p.y·dh`.
  - The canvas resolution is `min(devicePixelRatio, 1.5 (1.25 on phones), 1280 / longest side)` times the window size. This keeps it fast.

## 3. The pen: tight, low-latency tracking

The pen tip is the midpoint of landmarks 8 (index tip) and 12 (middle tip).

- **Pen pose (draw):**
  - The index and middle tips are within 0.32 × the hand size. The hand size is the distance from landmark 0 (wrist) to 9 (middle knuckle), measured in video pixels.
  - Index and middle are straight: the tip is more than 1.15 × the PIP joint's distance from the wrist (pairs 8/6 and 12/10).
  - Ring (16/14) and pinky (20/18) are *not* straight. The thumb doesn't matter.
  - The pose must hold 0.12 s to start drawing and be gone for 0.25 s to lift. That way tracking flicker never breaks the line.
- **OK sign (start):** the thumb tip (4) is within 0.35 × the hand size of the index tip (8), and middle, ring and pinky are straight.
- **Glitch rejection:** a jump of more than 0.3 U between frames is ignored, for up to 3 frames.
- **Smoothing:** a One Euro filter per axis.
  - `minCutoff 1.5`, `beta 0.03`, derivative cutoff 1.
  - `dt` is at least 1/120 s.
  - It holds steady when the hand is still and lets go on fast swings.
- **Prediction (the big one for "tight"):**
  - Keep a velocity, smoothed with a 60 ms time constant.
  - Push the tip ahead by 35 ms of that velocity, capped at 0.05 U.
  - This cancels most of the camera and model delay, so the neon sits on the fingers instead of trailing behind.
- If the hand is lost for more than 0.4 s, reset the filter and the velocity.
- In `?debug`, the mouse position is the tip and the mouse button is the pen.

## 4. The studio look

The camera picture stays, but the room fades to a bright white set while the person stays vivid. It's built in steps:
1. Fill white, then draw the mirrored camera picture with `filter: brightness(1.1) contrast(1.06) saturate(1.45)`.
2. A "keep the hand" mask at quarter resolution: a circle around every landmark, 0.55 × the hand size in radius, blurred.
3. A wash mask at quarter resolution:
   - start fully white
   - remove the person mask (with a blurred edge of 0.012 U)
   - add a radial fade to full white towards the corners (starting at 0.6 of the centre-to-corner distance)
   - remove the hand mask
4. The wash: a 1/10-scale copy of the room (which blurs it), covered 90 % with white, cut by the wash mask and drawn over the picture.
5. Bloom: a 1/10-scale copy of the result, screened back on top at 40 %.

Everything else is drawn with normal blending, so it reads on white.

## 5. The neon tube

A path is stroked several times with round caps and joins. Widths are in units of `U / 600` (× the "scale"). From the outside in:

| Layer | Width | Colour | Alpha | Offset |
|---|---|---|---|---|
| Blurred aura (`shadowBlur 34`, skipped on phones) | 14 | mid | 0.6 | – |
| Soft halo | 52, 34, 22 | mid | 0.05, 0.09, 0.14 | – |
| Edge | 15 | outer (deep) | 1 | – |
| Body | 11.5 | mid | 1 | −0.7 |
| Pale band | 6.5 | inner | 0.95 | −1.5 |
| Hot core | 2.8 | white | 1 | −2.3 |

The negative offsets nudge the inner layers up and to the left. That's what makes it read as a lit, rounded glass tube rather than a flat stripe.

Themes are `{ outer, mid, inner }`:
- pink: `#a012ff / #e14dff / #ffb8ff`
- blue: `#2a7bff / #58b8ff / #a8e4ff`
- green: `#00b84a / #3dff8a / #b5ffcf`
- gold: `#d08a00 / #ffc42e / #fff0b3`

The pen tip gets a radial glow: white in the centre, the mid colour at 0.9 alpha at 20 %, fading out by 34 units.

**Sparkles:**
- Three kinds:
  - 40 % twinkling four-point stars
  - 20 % slow, soft bokeh discs that drift up
  - 40 % fine dust that falls
- Each has a drag of 0.12 per second.
- The star and bokeh art is painted once per theme into small canvases and then stamped. That's far cheaper than gradients per particle.
- Spawned along the pen while drawing, along the outline during morph and glide, in a burst on landing, and gently while done.

## 6. The shape

- **Source:** `shape.js` takes the first `path`, `polygon`, `polyline`, `circle`, `ellipse` or `rect` in the SVG and puts it in a hidden `<svg>` in the page, so the geometry methods work.
  - It samples 600 points with `getPointAtLength`, closes the loop and resamples to 128 evenly spaced points.
  - It centres them on the bounding box and scales so the half-height is 1.
- **Recognition:** the $1 Unistroke Recognizer, with templates from the outline at 8 start points × 2 directions. Its score is only for debugging. Any big enough stroke counts, because people draw badly in the air and failing them is no fun.
- **The pose:** the outline is rotated by `tilt` (10°) and mirrored for the right side. Both the shape at the drawing spot and the final shape use this same pose, so going from one to the other is only a slide and a grow, never a turn.
- **The shape at the drawing spot:** centred on the stroke's bounding box, scaled to the average of the stroke's height and its width-matched height (at least 0.3 U).
- **No twisting:**
  - Try both directions and all 128 start offsets of the target outline.
  - Keep the one with the smallest sum of squared distances to the resampled stroke (every second point is enough).
  - Reorder the target and the final outline the same way. Then point *i* of the drawing always travels to point *i* of the shape.
- **The final shape:**
  - Scaled so its height is `size` (0.8) × the screen height, and at most half the screen wide.
  - Placed in the bottom corner on the drawing side, 4 % of the height in from the edges, plus half the tube's thickest width (so the glow is never cut off).

## 7. Centring the logo (what the eye sees, not the box)

A logo's bounding box has empty corners, and the lines either side of it are rarely symmetric. So:
1. **Measure the ink:** draw the logo once at 400 px wide. For every second row, record the first and last column with alpha above 128, as fractions.
2. **Find the edges per row:** at height `y`, intersect the outline's segments.
   - The inner edge on the left is the right-most crossing left of the centre, plus half the tube's thickness.
   - The inner edge on the right is the left-most crossing right of the centre, minus half the tube's thickness.
   - Without crossings, use the screen edges.
3. **Fit:**
   - Start at 1.6 R wide (R is the shape's half-height in pixels) and shrink in steps of 0.02 R, down to 0.3 R, until every row of ink sits inside its edges and the logo clears the bottom of the screen.
   - The box height is 0.43 × the width; the image is fitted inside that box.
4. **Balance:**
   - Over all rows, `A = min(inkLeft − edgeLeft)` and `B = min(edgeRight − inkRight)`, written relative to the centre x.
   - The centre that makes the closest gap equal on both sides is `cx = (B − A) / 2`.
   - Alternate fit and balance three times.
5. **Height:**
   - Try vertical offsets 0, +0.03 R, −0.03 R, +0.06 R and so on, up to ±0.3 R.
   - Keep the first one that makes the logo at least 0.01 R wider. That way it stays in the middle unless moving really helps.
   - The final size is 0.9 × the biggest that fits; then balance once more at that size.
   - If nothing fits, use the smallest width tried (0.3 R).

## 8. Music that drives the animation

- Decode the track once with Web Audio. Play it with one `AudioBufferSourceNode` with `loop = true` and `loopStart` / `loopEnd` set. It starts at 0, so the intro plays once and then the loop repeats with sample accuracy: no gap, no click.
- **Finish:**
  - Work out where in the track playback is: (now − start time), unwrapped through the loop.
  - Then just set `loop = false`. The same sound carries on past `loopEnd` into the ending, exactly as the track was written.
  - If playback is within 0.1 s of the seam, let it wrap once more first.
  - The returned wait is how long until the ending starts. The morph starts then, so:
    - the shape lands on beat 3 of the ending
    - the logo pops on beat 4 (+0.06 s, where closing chords tend to land)
- The beat is `60 / bpm`, and every animation duration is in beats.
- Music plays only during a take. It's stopped on idle and countdown, and when a take is cancelled.
- **Without music:** synthesised sounds take over:
  - a soft high shimmer while drawing fast
  - countdown ticks (880 Hz, then 1320 Hz on go)
  - a bell chime with sparkles on landing
- **Cut points must sit on beats,** and nothing should ring across `loopEnd`. Otherwise the seam clicks.

## 9. Recording

- Video: `canvas.captureStream()`, so the clip is exactly what's on screen. The buttons are HTML outside the canvas, so they're never in it.
- Audio: everything goes through a master gain into both the speakers and a `MediaStreamDestination`, and the recorder records that stream.
- The microphone is added to the recording only, not the speakers, because that would howl. Echo cancellation keeps the speaker music out of the mic.
- `MediaRecorder` tries `video/mp4;codecs=avc1.42E01E,mp4a.40.2`, then `video/mp4`, then the WebM types. Use what the browser supports.
- Recording starts when the countdown starts and stops 1.2 s after the reveal. **Save video** downloads it.

## 10. Make it yours (the panel)

- Uploads: a logo (image), a shape (SVG text, checked with `shapeFromSvg` before it's accepted) and music (decoded to find the beat).
- **Beat finder:**
  - An energy envelope at 100 frames a second, keeping only rises.
  - Autocorrelation over lags of 60–180 BPM, gently weighted towards ~105 BPM.
  - The BPM is rounded to the nearest whole number (the lag is measured in 10 ms steps, coarser than 1 BPM).
  - The phase is the offset whose beats land on the most energy.
- **The music editor** is the waveform itself, like an audio track in a video editor. Beat marks are drawn faintly (every bar brighter). The loop is a blue band with a grip on each edge: drag an edge to move it (snapped to the beat grid, at least one beat long), or drag the inside to move the whole loop. The reveal is a pink pin (a line with a dot on top): drag it, or press anywhere outside the loop, and it snaps to the strongest onset within 0.15 s; it stays 1.2 to 6 s after the loop end. The stretch between the loop end and the pin is tinted pink (the animation plays over it). Letting go of an edge or the loop plays the last 2 s of the loop, the seam and the ending; letting go of the pin plays 4 s starting 2.5 s before it. **▶ Play song** plays the whole track with a white playhead (Pause keeps the place). The suggestion on upload: the pin on the big hit (the strongest onset in the second half, ignoring the last 0.5 s), the loop end 3 beats before it, a one-bar loop before that. `tools/find_cuts.py` does the same from the command line.
- **Timing the finale to the pin**: the time from the loop end (where the ending starts) to the reveal, kept within 1.2 to 6 s, is split into three: morph, glide, then the image pops (0.06 s after the third begins). The reveal state lasts at least 0.7 s past the pop. Without a saved `reveal`, it is loop end + 3 beats + 0.06 s, which gives one beat per part.
- **Shape picker**: the shapes in `config.shapes` appear as small round buttons next to the colour swatches, each drawing its own outline in the current neon colour (`--neon`, set from the active swatch). Shapes added in Make it yours (up to 6, stored as `shapes: [{ id, svg }]`; an older single `shape` is read as the first) join them as "Your shape 1, 2…", keyed `mine:<id>`; a newly added one is selected when saved, and each is listed in the panel with a ✕ to remove it. The choice is kept in `localStorage` (`wand-shape`). The recognizer also learns each shape mirrored, so a lopsided shape (the speech bubble, whose tail comes off the top-right corner) is recognised when drawn facing either way; the final pose mirrors it on the right side, so the tail always points in towards the person.
- **Uploaded images are cleaned up** before use (`cleanLogo`): drawn at most 800 px; if under half of the border is already transparent and over 85 % of the border pixels are within 40 (RGB distance) of the border's average colour, every pixel's alpha is scaled by clamp((distance − 25) / 50), which clears a plain background everywhere, including inside letters, with a soft edge. Then the image is trimmed to its visible pixels (alpha > 20) plus 2 %. A photo (uneven border) is only trimmed.
- **Typed message**: Make it yours has an "Add image inside: Image | Message" choice (the section is titled "Add message inside" while Message is selected) (saved as `show`); only the chosen one is used. A message typed there (up to 24 characters) is drawn into a canvas in 800-weight rounded letters, near-black, on two balanced lines when it is longer than 12 characters and has a space, then used exactly like a logo image (ink rows measured, balanced, fitted). With nothing of their own, `config.message` ("Hello!") is drawn the same way, unless `config.logo` names an image.
- **Final placement** (`layoutShape` in `src/main.js`), `placement: 'corner'` (default): the shape's box (after the lean) is 1.134 screen heights tall, or, if that is smaller, 0.837 screen widths wide on a portrait screen and 0.55 on a landscape one (so a wide shape keeps to its own side); 68.2 % of it is on screen (the rest runs off the bottom) and its outer side sits 1.66 % of its height past the side edge. These numbers come from the original three-circle layout (head radius 0.38 screen heights, head centre 0.95 radii from the side and 0.05 radii above the bottom). The logo goes where a logo-shaped band fits widest inside the visible part: every row gets the widest gap between the tube's inner edges, and for each row a binary search finds the widest band centred there that fits all rows it covers; `centreLogo` then refines it. `placement: 'inside'` keeps the whole shape on screen, `size` screen heights tall, 4 % plus half the tube from the edges, with the logo at the box centre.
- **Walkthrough** (`src/tutorial.js`): a full-screen overlay in two parts, titled "Step 1 of 2 · How to draw" and "Step 2 of 2 · Make it yours". Part 1 shows the two moves in neon line art: the OK sign (starts recording) and two fingers up with the rest in a fist (draws, with the selected shape drawing itself: `pathLength="1"`, dash offset 1 → 0 over 2.6 s). Part 2 has "Pick your style", with copies of the bottom bar's shape and colour buttons (pressing one presses the real button), then "Make it yours" with **Make it yours** (closes the walkthrough and opens the panel) and **Let's go**. Part 1 advances by itself every 3.6 s and stops at the style picker; the ‹ › arrows, the dots, a horizontal swipe of 40 px or more and the arrow keys step by hand (which stops the automatic advance). It opens by itself once, right after the camera turns on, and never again after it is closed (`localStorage` key `wand-tutorial-seen`); Skip, Esc, Make it yours and Let's go all close it, and a small round **i** button in the top-right corner (hidden during a take) replays it. A "Need a hand? How to draw" nudge appears under the hint when someone seems stuck: a hand has been in view for 10 s in idle without starting a take (once per visit), or two takes in a row timed out without a drawing; it hides on the next state change. While the walkthrough is open the OK sign is ignored, so a take can't start behind it.
- **Shape from a picture** (`src/pick.js`): the picture is drawn at most 480 px wide, and a tap grows a region from the tapped pixel. A neighbour joins if it differs from its neighbour by less than 30 (RGB distance) and from the tapped colour by less than 150, so shading and gradients stay in while lettering stops it. Then everything the picture's border can reach without crossing the region is "outside"; the rest (the region plus its holes) is the shape. If the region touches the border, the shape is cut off and the tap is refused with a message. Moore-neighbour tracing gives the outer edge, a 7-point moving average smooths the pixel steps, and it is stored as an SVG polygon, so the rest of the app treats it like any SVG. The traced edge is drawn in pink over the picture so the person sees what was picked.
- Everything is saved in IndexedDB as one record `{ logo, shape, music, cuts }`, and re-applied on load. **Back to defaults** clears it.

## 11. Performance rules that keep it at 60 fps

- Keep every off-screen helper small: the masks at 1/4 size, the bloom and blur source at 1/10.
- Pre-render sparkle sprites; never create gradients per particle per frame.
- Cap the canvas resolution (section 2), and skip the blurred aura on phones.
- Run the models only on new video frames.

## 12. Exact numbers and small decisions

This section is the reference for everything the sections above leave open.

**States and timing**
- **Countdown:** 1 s per number (3, 2, 1), then drawing starts.
- **Idle trail:** the pen points from the last 0.6 s, drawn at 0.7 alpha.
- **Morph:** 1 beat, from the resampled drawing to the clean shape. It's drawn as an open line until 60 % through, then closed.
- **Glide:** 1 beat.
- **Reveal:** 2 beats.
- **Without music:** the beat is 2/3 s (90 BPM).
- **"Big enough":** the *longer side* of the stroke's bounding box is over 0.28 U, and the stroke's path is over 1.0 U long.
- **Timeout:** 20 s, counted from the start of the drawing state.

**Debug mode**
- The background is plain white; there's no camera picture.
- The mouse position is used raw: no filter, no prediction.
- The pen goes down and up the instant the button does.

**Shape at the drawing spot**
- `pb` is the bounding box of the tilted outline, `b` the stroke's bounding box.
- Scale: `s = max(0.3 U, (b.h + b.w · pb.h / pb.w) / 2) / pb.h`. The 0.3 U is the full height.

**Tilt**
- For the left side, rotate each point with `x' = x·cos θ − y·sin θ`, `y' = x·sin θ + y·cos θ` (θ = tilt, y down).
- For the right side, use the same and then negate `x'`.

**Final placement**
- **R** is pixels per outline unit. The untilted outline is 2 units tall, so R = the final height ÷ the tilted box's height.
- **"The shape's centre"** is the centre of the tilted outline's bounding box, on screen.
- **Edge margin:** `0.04 · ch + 0.5 · 15 · 2.2 · (U/600) · 1.4`. That's 4 % plus half the thickest tube.
- **Buttons:** after a take, the buttons move to the half of the screen away from the shape, so they never cover the logo.

**Sparkles** (sizes and speeds are × the canvas pixel scale)
- **Star:** 5–16 px, lives 0.5–1.4 s, gravity +30 px/s².
  - It twinkles: `0.45 + 0.55·|sin(7t + phase)|` scales both its size and its alpha.
- **Bokeh:** 5–17 px, lives 1.2–2.1 s, speed × 0.35, gravity −12 px/s² (drifts up).
- **Dust:** 0.8–2.6 px, lives 0.5–1.4 s, gravity +70 px/s².
- **Launch:** a random direction, at `speed × (0.2…1.0)`.
- **Drag:** every frame, `v *= 0.12^dt`. So the speed falls to 12 % per second.
- **Fade:** `min(1, 1.6 · life / maxLife)`.
- **Cap:** 420 particles at once (180 on phones). The oldest goes first.
- **Spawning:**
  - **Pen:** `min(4, 1 + floor(speed / 0.6U))` per frame, at speed 0.18 U.
  - **Morph:** 2 per frame on the outline.
  - **Glide:** 3 per frame on the outline.
  - **Landing:** 2 per outline point, at speed 0.7 U.
  - **Reveal:** 2 per frame, spread ±0.1 R.
  - **Done:** 1 per frame, spread ±0.12 R.

**Models**
- **MediaPipe bundle:** `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs`, with the wasm from the same path + `/wasm`.
- **Hand model:** `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`
- **Person model:** `https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite`

**Phones**
- "A phone" means `matchMedia('(pointer: coarse)')`.

**Pen velocity**
- Measured from the *filtered* positions.

**Beat finder weighting**
- The tempo score is multiplied by `exp(−0.5 · ((bpm − 105) / 40)²)`.

**Music**
- Compressed formats (MP3, AAC) can add a few tens of milliseconds of encoder delay at the start. That's fine as long as no note rings across `loopEnd`.
- For sample-exact cuts, use WAV.

**Microphone**
- Asked for right after the camera has started, on its own, so the app still works if it's refused.

**Saving**
- **Panel and storage:**
  - Sliders range from 0 to the track length, in steps of 0.001 s.
  - IndexedDB database `wand-id`, store `settings`, key `mine`.
- **Saved video:** named `wand-id.mp4` (or `.webm`).

**Safety**
- `index.html` sets a Content Security Policy: scripts only from the page itself and `https://cdn.jsdelivr.net` (plus `'wasm-unsafe-eval'` for the tracker's WebAssembly), fetches only from those and `https://storage.googleapis.com`, images and media from the page, `blob:`, `data:` and the camera, no plugins, no forms, no `<base>`. Inline styles are allowed (the swatches use them); inline scripts and event handlers are not. `referrer` is `no-referrer`.
- An uploaded shape SVG is parsed with `DOMParser`; only the first shape element's geometry attributes (`d`, `points`, `cx`, `cy`, `r`, `rx`, `ry`, `x`, `y`, `width`, `height`) are copied onto a fresh element for measuring. No HTML is built from strings anywhere (icons are made with `createElementNS`).
- The segmenter model URL is pinned to version `1`, not `latest`.
- `tools/serve.py` binds to 127.0.0.1.

**config.js**

```js
export default {
  title: 'Wand ID',
  message: 'Hello!', // shown until people add their own image or message
  logo: null,        // or an image path to show by default
  shapes: [          // the picker next to the colours; the first is the default
    { name: 'Star', file: 'assets/shapes/star.svg' },
    { name: 'Heart', file: 'assets/shapes/heart.svg' },
    { name: 'Speech bubble', file: 'assets/shapes/bubble.svg' },
  ],
  music: { url: 'assets/music.mp3', bpm: 90, loopStart: 4.0, loopEnd: 6.666667 }, // or null
  placement: 'corner', // or 'inside'
  size: 0.8,         // 'inside' only: final shape height, fraction of the screen height
  tilt: 10,          // degrees
  defaultTheme: 'pink',
};
```

**A test hook makes all of this checkable without a camera**
- Expose `window.__wand` with:
  - `state`, `outline` and `layout`
  - `step(ms)`, which runs one frame at a given time, so a script can drive frames even when the tab is hidden
- Drive the drawing in `?debug` with synthetic PointerEvents on the canvas.

---

## Acceptance checklist

A rebuild is complete when all of these hold:
1. With the camera, the neon follows the index + middle fingertips tightly, with no visible trailing at normal drawing speed. It draws only while the pen pose is held and stops when the fingers open.
2. With `?debug`, the mouse does the same: press to draw, release to finish.
3. A take: OK sign or **Start** → recording + 3-2-1 → drawing with the intro and then the loop playing → lifting the pen → the drawing morphs into the configured shape at the same spot → it glides to the bottom corner on the side drawn → sparkle burst → the logo pops.
4. The morph starts when the music's ending starts, the shape lands on its beat 3 and the logo on its beat 4.
5. The logo sits inside the shape, with the closest letters equally far from the neon on the left and on the right, and it never crosses the tube.
6. Any SVG with one closed outline works as the shape (star, heart, circle…). The morph never twists or spins.
7. The background is the bright white studio look with the person vivid; the hand is never washed out.
8. **Save video** gives a clip with picture, music and microphone.
9. **Make it yours** uploads change the logo, shape and music, survive a reload, and **Back to defaults** restores them.
10. Runs at about 60 fps on a recent laptop.
