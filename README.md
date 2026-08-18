# 🎹 WonderPiano

A premium, playful web piano for enthusiasts. Play freely with your PC keyboard,
mouse/touch, or a real MIDI keyboard — watch every note light up, stream glowing
tiles up the note highway, and burst into sparks. No songs, no lessons: just a
gorgeous instrument that's yours to explore.

> Built with plain ES modules + the Web Audio API. Zero dependencies, works
> offline, no build step.

## Run it

```bash
npm start
```

Then open **http://localhost:5190** and click **Enter the studio**.

> `npm start` just runs a tiny built-in Node static server (`server.js`). It uses
> `localhost` so ES modules load and the **Web MIDI API** works. You can also use
> any static server, e.g. `python -m http.server 5190`.

Requires Node 18+ (tested on Node 22). Best in Chrome/Edge; MIDI needs a
Chromium-based browser.

## What's inside

- **Full 88-key piano** with a **resizable view** — pick **Keys shown** in the
  dock (1 octave → the full 88), or grab the window on the mini-keyboard to pan
  and drag its edges to fine-tune the exact range.
- **Remap every key** to any PC key. Hit *Remap keys*, click a piano key, press
  the key you want. Bindings are tied to **absolute notes**, so they stay put
  when you scroll/resize the view, and they persist between visits. The default
  layout follows the familiar online-piano scheme (bottom rows = lower octave,
  top rows = upper octave).
- **Gorgeous lighting** — LUMI-style light strips on each key, a colored glow,
  particle bursts on every strike, and a **note highway** of tiles that rise from
  (or fall to) the keys as you play.
- **Customizable floating tiles** — in ⚙ Settings, tune the highway tiles:
  direction (rise / fall / off), colour (per-note rainbow, theme-tinted, or a
  custom colour), style (Rounded, Sharp, Pill, Neon), plus Speed, Thickness and
  Glow sliders.
- **32 synthesized tones** — pianos (Grand, Bright, Honky-Tonk, Electric,
  Clavinet, Harpsichord), bells & mallets (Celesta, Glockenspiel, Music Box,
  Vibraphone, Marimba, Xylophone, Kalimba, Steel Drum, Tubular Bells, Glass),
  organs & reeds (Cathedral/Rock Organ, Accordion, Harmonica), plucked (Nylon
  Guitar, Harp, Pluck) and a bright, singing **Aathi Strings** lead — a
  string homage to the *Kaththi* theme with vibrato + echo
  and synths (Warm Pad, Strings, Choir, Square/Saw/Sine Lead, Synth Bass, 8-bit
  Chip). Shape them live with **Volume**, **Space** (reverb) and **Bright** knobs.
- **6 visual themes** — Aurora, Neon, Sunset, Candy Pop, Platinum, Midnight.
- **Fun extras** — velocity by click height, glissando by dragging, sustain
  (Space / MIDI pedal), octave scrolling, live **chord detection**, a **scale
  glow** helper, note labels, a **loop recorder**, and a **metronome**.
- **Plays your hardware** — plug in a MIDI keyboard (yes, a LUMI too) and it
  lights up in real time.

## Controls & shortcuts

| Input | Action |
| --- | --- |
| Bound letter keys | Play notes (default two-octave typing layout) |
| Click / drag on keys | Play & glissando; click higher = softer, lower = louder |
| `Space` | Sustain |
| `−` / `=` | Transpose the keyboard an octave down / up |
| `Esc` | Stop all sound (panic) |
| `?` | Help |
| ⚙ | Settings (visualizer, particles, tempo, scale, resets) |

## Project layout

```
index.html          app shell
server.js           zero-dependency static server
css/                main · piano · themes
js/
  main.js           conductor: wires everything together
  state.js          settings, range & key-map + localStorage
  notes.js          music theory: notes, scales, chords, colours
  audio.js          Web Audio synth engine + instruments + reverb
  keyboard.js       renders the premium keys for the visible range
  input.js          PC keyboard / mouse / touch / MIDI + remap flow
  minimap.js        draggable range selector
  visuals.js        note highway, particles, hit-line bloom
  ui.js             knobs, panels, recorder, metronome
```

Everything is stored locally in your browser; there's no server-side state and
nothing leaves your machine.
