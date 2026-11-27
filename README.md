# Wand ID

Draw a shape in the air with your fingers in front of the webcam. It turns into glowing neon, glides to the corner and reveals a message ("Hello!" until you choose your own) or your image, timed to the music. Record the take and save it as a video.

Everything runs in the browser on your own computer. The camera picture never leaves your device.

## Use it

Open the hosted page at **https://shecreatesher.github.io/wand-id/**, or run it yourself:

```bash
git clone https://github.com/shecreatesher/wand-id.git
cd wand-id
python3 tools/serve.py
```

It only answers your own computer. Then open **http://localhost:8765** in Chrome and press **Turn on camera**. The first time, a short walkthrough shows **1. How to draw** (the two moves) and **2. Make it yours** (pick a shape and colour, then add your own image or message, shapes and music, or just start). Press **Skip** (or Esc) to jump past it; the small **ⓘ** button in the top-right corner replays it. If you seem stuck, a **Need a hand?** link offers it too.

Pick a shape (★ ♥ 💬) and a colour at the bottom of the screen, then:

1. **Start:** make the OK sign 👌 or tap **Start**. A 3-2-1 countdown runs and recording begins.
2. **Draw:** hold your index and middle fingers together ✌️ and draw the shape in the air. Draw on the side of the screen where you want it to end up.
3. **Finish:** open your fingers. The drawing turns into the clean neon shape, glides to the corner, and your message or image appears on the music's big moment.
4. **Save video** downloads the clip, with the music and your microphone.

No camera? Open **http://localhost:8765/?debug** to draw with the mouse instead.

You need:
- Python 3. It's already on macOS and most Linux; on Windows, install it from python.org.
- A recent Chrome or Edge.
- A webcam.

## Make it yours

### In the page
Press **Make it yours**. It has three parts:
- **Add image inside**: choose **Image** (PNG, JPG or SVG; a plain background, like white, is removed for you) or **Message** (up to 24 characters). Only the one you choose is shown.
- **Add a shape**: any picture of it (a screenshot or photo is fine), then tap the shape and it's cut out for you. The whole shape has to be in the picture; an SVG outline works too. It joins the shapes on the home screen. You can keep up to 6 of your own; each has a ✕ to remove it.
- **Add music**: after you upload a song, the page shows it and suggests where everything goes. Press **▶ Play song** to hear it (a white line follows along). Drag the **blue edges** to set the part that repeats while you draw (drag its middle to move it), and the **pink pin** to the moment your image or message appears. Everything snaps to the beat or the nearest hit, and letting go plays that part. **▶ Hear the ending** plays the jump back and the ending; then **Save**. The exact numbers are under *Exact numbers* if you want them.

Everything is saved in your browser only.

### In the files
Put your files in `assets/` and point to them in [`config.js`](config.js). Its `shapes` list is what the shape picker offers. That file also sets the title, where the finished shape goes (`placement`: big and cut off in the corner like a TV ident, or all of it on screen), how far it leans, and the default colour.

### With Claude Code
Open this folder in Claude Code and say **"make it mine"**. The `make-it-mine` skill:
- asks for your image or message, shape and music
- finds the beat and the cut points in your music
- fills in `config.js`
- checks that everything works

### How the music is used
The track needs three parts. Cut them on beats so the seams don't click.

| Part | Plays | In `config.js` |
|---|---|---|
| Intro and a phrase | once, when drawing starts | from 0 to `loopEnd` |
| A loop | repeated for as long as you draw | `loopStart` to `loopEnd` |
| An ending | when you finish drawing: the shape turns to neon and glides into the corner | from `loopEnd` to the end |
| The reveal | the moment your image or message appears, usually the song's big final hit | `reveal`, 1.2 to 6 s after `loopEnd` |

The animation stretches to fill the time between `loopEnd` and `reveal`, so the image always appears right on that moment. Leave `reveal` out and it is 3 beats into the ending (the shape lands on beat 3 and the image pops on beat 4). In the page you set all of this by dragging on the song; `python3 tools/find_cuts.py my-song.mp3` suggests the numbers too.

The default track was made with [`tools/make_default_music.py`](tools/make_default_music.py), so it's free to use.

## Put your own copy online (free)
1. Push this folder to a GitHub repository.
2. In the repository, go to **Settings → Pages**. Set **Source** to *Deploy from a branch*, choose the `main` branch and the `/ (root)` folder, then **Save**.
3. After a minute your page is live at `https://<your-name>.github.io/<repository>/`. It's served over HTTPS, so the camera works.

## Privacy and safety
- **Nothing leaves your device.** The camera picture, your microphone, the files you add in *Make it yours* and your videos stay in your browser. There is no server, no account, no analytics and no cookies.
- **What the page downloads:** only its own files, the hand-tracking library from jsDelivr (pinned to version 0.10.14) and its two models from Google's MediaPipe storage (pinned versions). A Content Security Policy in `index.html` blocks everything else, including scripts hidden in an uploaded file.
- **Uploaded shapes** are read for their outline only; nothing else from the file reaches the page. Uploaded images are shown as plain pictures.
- **`tools/serve.py`** only answers your own computer (127.0.0.1), not others on your network.

## About fan versions
You can make a version inspired by a TV channel or a film. If you do, use your own files and don't publish someone else's logos, characters or music in your copy of this repository: they belong to their owners. The app itself stays neutral, so everyone brings their own.

## How it works
See [BUILD.md](BUILD.md): how each part works, the decisions that made it feel good, and enough detail to rebuild it from scratch.
