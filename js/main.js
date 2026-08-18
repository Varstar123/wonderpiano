// main.js — the conductor. Instantiates every module, owns the central note
// handlers, and wires the whole control surface together.

import { store } from "./state.js";
import { AudioEngine, INSTRUMENTS } from "./audio.js";
import { Keyboard } from "./keyboard.js";
import { Visuals } from "./visuals.js";
import { InputManager, isTextEntry } from "./input.js";
import { MiniMap } from "./minimap.js";
import { Knob, segmented, wirePanel, populateSelect, toast, Recorder, Metronome } from "./ui.js";
import { SCALES, ROOTS, scalePitchClasses, noteName, detectChord, codeLabel, MIDI_MIN, MIDI_MAX } from "./notes.js";

const $ = (sel) => document.querySelector(sel);

// ---- core modules ----------------------------------------------------------
const engine = new AudioEngine();
const keyboard = new Keyboard($("#piano"));
const visuals = new Visuals($("#highway"), keyboard, store);
const metro = new Metronome(engine);

let started = false;
const activeCount = new Map();  // midi -> how many sources hold it
const heldMidis = new Set();

// ---- central note handling -------------------------------------------------
function handleNoteOn(midi, vel = 0.85, source = "key") {
  if (!started) return;
  recorder.capture("on", midi, vel);
  const c = activeCount.get(midi) || 0;
  activeCount.set(midi, c + 1);
  if (c > 0) return; // already sounding from another source
  engine.noteOn(midi, vel);
  visuals.noteOn(midi, vel);
  keyboard.setActive(midi, true);
  heldMidis.add(midi);
  updateReadouts();
}

function handleNoteOff(midi, source = "key") {
  const c = activeCount.get(midi) || 0;
  if (c <= 0) return;
  recorder.capture("off", midi);
  if (c > 1) { activeCount.set(midi, c - 1); return; }
  activeCount.delete(midi);
  engine.noteOff(midi);
  visuals.noteOff(midi);
  keyboard.setActive(midi, false);
  heldMidis.delete(midi);
  updateReadouts();
}

function panic() {
  engine.panic();
  visuals.clear();
  for (const midi of activeCount.keys()) keyboard.setActive(midi, false);
  activeCount.clear();
  heldMidis.clear();
  updateReadouts();
}

function updateReadouts() {
  const held = [...heldMidis].sort((a, b) => a - b);
  const chordEl = $("#chordReadout");
  const npEl = $("#nowPlaying");
  if (held.length === 0) {
    chordEl.classList.remove("is-show");
    npEl.textContent = "";
  } else if (held.length === 1) {
    npEl.textContent = noteName(held[0]);
    chordEl.classList.remove("is-show");
  } else {
    npEl.textContent = held.map(noteName).join(" · ");
    const chord = detectChord(held);
    if (chord) { chordEl.textContent = chord; chordEl.classList.add("is-show"); }
  }
}

// ---- input -----------------------------------------------------------------
const input = new InputManager($("#piano"), store, {
  onNoteOn: handleNoteOn,
  onNoteOff: handleNoteOff,
  onSustain: setSustain,
  onOctaveShift: panOctave,
  onRemapArm: armRemap,
  onRemapBound: onRemapBound,
});
input.attach();

function setSustain(on) {
  engine.setSustain(on);
  $("#btnSustain").classList.toggle("is-active", on);
}

// Octave = a global keyboard transpose (bindings are absolute, so this shifts
// what every PC key plays). The view follows so the transposed keys stay on
// screen; sliding the view separately never affects the transpose or bindings.
function panOctave(dir) {
  const cur = store.get("octaveShift");
  const next = Math.max(-3, Math.min(4, cur + dir));
  if (next === cur) return; // at transpose limit
  store.set("octaveShift", next);
  store.setRange(store.get("rangeLow") + dir * 12, store.get("rangeHigh") + dir * 12);
  keyboard.refreshCaps((m) => store.codeForMidi(m));
  updateOctaveReadout();
}

// ---- keyboard rendering ----------------------------------------------------
function renderKeyboard() {
  keyboard.render(store.get("rangeLow"), store.get("rangeHigh"), {
    labels: store.get("labels"),
    codeFor: (m) => store.codeForMidi(m),
  });
  visuals.recomputeGeometry();
  applyScaleGlow();
  updateOctaveReadout();
}

function updateOctaveReadout() {
  const s = store.get("octaveShift");
  $("#octValue").textContent = s > 0 ? `+${s}` : `${s}`;
}

store.on("range", renderKeyboard);
store.on("keymap", () => keyboard.refreshCaps((m) => store.codeForMidi(m)));

// ---- scale glow ------------------------------------------------------------
function applyScaleGlow() {
  if (store.get("scaleGlow")) {
    keyboard.highlightScale(scalePitchClasses(store.get("scaleRoot"), store.get("scaleType")));
  } else {
    keyboard.highlightScale(null);
  }
}

// ---- remap flow ------------------------------------------------------------
let armedEl = null;
function armRemap(midi) {
  if (armedEl) armedEl.classList.remove("is-arming");
  armedEl = null;
  const t = $("#remapToast");
  if (midi == null) { t.classList.remove("is-show"); setTimeout(() => (t.hidden = true), 200); return; }
  const el = keyboard.elementFor(midi);
  if (el) { el.classList.add("is-arming"); armedEl = el; }
  t.hidden = false;
  t.classList.add("is-show");
  t.textContent = `Press any PC key to bind → ${noteName(midi)}  (Esc to cancel)`;
}
function onRemapBound(midi, code) {
  keyboard.refreshCaps((m) => store.codeForMidi(m));
  const t = $("#remapToast");
  t.textContent = `Bound ${codeLabel(code)} → ${noteName(midi)}`;
  clearTimeout(t._t);
  t._t = setTimeout(() => { t.classList.remove("is-show"); setTimeout(() => (t.hidden = true), 200); }, 1200);
}

// ---- recorder --------------------------------------------------------------
const recorder = new Recorder({ onNoteOn: handleNoteOn, onNoteOff: handleNoteOff });
recorder.onStateChange = (state) => {
  const btn = $("#btnRecord");
  btn.classList.toggle("is-recording", state === "recording");
  btn.classList.toggle("is-playing", state === "playing");
  btn.textContent = state === "recording" ? "■ Stop & loop"
    : state === "playing" ? "■ Stop loop" : "● Record";
};

// =====================================================================
//  UI wiring
// =====================================================================

// -- selects
populateSelect($("#instrument"),
  Object.entries(INSTRUMENTS).map(([value, v]) => ({ value, label: v.name })),
  store.get("instrument"));
$("#instrument").addEventListener("change", (e) => {
  engine.setInstrument(e.target.value);
  store.set("instrument", e.target.value);
});

const THEMES = [
  { value: "aurora", label: "Aurora" },
  { value: "neon", label: "Neon" },
  { value: "sunset", label: "Sunset" },
  { value: "candy", label: "Candy Pop" },
  { value: "mono", label: "Platinum" },
  { value: "midnight", label: "Midnight" },
];
populateSelect($("#theme"), THEMES, store.get("theme"));
document.documentElement.dataset.theme = store.get("theme");
$("#theme").addEventListener("change", (e) => {
  document.documentElement.dataset.theme = e.target.value;
  store.set("theme", e.target.value);
});

// scale selects (in settings)
populateSelect($("#scaleRoot"), ROOTS.map((label, value) => ({ value: String(value), label })), String(store.get("scaleRoot")));
populateSelect($("#scaleType"), Object.entries(SCALES).map(([value, v]) => ({ value, label: v.name })), store.get("scaleType"));
$("#scaleRoot").addEventListener("change", (e) => { store.set("scaleRoot", Number(e.target.value)); applyScaleGlow(); });
$("#scaleType").addEventListener("change", (e) => { store.set("scaleType", e.target.value); applyScaleGlow(); });

// -- knobs
const knobs = {
  volume: new Knob($('[data-knob="volume"]'), { value: store.get("volume"), onChange: (v) => { engine.setVolume(v); store.set("volume", v); } }),
  reverb: new Knob($('[data-knob="reverb"]'), { value: store.get("reverb"), onChange: (v) => { engine.setReverb(v); store.set("reverb", v); } }),
  brightness: new Knob($('[data-knob="brightness"]'), { value: store.get("brightness"), onChange: (v) => { engine.setBrightness(v); store.set("brightness", v); } }),
};

// -- keys-shown (how many keys are displayed at once)
const KEYSPAN_OPTIONS = [
  { value: "12", label: "1 octave" },
  { value: "18", label: "1½ octaves" },
  { value: "24", label: "2 octaves" },
  { value: "36", label: "3 octaves" },
  { value: "48", label: "4 octaves" },
  { value: "60", label: "5 octaves" },
  { value: "full", label: "Full · 88 keys" },
];
const keySpanSel = $("#keySpan");
populateSelect(keySpanSel, KEYSPAN_OPTIONS, "24");

// Resize the visible window to `span` semitones, keeping the low note anchored
// (shifting down only if it would overflow the top of the piano).
function setKeySpan(span) {
  let low = store.get("rangeLow");
  let high = low + span;
  if (high > MIDI_MAX) { high = MIDI_MAX; low = Math.max(MIDI_MIN, high - span); }
  store.setRange(low, high);
}

function refreshKeySpanSelect() {
  const low = store.get("rangeLow"), high = store.get("rangeHigh");
  const span = high - low;
  const isFull = span >= MIDI_MAX - MIDI_MIN;
  const val = isFull ? "full" : String(span);
  const known = isFull || KEYSPAN_OPTIONS.some((o) => o.value === val);
  const customOpt = keySpanSel.querySelector("option[data-custom]");
  if (known) {
    if (customOpt) customOpt.remove();
  } else {
    const label = `Custom · ${high - low + 1} keys`;
    if (customOpt) { customOpt.value = val; customOpt.textContent = label; }
    else {
      const o = new Option(label, val);
      o.setAttribute("data-custom", "1");
      keySpanSel.add(o);
    }
  }
  keySpanSel.value = val;
}
keySpanSel.addEventListener("change", (e) => {
  const v = e.target.value;
  if (v === "full") store.setRange(MIDI_MIN, MIDI_MAX);
  else setKeySpan(Number(v));
});
store.on("range", refreshKeySpanSelect);
refreshKeySpanSelect();

// -- octave buttons
$("#octDown").addEventListener("click", () => panOctave(-1));
$("#octUp").addEventListener("click", () => panOctave(1));

// -- sustain (toggle latch via click; keyboard/pedal handled by input)
$("#btnSustain").addEventListener("click", () => setSustain(!engine.sustainOn));

// -- toggles
const btnLabels = $("#btnLabels");
btnLabels.classList.toggle("is-active", store.get("labels"));
btnLabels.addEventListener("click", () => {
  const on = !store.get("labels");
  store.set("labels", on);
  keyboard.setLabels(on);
  btnLabels.classList.toggle("is-active", on);
});

const btnScale = $("#btnScale");
btnScale.classList.toggle("is-active", store.get("scaleGlow"));
btnScale.addEventListener("click", () => {
  const on = !store.get("scaleGlow");
  store.set("scaleGlow", on);
  btnScale.classList.toggle("is-active", on);
  applyScaleGlow();
});

const btnRemap = $("#btnRemap");
const btnRemapReset = $("#btnRemapReset");
btnRemap.addEventListener("click", () => {
  const on = !input.remapMode;
  input.setRemapMode(on);
  btnRemap.classList.toggle("is-active", on);
  btnRemapReset.classList.toggle("is-visible", on);
  if (on) toast($("#remapToast"), "Remap mode: click a piano key, then press a PC key. Click ‘Remap keys’ again to finish.", 3200);
  else armRemap(null);
});
btnRemapReset.addEventListener("click", () => {
  store.resetKeyMap();
  keyboard.refreshCaps((m) => store.codeForMidi(m));
  toast($("#remapToast"), "Key bindings reset to default", 1400);
});

const btnRecord = $("#btnRecord");
btnRecord.addEventListener("click", () => {
  if (recorder.state === "playing") recorder.clear();
  else recorder.toggleRecord();
});

const btnMetro = $("#btnMetro");
btnMetro.addEventListener("click", () => {
  const on = metro.toggle();
  btnMetro.classList.toggle("is-active", on);
});
metro.setBpm(store.get("bpm"));

// -- settings panel
const settings = wirePanel($("#settingsPanel"));
$("#btnSettings").addEventListener("click", settings.open);

segmented($('[data-setting="highwayDir"]'), { value: store.get("highwayDir"), onChange: (v) => store.set("highwayDir", v) });

// -- floating-tile customization
const tileColorInput = $("#tileColor");
tileColorInput.value = store.get("tileColor");
const updateColorInputVis = (mode) => tileColorInput.classList.toggle("is-shown", mode === "custom");
updateColorInputVis(store.get("tileColorMode"));
segmented($('[data-setting="tileColorMode"]'), {
  value: store.get("tileColorMode"),
  onChange: (v) => { store.set("tileColorMode", v); updateColorInputVis(v); },
});
tileColorInput.addEventListener("input", (e) => store.set("tileColor", e.target.value));
segmented($('[data-setting="tileStyle"]'), { value: store.get("tileStyle"), onChange: (v) => store.set("tileStyle", v) });

for (const key of ["tileSpeed", "tileSize", "tileGlow"]) {
  const el = document.getElementById(key);
  el.value = Math.round(store.get(key) * 100);
  el.addEventListener("input", (e) => store.set(key, Number(e.target.value) / 100));
}

segmented($('[data-setting="particles"]'), { value: store.get("particles") ? "on" : "off", onChange: (v) => store.set("particles", v === "on") });
segmented($('[data-setting="keyGlow"]'), { value: store.get("keyGlow") ? "on" : "off", onChange: (v) => { store.set("keyGlow", v === "on"); document.body.classList.toggle("no-keyglow", v !== "on"); } });
document.body.classList.toggle("no-keyglow", !store.get("keyGlow"));

const bpmSlider = $("#bpm");
bpmSlider.value = store.get("bpm");
$("#bpmVal").textContent = `${store.get("bpm")} BPM`;
bpmSlider.addEventListener("input", (e) => {
  const bpm = Number(e.target.value);
  $("#bpmVal").textContent = `${bpm} BPM`;
  store.set("bpm", bpm);
  metro.setBpm(bpm);
});

$("#btnResetKeys").addEventListener("click", () => { store.resetKeyMap(); keyboard.refreshCaps((m) => store.codeForMidi(m)); toast($("#remapToast"), "Key mappings reset to default", 1400); });
$("#btnResetAll").addEventListener("click", () => { store.resetAll(); location.reload(); });

// -- help panel
const help = wirePanel($("#helpPanel"));
$("#btnHelp").addEventListener("click", () => { renderHelpShortcuts(); help.open(); });
function renderHelpShortcuts() {
  const box = $("#helpShortcuts");
  const map = store.get("keyMap");
  const entries = Object.entries(map).sort((a, b) => a[1] - b[1]);
  box.innerHTML = "<div class='sc-title'>Current key bindings</div>";
  const grid = document.createElement("div");
  grid.className = "sc-grid";
  for (const [code, base] of entries) {
    const midi = base + store.get("octaveShift") * 12;
    const chip = document.createElement("div");
    chip.className = "sc-chip";
    chip.innerHTML = `<kbd>${codeLabel(code)}</kbd><span>${noteName(midi)}</span>`;
    grid.appendChild(chip);
  }
  box.appendChild(grid);
}

// -- top bar buttons
$("#btnPanic").addEventListener("click", panic);
$("#btnFullscreen").addEventListener("click", toggleFullscreen);
function toggleFullscreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
  else document.exitFullscreen?.();
}

// -- global shortcuts (non-note)
window.addEventListener("keydown", (e) => {
  // Escape always works: drop focus off any control and stop all sound.
  if (e.code === "Escape") {
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    panic();
    return;
  }
  if (isTextEntry(document.activeElement)) return;
  if (e.code === "KeyF" && !(e.code in store.data.keyMap)) { toggleFullscreen(); }
  else if ((e.key === "?" || (e.shiftKey && e.code === "Slash"))) { renderHelpShortcuts(); help.open(); }
});

// After changing any control (Tone, Theme, sliders, colour…), hand keyboard
// focus back to the page so playing notes keeps working immediately.
document.addEventListener("change", (e) => {
  const t = e.target;
  if (t && (t.tagName === "SELECT" || t.tagName === "INPUT")) t.blur();
});

// =====================================================================
//  Boot
// =====================================================================
const minimap = new MiniMap($("#minimap"), $("#minimapKeys"), $("#minimapWindow"), store, $("#rangeLabel"));

function boot() {
  renderKeyboard();
  minimap.init();
  visuals.start();
  window.addEventListener("resize", () => visuals.recomputeGeometry());
}

async function enterStudio() {
  await engine.init();
  engine.setInstrument(store.get("instrument"));
  engine.setVolume(store.get("volume"));
  engine.setReverb(store.get("reverb"));
  engine.setBrightness(store.get("brightness"));
  started = true;
  const gate = $("#startGate");
  gate.classList.add("is-gone");
  setTimeout(() => (gate.style.display = "none"), 600);
  // Ask for MIDI after the gesture.
  input.initMIDI(updateMidiStatus);
  // recompute after layout settles
  requestAnimationFrame(() => visuals.recomputeGeometry());
}

function updateMidiStatus(status, count = 0) {
  const pill = $("#midiStatus");
  pill.classList.remove("pill--muted", "pill--ok");
  if (status === "connected") {
    pill.classList.add("pill--ok");
    pill.innerHTML = `<span class="pill__dot"></span> MIDI · ${count} device${count > 1 ? "s" : ""}`;
  } else if (status === "unsupported") {
    pill.classList.add("pill--muted");
    pill.innerHTML = `<span class="pill__dot"></span> MIDI n/a`;
  } else {
    pill.classList.add("pill--muted");
    pill.innerHTML = `<span class="pill__dot"></span> No MIDI`;
  }
}

$("#btnStart").addEventListener("click", enterStudio);
boot();
