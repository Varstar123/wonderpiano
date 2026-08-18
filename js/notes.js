// notes.js — music-theory helpers: MIDI ↔ note names, frequencies, scales,
// per-note colors, and the default PC-keyboard mapping.

export const A4 = 440;
export const MIDI_MIN = 21;  // A0  — lowest key on an 88-key piano
export const MIDI_MAX = 108; // C8  — highest key

const NAMES_SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
// Which of the 12 pitch classes are black keys.
const IS_BLACK = [false, true, false, true, false, false, true, false, true, false, true, false];

export function midiToFreq(midi) {
  return A4 * Math.pow(2, (midi - 69) / 12);
}

export function pitchClass(midi) {
  return ((midi % 12) + 12) % 12;
}

export function isBlackKey(midi) {
  return IS_BLACK[pitchClass(midi)];
}

export function noteName(midi, withOctave = true) {
  const pc = pitchClass(midi);
  const octave = Math.floor(midi / 12) - 1;
  return withOctave ? `${NAMES_SHARP[pc]}${octave}` : NAMES_SHARP[pc];
}

export function noteLetter(midi) {
  return NAMES_SHARP[pitchClass(midi)];
}

// A pleasing chromatic color wheel — each of the 12 pitch classes gets a hue.
// Used for key glow, tiles and particles so every note has its own identity.
export function noteHue(midi) {
  // Circle of fifths spread makes neighbouring semitones contrast nicely.
  const fifths = (pitchClass(midi) * 7) % 12;
  return (fifths / 12) * 360;
}

export function noteColor(midi, light = 60, sat = 85) {
  return `hsl(${noteHue(midi)}, ${sat}%, ${light}%)`;
}

// ---- Scales ---------------------------------------------------------------

export const SCALES = {
  major: { name: "Major", steps: [0, 2, 4, 5, 7, 9, 11] },
  minor: { name: "Natural minor", steps: [0, 2, 3, 5, 7, 8, 10] },
  harmonicMinor: { name: "Harmonic minor", steps: [0, 2, 3, 5, 7, 8, 11] },
  dorian: { name: "Dorian", steps: [0, 2, 3, 5, 7, 9, 10] },
  mixolydian: { name: "Mixolydian", steps: [0, 2, 4, 5, 7, 9, 10] },
  pentatonicMajor: { name: "Major pentatonic", steps: [0, 2, 4, 7, 9] },
  pentatonicMinor: { name: "Minor pentatonic", steps: [0, 3, 5, 7, 10] },
  blues: { name: "Blues", steps: [0, 3, 5, 6, 7, 10] },
  chromatic: { name: "Chromatic (all)", steps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
};

export const ROOTS = NAMES_SHARP.slice();

// Returns the set of pitch classes (0-11) belonging to a scale.
export function scalePitchClasses(rootIndex, scaleKey) {
  const scale = SCALES[scaleKey] || SCALES.major;
  return new Set(scale.steps.map((s) => (rootIndex + s) % 12));
}

// ---- Simple chord naming --------------------------------------------------

const CHORD_SHAPES = [
  { name: "", intervals: [0, 4, 7] },        // major
  { name: "m", intervals: [0, 3, 7] },       // minor
  { name: "dim", intervals: [0, 3, 6] },
  { name: "aug", intervals: [0, 4, 8] },
  { name: "sus4", intervals: [0, 5, 7] },
  { name: "sus2", intervals: [0, 2, 7] },
  { name: "7", intervals: [0, 4, 7, 10] },
  { name: "maj7", intervals: [0, 4, 7, 11] },
  { name: "m7", intervals: [0, 3, 7, 10] },
  { name: "6", intervals: [0, 4, 7, 9] },
  { name: "add9", intervals: [0, 4, 7, 14] },
];

// Best-effort chord label from a set of currently-held MIDI notes.
export function detectChord(midiNotes) {
  const notes = [...new Set(midiNotes)].sort((a, b) => a - b);
  if (notes.length < 2) return "";
  if (notes.length === 2) {
    const iv = (notes[1] - notes[0]) % 12;
    const INTERVAL_NAMES = ["", "m2", "M2", "m3", "M3", "P4", "TT", "P5", "m6", "M6", "m7", "M7"];
    return `${noteLetter(notes[0])} + ${noteLetter(notes[1])} (${INTERVAL_NAMES[iv] || ""})`;
  }
  const pcs = new Set(notes.map(pitchClass));
  // Try each note as a potential root.
  for (const root of notes) {
    const rootPc = pitchClass(root);
    for (const shape of CHORD_SHAPES) {
      const need = new Set(shape.intervals.map((i) => (rootPc + i) % 12));
      if (need.size === pcs.size && [...need].every((p) => pcs.has(p))) {
        return `${NAMES_SHARP[rootPc]}${shape.name}`;
      }
    }
  }
  return notes.map(noteLetter).filter((v, i, a) => a.indexOf(v) === i).join(" ");
}

// ---- Default PC-keyboard mapping ------------------------------------------
// Modeled on popular online pianos (the AudioKeys / VirtualPiano two-row
// layout): the bottom two QWERTY rows play the lower octave, the top two rows
// the upper octave. White keys live on the letter rows, sharps on the row above.
// Stored as event.code -> ABSOLUTE MIDI note (C3=48 … C5=72) so a binding always
// plays the same note, no matter where the on-screen range is scrolled.
export const DEFAULT_KEY_MAP = {
  // lower octave (C3–B3): white on the Z-row, sharps on the home row
  KeyZ: 48, KeyS: 49, KeyX: 50, KeyD: 51, KeyC: 52, KeyV: 53, KeyG: 54,
  KeyB: 55, KeyH: 56, KeyN: 57, KeyJ: 58, KeyM: 59,
  // upper octave (C4–C5): white on the Q-row, sharps on the number row
  KeyQ: 60, Digit2: 61, KeyW: 62, Digit3: 63, KeyE: 64, KeyR: 65, Digit5: 66,
  KeyT: 67, Digit6: 68, KeyY: 69, Digit7: 70, KeyU: 71, KeyI: 72,
};

// Human-friendly label for an event.code (for showing on keys).
export function codeLabel(code) {
  if (!code) return "";
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  const map = {
    Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/",
    BracketLeft: "[", BracketRight: "]", Backslash: "\\", Minus: "-", Equal: "=",
    Backquote: "`", Space: "␣", Enter: "⏎", Tab: "⇥",
  };
  return map[code] || code;
}
