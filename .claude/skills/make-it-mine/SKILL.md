---
name: make-it-mine
description: Set up this Wand ID app with the user's own logo, drawing shape and music. Use when the user says "make it mine", "set it up", "use my logo / shape / song", or wants to customise or personalise the app.
---

# Make Wand ID yours

You are setting up this app (see README.md) with the user's own files. Work step by step. Ask one short question at a time, and don't move on until each step works.

## 1. Collect the inputs
Ask for each of these. The user can give a file path, drop the file in, or say "keep the default".
- **Title:** shown on the start card and the browser tab. Default: "Wand ID". If they don't say, ask once; keep the default if they don't mind.
- **Logo:** PNG or SVG, ideally with a transparent background. If it has a solid background, say that it will show as a box, and offer to keep going anyway or to wait for a transparent version.
- **Shape:** an SVG with one closed outline. If they describe a shape instead ("a heart", "a lightning bolt"), draw a simple, clean SVG `<path>` for it yourself, save it and show it to them.
- **Music:** any audio file. Or none: the app then uses synthesised sounds.
- **Colour:** pink, blue, green or gold.

If they mention a famous logo, character or song, say once and briefly:
- it's fine for their own personal use
- they shouldn't commit or publish those files in a public copy (`.gitignore` can exclude them)

## 2. Put the files in place
- Copy the files into `assets/` with simple names (`assets/logo.png`, `assets/shapes/mine.svg`, `assets/music.mp3`). Convert other audio formats to MP3 with ffmpeg if it's installed; otherwise keep the original format, since browsers play M4A, WAV and OGG too.
- Check the shape: it must contain one of `path`, `polygon`, `polyline`, `circle`, `ellipse` or `rect`, and only the first one is used. If it has several, merge them or ask which one.

## 3. Find the music's cut points
The track needs three parts (see README.md, "How the music is used"):
- the intro plus a phrase, played once, from 0 to `loopEnd`
- a loop, `loopStart` to `loopEnd`, repeated while drawing
- the ending, from `loopEnd` onwards

Count the ending's first beat as beat 1. The shape lands on beat 3 and the logo pops on beat 4. So the ending must start **3 beats before the song's big final hit**.

1. Run `python3 tools/find_cuts.py assets/<song file>`. It needs only Python and ffmpeg. It prints the BPM, the big hit and a ready `music: { … }` block:
   - `loopEnd` = the big hit − 3 beats
   - `loopStart` = 4 beats earlier
   - everything is snapped to the beat grid
2. If ffmpeg isn't installed, the page has the same finder: **Make it yours** → upload the song, and read the suggested numbers. Uploads in the panel only take effect after **Save**, and only in that browser.
3. If the user knows better (for example "the ending starts at 0:42"), use their numbers, snapped to the beat.
4. Ask the user to check it by ear: page → **Make it yours** → upload the song → **▶ Play song**, then drag the blue loop edges and the pink pin (the moment the image appears, usually the big hit) if needed; letting go plays that part. **▶ Hear the ending** plays the jump back and the ending. Under *Exact numbers* they can type the values instead. The loop should flow into itself and into the ending with no jump. Put the values they settle on into `config.js`, including `reveal`.

## 4. Write config.js
Only change these values: `title`, `logo`, `shapes`, `music` (`url`, `bpm`, `loopStart`, `loopEnd`, `reveal`, or `null`), `placement` and `defaultTheme`. Keep the comments.

`shapes` is the list shown in the picker next to the colours; the first is the default. Ask whether their shape should be the only one (a list of one hides the picker) or added in front of Star, Heart and Speech bubble. If they have no logo, a typed message works too: they type it in **Make it yours**.

## 5. Check it works
1. Start the server in the background with `python3 tools/serve.py`, and open `http://localhost:8765/?debug` (the mouse replaces the hand).
2. Run a whole take by script. Paste this into the page with your JavaScript tool:

```js
const W = window.__wand, c = document.getElementById('stage'), r = c.getBoundingClientRect();
let t = performance.now();
const step = (n) => { for (let i = 0; i < n; i++) { t += 16.7; W.step(t); } };
const ev = (type, x, y) => (type === 'pointerup' ? window : c)
  .dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, bubbles: true }));
document.getElementById('start').click();
step(200);                                   // the 3-2-1 countdown
const o = W.outline;                         // the shape, centred, y down, half-height 1
const cx = r.left + r.width * 0.3, cy = r.top + r.height * 0.5, s = r.height * 0.25;
ev('pointerdown', cx + o[0].x * s, cy + o[0].y * s); step(2);
for (let i = 1; i <= o.length; i++) { const p = o[i % o.length]; ev('pointermove', cx + p.x * s, cy + p.y * s); step(1); }
ev('pointerup', 0, 0);
const seen = [];
for (let i = 0; i < 1500 && W.state !== 'done'; i++) { step(1); if (seen.at(-1) !== W.state) seen.push(W.state); }
seen;                                        // expect … morph, glide, reveal, done
```

   - The morph may start at once or wait up to a few seconds, until the music's ending starts.
   - Use `0.7` in place of `0.3` to test the right side.
3. Take a screenshot and check:
   - the logo sits inside the shape without touching the neon
   - the shape sits big in the bottom corner on the side drawn (with `placement: 'corner'` its lower part runs off the screen; with `'inside'` all of it is on screen)
   - the colour is the one chosen
4. Tell the user to open `http://localhost:8765` (without `?debug`), turn on the camera and try it with their fingers. They should also listen to the music switching into the ending.

## 6. Wrap up
Summarise what changed. Remind them:
- how to put it online (README, "Put your own copy online")
- not to publish files they don't own
