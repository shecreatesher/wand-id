// Everything you'd change to make Wand ID your own lives here.
// Files go in assets/. People using the online page can also swap the logo,
// shape and music from the "Make it yours" panel without touching this file.

export default {
  title: 'Wand ID',

  // Shown inside the shape at the end. PNG or SVG with a transparent background.
  logo: 'assets/logo.svg',

  // What you draw in the air and the neon outline it turns into: an SVG with
  // one closed shape (<path>, <polygon>, <circle>, <ellipse> or <rect>).
  shape: 'assets/shape.svg',

  // Music for a take. The track has three parts:
  //   0 .. loopEnd              intro + phrase, played once when drawing starts
  //   loopStart .. loopEnd      repeated for as long as the drawing takes
  //   loopEnd .. end            the ending, played on the reveal
  // Cut on beats so the seams don't click. Set to null for synthesised sounds.
  music: {
    url: 'assets/music.mp3',
    bpm: 90,
    loopStart: 4.0,
    loopEnd: 6.666667,
  },

  // The finished shape: how it leans (degrees) and how much of the screen
  // height it fills, in the bottom corner on the side you drew.
  tilt: 10,
  size: 0.8,

  // Neon colours (the three swatches on the home screen).
  defaultTheme: 'pink',
};
