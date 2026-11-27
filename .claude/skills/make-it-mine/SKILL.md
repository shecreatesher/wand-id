---
name: make-it-mine
description: Set up this Wand ID app with the user's own logo, drawing shape and music. Use when the user says "make it mine", "set it up", "use my logo / shape / song", or wants to customise or personalise the app.
---

# Make Wand ID yours

You are setting up this app (see README.md) with the user's own files. Work step by step. Ask one short question at a time, and don't move on until each step works.

## 1. Collect the inputs
Ask for each of these. The user can give a file path, drop the file in, or say "keep the default".
- **Title:** shown on the start card and the browser tab. Default: "Wand ID".
- **Logo:** PNG or SVG, ideally with a transparent background. If it has a solid background, say that it will show as a box, and offer to keep going anyway or to wait for a transparent version.
- **Shape:** an SVG with one closed outline. If they describe a shape instead ("a heart", "a lightning bolt"), draw a simple, clean SVG `<path>` for it yourself, save it and show it to them.
- **Music:** any audio file. Or none: the app then uses synthesised sounds.
- **Colour:** pink, blue or green.

If they mention a famous logo, character or song, say once and briefly:
- it's fine for their own personal use
- they shouldn't commit or publish those files in a public copy (`.gitignore` can exclude them)

## 2. Put the files in place
- Copy the files into `assets/` with simple names (`assets/logo.png`, `assets/shape.svg`, `assets/music.mp3`). Convert other audio formats to MP3 with ffmpeg if it's installed; otherwise keep the original format, since browsers play M4A, WAV and OGG too.
- Check the shape: it must contain one of `path`, `polygon`, `polyline`, `circle`, `ellipse` or `rect`, and only the first one is used. If it has several, merge them or ask which one.

## 3. Find the music's cut points
The track needs three parts (see README.md, "How the music is used"):
- the intro plus a phrase, played once, from 0 to `loopEnd`
- a loop, `loopStart` to `loopEnd`, repeated while drawing
- the ending, from `loopEnd` onwards: the shape lands 2 beats into it and the logo pops at about 3 beats

To find them:
1. **The tempo.** If the user knows the BPM, use it. Otherwise estimate it (ffmpeg plus a short Python onset analysis), or use the page's own finder: open the page, **Make it yours**, upload the song, and read the BPM it reports.
2. **Ask where the ending starts:** "the moment the big finish begins". If they don't know, suggest the last strong downbeat about 3 seconds before the end.
3. Snap `loopEnd` to that beat. Set `loopStart` 4 beats (or 8 beats, if the phrase is longer) earlier, on a beat.
4. Tell the user to check it by ear: page → **Make it yours** → upload the song → set the two numbers → **Hear the seam**. Adjust until the loop flows into itself and into the ending with no jump.

## 4. Write config.js
Only change these values: `title`, `logo`, `shape`, `music` (`url`, `bpm`, `loopStart`, `loopEnd`, or `null`) and `defaultTheme`. Keep the comments.

## 5. Check it works
1. Start the server, `python3 tools/serve.py`, in the background, and open `http://localhost:8765/?debug`.
2. In the page, run a take by script:
   - click `#start`
   - call `window.__wand.step(t)` about 200 times, adding 16.7 ms each time, to pass the countdown
   - dispatch pointer events along `window.__wand.outline`, scaled up and placed on one side of the screen
   - release the pointer
   - keep stepping, up to about 900 more steps, because the morph waits for the music's ending
3. Confirm that `window.__wand.state` goes `morph` → `glide` → `reveal` → `done`, and take a screenshot.
4. Check that the logo sits inside the shape and doesn't touch the neon.
5. Then tell the user to open `http://localhost:8765` (without `?debug`), turn on the camera, and try it with their fingers.

## 6. Wrap up
Summarise what changed. Remind them:
- how to put it online (README, "Put your own copy online")
- not to publish files they don't own
