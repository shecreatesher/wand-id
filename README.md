# Wand ID

Draw a shape in the air with your fingers in front of the webcam. It turns into glowing neon, glides to the corner and reveals your logo, timed to the music. Record the take and save it as a video.

Everything runs in the browser on your own computer. The camera picture never leaves your device.

## Use it

Open the hosted page at **https://shecreatesher.github.io/wand-id/**, or run it yourself:

```bash
git clone https://github.com/shecreatesher/wand-id.git
cd wand-id
python3 tools/serve.py
```

Then open **http://localhost:8765** in Chrome and press **Turn on camera**. The first time, a short **How to draw** demo shows the two moves; press **Skip** (or Esc) to jump past it, and the small **ⓘ** button in the top-right corner replays it. If you seem stuck, a **Need a hand?** link offers it too.

Pick a shape (★ ♥ 💬) and a colour at the bottom of the screen, then:

1. **Start:** make the OK sign 👌 or tap **Start**. A 3-2-1 countdown runs and recording begins.
2. **Draw:** hold your index and middle fingers together ✌️ and draw the shape in the air. Draw on the side of the screen where you want it to end up.
3. **Finish:** open your fingers. The drawing turns into the clean neon shape, glides to the corner, and your logo appears on the music's last chord.
4. **Save video** downloads the clip, with the music and your microphone.

No camera? Open **http://localhost:8765/?debug** to draw with the mouse instead.

You need:
- Python 3. It's already on macOS and most Linux; on Windows, install it from python.org.
- A recent Chrome or Edge.
- A webcam.

## Make it yours

### In the page
Press **Make it yours**. It has three parts:
- **Add image inside**: choose **Image** (PNG, JPG or SVG; a transparent background looks best) or **Message** (up to 24 characters). Only the one you choose is shown.
- **Add a shape**: any picture of it (a screenshot or photo is fine), then tap the shape and it's cut out for you. The whole shape has to be in the picture; an SVG outline works too. It joins the shapes on the home screen.
- **Add music**: after you upload a song, the page shows it and picks the cuts for you. Press **▶ Play song** to hear it (a white line follows along). If your image or message should appear at another moment, tap that moment on the song (or use **Earlier**/**Later**); each tap plays a few seconds around it so you can hear it land. Choose a **Short** or **Long** loop, press **Hear it**, then **Save**. The exact numbers are under *Exact numbers* if you want them.

Everything is saved in your browser only.

### In the files
Put your files in `assets/` and point to them in [`config.js`](config.js). Its `shapes` list is what the shape picker offers. That file also sets the title, where the finished shape goes (`placement`: big and cut off in the corner like a TV ident, or all of it on screen), how far it leans, and the default colour.

### With Claude Code
Open this folder in Claude Code and say **"make it mine"**. The `make-it-mine` skill:
- asks for your logo, shape and music
- finds the beat and the cut points in your music
- fills in `config.js`
- checks that everything works

### How the music is used
The track needs three parts. Cut them on beats so the seams don't click.

| Part | Plays | In `config.js` |
|---|---|---|
| Intro and a phrase | once, when drawing starts | from 0 to `loopEnd` |
| A loop | repeated for as long as you draw | `loopStart` to `loopEnd` |
| An ending | on the reveal. Counting its first beat as 1, the shape lands on beat 3 and the logo pops on beat 4. | from `loopEnd` to the end |

So `loopEnd` should sit 3 beats before the song's big final hit. `python3 tools/find_cuts.py my-song.mp3` suggests all three numbers.

The default track was made with [`tools/make_default_music.py`](tools/make_default_music.py), so it's free to use.

## Put your own copy online (free)
1. Push this folder to a GitHub repository.
2. In the repository, go to **Settings → Pages**. Set **Source** to *Deploy from a branch*, choose the `main` branch and the `/ (root)` folder, then **Save**.
3. After a minute your page is live at `https://<your-name>.github.io/<repository>/`. It's served over HTTPS, so the camera works.

## About fan versions
You can make a version inspired by a TV channel or a film. If you do, use your own files and don't publish someone else's logos, characters or music in your copy of this repository: they belong to their owners. The app itself stays neutral, so everyone brings their own.

## How it works
See [BUILD.md](BUILD.md): how each part works, the decisions that made it feel good, and enough detail to rebuild it from scratch.
