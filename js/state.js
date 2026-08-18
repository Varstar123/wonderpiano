// state.js — single source of truth. Holds settings, the visible key range and
// the user's key mappings, persists them to localStorage, and lets modules
// subscribe to changes.

import { MIDI_MIN, MIDI_MAX, DEFAULT_KEY_MAP } from "./notes.js";

// Bump the storage key: bindings changed from view-relative offsets to absolute
// notes, so old saved maps are incompatible and should be replaced by defaults.
const STORAGE_KEY = "wonderpiano.v2";

// Default: two octaves starting at C3 so the default key layout lines up.
const DEFAULT_LOW = 48;   // C3
const DEFAULT_HIGH = 72;  // C5

function defaultKeyMap() {
  // code -> ABSOLUTE MIDI note (independent of the visible range).
  return { ...DEFAULT_KEY_MAP };
}

const DEFAULTS = {
  instrument: "grand",
  theme: "aurora",
  volume: 0.75,
  reverb: 0.25,
  brightness: 0.5,
  octaveShift: 0,
  rangeLow: DEFAULT_LOW,
  rangeHigh: DEFAULT_HIGH,
  keyMap: defaultKeyMap(),
  // toggles
  keyGlow: true,
  particles: true,
  highwayDir: "up",   // 'up' | 'down' | 'off'
  // floating-tile look
  tileColorMode: "note", // 'note' (rainbow) | 'theme' | 'custom'
  tileColor: "#63e6cf",  // used when tileColorMode === 'custom'
  tileStyle: "rounded",  // 'rounded' | 'sharp' | 'pill' | 'neon'
  tileSpeed: 0.5,        // 0..1
  tileSize: 0.5,         // 0..1  (thickness)
  tileGlow: 0.6,         // 0..1  (glow intensity)
  labels: false,
  scaleGlow: false,
  scaleRoot: 0,       // C
  scaleType: "major",
  bpm: 100,
};

export class Store {
  constructor() {
    this.data = { ...DEFAULTS, keyMap: { ...DEFAULTS.keyMap } };
    this._subs = new Map();
    this._saveTimer = null;
    this.load();
  }

  get(key) { return this.data[key]; }

  set(key, value, { silent = false } = {}) {
    this.data[key] = value;
    if (!silent) this.emit(key, value);
    this.save();
  }

  // clamp + normalize the range so it's always valid and at least 7 semitones.
  setRange(low, high) {
    low = Math.round(low);
    high = Math.round(high);
    low = Math.max(MIDI_MIN, Math.min(low, MIDI_MAX - 6));
    high = Math.min(MIDI_MAX, Math.max(high, low + 6));
    this.data.rangeLow = low;
    this.data.rangeHigh = high;
    this.emit("range", { low, high });
    this.save();
  }

  // Bindings are ABSOLUTE notes. octaveShift is a global keyboard transpose;
  // we store `midi - transpose` so the key plays the note the user clicked now,
  // and it tracks correctly if they later transpose. Sliding the view never
  // touches the map, so a remapped key stays put wherever you scroll.
  bindKey(code, midi) {
    const base = midi - this.data.octaveShift * 12;
    for (const c of Object.keys(this.data.keyMap)) {
      if (this.data.keyMap[c] === base) delete this.data.keyMap[c]; // one note per key
    }
    this.data.keyMap[code] = base;
    this.emit("keymap", this.data.keyMap);
    this.save(true);
  }

  clearBindingAt(midi) {
    const base = midi - this.data.octaveShift * 12;
    for (const c of Object.keys(this.data.keyMap)) {
      if (this.data.keyMap[c] === base) delete this.data.keyMap[c];
    }
    this.emit("keymap", this.data.keyMap);
    this.save(true);
  }

  resetKeyMap() {
    this.data.keyMap = defaultKeyMap();
    this.emit("keymap", this.data.keyMap);
    this.save(true);
  }

  // midi -> the PC key currently bound to it (accounting for transpose), or null.
  codeForMidi(midi) {
    const base = midi - this.data.octaveShift * 12;
    for (const code of Object.keys(this.data.keyMap)) {
      if (this.data.keyMap[code] === base) return code;
    }
    return null;
  }

  // event.code -> the absolute midi it should play right now.
  midiForCode(code) {
    if (!(code in this.data.keyMap)) return null;
    return this.data.keyMap[code] + this.data.octaveShift * 12;
  }

  // --- pub/sub ---------------------------------------------------------------
  on(event, fn) {
    if (!this._subs.has(event)) this._subs.set(event, new Set());
    this._subs.get(event).add(fn);
    return () => this._subs.get(event)?.delete(fn);
  }

  emit(event, payload) {
    this._subs.get(event)?.forEach((fn) => fn(payload));
    this._subs.get("*")?.forEach((fn) => fn(event, payload));
  }

  // --- persistence -----------------------------------------------------------
  save(immediate = false) {
    clearTimeout(this._saveTimer);
    if (immediate) { this._write(); return; }
    this._saveTimer = setTimeout(() => this._write(), 250);
  }

  _write() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data)); } catch {}
  }

  load() {
    try {
      let raw = localStorage.getItem(STORAGE_KEY);
      // One-time migration from v1: keep the user's prefs (theme, tone, tiles…)
      // but drop the old offset-based key map, which is incompatible now.
      let migrating = false;
      if (!raw) {
        const old = localStorage.getItem("wonderpiano.v1");
        if (old) { raw = old; migrating = true; }
      }
      if (!raw) return;
      const saved = JSON.parse(raw);
      // A saved (v2) key map is authoritative — do NOT merge defaults back in, or
      // a binding the user deleted (by rebinding its key) would reappear.
      const keyMap = (!migrating && saved.keyMap && Object.keys(saved.keyMap).length)
        ? { ...saved.keyMap }
        : { ...DEFAULTS.keyMap };
      this.data = { ...DEFAULTS, ...saved, keyMap };
      if (migrating) {
        this.save(true);
        try { localStorage.removeItem("wonderpiano.v1"); } catch {}
      }
    } catch { /* ignore corrupt state */ }
  }

  resetAll() {
    this.data = { ...DEFAULTS, keyMap: { ...DEFAULTS.keyMap } };
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
    this.emit("resetAll");
  }
}

export const store = new Store();
