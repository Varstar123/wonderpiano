// audio.js — the sound engine. A small polyphonic synthesizer built on the
// Web Audio API. No samples, no network: every tone is synthesized live, so it
// works offline and lets us morph timbre in real time (the "Bright" knob, etc).

import { midiToFreq } from "./notes.js";

// Instrument voices. Each is a recipe of oscillator partials + envelopes.
// `decayTail` gives percussive tones a natural fade even while the key is held.
export const INSTRUMENTS = {
  // ---- Pianos & keys ----
  grand: {
    name: "Grand Piano",
    partials: [
      { type: "triangle", ratio: 1, gain: 1.0 },
      { type: "sine", ratio: 2, gain: 0.42, detune: 2 },
      { type: "sine", ratio: 3, gain: 0.16 },
      { type: "sine", ratio: 4.02, gain: 0.07 },
    ],
    amp: { attack: 0.002, decay: 0.35, sustain: 0.32, release: 0.45, decayTail: 7 },
    filter: { type: "lowpass", base: 1600, keyTrack: 3.2, env: 5200, envDecay: 0.7, q: 0.8 },
    hammer: 0.5,
  },
  grandBright: {
    name: "Bright Piano",
    partials: [
      { type: "triangle", ratio: 1, gain: 1.0 },
      { type: "sine", ratio: 2, gain: 0.5, detune: 2 },
      { type: "sine", ratio: 3, gain: 0.24 },
      { type: "sine", ratio: 4.02, gain: 0.12 },
      { type: "sine", ratio: 5, gain: 0.05 },
    ],
    amp: { attack: 0.002, decay: 0.3, sustain: 0.3, release: 0.4, decayTail: 6 },
    filter: { type: "lowpass", base: 2600, keyTrack: 3.6, env: 6500, envDecay: 0.6, q: 0.7 },
    hammer: 0.55,
  },
  honky: {
    name: "Honky-Tonk",
    partials: [
      { type: "triangle", ratio: 1, gain: 0.9 },
      { type: "triangle", ratio: 1, gain: 0.9, detune: 14 },
      { type: "sine", ratio: 2, gain: 0.3 },
      { type: "sine", ratio: 3, gain: 0.12 },
    ],
    amp: { attack: 0.003, decay: 0.35, sustain: 0.28, release: 0.4, decayTail: 5 },
    filter: { type: "lowpass", base: 1800, keyTrack: 3, env: 4200, envDecay: 0.6, q: 0.8 },
    hammer: 0.5,
  },
  electric: {
    name: "Electric Piano",
    partials: [
      { type: "sine", ratio: 1, gain: 1.0 },
      { type: "sine", ratio: 4, gain: 0.5 },   // bell tine
      { type: "sine", ratio: 7, gain: 0.12 },
    ],
    amp: { attack: 0.004, decay: 0.9, sustain: 0.35, release: 0.4, decayTail: 4 },
    filter: { type: "lowpass", base: 1400, keyTrack: 2.4, env: 3800, envDecay: 0.5, q: 1.1 },
    hammer: 0.25,
    tremolo: { rate: 5.5, depth: 0.14 },
  },
  clav: {
    name: "Clavinet",
    partials: [
      { type: "square", ratio: 1, gain: 0.5 },
      { type: "sawtooth", ratio: 1, gain: 0.4, detune: 4 },
      { type: "sine", ratio: 2, gain: 0.2 },
    ],
    amp: { attack: 0.002, decay: 0.4, sustain: 0.15, release: 0.2, decayTail: 2 },
    filter: { type: "lowpass", base: 1800, keyTrack: 3.5, env: 5000, envDecay: 0.25, q: 2 },
    hammer: 0.3,
  },
  harpsichord: {
    name: "Harpsichord",
    partials: [
      { type: "sawtooth", ratio: 1, gain: 0.5 },
      { type: "square", ratio: 2, gain: 0.25 },
      { type: "sawtooth", ratio: 1, gain: 0.35, detune: 6 },
    ],
    amp: { attack: 0.002, decay: 0.5, sustain: 0.0, release: 0.25, decayTail: 2.4 },
    filter: { type: "lowpass", base: 3500, keyTrack: 3.2, env: 3000, envDecay: 0.3, q: 0.7 },
    hammer: 0.35,
  },

  // ---- Bells & mallets ----
  celesta: {
    name: "Celesta",
    partials: [
      { type: "sine", ratio: 1, gain: 0.9 },
      { type: "sine", ratio: 4, gain: 0.3 },
      { type: "sine", ratio: 8, gain: 0.08 },
    ],
    amp: { attack: 0.002, decay: 0.7, sustain: 0.05, release: 0.5, decayTail: 2.5 },
    filter: { type: "lowpass", base: 5000, keyTrack: 2.5, env: 2000, envDecay: 0.4, q: 0.5 },
    hammer: 0.12,
  },
  glockenspiel: {
    name: "Glockenspiel",
    partials: [
      { type: "sine", ratio: 1, gain: 0.8 },
      { type: "sine", ratio: 3, gain: 0.4 },
      { type: "sine", ratio: 6.3, gain: 0.25 },
      { type: "sine", ratio: 9.2, gain: 0.1 },
    ],
    amp: { attack: 0.001, decay: 0.9, sustain: 0.0, release: 0.6, decayTail: 3 },
    filter: { type: "lowpass", base: 7000, keyTrack: 2.5, env: 3000, envDecay: 0.3, q: 0.5 },
    hammer: 0.12,
  },
  musicbox: {
    name: "Music Box",
    partials: [
      { type: "sine", ratio: 1, gain: 1.0 },
      { type: "sine", ratio: 3, gain: 0.35 },
      { type: "sine", ratio: 5.4, gain: 0.12 },
    ],
    amp: { attack: 0.001, decay: 0.5, sustain: 0.0, release: 0.4, decayTail: 1.8 },
    filter: { type: "lowpass", base: 4200, keyTrack: 2.0, env: 3000, envDecay: 0.25, q: 0.6 },
    hammer: 0.2,
  },
  vibraphone: {
    name: "Vibraphone",
    partials: [
      { type: "sine", ratio: 1, gain: 0.9 },
      { type: "sine", ratio: 4, gain: 0.35 },
      { type: "sine", ratio: 9.2, gain: 0.08 },
    ],
    amp: { attack: 0.003, decay: 1.0, sustain: 0.25, release: 0.8, decayTail: 4 },
    filter: { type: "lowpass", base: 3000, keyTrack: 2, env: 1500, envDecay: 0.6, q: 0.5 },
    hammer: 0.15,
    tremolo: { rate: 5, depth: 0.25 },
  },
  marimba: {
    name: "Marimba",
    partials: [
      { type: "sine", ratio: 1, gain: 1.0 },
      { type: "sine", ratio: 4, gain: 0.28 },
      { type: "sine", ratio: 9.6, gain: 0.06 },
    ],
    amp: { attack: 0.002, decay: 0.5, sustain: 0.0, release: 0.3, decayTail: 1.5 },
    filter: { type: "lowpass", base: 2600, keyTrack: 1.8, env: 1500, envDecay: 0.2, q: 0.5 },
    hammer: 0.25,
  },
  xylophone: {
    name: "Xylophone",
    partials: [
      { type: "sine", ratio: 1, gain: 1.0 },
      { type: "sine", ratio: 3, gain: 0.3 },
      { type: "sine", ratio: 6.8, gain: 0.1 },
    ],
    amp: { attack: 0.001, decay: 0.35, sustain: 0.0, release: 0.2, decayTail: 1 },
    filter: { type: "lowpass", base: 5000, keyTrack: 2, env: 2000, envDecay: 0.15, q: 0.5 },
    hammer: 0.3,
  },
  kalimba: {
    name: "Kalimba",
    partials: [
      { type: "sine", ratio: 1, gain: 0.95 },
      { type: "sine", ratio: 2.9, gain: 0.25 },
      { type: "sine", ratio: 5.1, gain: 0.08 },
    ],
    amp: { attack: 0.002, decay: 0.6, sustain: 0.0, release: 0.35, decayTail: 1.6 },
    filter: { type: "lowpass", base: 3200, keyTrack: 2, env: 1800, envDecay: 0.25, q: 0.6 },
    hammer: 0.2,
  },
  steelpan: {
    name: "Steel Drum",
    partials: [
      { type: "sine", ratio: 1, gain: 0.8 },
      { type: "sine", ratio: 2, gain: 0.5 },
      { type: "sine", ratio: 4.9, gain: 0.3 },
      { type: "sine", ratio: 7, gain: 0.12 },
    ],
    amp: { attack: 0.004, decay: 0.6, sustain: 0.15, release: 0.4, decayTail: 2.5 },
    filter: { type: "lowpass", base: 3200, keyTrack: 2, env: 2000, envDecay: 0.4, q: 0.7 },
    hammer: 0.2,
  },
  tubular: {
    name: "Tubular Bells",
    partials: [
      { type: "sine", ratio: 1, gain: 0.7 },
      { type: "sine", ratio: 2.76, gain: 0.5 },
      { type: "sine", ratio: 5.4, gain: 0.3 },
      { type: "sine", ratio: 8.9, gain: 0.12 },
    ],
    amp: { attack: 0.003, decay: 1.6, sustain: 0.1, release: 1.4, decayTail: 6 },
    filter: { type: "lowpass", base: 4000, keyTrack: 2.2, env: 1500, envDecay: 0.8, q: 0.5 },
    hammer: 0.15,
  },
  glass: {
    name: "Glass Bells",
    partials: [
      { type: "sine", ratio: 1, gain: 0.9 },
      { type: "sine", ratio: 2.76, gain: 0.4 },
      { type: "sine", ratio: 5.4, gain: 0.2 },
      { type: "sine", ratio: 8.2, gain: 0.08 },
    ],
    amp: { attack: 0.002, decay: 1.4, sustain: 0.12, release: 1.2, decayTail: 5 },
    filter: { type: "lowpass", base: 5000, keyTrack: 2.4, env: 2000, envDecay: 0.6, q: 0.5 },
    hammer: 0.15,
  },

  // ---- Organs & reeds ----
  organ: {
    name: "Cathedral Organ",
    partials: [
      { type: "sine", ratio: 1, gain: 0.8 },
      { type: "sine", ratio: 2, gain: 0.6 },
      { type: "sine", ratio: 3, gain: 0.4 },
      { type: "sine", ratio: 4, gain: 0.28 },
      { type: "sine", ratio: 6, gain: 0.16 },
    ],
    amp: { attack: 0.02, decay: 0.05, sustain: 1.0, release: 0.18 },
    filter: { type: "lowpass", base: 3200, keyTrack: 1.2, env: 0, envDecay: 0.1, q: 0.5 },
    vibrato: { rate: 6.2, depth: 3 },
  },
  rockOrgan: {
    name: "Rock Organ",
    partials: [
      { type: "sine", ratio: 1, gain: 0.7 },
      { type: "sine", ratio: 2, gain: 0.6 },
      { type: "sine", ratio: 3, gain: 0.45 },
      { type: "sine", ratio: 4, gain: 0.35 },
      { type: "sine", ratio: 5, gain: 0.22 },
      { type: "sawtooth", ratio: 1, gain: 0.12, detune: 6 },
    ],
    amp: { attack: 0.01, decay: 0.05, sustain: 1.0, release: 0.12 },
    filter: { type: "lowpass", base: 3200, keyTrack: 1.5, env: 0, envDecay: 0.1, q: 0.7 },
    vibrato: { rate: 6.5, depth: 5 },
  },
  accordion: {
    name: "Accordion",
    partials: [
      { type: "sawtooth", ratio: 1, gain: 0.4 },
      { type: "sawtooth", ratio: 1, gain: 0.4, detune: 8 },
      { type: "sawtooth", ratio: 2, gain: 0.2 },
      { type: "sine", ratio: 1, gain: 0.2 },
    ],
    amp: { attack: 0.03, decay: 0.1, sustain: 0.95, release: 0.15 },
    filter: { type: "lowpass", base: 2600, keyTrack: 1.6, env: 800, envDecay: 0.3, q: 0.8 },
    vibrato: { rate: 5.5, depth: 6 },
  },
  harmonica: {
    name: "Harmonica",
    partials: [
      { type: "square", ratio: 1, gain: 0.4 },
      { type: "sawtooth", ratio: 1, gain: 0.35 },
      { type: "sine", ratio: 2, gain: 0.18 },
    ],
    amp: { attack: 0.02, decay: 0.1, sustain: 0.9, release: 0.12 },
    filter: { type: "lowpass", base: 2400, keyTrack: 1.6, env: 1200, envDecay: 0.4, q: 1 },
    vibrato: { rate: 6, depth: 8 },
  },

  // ---- Plucked ----
  nylon: {
    name: "Nylon Guitar",
    partials: [
      { type: "triangle", ratio: 1, gain: 0.8 },
      { type: "sawtooth", ratio: 1, gain: 0.3, detune: 3 },
      { type: "sine", ratio: 2, gain: 0.15 },
    ],
    amp: { attack: 0.003, decay: 0.6, sustain: 0.0, release: 0.3, decayTail: 2.2 },
    filter: { type: "lowpass", base: 2400, keyTrack: 2.4, env: 2500, envDecay: 0.4, q: 0.7 },
    hammer: 0.3,
  },
  harp: {
    name: "Concert Harp",
    partials: [
      { type: "sine", ratio: 1, gain: 0.9 },
      { type: "triangle", ratio: 2, gain: 0.25 },
      { type: "sine", ratio: 3, gain: 0.12 },
    ],
    amp: { attack: 0.002, decay: 0.9, sustain: 0.0, release: 0.5, decayTail: 3.5 },
    filter: { type: "lowpass", base: 3200, keyTrack: 2.4, env: 2500, envDecay: 0.5, q: 0.5 },
    hammer: 0.18,
  },
  pluck: {
    name: "Synth Pluck",
    partials: [
      { type: "sawtooth", ratio: 1, gain: 0.6 },
      { type: "square", ratio: 2, gain: 0.15 },
    ],
    amp: { attack: 0.002, decay: 0.35, sustain: 0.0, release: 0.2, decayTail: 1.2 },
    filter: { type: "lowpass", base: 2600, keyTrack: 3, env: 4000, envDecay: 0.18, q: 2.5 },
  },
  aathi: {
    // "Aathi" (Kaththi, Anirudh) — a synthesized homage to the string-like
    // melodic lead: a warm, singing bowed-string tone (saw ensemble, gentle bow
    // swell, vibrato) with a touch of the signature echo.
    name: "Aathi Strings (Kaththi)",
    partials: [
      { type: "sawtooth", ratio: 1, gain: 0.55, detune: -6 },
      { type: "sawtooth", ratio: 1, gain: 0.55, detune: 6 },  // ensemble width
      { type: "sawtooth", ratio: 2, gain: 0.28 },             // upper edge (sharp)
      { type: "sawtooth", ratio: 3, gain: 0.12 },
      { type: "sine", ratio: 1, gain: 0.16 },                 // a little body
    ],
    amp: { attack: 0.015, decay: 0.5, sustain: 0.8, release: 0.45 },
    filter: { type: "lowpass", base: 2600, keyTrack: 2.6, env: 3400, envDecay: 0.3, q: 1.6 },
    vibrato: { rate: 5.5, depth: 7 },   // singing vibrato
    delaySend: 0.3,                     // touch of echo
  },

  // ---- Synths & pads ----
  synth: {
    name: "Warm Pad",
    partials: [
      { type: "sawtooth", ratio: 1, gain: 0.6, detune: -8 },
      { type: "sawtooth", ratio: 1, gain: 0.6, detune: 8 },
      { type: "sine", ratio: 0.5, gain: 0.5 },
    ],
    amp: { attack: 0.28, decay: 0.5, sustain: 0.85, release: 0.9 },
    filter: { type: "lowpass", base: 700, keyTrack: 1.6, env: 2600, envDecay: 1.4, q: 3 },
    vibrato: { rate: 5, depth: 4 },
  },
  strings: {
    name: "String Ensemble",
    partials: [
      { type: "sawtooth", ratio: 1, gain: 0.5, detune: -7 },
      { type: "sawtooth", ratio: 1, gain: 0.5, detune: 7 },
      { type: "sawtooth", ratio: 2, gain: 0.18 },
      { type: "sine", ratio: 1, gain: 0.2 },
    ],
    amp: { attack: 0.18, decay: 0.3, sustain: 0.9, release: 0.6 },
    filter: { type: "lowpass", base: 1400, keyTrack: 2, env: 2200, envDecay: 1.2, q: 1.2 },
    vibrato: { rate: 5.5, depth: 6 },
  },
  choir: {
    name: "Choir Aah",
    partials: [
      { type: "sawtooth", ratio: 1, gain: 0.4, detune: -5 },
      { type: "sawtooth", ratio: 1, gain: 0.4, detune: 5 },
      { type: "sine", ratio: 2, gain: 0.25 },
      { type: "sine", ratio: 3, gain: 0.12 },
    ],
    amp: { attack: 0.22, decay: 0.3, sustain: 0.9, release: 0.7 },
    filter: { type: "lowpass", base: 1100, keyTrack: 1.6, env: 1800, envDecay: 1.4, q: 3 },
    vibrato: { rate: 5, depth: 5 },
  },
  squareLead: {
    name: "Square Lead",
    partials: [
      { type: "square", ratio: 1, gain: 0.6 },
      { type: "square", ratio: 2, gain: 0.14 },
    ],
    amp: { attack: 0.005, decay: 0.1, sustain: 0.8, release: 0.15, decayTail: 4 },
    filter: { type: "lowpass", base: 3000, keyTrack: 2, env: 1500, envDecay: 0.4, q: 1 },
    vibrato: { rate: 6, depth: 6 },
  },
  sawLead: {
    name: "Saw Lead",
    partials: [
      { type: "sawtooth", ratio: 1, gain: 0.6 },
      { type: "sawtooth", ratio: 1, gain: 0.3, detune: 6 },
    ],
    amp: { attack: 0.005, decay: 0.1, sustain: 0.8, release: 0.15, decayTail: 4 },
    filter: { type: "lowpass", base: 2600, keyTrack: 2.4, env: 3000, envDecay: 0.5, q: 1.5 },
    vibrato: { rate: 5.5, depth: 5 },
  },
  sineLead: {
    name: "Sine Lead",
    partials: [
      { type: "sine", ratio: 1, gain: 0.9 },
      { type: "sine", ratio: 2, gain: 0.12 },
    ],
    amp: { attack: 0.006, decay: 0.1, sustain: 0.85, release: 0.2, decayTail: 5 },
    filter: { type: "lowpass", base: 4000, keyTrack: 1.5, env: 0, envDecay: 0.1, q: 0.5 },
    vibrato: { rate: 5, depth: 4 },
  },
  synthBass: {
    name: "Synth Bass",
    partials: [
      { type: "sawtooth", ratio: 1, gain: 0.5 },
      { type: "square", ratio: 1, gain: 0.3, detune: -4 },
      { type: "sine", ratio: 0.5, gain: 0.4 },
    ],
    amp: { attack: 0.004, decay: 0.2, sustain: 0.6, release: 0.15, decayTail: 2 },
    filter: { type: "lowpass", base: 900, keyTrack: 1.4, env: 1800, envDecay: 0.3, q: 2 },
  },
  chip: {
    name: "8-bit Chip",
    partials: [
      { type: "square", ratio: 1, gain: 0.7 },
      { type: "square", ratio: 2, gain: 0.22 },
    ],
    amp: { attack: 0.001, decay: 0.08, sustain: 0.6, release: 0.08, decayTail: 3 },
    filter: { type: "lowpass", base: 8000, keyTrack: 0.5, env: 0, envDecay: 0.1, q: 0.4 },
    vibrato: { rate: 7, depth: 6 },
  },
};

const MAX_VOICES = 40;

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.instrumentKey = "grand";
    this.brightness = 1;      // 0.4 .. 2.0  (Bright knob)
    this.sustainOn = false;
    this.voices = new Map();  // midi -> voice
    this.held = new Set();    // midi currently physically held
    this.sustained = new Set();
    this.noiseBuffer = null;
    this._order = [];         // voice age tracking for stealing
  }

  // Must be called from a user gesture.
  async init() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") await this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new Ctx({ latencyHint: "interactive" });

    // Master chain: bus -> master gain -> soft limiter -> out
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.75;

    this.limiter = this.ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -8;
    this.limiter.knee.value = 8;
    this.limiter.ratio.value = 12;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.18;

    // Reverb send (the "Space" knob).
    this.reverb = this.ctx.createConvolver();
    this.reverb.buffer = this._makeImpulse(2.6, 2.4);
    this.wet = this.ctx.createGain();
    this.wet.gain.value = 0.22;

    // Rhythmic delay/echo send — instruments opt in via `delaySend`. This is
    // what gives a bright plucked lead (the Kaththi / "Aathi" theme vibe) its
    // signature cascading echoes. Echoes feed the master so they also get reverb.
    this.delayInput = this.ctx.createGain();
    this.delay = this.ctx.createDelay(1.0);
    this.delay.delayTime.value = 0.30;
    this.delayFb = this.ctx.createGain();
    this.delayFb.gain.value = 0.34;
    this.delayInput.connect(this.delay);
    this.delay.connect(this.delayFb);
    this.delayFb.connect(this.delay);   // feedback loop
    this.delay.connect(this.master);

    this.master.connect(this.limiter);
    this.master.connect(this.reverb);
    this.reverb.connect(this.wet);
    this.wet.connect(this.limiter);
    this.limiter.connect(this.ctx.destination);

    this.noiseBuffer = this._makeNoise();
    if (this.ctx.state === "suspended") await this.ctx.resume();
  }

  get ready() { return !!this.ctx; }

  // --- knobs -----------------------------------------------------------------
  setVolume(v) { if (this.master) this.master.gain.value = v * v * 1.3; }       // perceptual
  setReverb(v) { if (this.wet) this.wet.gain.value = v * 0.85; }
  setBrightness(v) { this.brightness = 0.4 + v * 1.6; }
  setInstrument(key) { if (INSTRUMENTS[key]) this.instrumentKey = key; }

  // --- notes -----------------------------------------------------------------
  noteOn(midi, velocity = 0.85) {
    if (!this.ctx) return;
    this.held.add(midi);
    this.sustained.delete(midi);
    // retrigger: quickly release an existing voice on the same note
    if (this.voices.has(midi)) this._release(midi, 0.04);
    if (this.voices.size >= MAX_VOICES) this._steal();

    const t = this.ctx.currentTime;
    const inst = INSTRUMENTS[this.instrumentKey];
    const freq = midiToFreq(midi);
    const vel = Math.max(0.05, Math.min(1, velocity));

    const voiceGain = this.ctx.createGain();
    voiceGain.gain.value = 0;

    const filter = this.ctx.createBiquadFilter();
    filter.type = inst.filter.type;
    filter.Q.value = inst.filter.q;
    const baseCut = Math.min(
      18000,
      (inst.filter.base + freq * inst.filter.keyTrack) * this.brightness
    );
    filter.frequency.setValueAtTime(baseCut, t);
    // filter envelope (brightness that fades) — gives a natural attack
    if (inst.filter.env > 0) {
      const peak = Math.min(19000, (baseCut + inst.filter.env * vel) * this.brightness);
      filter.frequency.setValueAtTime(peak, t);
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(80, baseCut), t + inst.filter.envDecay
      );
    }

    filter.connect(voiceGain);
    voiceGain.connect(this.master);

    // per-voice echo send (opt-in per instrument)
    let delaySendNode = null;
    if (inst.delaySend) {
      delaySendNode = this.ctx.createGain();
      delaySendNode.gain.value = inst.delaySend;
      voiceGain.connect(delaySendNode);
      delaySendNode.connect(this.delayInput);
    }

    // oscillator partials
    const oscillators = [];
    let modulator = null;
    if (inst.vibrato || inst.tremolo) {
      modulator = this.ctx.createOscillator();
      modulator.frequency.value = (inst.vibrato || inst.tremolo).rate;
      modulator.start(t);
    }

    for (const p of inst.partials) {
      const osc = this.ctx.createOscillator();
      osc.type = p.type;
      osc.frequency.value = freq * p.ratio;
      if (p.detune) osc.detune.value = p.detune;

      const pg = this.ctx.createGain();
      pg.gain.value = p.gain;
      osc.connect(pg);
      pg.connect(filter);

      if (modulator && inst.vibrato) {
        const vibGain = this.ctx.createGain();
        vibGain.gain.value = inst.vibrato.depth * p.ratio;
        modulator.connect(vibGain);
        vibGain.connect(osc.detune);
      }
      if (modulator && inst.tremolo) {
        const trGain = this.ctx.createGain();
        trGain.gain.value = inst.tremolo.depth;
        modulator.connect(trGain);
        trGain.connect(pg.gain);
      }
      osc.start(t);
      oscillators.push(osc);
    }

    // hammer/mallet transient — a click of filtered noise at attack
    if (inst.hammer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const nf = this.ctx.createBiquadFilter();
      nf.type = "bandpass";
      nf.frequency.value = Math.min(9000, freq * 3);
      nf.Q.value = 0.7;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(inst.hammer * vel * 0.5, t);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
      noise.connect(nf);
      nf.connect(ng);
      ng.connect(voiceGain);
      noise.start(t);
      noise.stop(t + 0.08);
    }

    // amplitude envelope
    const a = inst.amp;
    const peak = vel * 0.9;
    const sustainLevel = Math.max(0.0001, peak * a.sustain);
    voiceGain.gain.setValueAtTime(0.0001, t);
    voiceGain.gain.linearRampToValueAtTime(peak, t + a.attack);
    voiceGain.gain.setTargetAtTime(sustainLevel, t + a.attack, Math.max(0.01, a.decay) / 3);
    if (a.decayTail) {
      // slowly bleed toward silence even while held (piano-like)
      voiceGain.gain.setTargetAtTime(0.0001, t + a.attack + a.decay, a.decayTail / 4);
    }

    const voice = { midi, oscillators, modulator, voiceGain, filter, delaySend: delaySendNode, startedAt: t, amp: a };
    this.voices.set(midi, voice);
    this._order.push(midi);
    return voice;
  }

  noteOff(midi) {
    this.held.delete(midi);
    if (this.sustainOn) {
      this.sustained.add(midi);
      return;
    }
    this._release(midi);
  }

  setSustain(on) {
    this.sustainOn = on;
    if (!on) {
      for (const midi of [...this.sustained]) {
        if (!this.held.has(midi)) this._release(midi);
      }
      this.sustained.clear();
    }
  }

  panic() {
    for (const midi of [...this.voices.keys()]) this._release(midi, 0.05);
    this.held.clear();
    this.sustained.clear();
  }

  // --- metronome tick --------------------------------------------------------
  tick(accent = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.frequency.value = accent ? 1500 : 900;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(accent ? 0.5 : 0.3, t + 0.001);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    osc.connect(g);
    g.connect(this.limiter);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  // --- internals -------------------------------------------------------------
  _release(midi, releaseOverride) {
    const voice = this.voices.get(midi);
    if (!voice) return;
    this.voices.delete(midi);
    const t = this.ctx.currentTime;
    const rel = releaseOverride ?? voice.amp.release;
    const g = voice.voiceGain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(Math.max(0.0001, g.value), t);
    g.setTargetAtTime(0.0001, t, rel / 3);
    const stopAt = t + rel + 0.1;
    for (const osc of voice.oscillators) { try { osc.stop(stopAt); } catch {} }
    if (voice.modulator) { try { voice.modulator.stop(stopAt); } catch {} }
    voice.oscillators[0].onended = () => {
      try { voice.voiceGain.disconnect(); voice.filter.disconnect(); voice.delaySend?.disconnect(); } catch {}
    };
  }

  _steal() {
    while (this._order.length && this.voices.size >= MAX_VOICES) {
      const oldest = this._order.shift();
      if (this.voices.has(oldest)) this._release(oldest, 0.05);
    }
  }

  _makeImpulse(duration, decay) {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * duration);
    const buf = this.ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, decay);
        data[i] = (Math.random() * 2 - 1) * env;
      }
    }
    return buf;
  }

  _makeNoise() {
    const len = Math.floor(this.ctx.sampleRate * 0.2);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }
}
