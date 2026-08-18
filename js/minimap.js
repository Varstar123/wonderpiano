// minimap.js — a mini 88-key keyboard with a draggable/resizable "viewport"
// window that chooses which slice of the piano is shown large and playable.

import { MIDI_MIN, MIDI_MAX, isBlackKey, noteName } from "./notes.js";

const MIN_WHITES = 5;

export class MiniMap {
  constructor(trackEl, canvasEl, windowEl, store, rangeLabelEl) {
    this.track = trackEl;
    this.canvas = canvasEl;
    this.ctx = canvasEl.getContext("2d");
    this.win = windowEl;
    this.store = store;
    this.rangeLabel = rangeLabelEl;

    this.whites = [];
    for (let m = MIDI_MIN; m <= MIDI_MAX; m++) if (!isBlackKey(m)) this.whites.push(m);
    this.numWhite = this.whites.length; // 52

    this.drag = null; // { mode, startX, startLowIdx, startHighIdx }
  }

  init() {
    this._draw();
    this._syncWindow();

    this.win.addEventListener("pointerdown", (e) => this._onDown(e));
    window.addEventListener("pointermove", (e) => this._onMove(e));
    window.addEventListener("pointerup", () => (this.drag = null));
    window.addEventListener("pointercancel", () => (this.drag = null));

    // click on empty track = jump the window there
    this.track.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".minimap__window")) return;
      const idx = this._idxFromClientX(e.clientX);
      const size = this._highIdx() - this._lowIdx();
      let low = Math.round(idx - size / 2);
      low = Math.max(0, Math.min(low, this.numWhite - 1 - size));
      this.store.setRange(this.whites[low], this.whites[low + size]);
    });

    const ro = new ResizeObserver(() => { this._draw(); this._syncWindow(); });
    ro.observe(this.track);

    this.store.on("range", () => this._syncWindow());
    this.store.on("theme", () => this._draw());
  }

  _lowIdx() { return this.whites.indexOf(this._nearestWhiteIdxMidi(this.store.get("rangeLow"), true)); }
  _highIdx() { return this.whites.indexOf(this._nearestWhiteIdxMidi(this.store.get("rangeHigh"), false)); }

  // Snap a possibly-black midi to a white key (down for low edge, up for high).
  _nearestWhiteIdxMidi(midi, down) {
    let m = midi;
    while (isBlackKey(m) && m > MIDI_MIN && m < MIDI_MAX) m += down ? -1 : 1;
    return m;
  }

  _idxFromClientX(clientX) {
    const r = this.track.getBoundingClientRect();
    const frac = (clientX - r.left) / r.width;
    return Math.max(0, Math.min(this.numWhite - 1, Math.round(frac * this.numWhite)));
  }

  _onDown(e) {
    e.preventDefault();
    const isL = e.target.classList.contains("minimap__handle--l");
    const isR = e.target.classList.contains("minimap__handle--r");
    const mode = isL ? "left" : isR ? "right" : "pan";
    this.drag = {
      mode,
      startX: e.clientX,
      startLowIdx: this._lowIdx(),
      startHighIdx: this._highIdx(),
    };
    this.win.setPointerCapture?.(e.pointerId);
  }

  _onMove(e) {
    if (!this.drag) return;
    const r = this.track.getBoundingClientRect();
    const perWhite = r.width / this.numWhite;
    const deltaIdx = Math.round((e.clientX - this.drag.startX) / perWhite);
    let { startLowIdx, startHighIdx } = this.drag;

    if (this.drag.mode === "pan") {
      const size = startHighIdx - startLowIdx;
      let low = startLowIdx + deltaIdx;
      low = Math.max(0, Math.min(low, this.numWhite - 1 - size));
      this.store.setRange(this.whites[low], this.whites[low + size]);
    } else if (this.drag.mode === "left") {
      let low = startLowIdx + deltaIdx;
      low = Math.max(0, Math.min(low, startHighIdx - MIN_WHITES));
      this.store.setRange(this.whites[low], this.whites[startHighIdx]);
    } else if (this.drag.mode === "right") {
      let high = startHighIdx + deltaIdx;
      high = Math.min(this.numWhite - 1, Math.max(high, startLowIdx + MIN_WHITES));
      this.store.setRange(this.whites[startLowIdx], this.whites[high]);
    }
  }

  _syncWindow() {
    const lowIdx = this._lowIdx();
    const highIdx = this._highIdx();
    const left = (lowIdx / this.numWhite) * 100;
    const width = ((highIdx - lowIdx + 1) / this.numWhite) * 100;
    this.win.style.left = `${left}%`;
    this.win.style.width = `${width}%`;
    if (this.rangeLabel) {
      this.rangeLabel.textContent = `${noteName(this.store.get("rangeLow"))} – ${noteName(this.store.get("rangeHigh"))}`;
    }
  }

  _draw() {
    const dpr = window.devicePixelRatio || 1;
    const w = this.track.clientWidth;
    const h = this.track.clientHeight;
    if (!w || !h) return;
    this.canvas.width = w * dpr;
    this.canvas.height = h * dpr;
    this.canvas.style.width = w + "px";
    this.canvas.style.height = h + "px";
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const whiteW = w / this.numWhite;

    // read theme accent from CSS for the drawing
    const styles = getComputedStyle(document.documentElement);
    const whiteCol = styles.getPropertyValue("--mm-white").trim() || "#d9def0";
    const blackCol = styles.getPropertyValue("--mm-black").trim() || "#1a1d2b";

    // white keys
    for (let i = 0; i < this.numWhite; i++) {
      ctx.fillStyle = whiteCol;
      ctx.fillRect(i * whiteW + 0.5, 3, whiteW - 1, h - 6);
    }
    // black keys
    const blackW = whiteW * 0.62;
    for (let m = MIDI_MIN; m <= MIDI_MAX; m++) {
      if (!isBlackKey(m)) continue;
      const leftWhite = this.whites.indexOf(m - 1);
      if (leftWhite < 0) continue;
      const x = (leftWhite + 1) * whiteW - blackW / 2;
      ctx.fillStyle = blackCol;
      ctx.fillRect(x, 3, blackW, (h - 6) * 0.62);
    }
  }
}
