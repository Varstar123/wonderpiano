// input.js — turns PC keyboard, mouse/touch and MIDI hardware into note events.
// It owns the remap flow (bind a piano key to any PC key) and reserves a few
// global shortcuts (sustain / octave) only when those keys aren't user-bound.

// Should keystrokes be left to the browser instead of played as notes?
// Only for real text-entry — NOT for <select>/sliders/buttons, otherwise the
// keyboard "dies" after you touch the Tone/Theme dropdowns (they keep focus).
export function isTextEntry(el) {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === "TEXTAREA") return true;
  if (tag === "INPUT") {
    const t = (el.type || "text").toLowerCase();
    return ["text", "search", "email", "url", "tel", "password", "number"].includes(t);
  }
  return false;
}

export class InputManager {
  constructor(pianoEl, store, handlers) {
    this.pianoEl = pianoEl;
    this.store = store;
    this.h = handlers;
    this.downCodes = new Set();      // PC keys currently held (dedupe auto-repeat)
    this.pointers = new Map();       // pointerId -> midi
    this.remapMode = false;
    this.armedMidi = null;           // piano key awaiting a PC key in remap mode
    this.midiAccess = null;
  }

  attach() {
    window.addEventListener("keydown", (e) => this._onKeyDown(e));
    window.addEventListener("keyup", (e) => this._onKeyUp(e));
    window.addEventListener("blur", () => this._allUp());

    this.pianoEl.addEventListener("pointerdown", (e) => this._onPointerDown(e));
    window.addEventListener("pointermove", (e) => this._onPointerMove(e));
    window.addEventListener("pointerup", (e) => this._onPointerUp(e));
    window.addEventListener("pointercancel", (e) => this._onPointerUp(e));
    // stop the browser's text-selection / context menu while playing
    this.pianoEl.addEventListener("contextmenu", (e) => e.preventDefault());
    this.pianoEl.addEventListener("dragstart", (e) => e.preventDefault());
  }

  // --- PC keyboard -----------------------------------------------------------
  _onKeyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    // Only ignore keys while typing in a real text field — a focused <select>
    // (left over from changing the tone/theme) must NOT block playing.
    if (isTextEntry(document.activeElement)) return;

    const code = e.code;

    if (this.remapMode && this.armedMidi != null) {
      // Bind this PC key to the armed piano key.
      if (code === "Escape") { this._disarm(); e.preventDefault(); return; }
      this.store.bindKey(code, this.armedMidi);
      this.h.onRemapBound?.(this.armedMidi, code);
      this.armedMidi = null;
      e.preventDefault();
      return;
    }

    const bound = code in this.store.data.keyMap;

    // Reserved shortcuts — only when the key isn't user-bound to a note.
    // (− / = transpose the keyboard by an octave; the ZXC row now plays notes.)
    if (!bound) {
      if (code === "Space") { this.h.onSustain?.(true); e.preventDefault(); return; }
      if (code === "Minus") { this.h.onOctaveShift?.(-1); e.preventDefault(); return; }
      if (code === "Equal") { this.h.onOctaveShift?.(1); e.preventDefault(); return; }
    }

    const midi = this.store.midiForCode(code);
    if (midi == null) return;
    if (this.downCodes.has(code)) { e.preventDefault(); return; } // ignore repeat
    this.downCodes.add(code);
    e.preventDefault();
    this.h.onNoteOn?.(midi, 0.82, "key");
  }

  _onKeyUp(e) {
    const code = e.code;
    if (code === "Space" && !(code in this.store.data.keyMap)) {
      this.h.onSustain?.(false);
    }
    if (this.downCodes.has(code)) {
      this.downCodes.delete(code);
      const midi = this.store.midiForCode(code);
      if (midi != null) this.h.onNoteOff?.(midi, "key");
    }
  }

  _allUp() {
    for (const code of [...this.downCodes]) {
      const midi = this.store.midiForCode(code);
      if (midi != null) this.h.onNoteOff?.(midi, "key");
    }
    this.downCodes.clear();
    this.h.onSustain?.(false);
  }

  // --- mouse / touch ---------------------------------------------------------
  _keyElAt(x, y) {
    const el = document.elementFromPoint(x, y);
    return el ? el.closest(".key") : null;
  }

  _velFromPoint(keyEl, y) {
    const r = keyEl.getBoundingClientRect();
    const rel = Math.max(0, Math.min(1, (y - r.top) / r.height));
    return 0.45 + rel * 0.55; // higher up = softer, lower = louder
  }

  _onPointerDown(e) {
    const keyEl = e.target.closest?.(".key");
    if (!keyEl) return;
    e.preventDefault();
    const midi = Number(keyEl.dataset.midi);

    if (this.remapMode) {
      this._arm(midi);
      return;
    }
    const vel = this._velFromPoint(keyEl, e.clientY);
    this.pointers.set(e.pointerId, midi);
    this.h.onNoteOn?.(midi, vel, "pointer");
  }

  _onPointerMove(e) {
    if (!this.pointers.has(e.pointerId)) return;
    if (this.remapMode) return;
    const keyEl = this._keyElAt(e.clientX, e.clientY);
    const newMidi = keyEl ? Number(keyEl.dataset.midi) : null;
    const cur = this.pointers.get(e.pointerId);
    if (newMidi !== cur) {
      if (cur != null) this.h.onNoteOff?.(cur, "pointer");
      if (newMidi != null) {
        const vel = this._velFromPoint(keyEl, e.clientY);
        this.h.onNoteOn?.(newMidi, vel, "pointer");
      }
      this.pointers.set(e.pointerId, newMidi);
    }
  }

  _onPointerUp(e) {
    if (!this.pointers.has(e.pointerId)) return;
    const midi = this.pointers.get(e.pointerId);
    if (midi != null) this.h.onNoteOff?.(midi, "pointer");
    this.pointers.delete(e.pointerId);
  }

  // --- remap flow ------------------------------------------------------------
  setRemapMode(on) {
    this.remapMode = on;
    if (!on) this._disarm();
    document.body.classList.toggle("remap-mode", on);
  }

  _arm(midi) {
    this.armedMidi = midi;
    this.h.onRemapArm?.(midi);
  }

  _disarm() {
    this.armedMidi = null;
    this.h.onRemapArm?.(null);
  }

  // --- Web MIDI --------------------------------------------------------------
  async initMIDI(onStatus) {
    if (!navigator.requestMIDIAccess) { onStatus?.("unsupported"); return; }
    try {
      this.midiAccess = await navigator.requestMIDIAccess({ sysex: false });
      const bind = () => {
        let count = 0;
        for (const input of this.midiAccess.inputs.values()) {
          input.onmidimessage = (m) => this._onMIDI(m);
          count++;
        }
        onStatus?.(count > 0 ? "connected" : "none", count);
      };
      bind();
      this.midiAccess.onstatechange = bind;
    } catch {
      onStatus?.("denied");
    }
  }

  _onMIDI(msg) {
    const [status, d1, d2] = msg.data;
    const cmd = status & 0xf0;
    if (cmd === 0x90 && d2 > 0) {
      this.h.onNoteOn?.(d1, d2 / 127, "midi");
    } else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) {
      this.h.onNoteOff?.(d1, "midi");
    } else if (cmd === 0xb0 && d1 === 64) {
      this.h.onSustain?.(d2 >= 64); // sustain pedal
    }
  }
}
