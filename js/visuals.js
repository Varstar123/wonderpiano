// visuals.js — the eye-candy layer. A single canvas that renders:
//   • the note highway (tiles that rise from / fall to the keys as you play)
//   • particle sparks on each strike
//   • a glowing bloom along the hit-line beneath active keys
// Key positions are read live from the keyboard so everything stays aligned.
// Tile colour / style / speed / thickness / glow are all user-customizable.

import { noteHue, pitchClass } from "./notes.js";

export class Visuals {
  constructor(canvas, keyboard, store) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.keyboard = keyboard;
    this.store = store;

    this.tiles = [];
    this.particles = [];
    this.emitters = new Map(); // midi -> emitter for 'down' streams
    this.risers = new Map();   // midi -> active riser tile

    this.geom = { map: new Map(), hitLineY: 0, topY: 0, width: 0, height: 0 };
    this.dpr = 1;
    this.lastT = 0;
    this.running = false;
    this._pulse = 0;
    this.themeColors = [];     // resolved from the active theme's accents
  }

  start() {
    this.resize();
    this._refreshThemeColors();
    window.addEventListener("resize", () => this.resize());
    this.store.on("theme", () => this._refreshThemeColors());
    this.running = true;
    requestAnimationFrame((t) => this._loop(t));
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, rect.width * this.dpr);
    this.canvas.height = Math.max(1, rect.height * this.dpr);
    this.recomputeGeometry();
  }

  // Map every visible key to canvas-local coordinates.
  recomputeGeometry() {
    const canvasRect = this.canvas.getBoundingClientRect();
    const map = new Map();
    let hitLineY = canvasRect.height;
    for (const { midi, rect, black } of this.keyboard.getKeyRects()) {
      const cx = rect.left + rect.width / 2 - canvasRect.left;
      const w = rect.width;
      const top = rect.top - canvasRect.top;
      if (!black) hitLineY = Math.min(hitLineY, top);
      map.set(midi, { cx, w, black, top });
    }
    this.geom = {
      map,
      hitLineY: hitLineY > 0 ? hitLineY : canvasRect.height * 0.82,
      topY: 12,
      width: canvasRect.width,
      height: canvasRect.height,
    };
  }

  // --- colour ----------------------------------------------------------------
  _refreshThemeColors() {
    const styles = getComputedStyle(document.documentElement);
    const hexes = ["--accent", "--accent-2", "--accent-3"]
      .map((v) => styles.getPropertyValue(v).trim())
      .filter(Boolean);
    this.themeColors = hexes.map((h) => this._hexToHs(h)).filter(Boolean);
  }

  _hexToHs(hex) {
    const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    if (!m) return null;
    const r = parseInt(m[1], 16) / 255, g = parseInt(m[2], 16) / 255, b = parseInt(m[3], 16) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let h = 0;
    if (d !== 0) {
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60; if (h < 0) h += 360;
    }
    const l = (max + min) / 2;
    const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    return { hue: h, sat: Math.max(30, Math.round(s * 100)) };
  }

  _resolveColor(midi) {
    const mode = this.store.get("tileColorMode");
    if (mode === "theme" && this.themeColors.length) {
      return this.themeColors[pitchClass(midi) % this.themeColors.length];
    }
    if (mode === "custom") {
      return this._hexToHs(this.store.get("tileColor")) || { hue: noteHue(midi), sat: 90 };
    }
    return { hue: noteHue(midi), sat: 90 };
  }

  // --- events from playing ---------------------------------------------------
  noteOn(midi, velocity = 0.85) {
    const g = this.geom.map.get(midi);
    if (!g) return;
    const { hue, sat } = this._resolveColor(midi);
    if (this.store.get("particles")) this._spawnParticles(g.cx, this.geom.hitLineY, hue, sat, velocity);
    this._pulse = 1;

    const dir = this.store.get("highwayDir");
    if (dir === "off") return;
    const baseW = Math.max(6, g.w * (g.black ? 0.7 : 0.82));

    if (dir === "up") {
      const tile = { kind: "riser", cx: g.cx, baseW, hue, sat, vel: velocity, len: 6, active: true, offset: 0, alpha: 1 };
      this.tiles.push(tile);
      this.risers.set(midi, tile);
    } else if (dir === "down") {
      this.emitters.set(midi, { cx: g.cx, baseW, hue, sat, vel: velocity, acc: 0 });
      this._spawnFaller(this.emitters.get(midi));
    }
  }

  noteOff(midi) {
    const r = this.risers.get(midi);
    if (r) { r.active = false; this.risers.delete(midi); }
    this.emitters.delete(midi);
  }

  clear() {
    this.tiles.length = 0;
    this.particles.length = 0;
    this.emitters.clear();
    this.risers.clear();
  }

  // --- spawning --------------------------------------------------------------
  _spawnParticles(x, y, hue, sat, vel) {
    const n = Math.round(6 + vel * 12);
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.9;
      const sp = (40 + Math.random() * 160) * (0.5 + vel);
      this.particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
        life: 1, decay: 0.9 + Math.random() * 0.8, size: 1.4 + Math.random() * 2.6,
        hue: hue + (Math.random() - 0.5) * 24, sat,
      });
    }
    if (this.particles.length > 900) this.particles.splice(0, this.particles.length - 900);
  }

  _spawnFaller(em) {
    if (!em) return;
    this.tiles.push({
      kind: "faller", cx: em.cx, baseW: em.baseW, hue: em.hue, sat: em.sat, vel: em.vel,
      y: this.geom.topY, len: 26 + em.vel * 30, alpha: 1, landed: false,
    });
  }

  // --- main loop -------------------------------------------------------------
  _loop(t) {
    if (!this.running) return;
    const dt = Math.min(0.05, (t - this.lastT) / 1000 || 0);
    this.lastT = t;
    this._update(dt);
    this._draw();
    requestAnimationFrame((tt) => this._loop(tt));
  }

  _update(dt) {
    const { hitLineY, topY } = this.geom;
    const speedMult = 0.4 + this.store.get("tileSpeed") * 1.8; // 0.4 .. 2.2
    const RISE = 240 * speedMult;
    const FALL = 520 * speedMult;

    for (const em of this.emitters.values()) {
      em.acc += dt;
      const interval = 0.085 / speedMult;
      while (em.acc >= interval) { em.acc -= interval; this._spawnFaller(em); }
    }

    for (let i = this.tiles.length - 1; i >= 0; i--) {
      const tile = this.tiles[i];
      if (tile.kind === "riser") {
        if (tile.active) tile.len += RISE * dt;
        else { tile.offset += RISE * dt; tile.alpha = Math.max(0, 1 - tile.offset / (hitLineY - topY + 40)); }
        const topEdge = hitLineY - tile.offset - tile.len;
        if (!tile.active && topEdge < topY - 30) this.tiles.splice(i, 1);
      } else {
        tile.y += FALL * dt;
        if (!tile.landed && tile.y + tile.len >= hitLineY) { tile.landed = true; tile.alpha = 1; }
        if (tile.landed) tile.alpha -= dt * 3.2;
        if (tile.alpha <= 0) this.tiles.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.vy += 380 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.life -= p.decay * dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    this._pulse = Math.max(0, this._pulse - dt * 2.5);
  }

  _draw() {
    const ctx = this.ctx;
    const { hitLineY } = this.geom;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.globalCompositeOperation = "lighter";

    const style = this.store.get("tileStyle");
    const sizeMult = 0.5 + this.store.get("tileSize") * 1.0;   // 0.5 .. 1.5
    const glowMult = this.store.get("tileGlow");               // 0 .. 1

    for (const tile of this.tiles) {
      const w = Math.max(4, tile.baseW * sizeMult);
      const alpha = tile.alpha * (0.35 + tile.vel * 0.5);
      if (tile.kind === "riser") {
        const bottom = hitLineY - tile.offset;
        this._drawTile(tile.cx - w / 2, bottom - tile.len, w, tile.len, tile.hue, tile.sat, alpha, style, glowMult);
      } else {
        this._drawTile(tile.cx - w / 2, tile.y, w, tile.len, tile.hue, tile.sat, alpha, style, glowMult);
      }
    }

    // hit-line bloom under active keys
    for (const tile of this.risers.values()) {
      this._bloom(tile.cx, hitLineY, tile.baseW * sizeMult, tile.hue, tile.sat, glowMult);
    }
    for (const em of this.emitters.values()) this._bloom(em.cx, hitLineY, em.baseW * sizeMult, em.hue, em.sat, glowMult);

    // particles
    for (const p of this.particles) {
      const a = Math.max(0, Math.min(1, p.life));
      ctx.beginPath();
      ctx.fillStyle = `hsla(${p.hue}, ${p.sat}%, ${60 + a * 20}%, ${a})`;
      ctx.arc(p.x, p.y, p.size * (0.4 + a * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalCompositeOperation = "source-over";
  }

  _drawTile(x, y, w, h, hue, sat, alpha, style, glowMult) {
    const ctx = this.ctx;
    if (h <= 0 || alpha <= 0) return;
    const blur = 6 + glowMult * 26;

    if (style === "neon") {
      const r = Math.min(w / 2, 10);
      ctx.save();
      ctx.shadowColor = `hsla(${hue}, ${sat}%, 62%, ${alpha})`;
      ctx.shadowBlur = blur * 1.3;
      ctx.lineWidth = Math.max(1.5, w * 0.14);
      ctx.strokeStyle = `hsla(${hue}, 100%, 72%, ${alpha})`;
      ctx.fillStyle = `hsla(${hue}, ${sat}%, 55%, ${alpha * 0.18})`;
      this._rr(ctx, x, y, w, h, r);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }

    const r = style === "sharp" ? 2 : style === "pill" ? Math.min(w / 2, h / 2) : Math.min(w / 2, 8);
    const grd = ctx.createLinearGradient(0, y, 0, y + h);
    grd.addColorStop(0, `hsla(${hue}, ${sat}%, 70%, ${alpha * 0.15})`);
    grd.addColorStop(1, `hsla(${hue}, ${sat}%, 62%, ${alpha})`);
    ctx.fillStyle = grd;
    ctx.shadowColor = `hsla(${hue}, ${sat}%, 60%, ${alpha})`;
    ctx.shadowBlur = blur;
    this._rr(ctx, x, y, w, h, r);
    ctx.fill();

    if (style !== "sharp") {
      ctx.shadowBlur = 0;
      ctx.fillStyle = `hsla(${hue}, 100%, 84%, ${alpha * 0.6})`;
      this._rr(ctx, x + w * 0.32, y, w * 0.36, h, r * 0.5);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
  }

  _bloom(cx, y, w, hue, sat, glowMult) {
    const ctx = this.ctx;
    const rad = w * (1.1 + glowMult * 1.2);
    const grd = ctx.createRadialGradient(cx, y, 0, cx, y, rad);
    grd.addColorStop(0, `hsla(${hue}, 100%, 72%, ${0.5 + glowMult * 0.45})`);
    grd.addColorStop(0.4, `hsla(${hue}, ${sat}%, 60%, ${0.2 + glowMult * 0.25})`);
    grd.addColorStop(1, `hsla(${hue}, ${sat}%, 55%, 0)`);
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(cx, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  _rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
