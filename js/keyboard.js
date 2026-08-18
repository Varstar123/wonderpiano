// keyboard.js — builds the playable piano for the currently-visible range and
// exposes per-key geometry so the visual layer can align tiles, glow and sparks.

import { isBlackKey, noteName, noteLetter, noteHue, codeLabel } from "./notes.js";

export class Keyboard {
  constructor(container) {
    this.el = container;
    this.keyEls = new Map();     // midi -> element
    this.low = 48;
    this.high = 72;
    this.labels = false;
    this.codeFor = () => null;
  }

  render(low, high, { labels = false, codeFor = () => null } = {}) {
    this.low = low;
    this.high = high;
    this.labels = labels;
    this.codeFor = codeFor;
    this.el.innerHTML = "";
    this.keyEls.clear();

    // Count white keys to size the layout.
    const whites = [];
    for (let m = low; m <= high; m++) if (!isBlackKey(m)) whites.push(m);
    const numWhite = Math.max(1, whites.length);
    const whiteW = 100 / numWhite;
    const blackW = whiteW * 0.62;
    const whiteIndex = new Map();
    whites.forEach((m, i) => whiteIndex.set(m, i));

    this.el.style.setProperty("--white-count", numWhite);

    const frag = document.createDocumentFragment();

    // white keys first (they form the base row)
    whites.forEach((midi, i) => {
      const key = this._makeKey(midi, false);
      key.style.left = `${i * whiteW}%`;
      key.style.width = `${whiteW}%`;
      frag.appendChild(key);
    });

    // black keys on top
    for (let m = low; m <= high; m++) {
      if (!isBlackKey(m)) continue;
      const leftWhite = whiteIndex.get(m - 1);
      if (leftWhite === undefined) continue; // black key with no left white in view
      const key = this._makeKey(m, true);
      key.style.left = `${(leftWhite + 1) * whiteW - blackW / 2}%`;
      key.style.width = `${blackW}%`;
      frag.appendChild(key);
    }

    this.el.appendChild(frag);
  }

  _makeKey(midi, black) {
    const key = document.createElement("div");
    key.className = `key ${black ? "key--black" : "key--white"}`;
    key.dataset.midi = midi;
    key.style.setProperty("--hue", noteHue(midi).toFixed(0));

    const strip = document.createElement("span");
    strip.className = "key__strip";
    key.appendChild(strip);

    const glow = document.createElement("span");
    glow.className = "key__glow";
    key.appendChild(glow);

    const face = document.createElement("span");
    face.className = "key__face";
    key.appendChild(face);

    const cap = document.createElement("span");
    cap.className = "key__cap";
    const code = this.codeFor(midi);
    cap.textContent = code ? codeLabel(code) : "";
    key.appendChild(cap);

    const label = document.createElement("span");
    label.className = "key__label";
    label.textContent = this.labels ? (black ? noteLetter(midi) : noteName(midi)) : "";
    key.appendChild(label);

    this.keyEls.set(midi, key);
    return key;
  }

  elementFor(midi) { return this.keyEls.get(midi); }

  setActive(midi, on) {
    const el = this.keyEls.get(midi);
    if (!el) return;
    el.classList.toggle("is-active", on);
    if (on) {
      // brief flash class for the strike animation
      el.classList.remove("is-strike");
      void el.offsetWidth; // reflow to restart animation
      el.classList.add("is-strike");
    }
  }

  setLabels(on) {
    this.labels = on;
    for (const [midi, el] of this.keyEls) {
      const label = el.querySelector(".key__label");
      const black = isBlackKey(midi);
      label.textContent = on ? (black ? noteLetter(midi) : noteName(midi)) : "";
    }
  }

  refreshCaps(codeFor) {
    this.codeFor = codeFor;
    for (const [midi, el] of this.keyEls) {
      const cap = el.querySelector(".key__cap");
      const code = codeFor(midi);
      cap.textContent = code ? codeLabel(code) : "";
    }
  }

  highlightScale(pitchClassSet) {
    for (const [midi, el] of this.keyEls) {
      const inScale = pitchClassSet ? pitchClassSet.has(((midi % 12) + 12) % 12) : false;
      el.classList.toggle("in-scale", inScale);
    }
    this.el.classList.toggle("scale-on", !!pitchClassSet);
  }

  // Geometry for the visual layer, relative to the viewport.
  getKeyRects() {
    const rects = [];
    for (const [midi, el] of this.keyEls) {
      rects.push({ midi, rect: el.getBoundingClientRect(), black: isBlackKey(midi) });
    }
    return rects;
  }

  visibleMidis() {
    return [...this.keyEls.keys()];
  }
}
