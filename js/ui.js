// ui.js — small, reusable UI building blocks and two toys: a loop Recorder and
// a Metronome. Kept free of app-specific wiring so main.js stays the conductor.

// --- Rotary knob (vertical drag) ------------------------------------------
export class Knob {
  constructor(el, { value = 0.5, onChange } = {}) {
    this.el = el;
    this.dial = el.querySelector(".knob__dial");
    this.pointer = el.querySelector(".knob__pointer");
    this.value = value;
    this.onChange = onChange;
    this._render();

    let startY = 0, startV = 0, dragging = false;
    const down = (e) => {
      dragging = true;
      startY = e.clientY;
      startV = this.value;
      this.el.classList.add("is-active");
      this.dial.setPointerCapture?.(e.pointerId);
      e.preventDefault();
    };
    const move = (e) => {
      if (!dragging) return;
      const dv = (startY - e.clientY) / 160; // 160px full travel
      this.set(startV + dv);
    };
    const up = () => { dragging = false; this.el.classList.remove("is-active"); };
    this.dial.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    // wheel for fine control
    this.el.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.set(this.value - Math.sign(e.deltaY) * 0.04);
    }, { passive: false });
    // double-click resets to middle
    this.dial.addEventListener("dblclick", () => this.set(0.5));
  }

  set(v, emit = true) {
    this.value = Math.max(0, Math.min(1, v));
    this._render();
    if (emit) this.onChange?.(this.value);
  }

  _render() {
    const deg = -135 + this.value * 270;
    this.pointer.style.transform = `rotate(${deg}deg)`;
    this.dial.style.setProperty("--fill", this.value);
  }
}

// --- Segmented control -----------------------------------------------------
export function segmented(container, { value, onChange }) {
  const btns = [...container.querySelectorAll("button")];
  const apply = (val) => btns.forEach((b) => b.classList.toggle("is-active", b.dataset.val === val));
  apply(value);
  container.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    apply(b.dataset.val);
    onChange?.(b.dataset.val);
  });
  return { set: apply };
}

// --- Panels ----------------------------------------------------------------
export function wirePanel(panelEl) {
  const open = () => { panelEl.hidden = false; requestAnimationFrame(() => panelEl.classList.add("is-open")); };
  const close = () => { panelEl.classList.remove("is-open"); setTimeout(() => (panelEl.hidden = true), 220); };
  panelEl.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) close(); });
  return { open, close, el: panelEl };
}

export function populateSelect(sel, options, value) {
  sel.innerHTML = "";
  for (const { value: v, label } of options) {
    const opt = document.createElement("option");
    opt.value = v;
    opt.textContent = label;
    if (v === value) opt.selected = true;
    sel.appendChild(opt);
  }
}

export function toast(el, msg, ms = 1600) {
  el.textContent = msg;
  el.hidden = false;
  el.classList.add("is-show");
  clearTimeout(el._t);
  if (ms) el._t = setTimeout(() => { el.classList.remove("is-show"); setTimeout(() => (el.hidden = true), 200); }, ms);
}
export function hideToast(el) {
  clearTimeout(el._t);
  el.classList.remove("is-show");
  setTimeout(() => (el.hidden = true), 200);
}

// --- Loop recorder ---------------------------------------------------------
// Records note on/off events with timestamps, then loops them back through the
// same handlers you play with. Uses performance.now() as the clock.
export class Recorder {
  constructor({ onNoteOn, onNoteOff }) {
    this.onNoteOn = onNoteOn;
    this.onNoteOff = onNoteOff;
    this.events = [];
    this.state = "idle"; // idle | recording | playing
    this.t0 = 0;
    this.timers = [];
    this.loopTimer = null;
    this.onStateChange = null;
  }

  _set(state) { this.state = state; this.onStateChange?.(state); }

  toggleRecord() {
    if (this.state === "recording") return this.stopAndPlay();
    this.startRecording();
  }

  startRecording() {
    this.stop();
    this.events = [];
    this.t0 = performance.now();
    this._set("recording");
  }

  capture(type, midi, vel) {
    if (this.state !== "recording") return;
    this.events.push({ t: performance.now() - this.t0, type, midi, vel });
  }

  stopAndPlay() {
    const dur = performance.now() - this.t0;
    if (!this.events.length) { this._set("idle"); return; }
    this.duration = dur + 120;
    this.play();
  }

  play() {
    if (!this.events.length) return;
    this._set("playing");
    const schedule = () => {
      this.timers.forEach(clearTimeout);
      this.timers = this.events.map((ev) =>
        setTimeout(() => {
          if (ev.type === "on") this.onNoteOn?.(ev.midi, ev.vel, "loop");
          else this.onNoteOff?.(ev.midi, "loop");
        }, ev.t)
      );
    };
    schedule();
    this.loopTimer = setInterval(schedule, this.duration);
  }

  stop() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    clearInterval(this.loopTimer);
    this.loopTimer = null;
    if (this.state !== "recording") this._set("idle");
  }

  clear() { this.stop(); this.events = []; this._set("idle"); }
}

// --- Metronome -------------------------------------------------------------
export class Metronome {
  constructor(engine) {
    this.engine = engine;
    this.bpm = 100;
    this.on = false;
    this.timer = null;
    this.beat = 0;
  }
  setBpm(bpm) {
    this.bpm = bpm;
    if (this.on) { this.stop(); this.start(); }
  }
  start() {
    this.on = true;
    this.beat = 0;
    const interval = 60000 / this.bpm;
    this.engine.tick(true);
    this.timer = setInterval(() => {
      this.beat = (this.beat + 1) % 4;
      this.engine.tick(this.beat === 0);
    }, interval);
  }
  stop() { this.on = false; clearInterval(this.timer); this.timer = null; }
  toggle() { this.on ? this.stop() : this.start(); return this.on; }
}
