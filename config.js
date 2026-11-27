// Everything you'd change to make Wand ID your own lives here.
// Files go in assets/. People using the online page can also swap the logo,
// shape and music from the "Make it yours" panel without touching this file.

export default {
  title: 'Wand ID',

  // Shown inside the shape at the end, until people add their own image or
  // message in "Make it yours". `message` is drawn in bold rounded letters;
  // set `logo` to an image (PNG or SVG, transparent background) to show that
  // instead.
  message: 'Hello!',
  logo: null,

  // What you draw in the air and the neon outline it turns into, picked on
  // the home screen next to the colours (the first is the default). Each is
  // an SVG with one closed shape (<path>, <polygon>, <circle>, <ellipse> or
  // <rect>). One shape here hides the picker.
  shapes: [
    { name: 'Star', file: 'assets/shapes/star.svg' },
    { name: 'Heart', file: 'assets/shapes/heart.svg' },
    { name: 'Speech bubble', file: 'assets/shapes/bubble.svg' },
  ],

  // Music for a take. The track has three parts:
  //   0 .. loopEnd              intro + phrase, played once when drawing starts
  //   loopStart .. loopEnd      repeated for as long as the drawing takes
  //   loopEnd .. end            the ending, played when the drawing is done
  //   reveal                    when the image or message appears (1.2 to 6 s
  //                             after loopEnd; leave out for 3 beats in)
  // Cut on beats so the seams don't click. Set to null for synthesised sounds.
  music: {
    url: 'assets/music.mp3',
    bpm: 90,
    loopStart: 4.0,
    loopEnd: 6.666667,
  },

  // The finished shape, in the bottom corner on the side you drew:
  //   placement 'corner'  big and cut off by the bottom of the screen, like a
  //                       TV channel ident (the logo sits in the visible part)
  //   placement 'inside'  all of it on screen, `size` screen heights tall
  // and how much it leans (degrees).
  placement: 'corner',
  size: 0.8,
  tilt: 10,

  // Neon colour to start with: 'pink', 'blue', 'green' or 'gold' (the swatches
  // on the home screen).
  defaultTheme: 'pink',
};
