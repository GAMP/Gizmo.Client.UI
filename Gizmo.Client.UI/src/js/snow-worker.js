// Grafit New Year mode, the worker half (snow.js is the page half). Everything that moves and everything
// drawn lives here, off the shell's thread, on one canvas handed over by the page (OffscreenCanvas):
//   far flakes; the drifts and icicles (kept in a texture of their own, redrawn about five times a second
//   at rest and every frame while the pointer sweeps, copied each frame only where they are); the garland;
//   mid flakes, snow thrown about, snowballs; near flakes; the storm on the way in; and over it all the
//   frost on the screen's corners (its own texture too, redrawn only when it changes).
// The page tells it where the blocks, pills, popups and tooltips are (ten times a second) and what the
// pointer does; it tells the page where the snowballs are, so a press on one can grab it.
"use strict";

const KINDS = {
  panel: { depth: 30, catch: 0.5 },
  card: { depth: 17, catch: 0.5 },
  bar: { depth: 9, catch: 0.6 },
};
const CELL = 3, TEXW = 1024, ROWS = 128, HMAX = 40, MAXMASK = 8, MAXRECT = 160, GRID = 8;
const SMOOTH = [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((k) => Math.exp(-(k * k) / 8));
const RATE = { far: 7, mid: 4, near: 0.25 };
const AREA = 5, ATLAS = 4, FPS = 60;
const FROST = 1024, HEAT_CELL = 8, MAXSEG = 24, MAXBALLS = 18, GRAVITY = 1600, SHATTER = 950;

let REDUCED = false;
let season = 240, storm = 0, lastStorm = 0, garlandOn = true, gx = 0, gy = 0, speed = 1;
let heat = null, heatW = 0, heatH = 0, heatBuf = null, heatOn = false, heatDirty = false;
let ledges = [], eaves = [], masks = [], curtain = false;
const byId = new Map(), freeRows = [];
const flakes = [], bits = [], balls = [], chunks = [], deep = [];
const mouse = { x: -1e4, y: -1e4, vx: 0, vy: 0, at: 0 };
const hand = { ball: null };
let running = false, paused = true, raf = 0, last = 0, time = 0, cost = 0, nextBallId = 1;
let lastInput = 0, resting = false;
let lastDraw = 0, lastSettle = 0, lastDeco = 0, lastFrost = 0, lastStats = 0, decoDirty = true, frostDirty = true, ballsSent = false;
let dpr = 1, res = 1, vw = 0, vh = 0, rowBuf = new Uint8Array(TEXW);
let solidGrid = null, gridW = 0, gridH = 0;
let canvas = null, gl = null;
for (let i = ROWS - 1; i >= 0; i--) freeRows.push(i);
const rnd = Math.random, now = () => performance.now();

// ---------------------------------------------------------------- pictures drawn once
// sixteen snowflakes, 6-fold: dendrites, ferny ones, plates with stubs, stars with plate tips
function makeAtlas() {
  const C = 96, S = C * ATLAS;
  const cv = new OffscreenCanvas(S, S);
  const g = cv.getContext("2d");
  let seed = 4242;
  const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.strokeStyle = g.fillStyle = "#fff"; g.lineCap = g.lineJoin = "round";
  const hex = (x, y, r, fill) => { g.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + Math.PI / 6; g[i ? "lineTo" : "moveTo"](x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); fill ? g.fill() : g.stroke(); };
  for (let k = 0; k < ATLAS * ATLAS; k++) {
    const type = k % 4, L = C * (0.36 + R() * 0.07), w = 3.6 + R() * 1.6;
    const nb = type === 1 ? 4 + Math.floor(R() * 2) : type === 0 ? 2 + Math.floor(R() * 2) : 1;
    const bl = [];
    for (let i = 0; i < nb; i++) bl.push([0.28 + (i + R() * 0.4) / nb * 0.6, L * (type === 1 ? 0.24 : 0.36) * (1 - i / (nb + 1.5)) * (0.75 + R() * 0.45)]);
    g.save();
    g.translate((k % ATLAS) * C + C / 2, Math.floor(k / ATLAS) * C + C / 2);
    g.shadowColor = "rgba(255,255,255,0.9)"; g.shadowBlur = 3;
    for (let a = 0; a < 6; a++) {
      g.save(); g.rotate(a * Math.PI / 3);
      g.lineWidth = w; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -L); g.stroke();
      g.lineWidth = w * 0.72;
      for (const [t, len] of bl) {
        const y = -L * t;
        for (const s of [-1, 1]) { g.beginPath(); g.moveTo(0, y); g.lineTo(s * len * 0.866, y - len * 0.5); g.stroke(); }
      }
      if (type === 0) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(0, -L * 0.86); g.lineTo(s * L * 0.12, -L * 1.0); g.stroke(); }
      if (type === 3) hex(0, -L, w * 1.7, true);
      g.restore();
    }
    if (type === 2) { g.globalAlpha = 0.5; hex(0, 0, L * 0.36, true); g.globalAlpha = 1; g.lineWidth = w * 0.6; hex(0, 0, L * 0.22, false); }
    if (type === 3) { g.lineWidth = w * 0.6; hex(0, 0, L * 0.2, false); }
    g.beginPath(); g.arc(0, 0, w * 1.2, 0, 7); g.fill();
    g.restore();
  }
  return cv;
}

// a garland bulb, 92 px across: red the halo (two falloffs as in the old shader), green the glass, blue the socket
function makeBulb() {
  const S = 92, img = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = x + 0.5 - S / 2, dy = y + 0.5 - S / 2, d2 = dx * dx + dy * dy;
    const glow = Math.exp(-d2 / 98) * 0.6 + Math.exp(-d2 / 560) * 0.2;
    const e = Math.hypot(dx / 2.2, dy / 3.2), body = 1 - Math.min(1, Math.max(0, (e - 0.75) / 0.55));
    const cx = Math.abs(dx), cy = Math.abs(dy + 3.6);
    const cap = (1 - Math.min(1, Math.max(0, (cx - 1) / 0.6))) * (1 - Math.min(1, Math.max(0, (cy - 0.8) / 0.6)));
    const o = (y * S + x) * 4;
    img[o] = Math.min(255, glow * 255 / 0.8); img[o + 1] = body * 255; img[o + 2] = cap * 255; img[o + 3] = 255;
  }
  return img;
}

// frost for one corner of the screen: ice ferns from the corner, stems along both edges.
// Red: crystals; green: the order they grow in; blue: a haze around them.
function makeFrost(S) {
  let seed = 1234567;
  const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const a = new OffscreenCanvas(S, S);
  const o = new OffscreenCanvas(S, S);
  const ga = a.getContext("2d"), go = o.getContext("2d");
  go.fillStyle = "#fff"; go.fillRect(0, 0, S, S); go.globalCompositeOperation = "darken";
  ga.lineCap = go.lineCap = ga.lineJoin = go.lineJoin = "round";
  const MAXO = S * 1.15;
  let budget = 16000;
  const grey = (v) => { const g = Math.round(Math.max(0, Math.min(1, v)) * 255); return "rgb(" + g + "," + g + "," + g + ")"; };
  const queue = [];
  function fern(x, y, ang, len, w, depth, ord) {
    if (budget-- <= 0 || len < 3) return;
    const step = depth ? 1.6 : 2.2, n = Math.max(2, Math.round(len / step));
    const pts = [[x, y]];
    let px = x, py = y, an = ang, flip = R() < 0.5 ? 1 : -1;
    const curl = (R() - 0.5) * (depth ? 0.035 : 0.016);
    for (let i = 1; i <= n; i++) {
      an += curl + (R() - 0.5) * 0.05;
      px += Math.cos(an) * step; py += Math.sin(an) * step;
      if (px < 0 || py < 0 || px > S * 0.97 || py > S * 0.97) break;
      pts.push([px, py]);
      const t = i / n;
      if (depth < 3 && i % 3 === 0 && i > 2) {
        const barb = len * [0.24, 0.42, 0.5][depth] * (1 - t * 0.7) * (0.55 + R() * 0.9);
        if (depth >= 1 && barb < 4) continue;
        for (const side of [flip, -flip]) if (R() < [0.8, 0.55, 0.35][depth]) queue.push([px, py, an + side * (Math.PI / 3) * (0.8 + R() * 0.35), barb * (side === flip ? 1 : 0.6 + R() * 0.5), w * 0.6, depth + 1, ord + i * step]);
        flip = -flip;
      }
    }
    if (pts.length < 2) return;
    const end = pts[pts.length - 1];
    ga.strokeStyle = "rgba(255,255,255," + [1, 0.72, 0.5, 0.36][depth] + ")";
    ga.lineWidth = w;
    ga.beginPath(); ga.moveTo(pts[0][0], pts[0][1]); for (const p of pts) ga.lineTo(p[0], p[1]); ga.stroke();
    const g = go.createLinearGradient(pts[0][0], pts[0][1], end[0], end[1]);
    g.addColorStop(0, grey(ord / MAXO)); g.addColorStop(1, grey((ord + (pts.length - 1) * step) / MAXO));
    go.strokeStyle = g; go.lineWidth = w + 4;
    go.beginPath(); go.moveTo(pts[0][0], pts[0][1]); for (const p of pts) go.lineTo(p[0], p[1]); go.stroke();
  }
  for (let k = 0; k < 7; k++) queue.push([R() * 6, R() * 6, (6 + k * 12.5 + R() * 6) * Math.PI / 180, S * (0.45 + R() * 0.32), 2.4, 0, 0]);
  for (let k = 0; k < 9; k++) { const t = 0.1 + k / 9 * 0.85 + R() * 0.04; queue.push([t * S, 0, (64 + R() * 52) * Math.PI / 180, S * (0.1 + R() * 0.14) * (1.15 - t * 0.6), 1.9, 0, t * S * 0.8]); }
  for (let k = 0; k < 9; k++) { const t = 0.1 + k / 9 * 0.85 + R() * 0.04; queue.push([0, t * S, (-26 + R() * 52) * Math.PI / 180, S * (0.1 + R() * 0.14) * (1.15 - t * 0.6), 1.9, 0, t * S * 0.8]); }
  for (let q = 0; q < queue.length && budget > 0; q++) fern(...queue[q]);
  const soft = new OffscreenCanvas(S, S);
  const gs = soft.getContext("2d");
  gs.filter = "blur(1.2px)"; gs.globalAlpha = 0.75; gs.drawImage(a, 0, 0);
  gs.filter = "none"; gs.globalAlpha = 1; gs.drawImage(a, 0, 0);
  const haze = new OffscreenCanvas(S, S);
  const gh = haze.getContext("2d");
  gh.filter = "blur(18px)"; gh.drawImage(a, 0, 0); gh.drawImage(a, 0, 0); gh.drawImage(a, 0, 0);
  const A = gs.getImageData(0, 0, S, S).data, O = go.getImageData(0, 0, S, S).data, Z = gh.getImageData(0, 0, S, S).data;
  const out = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) { out[i * 4] = A[i * 4 + 3]; out[i * 4 + 1] = O[i * 4]; out[i * 4 + 2] = Z[i * 4 + 3]; out[i * 4 + 3] = 255; }
    return out;
}

// ---------------------------------------------------------------- shaders
const HEAD = `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
  vec2 px2(float dpr, float vhpx) { return vec2(gl_FragCoord.x, vhpx - gl_FragCoord.y) / dpr; }
  uniform vec4 u_mask[${MAXMASK}]; uniform int u_nmask;
  bool masked(vec2 p) { for (int i = 0; i < ${MAXMASK}; i++) { if (i >= u_nmask) break; vec4 m = u_mask[i]; if (p.x >= m.x && p.y >= m.y && p.x <= m.z && p.y <= m.w) return true; } return false; }`;
const BOX_VS = `#version 300 es
  layout(location = 0) in vec2 a_q; uniform vec4 u_box; uniform vec2 u_view;
  void main() { vec2 p = mix(u_box.xy, u_box.zw, a_q); gl_Position = vec4(p.x / u_view.x * 2.0 - 1.0, 1.0 - p.y / u_view.y * 2.0, 0.0, 1.0); }`;
const SNOW_FS = `#version 300 es
  precision highp float;
  uniform vec4 u_rect; uniform float u_rad, u_row, u_cells, u_cell, u_dpr, u_vhpx, u_time, u_seed;
  uniform sampler2D u_hm; out vec4 o;
  ${HEAD}
  float sdr(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
  float vnoise(float x) { float i = floor(x), f = fract(x); return mix(hash(vec2(i, u_seed)), hash(vec2(i + 1.0, u_seed)), f * f * (3.0 - 2.0 * f)); }
  float hAt(float x) { float c = clamp((x - u_rect.x) / u_cell, 0.0, u_cells - 1.0); return texture(u_hm, vec2((c + 0.5) / ${TEXW}.0, u_row)).r * ${HMAX}.0; }
  void main() {
    vec2 p = px2(u_dpr, u_vhpx);
    if (masked(p)) discard;
    vec2 b = u_rect.zw * 0.5, c = u_rect.xy + b;
    float r = min(u_rad, min(b.x, b.y)), px = 1.0 / u_dpr;
    float d = sdr(p - c, b, r);
    if (d < -1.0) discard;
    vec2 n = normalize(vec2(sdr(p - c + vec2(0.5, 0.0), b, r) - sdr(p - c - vec2(0.5, 0.0), b, r),
                            sdr(p - c + vec2(0.0, 0.5), b, r) - sdr(p - c - vec2(0.0, 0.5), b, r)) + 1e-6);
    float up = -n.y, hold = smoothstep(0.3, 0.85, up), raw = hAt(p.x);
    float h = raw * hold * (0.92 + 0.16 * vnoise(p.x * 0.03)) + ((vnoise(p.x * 0.5) - 0.5) * 1.1 + (vnoise(p.x * 0.13 + 3.0) - 0.5) * 2.2) * smoothstep(1.0, 6.0, raw);
    float a = (1.0 - smoothstep(h - px, h + px, d)) * smoothstep(-0.8 - px, -0.8 + px, d) * smoothstep(0.25, 0.9, h);
    if (a <= 0.0) discard;
    float s = clamp(d / max(h, 0.6), 0.0, 1.0);
    vec3 col = mix(vec3(0.58, 0.68, 0.86), vec3(0.91, 0.95, 1.0), smoothstep(0.0, 0.45, s));
    col = mix(col, vec3(1.0), smoothstep(0.4, 0.9, s));
    col *= 0.98 + 0.04 * n2(p * 0.42 + u_seed);
    vec2 gc = floor(p / 5.0), gp = (gc + vec2(hash(gc + 3.1), hash(gc + 7.7))) * 5.0;
    float gh = hash(gc + u_seed);
    float gli = gh > 0.86 ? (1.0 - smoothstep(0.0, 1.3, length(p - gp))) * (0.4 + 0.6 * sin(u_time * 1.7 + gh * 60.0)) : 0.0;
    col += 0.65 * max(gli, 0.0) * smoothstep(0.3, 0.75, s);
    o = vec4(col * a, a);
  }`;
const ICICLE_FS = `#version 300 es
  precision highp float;
  uniform vec4 u_rect; uniform float u_rad, u_dpr, u_vhpx, u_grow, u_seed, u_time; out vec4 o;
  ${HEAD}
  void main() {
    vec2 p = px2(u_dpr, u_vhpx);
    if (masked(p)) discard;
    float bottom = u_rect.y + u_rect.w, x0 = u_rect.x + u_rad * 0.85, x1 = u_rect.x + u_rect.z - u_rad * 0.85;
    if (p.x < x0 || p.x > x1) discard;
    float y = p.y - bottom, edge = smoothstep(0.0, 10.0, min(p.x - x0, x1 - p.x));
    float rim = (1.0 - smoothstep(0.4, 2.0, abs(y + 0.4))) * 0.5 * u_grow * edge;
    float cw = 12.0, ci = floor((p.x - x0) / cw), h = hash(vec2(ci, u_seed));
    float len = h > 0.42 ? mix(3.0, 21.0, pow(hash(vec2(ci, u_seed + 3.1)), 1.7)) * u_grow * edge : 0.0;
    float cx = x0 + (ci + 0.3 + 0.4 * hash(vec2(ci, u_seed + 7.0))) * cw;
    float w0 = mix(1.5, 3.0, hash(vec2(ci, u_seed + 11.0))) * (0.55 + 0.45 * u_grow);
    float t = clamp(y / max(len, 0.01), 0.0, 1.0), half_ = w0 * pow(1.0 - t, 1.15) + 0.2;
    float dx = p.x - cx - sin(t * 2.6 + h * 6.0) * 0.35;
    float inside = (y >= -0.6 && y <= len && len > 0.5) ? 1.0 - smoothstep(half_ - 0.55, half_ + 0.55, abs(dx)) : 0.0;
    float hl = 1.0 - smoothstep(0.0, half_ * 0.9, abs(dx + half_ * 0.35));
    vec3 body = mix(vec3(0.62, 0.78, 0.98), vec3(1.0), hl * 0.85);
    float a = inside * (0.42 + 0.45 * hl) * (1.0 - 0.3 * t);
    float tip = len > 7.0 ? (1.0 - smoothstep(0.0, 1.6, length(vec2(dx, y - len + 0.6)))) * (0.55 + 0.45 * sin(u_time * 1.2 + h * 40.0)) : 0.0;
    float A = min(1.0, max(a, rim) + tip * 0.6);
    if (A <= 0.002) discard;
    o = vec4(body * a + vec3(0.9, 0.96, 1.0) * rim * (1.0 - a) + vec3(1.0) * tip * 0.9, A);
  }`;
// the garland's wire: one sagging segment per draw, in a thin box around it
const WIRE_FS = `#version 300 es
  precision highp float;
  uniform vec4 u_seg; uniform float u_sag, u_dpr, u_vhpx; out vec4 o;
  ${HEAD}
  void main() {
    vec2 p = px2(u_dpr, u_vhpx);
    if (masked(p)) discard;
    float t = clamp((p.x - u_seg.x) / max(u_seg.z - u_seg.x, 1.0), 0.0, 1.0);
    float wy = mix(u_seg.y, u_seg.w, t) + u_sag * 4.0 * t * (1.0 - t);
    float a = (1.0 - smoothstep(0.3, 1.0, abs(p.y - wy))) * 0.8;
    if (a <= 0.01) discard;
    o = vec4(vec3(0.07, 0.1, 0.08) * a, a);
  }`;
// a bulb of the garland with its socket and its warm halo
const BULB_VS = `#version 300 es
  layout(location = 0) in vec2 a_q; layout(location = 1) in vec4 a_a;
  uniform vec2 u_view; out vec2 v_d; flat out float v_c, v_i;
  void main() {
    vec2 d = (a_q * 2.0 - 1.0) * 46.0;
    v_d = d; v_c = a_a.z; v_i = a_a.w;
    vec2 p = a_a.xy + d;
    gl_Position = vec4(p.x / u_view.x * 2.0 - 1.0, 1.0 - p.y / u_view.y * 2.0, 0.0, 1.0);
  }`;
// the bulb is a sprite drawn once (red: halo, green: glass, blue: socket); here it is only tinted
const BULB_FS = `#version 300 es
  precision highp float;
  in vec2 v_d; flat in float v_c, v_i; uniform float u_time, u_dpr, u_vhpx; uniform sampler2D u_sprite; out vec4 o;
  ${HEAD}
  void main() {
    vec4 s = texture(u_sprite, v_d / 92.0 + 0.5);
    if (s.r + s.g + s.b < 0.004) discard;
    if (masked(px2(u_dpr, u_vhpx))) discard;
    float h = hash(vec2(v_i, 3.7));
    vec3 c = h < 0.3 ? vec3(1.0, 0.66, 0.24) : h < 0.55 ? vec3(1.0, 0.86, 0.6) : h < 0.78 ? vec3(1.0, 0.34, 0.24) : vec3(1.0, 0.78, 0.32);
    float tw = 0.6 + 0.4 * sin(u_time * (0.45 + h * 1.0) + h * 40.0) + 0.45 * pow(max(0.0, sin(u_time * 0.8 - v_i * 0.45)), 10.0);
    vec3 col = c * s.r * 0.8 * tw + mix(c, vec3(1.0), 0.6) * s.g * min(1.0, tw + 0.2) + vec3(0.1, 0.12, 0.1) * s.b * (1.0 - s.g);
    o = vec4(col, clamp(max(s.g * 0.95, s.b * 0.9) + s.r * 0.08 * tw, 0.0, 1.0));
  }`;
// the snowstorm we fly through after sign-in: a winter night full of blowing snow that hides the
// interface entirely, lighter in the middle where we are heading; at the end it parts from the middle
// outwards along a ragged edge (u_open 0..1) and lets the shell through
const BLIZZ_FS = `#version 300 es
  precision highp float;
  uniform float u_level, u_open, u_time, u_dpr, u_vhpx; uniform vec2 u_view; out vec4 o;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
  void main() {
    vec2 p = vec2(gl_FragCoord.x, u_vhpx - gl_FragCoord.y) / u_dpr;
    vec2 q = (p - u_view * vec2(0.5, 0.45)) / u_view.y;
    float r = length(q * vec2(0.82, 1.0));
    vec2 w = p / u_view.y * 1.4 + vec2(-u_time * 1.1, u_time * 0.15);
    float cloud = 0.55 * n2(w) + 0.3 * n2(w * 2.1 + 5.0) + 0.15 * n2(w * 4.3 + 9.0);
    vec3 night = mix(vec3(0.16, 0.25, 0.4), vec3(0.035, 0.06, 0.12), smoothstep(0.0, 0.95, r));
    vec3 c = mix(night, vec3(0.6, 0.7, 0.84), cloud * cloud * 0.75);
    float rag = (n2(q * 7.0 + u_time * 0.6) - 0.5) * 0.22 + (n2(q * 19.0) - 0.5) * 0.06;
    float hole = u_open * 1.55 - 0.2 + rag * u_open;
    float a = smoothstep(hole - 0.14, hole + 0.03, r);
    float rim = (1.0 - smoothstep(0.0, 0.1, abs(r - hole))) * u_open * (1.0 - u_open) * 1.6;
    c = mix(c, vec3(0.92, 0.96, 1.0), clamp(rim, 0.0, 1.0) * 0.6);
    a = clamp(a + rim * 0.4, 0.0, 1.0) * u_level;
    if (a <= 0.004) discard;
    o = vec4(c * a, a);
  }`;
// a snowball, drawn clean: bright white with a soft cool shadow, a hint of a rim and a few glints;
// u_rough > 1 makes a broken chunk
const BALL_FS = `#version 300 es
  precision highp float;
  uniform vec4 u_ball; uniform float u_ground, u_dpr, u_vhpx, u_alpha, u_seed, u_rough, u_time; out vec4 o;
  ${HEAD}
  const vec3 KEY = vec3(-0.45, -0.75, 0.5);
  vec4 over(vec4 dst, vec3 c, float a) { return vec4(c * a + dst.rgb * (1.0 - a), a + dst.a * (1.0 - a)); }
  void main() {
    vec2 p = px2(u_dpr, u_vhpx);
    if (masked(p)) discard;
    vec2 c = u_ball.xy, d = p - c;
    float r = u_ball.z, roll = u_ball.w;
    vec4 col = vec4(0.0);
    if (u_ground > 0.5) { vec2 q = (p - vec2(c.x, c.y + r * 0.98)) / vec2(r * 1.0, r * 0.16); col = over(col, vec3(0.03, 0.05, 0.12), 0.42 * exp(-dot(q, q) * 1.8)); }
    float th = atan(d.y, d.x) - roll, k = u_rough > 1.5 ? 6.0 * u_rough : 1.0;
    float R = r * (1.0 + k * (0.012 * sin(3.0 * th + u_seed) + 0.008 * sin(5.0 * th + u_seed * 1.7) + 0.004 * sin(9.0 * th + u_seed * 2.3)));
    float inside = 1.0 - smoothstep(R - 1.0, R + 0.5, length(d));
    if (inside > 0.0) {
      vec2 nxy = d / R; float z = sqrt(max(0.0, 1.0 - dot(nxy, nxy)));
      float l = dot(normalize(vec3(nxy, z)), normalize(KEY));
      vec3 snow = mix(vec3(0.66, 0.75, 0.9), vec3(1.0, 1.0, 0.99), smoothstep(-0.35, 0.85, l));
      snow = mix(snow, vec3(0.56, 0.65, 0.84), smoothstep(0.5, 1.0, nxy.y) * (1.0 - z) * 0.8);
      snow += vec3(0.35, 0.45, 0.6) * pow(1.0 - z, 4.0) * smoothstep(0.0, 0.6, -nxy.y) * 0.35;
      float cr = cos(roll), sr = sin(roll);
      vec2 q = vec2(cr * d.x + sr * d.y, -sr * d.x + cr * d.y) / r;
      snow *= 0.985 + 0.03 * n2(q * 5.0 + u_seed);
      vec2 gc = floor(q * 13.0); float gh = hash(gc + u_seed);
      float gl = gh > 0.95 ? 1.0 - smoothstep(0.0, 0.3, length(fract(q * 13.0) - 0.5)) : 0.0;
      snow += vec3(1.0) * gl * smoothstep(0.3, 0.9, l) * (0.55 + 0.45 * sin(u_time * 2.4 + gh * 40.0)) * 0.6;
      col = over(col, snow, inside);
    }
    if (col.a <= 0.002) discard;
    o = col * u_alpha;
  }`;
const FLAKE_VS = `#version 300 es
  layout(location = 0) in vec2 a_q; layout(location = 1) in vec4 a_a; layout(location = 2) in vec4 a_b;
  uniform vec2 u_view; out vec2 v_uv; out float v_alpha, v_blur;
  void main() {
    vec2 l = (a_q * 2.0 - 1.0) * 0.5 * a_a.z; l.x *= a_b.y;
    float c = cos(a_b.x), s = sin(a_b.x);
    vec2 p = a_a.xy + vec2(c * l.x - s * l.y, s * l.x + c * l.y);
    vec2 cell = vec2(mod(a_b.z, ${ATLAS}.0), floor(a_b.z / ${ATLAS}.0));
    v_uv = (cell + a_q) / ${ATLAS}.0; v_alpha = a_a.w; v_blur = a_b.w;
    gl_Position = vec4(p.x / u_view.x * 2.0 - 1.0, 1.0 - p.y / u_view.y * 2.0, 0.0, 1.0);
  }`;
const FLAKE_FS = `#version 300 es
  precision highp float; in vec2 v_uv; in float v_alpha, v_blur; uniform sampler2D u_atlas; uniform float u_dpr, u_vhpx; out vec4 o;
  ${HEAD}
  void main() { if (masked(px2(u_dpr, u_vhpx))) discard; float a = texture(u_atlas, v_uv, v_blur).a * v_alpha; if (a <= 0.004) discard; o = vec4(vec3(0.95, 0.975, 1.0) * a, a); }`;
const FROST_FS = `#version 300 es
  precision highp float;
  uniform vec2 u_size, u_hsize; uniform float u_dpr, u_vhpx, u_grow, u_top, u_bottom;
  uniform sampler2D u_frost, u_heat; out vec4 o;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
  void main() {
    vec2 p = vec2(gl_FragCoord.x, u_vhpx - gl_FragCoord.y) / u_dpr;
    bool right = p.x > u_size.x * 0.5, low = p.y > u_size.y * 0.5;
    vec2 m = vec2(right ? u_size.x - p.x : p.x, low ? u_size.y - p.y : p.y);
    float scale = low ? u_bottom : u_top;
    float e = min(min(p.x, u_size.x - p.x), min(p.y, u_size.y - p.y));
    vec2 uv = m / scale;
    if (max(uv.x, uv.y) >= 1.0 && e > 64.0) discard;
    float cornerness = 1.0 - smoothstep(0.0, scale * 0.85, length(m));
    if (right != low) uv = uv.yx;
    float corner = (right ? 1.0 : 0.0) + (low ? 2.0 : 0.0);
    vec4 f = max(uv.x, uv.y) < 1.0 ? texture(u_frost, uv) : vec4(0.0, 1.0, 0.0, 0.0);
    float front = u_grow * (0.84 + 0.32 * n2(p * 0.012 + corner * 17.0));
    float grown = 1.0 - smoothstep(front - 0.06, front, f.g);
    float melt = 1.0 - smoothstep(0.1, 0.7, texture(u_heat, p / u_hsize).r);
    float lace = f.r * grown;
    float mist = f.b * 0.28 * smoothstep(front + 0.02, front - 0.2, f.g + 0.05);
    float haze = (1.0 - smoothstep(0.0, 6.0 + 54.0 * cornerness, e)) * (0.08 + 0.22 * cornerness) * u_grow;
    float a = clamp((lace * 0.5 + mist + haze) * melt, 0.0, 0.85);
    if (a <= 0.003) discard;
    o = vec4(mix(vec3(0.76, 0.87, 1.0), vec3(1.0), smoothstep(0.2, 0.9, lace)) * a, a);
  }`;


// a cached layer is copied onto the frame through these rectangles only; the stencil keeps a pixel
// that two rectangles share from being copied twice
const BLIT_VS = `#version 300 es
  layout(location = 0) in vec2 a_q; layout(location = 1) in vec4 a_r; uniform vec2 u_view;
  void main() { vec2 p = mix(a_r.xy, a_r.zw, a_q); gl_Position = vec4(p.x / u_view.x * 2.0 - 1.0, 1.0 - p.y / u_view.y * 2.0, 0.0, 1.0); }`;
const BLIT_FS = `#version 300 es
  precision highp float; uniform sampler2D u_tex; out vec4 o;
  void main() { vec4 c = texelFetch(u_tex, ivec2(gl_FragCoord.xy), 0); if (c.a <= 0.002) discard; o = c; }`;

// ---------------------------------------------------------------- GL
let P = {}, T = {}, quad, inst, rectBuf, boxVao, flakeVao, blitVao, fbDeco, fbFrost;
const data = new Float32Array(8 * 4096), maskData = new Float32Array(MAXMASK * 4), rects = new Float32Array(MAXRECT * 4);

function prog(vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name.replace(/\[0\]$/, "")] = gl.getUniformLocation(p, name); }
  return { p, u };
}
function tex(unit) { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + (unit || 0)); gl.bindTexture(gl.TEXTURE_2D, t); return t; }
function params(min) {
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min || gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}
function attrib(vao, buf, loc, size, stride, off, divisor) {
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off);
  if (divisor) gl.vertexAttribDivisor(loc, divisor);
}

function setup(c) {
  canvas = c;
  gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: true, powerPreference: "low-power", preserveDrawingBuffer: false });
  if (!gl) return false;
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  P = {
    flake: prog(FLAKE_VS, FLAKE_FS), snow: prog(BOX_VS, SNOW_FS), icicle: prog(BOX_VS, ICICLE_FS), wire: prog(BOX_VS, WIRE_FS),
    bulb: prog(BULB_VS, BULB_FS), ball: prog(BOX_VS, BALL_FS), blizz: prog(BOX_VS, BLIZZ_FS), frost: prog(BOX_VS, FROST_FS), blit: prog(BLIT_VS, BLIT_FS),
  };
  quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  inst = gl.createBuffer();
  rectBuf = gl.createBuffer();
  boxVao = gl.createVertexArray(); attrib(boxVao, quad, 0, 2, 0, 0);
  flakeVao = gl.createVertexArray(); attrib(flakeVao, quad, 0, 2, 0, 0); attrib(flakeVao, inst, 1, 4, 32, 0, 1); attrib(flakeVao, inst, 2, 4, 32, 16, 1);
  blitVao = gl.createVertexArray(); attrib(blitVao, quad, 0, 2, 0, 0); attrib(blitVao, rectBuf, 1, 4, 16, 0, 1);
  gl.bindVertexArray(null);
  T.atlas = tex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, makeAtlas()); gl.generateMipmap(gl.TEXTURE_2D); params(gl.LINEAR_MIPMAP_LINEAR);
  T.hm = tex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, TEXW, ROWS, 0, gl.RED, gl.UNSIGNED_BYTE, null); params();
  T.sprite = tex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 92, 92, 0, gl.RGBA, gl.UNSIGNED_BYTE, makeBulb()); params();
  T.frost = tex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, FROST, FROST, 0, gl.RGBA, gl.UNSIGNED_BYTE, makeFrost(FROST)); gl.generateMipmap(gl.TEXTURE_2D); params(gl.LINEAR_MIPMAP_LINEAR);
  T.heat = tex();
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  return true;
}

// a layer drawn now and then and copied onto every frame
function target(old) {
  if (old) { gl.deleteTexture(old.tex); gl.deleteFramebuffer(old.fb); }
  const t = tex();
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, canvas.width, canvas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex: t, fb };
}

function resize(w, h, d) {
  vw = w; vh = h; dpr = d || 1;
  res = Math.min(dpr, 1.25);
  canvas.width = Math.round(vw * res); canvas.height = Math.round(vh * res);
  fbDeco = target(fbDeco); fbFrost = target(fbFrost);
  decoDirty = frostDirty = true;
  viewVersion++;
  for (const L of ledges) L.rad = -1;
  gridW = Math.ceil(vw / GRID); gridH = Math.ceil(vh / GRID);
  solidGrid = new Uint8Array(gridW * gridH);
  const hw = Math.ceil(vw / HEAT_CELL), hh = Math.ceil(vh / HEAT_CELL);
  if (heat && hw === heatW && hh === heatH) return;
  heatW = hw; heatH = hh;
  heat = new Float32Array(heatW * heatH); heatBuf = new Uint8Array(heatW * heatH);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T.heat);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, heatW, heatH, 0, gl.RED, gl.UNSIGNED_BYTE, heatBuf); params();
}

// ---------------------------------------------------------------- frost heat
function warmAlong(x0, y0, x1, y1) {
  if (!heat) return;
  const bottom = Math.max(220, Math.min(460, vh * 0.38)), reach = bottom + 40;
  const near = (x, y) => Math.min(x, vw - x) < 70 || Math.min(y, vh - y) < 70 || Math.hypot(Math.min(x, vw - x), Math.min(y, vh - y)) < reach;
  if (!near(x0, y0) && !near(x1, y1)) return;
  const R = 4, len = Math.hypot(x1 - x0, y1 - y0), steps = Math.max(1, Math.ceil(len / 6));
  for (let s = 0; s <= steps; s++) {
    const cx = (x0 + (x1 - x0) * s / steps) / HEAT_CELL, cy = (y0 + (y1 - y0) * s / steps) / HEAT_CELL;
    for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(heatH - 1, Math.ceil(cy + R)); y++) {
      for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(heatW - 1, Math.ceil(cx + R)); x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / R;
        if (d < 1) { const i = y * heatW + x; heat[i] = Math.min(1, heat[i] + 0.22 * (1 - d * d)); }
      }
    }
  }
  heatOn = heatDirty = true;
}

function cool(dt) {
  if (!heatOn) return;
  const k = Math.exp(-dt / 5);
  let any = false;
  for (let i = 0; i < heat.length; i++) { const v = heat[i]; if (v > 0.003) { heat[i] = v * k; any = true; } else if (v) heat[i] = 0; }
  heatOn = any; heatDirty = true;
}

// ---------------------------------------------------------------- the page's layout
// ledges keep their id while their element (or one put in its place) is there, so their snow stays
function layout(m) {
  const seen = new Set(), t = now();
  for (const d of m.ledges) {
    seen.add(d.id);
    let L = byId.get(d.id);
    if (!L) {
      if (!freeRows.length || !KINDS[d.kind]) continue;
      L = { id: d.id, kind: d.kind, k: KINDS[d.kind], row: freeRows.pop(), n: 0, h: null, cap: null, w: 0, rad: -1, rect: null, seed: rnd() * 100, dirty: true, live: false, active: true, prefill: Math.min(0.85, season / 360), born: t };
      byId.set(d.id, L);
    }
    if (!L.live || !L.rect || L.rect.left !== d.x || L.rect.top !== d.y) decoDirty = true;
    L.live = true;
    if (Math.abs(d.w - L.w) > 0.5 || Math.abs(d.rad - L.rad) > 0.5) shape(L, d.w, d.rad);
    L.rect = { left: d.x, top: d.y, right: d.x + d.w, bottom: d.y + d.h, width: d.w, height: d.h };
    L.cx0 = d.cx0; L.cy0 = d.cy0 - L.k.depth * 1.7; L.cx1 = d.cx1; L.cy1 = d.cy1;
  }
  for (const L of byId.values()) if (!seen.has(L.id) && L.live) { L.live = false; decoDirty = true; }
  for (const id of m.drop || []) { const L = byId.get(id); if (L) { freeRows.push(L.row); byId.delete(id); } }
  ledges = [...byId.values()];
  const ek = JSON.stringify(m.eaves);
  if (ek !== layout.eaves) { layout.eaves = ek; decoDirty = true; }
  eaves = m.eaves.map((e) => ({ seed: e.seed, rad: e.rad, rect: { left: e.x, top: e.y, right: e.x + e.w, bottom: e.y + e.h, width: e.w, height: e.h } }));
  const mk = JSON.stringify(m.masks);
  if (mk !== layout.masks) { layout.masks = mk; decoDirty = true; maskVersion++; }
  masks = m.masks;
  curtain = !!m.curtain;
  // a flake inside a block or a pill is behind it: a coarse grid answers "inside?" at once
  if (solidGrid) {
    solidGrid.fill(0);
    const mark = (r) => {
      const x0 = Math.max(0, Math.ceil(r.left / GRID - 0.5)), x1 = Math.min(gridW - 1, Math.floor(r.right / GRID - 0.5));
      const y0 = Math.max(0, Math.ceil(r.top / GRID - 0.5)), y1 = Math.min(gridH - 1, Math.floor(r.bottom / GRID - 0.5));
      for (let y = y0; y <= y1; y++) solidGrid.fill(1, y * gridW + x0, y * gridW + x1 + 1);
    };
    for (const L of ledges) if (L.live) mark(L.rect);
    for (const E of eaves) mark(E.rect);
  }
  if (REDUCED) requestRender();
}
const inSolid = (x, y) => { const gx = (x / GRID) | 0, gy = (y / GRID) | 0; return gx >= 0 && gy >= 0 && gx < gridW && gy < gridH && solidGrid[gy * gridW + gx] === 1; };
const inMask = (x, y) => { for (const m of masks) if (x >= m[0] && y >= m[1] && x <= m[2] && y <= m[3]) return true; return false; };

function shape(L, w, rad) {
  const n = Math.min(TEXW, Math.max(4, Math.ceil(w / CELL) + 1));
  const old = L.h, oldN = L.n;
  L.n = n; L.w = w; L.rad = rad; L.cell = w / (n - 1);
  L.h = new Float32Array(n);
  L.cap = new Float32Array(n);
  if (old) for (let i = 0; i < n; i++) L.h[i] = old[Math.min(oldN - 1, Math.round(i * (oldN - 1) / (n - 1)))];
  const prefill = old ? 0 : L.prefill;
  if (prefill > 0) L.target = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = i * L.cell, dx = Math.min(x, w - x);
    const up = dx >= rad ? 1 : Math.sqrt(Math.max(0, rad * rad - (rad - dx) * (rad - dx))) / Math.max(rad, 1);
    const hold = up <= 0.3 ? 0 : up >= 0.85 ? 1 : ((up - 0.3) / 0.55) ** 2 * (3 - 2 * (up - 0.3) / 0.55);
    const mound = 0.5 + 0.5 * (0.5 * Math.sin(x / 61 + L.seed) + 0.3 * Math.sin(x / 157 + L.seed * 1.7) + 0.2 * Math.sin(x / 29 + L.seed * 3.1));
    L.cap[i] = L.k.depth * hold * (0.25 + 0.75 * Math.pow(mound, 1.5)) * (0.85 + 0.3 * (x / w));
    if (prefill > 0) L.target[i] = L.cap[i] * prefill * (0.75 + 0.25 * rnd());
  }
  L.dirty = L.active = true;
}

// a new block's snow settles in over a second and a half, after the block has appeared and any storm is over
function growIn(dt) {
  const t = now();
  if (blizz.on || blizz.out > 0 || t < blizz.calmAt) return;
  for (const L of ledges) {
    if (!L.target || !L.h || t - L.born < 600) continue;
    L.growT = (L.growT || 0) + dt;
    const k = Math.min(1, dt * 2.5);
    for (let i = 0; i < L.n; i++) { const d = L.target[i] - L.h[i]; if (d > 0) L.h[i] += d * k; }
    L.dirty = L.active = true;
    if (L.growT > 1.6) L.target = null;
  }
}

const topOf = (L, x) => { const dx = Math.min(x - L.rect.left, L.rect.right - x), rad = L.rad; return L.rect.top + (dx >= rad ? 0 : rad - Math.sqrt(Math.max(0, rad * rad - (rad - dx) * (rad - dx)))); };
const cellOf = (L, x) => Math.round((x - L.rect.left) / L.cell);
const snowAt = (L, x) => { const i = cellOf(L, x); return i >= 0 && i < L.n ? L.h[i] : 0; };

function deposit(L, x, area) {
  const i = cellOf(L, x), sig = Math.max(1.2, Math.min(9, area / 7)), span = Math.ceil(sig * 2.5);
  let sum = 0;
  for (let k = -span; k <= span; k++) sum += Math.exp(-(k * k) / (2 * sig * sig));
  for (let k = -span; k <= span; k++) { const j = i + k; if (j >= 0 && j < L.n) L.h[j] += area * Math.exp(-(k * k) / (2 * sig * sig)) / sum / L.cell; }
  L.dirty = L.active = true;
}

// the drift slumps where it is too steep and sheds what its block cannot hold; a calm drift sleeps
function settle(L) {
  const h = L.h, cap = L.cap, n = L.n, lim = 0.8;
  let moved = false;
  for (let i = 0; i < n - 1; i++) {
    const d = h[i] - h[i + 1];
    if (d > lim) { const m = (d - lim) * 0.3; h[i] -= m; h[i + 1] += m; moved = true; }
    else if (d < -lim) { const m = (-d - lim) * 0.3; h[i + 1] -= m; h[i] += m; moved = true; }
  }
  for (let i = 0; i < n; i++) {
    if (h[i] <= cap[i] + 0.01) continue;
    const extra = h[i] - cap[i], toward = i < n / 2 ? -1 : 1, j = i + toward;
    h[i] = cap[i];
    moved = true;
    if (j >= 0 && j < n && cap[j] > 0.2) h[j] += extra;
    else if (L.rect && rnd() < extra * 0.15) {
      const x = L.rect.left + i * L.cell;
      bits.push(bit(x, topOf(L, x) - 1, toward * (10 + rnd() * 30), 5 + rnd() * 20, 9 + rnd() * 4, true));
    }
  }
  if (moved) L.dirty = true; else L.active = false;
}

// ---------------------------------------------------------------- flakes and bits
const flakeOf = (o) => Object.assign({ ang: rnd() * 6.283, spin: (rnd() - 0.5) * 1.4, tum: rnd() * 6.283, tumv: 0.5 + rnd() * 1.5, idx: Math.floor(rnd() * ATLAS * ATLAS), blur: 0 }, o);
function spawn(layer, y) {
  const near = layer === "near", far = layer === "far";
  flakes.push(flakeOf({ layer, x: rnd() * (vw + 240) - 120, y: y === undefined ? (near ? -40 : -12) : y,
    size: far ? 5 + rnd() * 3 : near ? 22 + rnd() * 12 : 13 + rnd() * 8,
    a: far ? 0.4 + rnd() * 0.25 : near ? 0.72 + rnd() * 0.2 : 0.85 + rnd() * 0.15,
    vy: far ? 10 + rnd() * 5 : near ? 34 + rnd() * 12 : 18 + rnd() * 8,
    vx: 0, sw: far ? 4 : near ? 18 : 9, sf: 0.25 + rnd() * 0.45, ph: rnd() * 6.3 }));
}
function bit(x, y, vx, vy, size, clump, extra) { return flakeOf(Object.assign({ x, y, vx, vy, size, a: 0.95, clump, life: clump ? 9 : 0.5 + rnd() * 0.8 }, extra)); }

function landing(x, y0, y1) {
  for (const L of ledges) {
    if (!L.live || x < L.rect.left || x > L.rect.right || x < L.cx0 || x > L.cx1) continue;
    const top = topOf(L, x) - snowAt(L, x);
    if (y0 < top && y1 >= top) return L;
  }
  return null;
}

function swirl(o, dt) {
  if (storm <= 0) return;
  const dx = o.x - gx, dy = o.y - gy, d = Math.hypot(dx, dy) + 70;
  const k = 300 * storm * storm * Math.min(1, 560 / d);
  o.x += (-dy / d * k + Math.sin(o.y * 0.011 + time * 1.3) * 55 * storm) * dt;
  o.y += (dx / d * k * 0.8 - 36 * storm) * dt;
}

const windAt = (t) => 9 * Math.sin(t * 0.045) + 5 * Math.sin(t * 0.11 + 1.7) + 3 * Math.sin(t * 0.31 + 0.4);

function stepFlakes(dt) {
  const wind = windAt(time);
  if (!REDUCED && now() - lastInput < 600000) for (const layer in RATE) { let want = RATE[layer] * dt * (vw / 1920); while (want > 0) { if (rnd() < want) spawn(layer); want -= 1; } }
  const gust = now() - mouse.at < 120 && !hand.ball;
  let w = 0;
  for (let k = 0; k < flakes.length; k++) {
    const f = flakes[k], depth = f.layer === "far" ? 0.5 : f.layer === "near" ? 1.8 : 1;
    if (gust) { const dx = f.x - mouse.x, dy = f.y - mouse.y, d2 = dx * dx + dy * dy; if (d2 < 12100) { const fl = 1 - Math.sqrt(d2) / 110; f.vx += (mouse.vx * 0.5 - f.vx) * fl * 0.25; } }
    f.vx *= 1 - Math.min(1, 1.6 * dt);
    const y0 = f.y;
    f.x += (wind * depth + Math.sin(time * f.sf + f.ph) * f.sw + f.vx) * dt;
    f.y += f.vy * dt * (1 - 0.6 * storm);
    f.ang += f.spin * dt; f.tum += f.tumv * dt;
    if (storm > 0) swirl(f, dt);
    if (f.layer === "mid") { const L = landing(f.x, y0, f.y); if (L && rnd() < L.k.catch) { deposit(L, f.x, AREA * speed); continue; } }
    if (f.y > vh + 50 || f.x < -160 || f.x > vw + 160) continue;
    flakes[w++] = f;
  }
  flakes.length = w;
  w = 0;
  for (let k = 0; k < bits.length; k++) {
    const b = bits[k], y0 = b.y;
    b.ang += b.spin * dt; b.tum += b.tumv * dt;
    if (b.glitter) {
      b.vy += 18 * dt; b.vx *= 1 - Math.min(1, 1.2 * dt); b.vy *= 1 - Math.min(1, 1.2 * dt);
      b.x += b.vx * dt; b.y += b.vy * dt; swirl(b, dt); b.life -= dt;
      b.a = Math.min(1, b.life / 1.5) * (0.35 + 0.65 * Math.max(0, Math.sin(time * 7 + b.ph * 6.283)));
      if (b.life > 0) bits[w++] = b;
      continue;
    }
    b.vy += (b.globe ? 55 : b.clump ? 900 : 150) * dt;
    b.vx *= 1 - Math.min(1, (b.globe ? 1.6 : b.clump ? 1.2 : 2.8) * dt);
    b.vy *= 1 - Math.min(1, (b.globe ? 1.5 : b.clump ? 0.3 : 2.2) * dt);
    b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
    if (b.globe) { b.x += (Math.sin(time * 0.9 + b.size) * 14 + windAt(time) * 0.6) * dt; swirl(b, dt); }
    if (!b.clump) { b.a = Math.max(0, 0.75 * b.life / 1.3); if (b.life > 0) bits[w++] = b; continue; }
    if (b.vy > 0 && (!b.globe || storm < 0.55)) { const L = landing(b.x, y0, b.y); if (L) { deposit(L, b.x, b.area === undefined ? 3 : b.area); continue; } }
    if (b.y <= vh + 10) bits[w++] = b;
  }
  bits.length = w;
}

// ---------------------------------------------------------------- the storm on the way in
// From the sign-in screen into the shell through a snowstorm: we fly forward through falling snow - the
// flakes come at us out of the depth, grow and stream past the edges, the near ones big and soft - and the
// storm hides the interface. While the curtain after sign-in is up (at least 1.2 s, at most 4.5 s) we fly
// fast; then we slow down to a stop while the storm parts from the middle and lets the shell show.
const blizz = { level: 0, t0: 0, on: false, out: 0, speed: 0, calmAt: 0 };
const FOCAL = () => vh * 0.95, FAR = 9, NEAR = 0.32, CRUISE = 7, ARRIVE = 1.7;

function blizzard() {
  if (REDUCED) return;
  blizz.on = true; blizz.t0 = now(); blizz.out = 0; blizz.speed = CRUISE;
  for (const L of ledges) if (L.h) { L.h.fill(0); L.dirty = true; }
  for (let i = 0; i < 420; i++) spawnDeep(NEAR + 0.4 + rnd() * (FAR - NEAR));
}

function spawnDeep(z) {
  const F = FOCAL(), hw = vw / 2 / F * 1.25, hh = vh / 2 / F * 1.25;
  deep.push(flakeOf({ x: (rnd() * 2 - 1) * hw * z, y: (rnd() * 2 - 1) * hh * z, z, s: 0.035 + rnd() * 0.04 }));
}

function stepBlizzard(dt) {
  const t = now();
  if (blizz.on) {
    const age = (t - blizz.t0) / 1000;
    if (age > 4.5 || (age > 1.2 && !curtain)) { blizz.on = false; blizz.out = 0.0001; }
    blizz.level = Math.min(1, blizz.level + dt / 0.18);
  } else if (blizz.out > 0) {
    blizz.out = Math.min(1, blizz.out + dt / ARRIVE);
    const e = 1 - Math.pow(1 - blizz.out, 3);
    blizz.speed = CRUISE * (1 - e) + 0.4 * e;
    blizz.level = 1;
    if (blizz.out >= 1) { blizz.out = 0; blizz.level = 0; deep.length = 0; blizz.calmAt = t + 300; return; }
  }
  const F = FOCAL(), cruise = blizz.on ? 1 : Math.max(0, 1 - blizz.out * 1.2);
  let want = cruise * blizz.speed * 46 * dt * (vw / 1920);
  while (want > 0) { if (rnd() < want) spawnDeep(FAR * (0.85 + rnd() * 0.15)); want -= 1; }
  const wind = 0.9 * Math.sin(t / 900) + 0.6;
  let w = 0;
  for (let k = 0; k < deep.length; k++) {
    const f = deep[k];
    f.z -= blizz.speed * dt;
    f.x -= wind * dt * f.z * 0.12;
    f.ang += f.spin * dt * 2; f.tum += f.tumv * dt;
    if (f.z < NEAR) continue;
    const sx = vw / 2 + f.x / f.z * F, sy = vh * 0.45 + f.y / f.z * F, size = f.s * F / f.z;
    if (sx < -size || sx > vw + size || sy < -size || sy > vh + size) continue;
    f.sx = sx; f.sy = sy; f.size = Math.min(size, 120);
    f.a = Math.min(1, (FAR - f.z) / 2) * Math.min(1, (f.z - NEAR) / 0.35) * (blizz.on ? 1 : 1 - blizz.out * 0.5);
    f.blur = f.z < 1.2 ? Math.min(2.5, (1.2 - f.z) * 2.6) : 0;
    deep[w++] = f;
  }
  deep.length = w;
}

// ---------------------------------------------------------------- the snow globe
function globe(cx, cy) {
  if (REDUCED) return;
  lastStorm = now();
  storm = 1;
  gx = cx === undefined ? vw * 0.5 : cx; gy = cy === undefined ? vh * 0.45 : cy;
  let total = 0, count = 0;
  for (const L of ledges) if (L.live && L.h) for (let i = 0; i < L.n; i++) total += L.h[i] * L.cell;
  const per = Math.max(6, total / 700);
  for (const L of ledges) {
    if (!L.live || !L.h) continue;
    for (let i = 0; i < L.n; i++) {
      const v = L.h[i];
      if (v < 0.15) continue;
      let c = v * L.cell / per;
      const x = L.rect.left + i * L.cell;
      while (c > 0) {
        if (rnd() < c) { bits.push(bit(x + (rnd() - 0.5) * L.cell, topOf(L, x) - rnd() * v, (rnd() - 0.5) * 260, -(200 + rnd() * 460), 11 + rnd() * 10, true, { globe: true, area: per, life: 60 })); count++; }
        c -= 1;
      }
      L.h[i] = 0;
    }
    L.dirty = L.active = true;
  }
  for (; count < 260; count++) bits.push(bit(rnd() * vw, vh * (0.2 + rnd() * 0.75), (rnd() - 0.5) * 260, -(120 + rnd() * 380), 11 + rnd() * 10, true, { globe: true, area: 1.5, life: 60 }));
  for (let i = 0; i < 110; i++) bits.push(bit(gx + (rnd() - 0.5) * 560, gy + (rnd() - 0.5) * 380, (rnd() - 0.5) * 320, -rnd() * 320, 6 + rnd() * 5, false, { glitter: true, life: 3 + rnd() * 4, ph: rnd(), idx: 3 + 4 * Math.floor(rnd() * 4) }));
}

// ---------------------------------------------------------------- snowballs
const floorY = () => vh - 1;

function newBall(x, y, r) {
  if (balls.length >= MAXBALLS) { const i = balls.findIndex((b) => b !== hand.ball); if (i >= 0) balls.splice(i, 1); }
  const b = { id: nextBallId++, x, y, vx: 0, vy: 0, r, ang: 0, seed: rnd() * 50, ground: false, thrown: false };
  balls.push(b);
  return b;
}

function shatter(b, nx, ny) {
  const i = balls.indexOf(b);
  if (i < 0 || b === hand.ball) return;
  balls.splice(i, 1);
  const n = Math.min(14, 5 + Math.round(b.r / 4));
  for (let k = 0; k < n; k++) {
    const a = rnd() * 6.283, s = 120 + rnd() * 380;
    chunks.push({ x: b.x + Math.cos(a) * b.r * 0.5, y: b.y + Math.sin(a) * b.r * 0.5, vx: Math.cos(a) * s + b.vx * 0.25 - nx * 160, vy: Math.sin(a) * s - 180 + b.vy * 0.15 - ny * 160, r: b.r * (0.14 + rnd() * 0.2), ang: rnd() * 6, spin: (rnd() - 0.5) * 12, life: 2.5 + rnd() * 2, seed: rnd() * 50, ground: false });
  }
  for (let k = 0; k < 36; k++) { const a = rnd() * 6.283, s = 80 + rnd() * 420; bits.push(bit(b.x + Math.cos(a) * b.r * 0.6, b.y + Math.sin(a) * b.r * 0.6, Math.cos(a) * s, Math.sin(a) * s - 120, 7 + rnd() * 6, false, { life: 0.6 + rnd() * 0.9 })); }
}

function stepChunks(dt) {
  let w = 0;
  for (let k = 0; k < chunks.length; k++) {
    const c = chunks[k];
    c.vy += GRAVITY * dt; c.vx *= 1 - Math.min(1, 0.3 * dt);
    c.x += c.vx * dt; c.y += c.vy * dt; c.ang += c.spin * dt; c.life -= dt;
    if (c.x < c.r) { c.x = c.r; c.vx = Math.abs(c.vx) * 0.3; }
    if (c.x > vw - c.r) { c.x = vw - c.r; c.vx = -Math.abs(c.vx) * 0.3; }
    c.ground = false;
    if (c.y + c.r >= floorY()) { c.y = floorY() - c.r; c.vy = c.vy > 200 ? -c.vy * 0.22 : 0; c.vx *= 1 - Math.min(1, 4 * dt); c.spin *= 1 - Math.min(1, 4 * dt); c.ground = true; }
    if (c.life > 0) chunks[w++] = c;
  }
  chunks.length = w;
}

function stepBalls(dt) {
  const hits = [];
  for (const b of balls) {
    if (b === hand.ball) continue;
    if (b.ground && !b.vx && !b.vy) continue;
    b.vy += GRAVITY * dt;
    b.vx *= 1 - Math.min(1, 0.12 * dt);
    b.x += b.vx * dt; b.y += b.vy * dt;
    b.ang += (b.ground ? 1 : 0.4) * b.vx / b.r * dt;
    if (b.x < b.r) { if (b.thrown && -b.vx > SHATTER) hits.push([b, -1, 0]); b.x = b.r; b.vx = Math.abs(b.vx) * 0.35; }
    if (b.x > vw - b.r) { if (b.thrown && b.vx > SHATTER) hits.push([b, 1, 0]); b.x = vw - b.r; b.vx = -Math.abs(b.vx) * 0.35; }
    if (b.y < b.r && b.vy < 0) { if (b.thrown && -b.vy > SHATTER) hits.push([b, 0, -1]); b.y = b.r; b.vy = -b.vy * 0.3; }
    b.ground = false;
    if (b.y + b.r >= floorY()) {
      if (b.thrown && b.vy > SHATTER) hits.push([b, 0, 1]);
      b.thrown = false;
      b.y = floorY() - b.r;
      b.vy = b.vy > 260 ? -b.vy * 0.18 : 0;
      b.vx *= 1 - Math.min(1, 2.2 * dt);
      if (Math.abs(b.vx) < 4) b.vx = 0;
      b.ground = true;
    }
  }
  for (let i = 0; i < balls.length; i++) {
    for (let j = i + 1; j < balls.length; j++) {
      const A = balls[i], B = balls[j];
      const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 0.01, ov = A.r + B.r - d;
      if (ov <= 0) continue;
      const nx = dx / d, ny = dy / d;
      const closing = -((B.vx - A.vx) * nx + (B.vy - A.vy) * ny);
      const fast = Math.hypot(A.vx, A.vy) > Math.hypot(B.vx, B.vy) ? A : B;
      if (fast.thrown && closing > SHATTER * 0.8) { hits.push([fast, fast === A ? nx : -nx, fast === A ? ny : -ny]); continue; }
      const ma = A.r ** 3, mb = B.r ** 3, fixedA = A === hand.ball, fixedB = B === hand.ball;
      const wa = fixedA ? 0 : fixedB ? 1 : mb / (ma + mb), wb = fixedB ? 0 : fixedA ? 1 : ma / (ma + mb);
      A.x -= nx * ov * wa; A.y -= ny * ov * wa; B.x += nx * ov * wb; B.y += ny * ov * wb;
      const vn = (B.vx - A.vx) * nx + (B.vy - A.vy) * ny;
      if (vn < 0) { const j2 = -vn * 1.1; A.vx -= nx * j2 * wa; A.vy -= ny * j2 * wa; B.vx += nx * j2 * wb; B.vy += ny * j2 * wb; }
      // a ball pushed by another moves again (a resting ball is skipped until something moves it)
      if (!fixedA) { A.ground = false; if (!A.vx && !A.vy) A.vy = 1; }
      if (!fixedB) { B.ground = false; if (!B.vx && !B.vy) B.vy = 1; }
    }
  }
  for (const [b, nx, ny] of hits) shatter(b, nx, ny);
}

// rolling over snow takes it from the drift and puts it on the ball
function take(b, L, amount) {
  if (!L.h || !L.rect) return;
  const i0 = Math.max(0, cellOf(L, b.x - b.r * 0.6)), i1 = Math.min(L.n - 1, cellOf(L, b.x + b.r * 0.6));
  let got = 0;
  for (let i = i0; i <= i1; i++) { const t = Math.min(L.h[i], amount); L.h[i] -= t; got += t * L.cell; }
  if (got > 0) { L.dirty = L.active = true; b.r = Math.min(64, Math.sqrt(b.r * b.r + got * 0.9 / Math.PI)); }
}

function roll(b, dist) {
  b.r = Math.min(64, b.r + dist * 0.012 * (24 / (b.r + 12)));
  for (const L of ledges) {
    if (!L.live || b.x < L.rect.left || b.x > L.rect.right) continue;
    const top = topOf(L, b.x) - snowAt(L, b.x);
    if (Math.abs(b.y + b.r - top) < 10 + b.r * 0.3) take(b, L, Math.min(2.5, dist * 0.05));
  }
}

function grab(b) { hand.ball = b; b.ground = false; b.vx = b.vy = 0; }

// release: the ball goes with the speed the pointer had over its last moves (the page's own timestamps)
function release(trail, at) {
  const b = hand.ball;
  hand.ball = null;
  if (!b) return;
  const end = trail[trail.length - 1];
  const tr = end && at - end.t < 140 ? trail.filter((p) => end.t - p.t < 150) : [];
  if (tr.length >= 2) {
    const a = tr[0], z = tr[tr.length - 1], dt = Math.max(0.016, (z.t - a.t) / 1000);
    let vx = (z.x - a.x) / dt, vy = (z.y - a.y) / dt;
    const s = Math.hypot(vx, vy), max = 2600;
    if (s > max) { vx *= max / s; vy *= max / s; }
    b.vx = vx; b.vy = vy;
  }
  if (!b.vx && !b.vy) b.vy = 1;
  b.thrown = Math.hypot(b.vx, b.vy) > 650;
}

// ---------------------------------------------------------------- the pointer
function sweep(mx, my, vx, vy) {
  const sp = Math.hypot(vx, vy);
  if (sp < 40) return;
  const R = 30, power = Math.min(1, sp / 320);
  for (const L of ledges) {
    if (!L.live || mx < L.rect.left - R || mx > L.rect.right + R) continue;
    const top = topOf(L, Math.max(L.rect.left, Math.min(L.rect.right, mx)));
    if (my < top - L.k.depth - 20 || my > top + 12) continue;
    const i0 = Math.max(0, Math.floor((mx - R - L.rect.left) / L.cell)), i1 = Math.min(L.n - 1, Math.ceil((mx + R - L.rect.left) / L.cell));
    for (let i = i0; i <= i1; i++) {
      const cx = L.rect.left + i * L.cell, fall = 1 - Math.abs(cx - mx) / R;
      if (fall <= 0 || L.h[i] <= 0.05) continue;
      const was = L.h[i], take = was * power * Math.min(1, fall * 1.7);
      L.h[i] -= take;
      decoDirty = true;
      let puffs = take * L.cell * 0.18;
      while (puffs > 0 && bits.length < 600) {
        if (rnd() < puffs) {
          const clump = rnd() < 0.28, a = rnd() * 6.283, kick = 40 + rnd() * 120;
          bits.push(bit(cx + (rnd() - 0.5) * 10, topOf(L, cx) - was * rnd(), vx * (clump ? 0.35 : 0.22) * (0.5 + rnd()) + Math.cos(a) * kick * 0.6, -(clump ? 90 + rnd() * 150 : 30 + rnd() * 110) + Math.sin(a) * kick * 0.3 + vy * 0.1, clump ? 10 + rnd() * 4 : 7 + rnd() * 3, clump));
        }
        puffs -= 1;
      }
    }
    L.dirty = L.active = true;
  }
}

function pointer(x, y) {
  const t = now(), dt = Math.max(0.008, (t - (mouse.at || t - 16)) / 1000);
  const vx = (x - mouse.x) / dt, vy = (y - mouse.y) / dt;
  if (mouse.x > -1e3 && running && !paused) {
    mouse.vx = vx; mouse.vy = vy;
    warmAlong(mouse.x, mouse.y, x, y);
    const b = hand.ball;
    if (b) {
      const dist = Math.hypot(x - b.x, y - b.y);
      b.ang += (x - b.x) / b.r;
      b.x = x; b.y = y;
      roll(b, dist);
    } else if (!REDUCED) sweep(x, y, vx, vy);
    if (REDUCED) requestRender();
  }
  mouse.x = x; mouse.y = y; mouse.at = t;
}

// ---------------------------------------------------------------- drawing
// what does not change from frame to frame is set on a program only when it has changed
let maskVersion = 1, viewVersion = 1;
function use(p, vao, open) {
  gl.useProgram(p.p);
  if (p.view !== viewVersion) {
    p.view = viewVersion;
    gl.uniform2f(p.u.u_view, vw, vh);
    if (p.u.u_dpr) gl.uniform1f(p.u.u_dpr, res);
    if (p.u.u_vhpx) gl.uniform1f(p.u.u_vhpx, canvas.height);
  }
  if (p.u.u_time) gl.uniform1f(p.u.u_time, time);
  if (p.u.u_mask) {
    const want = open ? -1 : maskVersion;
    if (p.mask !== want) {
      p.mask = want;
      if (open) gl.uniform1i(p.u.u_nmask, 0);
      else {
        maskData.fill(0);
        for (let i = 0; i < masks.length && i < MAXMASK; i++) maskData.set(masks[i], i * 4);
        gl.uniform4fv(p.u.u_mask, maskData);
        gl.uniform1i(p.u.u_nmask, Math.min(masks.length, MAXMASK));
      }
    }
  }
  gl.bindVertexArray(vao || boxVao);
}

let flakeCount = 0;
function putFlake(f) {
  if (flakeCount >= 4096 || inSolid(f.x, f.y)) return;
  const o = flakeCount++ * 8;
  data[o] = f.x; data[o + 1] = f.y; data[o + 2] = f.size; data[o + 3] = f.a;
  data[o + 4] = f.ang; data[o + 5] = 0.35 + 0.65 * Math.abs(Math.cos(f.tum)); data[o + 6] = f.idx; data[o + 7] = f.blur;
}
function putDeep(f) {
  if (flakeCount >= 4096) return;
  const o = flakeCount++ * 8;
  data[o] = f.sx; data[o + 1] = f.sy; data[o + 2] = f.size; data[o + 3] = f.a;
  data[o + 4] = f.ang; data[o + 5] = 0.35 + 0.65 * Math.abs(Math.cos(f.tum)); data[o + 6] = f.idx; data[o + 7] = f.blur;
}
function flushFlakes(open) {
  const n = flakeCount;
  flakeCount = 0;
  if (!n) return;
  use(P.flake, flakeVao, open);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T.atlas);
  gl.uniform1i(P.flake.u.u_atlas, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, inst);
  gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n * 8), gl.STREAM_DRAW);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
}

function uploadRows() {
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, T.hm);
  for (const L of ledges) {
    if (!L.dirty || !L.h) continue;
    rowBuf.fill(0);
    const h = L.h, n = L.n;
    let peak = 0;
    for (let i = 0; i < n; i++) {
      let v = 0, w = 0;
      for (let k = -4; k <= 4; k++) { const j = i + k; if (j < 0 || j >= n) continue; const g = SMOOTH[k + 4]; v += Math.min(h[j], L.cap[j] + 0.3) * g; w += g; }
      const b = Math.max(0, Math.min(255, Math.round(v / w / HMAX * 255)));
      rowBuf[i] = b;
      if (b > peak) peak = b;
    }
    L.peak = peak;
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, L.row, TEXW, 1, gl.RED, gl.UNSIGNED_BYTE, rowBuf);
    L.dirty = false;
  }
}

const driftBox = (L) => { const r = L.rect; return [Math.max(r.left - 6, L.cx0), Math.max(r.top - L.k.depth * 1.6 - 6, L.cy0), Math.min(r.right + 6, L.cx1), Math.min(r.top + Math.max(L.rad, 8) + 6, L.cy1)]; };

// the drifts and the icicles, into their own texture
function renderDeco() {
  lastDeco = now(); decoDirty = false;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbDeco.fb);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  uploadRows();
  const S = P.snow;
  use(S);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T.hm);
  gl.uniform1i(S.u.u_hm, 0);
  gl.enable(gl.SCISSOR_TEST);
  for (const L of ledges) {
    if (!L.live || !L.rect) continue;
    const r = L.rect, pad = 6;
    gl.scissor(Math.floor(L.cx0 * res), Math.floor(canvas.height - L.cy1 * res), Math.ceil((L.cx1 - L.cx0) * res), Math.ceil((L.cy1 - L.cy0) * res));
    gl.uniform4f(S.u.u_box, r.left - pad, r.top - L.k.depth * 1.6 - pad, r.right + pad, r.top + Math.max(L.rad, 8) + 6);
    gl.uniform4f(S.u.u_rect, r.left, r.top, r.width, r.height);
    gl.uniform1f(S.u.u_rad, L.rad);
    gl.uniform1f(S.u.u_row, (L.row + 0.5) / ROWS);
    gl.uniform1f(S.u.u_cells, L.n);
    gl.uniform1f(S.u.u_cell, L.cell);
    gl.uniform1f(S.u.u_seed, L.seed);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  gl.disable(gl.SCISSOR_TEST);
  const grow = Math.min(1, season / 300);
  if (grow > 0) {
    const I = P.icicle;
    use(I);
    gl.uniform1f(I.u.u_grow, grow);
    for (const E of eaves) {
      const r = E.rect;
      gl.uniform4f(I.u.u_box, r.left, r.bottom - 3, r.right, r.bottom + 24);
      gl.uniform4f(I.u.u_rect, r.left, r.top, r.width, r.height);
      gl.uniform1f(I.u.u_rad, E.rad);
      gl.uniform1f(I.u.u_seed, E.seed);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }
  drawWire();
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}

const frostSizes = () => { const B = Math.max(220, Math.min(460, vh * 0.38)); return [B, B * 0.42]; };

// the frost on the screen's corners, into its own texture
function renderFrost() {
  lastFrost = now(); frostDirty = false;
  if (heatDirty) {
    for (let i = 0; i < heat.length; i++) heatBuf[i] = heat[i] * 255;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, T.heat);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, heatW, heatH, gl.RED, gl.UNSIGNED_BYTE, heatBuf);
    heatDirty = false;
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbFrost.fb);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  const F = P.frost, [bottom, top] = frostSizes();
  use(F);
  gl.uniform4f(F.u.u_box, 0, 0, vw, vh);
  gl.uniform2f(F.u.u_size, vw, vh);
  gl.uniform2f(F.u.u_hsize, heatW * HEAT_CELL, heatH * HEAT_CELL);
  gl.uniform1f(F.u.u_grow, Math.min(1, season / 240));
  gl.uniform1f(F.u.u_bottom, bottom);
  gl.uniform1f(F.u.u_top, top);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T.frost);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, T.heat);
  gl.uniform1i(F.u.u_frost, 0);
  gl.uniform1i(F.u.u_heat, 1);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}

// copy a cached layer onto the frame through rectangles; where they may overlap the stencil keeps a
// pixel from being copied twice
function blit(layer, list, overlap) {
  const n = Math.min(MAXRECT, list.length);
  if (!n) return;
  for (let i = 0; i < n; i++) rects.set(list[i], i * 4);
  if (overlap) {
    gl.clear(gl.STENCIL_BUFFER_BIT);
    gl.enable(gl.STENCIL_TEST);
    gl.stencilFunc(gl.EQUAL, 0, 0xff);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
  }
  gl.useProgram(P.blit.p);
  if (P.blit.view !== viewVersion) { P.blit.view = viewVersion; gl.uniform2f(P.blit.u.u_view, vw, vh); }
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, layer.tex);
  gl.uniform1i(P.blit.u.u_tex, 0);
  gl.bindVertexArray(blitVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, rectBuf);
  gl.bufferData(gl.ARRAY_BUFFER, rects.subarray(0, n * 4), gl.STREAM_DRAW);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
  gl.disable(gl.STENCIL_TEST);
}

function decoRects() {
  const list = [];
  for (const L of ledges) if (L.live && L.rect && L.peak !== 0) { const b = driftBox(L); if (b[2] > b[0] && b[3] > b[1]) list.push(b); }
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const E of eaves) { x0 = Math.min(x0, E.rect.left); x1 = Math.max(x1, E.rect.right); y0 = Math.min(y0, E.rect.bottom - 3); y1 = Math.max(y1, E.rect.bottom + 26); }
  if (x1 > x0) list.push([x0, y0, x1, y1]);
  return list;
}

function frostRects() {
  const [B, Tp] = frostSizes(), e = 64;
  return [[0, 0, Tp, Tp], [vw - Tp, 0, vw, Tp], [Tp, 0, vw - Tp, e], [0, vh - B, B, vh], [vw - B, vh - B, vw, vh], [B, vh - e, vw - B, vh], [0, Tp, e, vh - B], [vw - e, Tp, vw, vh - B]];
}

function garland() {
  const live = eaves.slice().sort((a, b) => a.rect.left - b.rect.left);
  const segs = [];
  for (let k = 0; k < live.length; k++) {
    const E = live[k], r = E.rect, y = r.bottom + 1.5, a = r.left + E.rad * 0.7, b = r.right - E.rad * 0.7;
    const n = Math.max(1, Math.round((b - a) / 120));
    for (let i = 0; i < n; i++) segs.push([a + (b - a) * i / n, y, a + (b - a) * (i + 1) / n, y, 4.5]);
    const N = live[k + 1];
    if (N) { const x1 = N.rect.left + N.rad * 0.7; segs.push([b, y, x1, N.rect.bottom + 1.5, Math.min(16, (x1 - b) * 0.1)]); }
  }
  return segs.slice(0, MAXSEG);
}
const wireAt = (segs, x) => { for (const s of segs) if (x >= s[0] && x <= s[2]) { const t = (x - s[0]) / Math.max(s[2] - s[0], 1); return s[1] + (s[3] - s[1]) * t + s[4] * 4 * t * (1 - t); } return null; };
let segCache = null, segKey = "";

function segments() {
  const key = layout.eaves || "";
  if (key !== segKey) { segKey = key; segCache = garland(); bulbCache = null; }
  return segCache;
}

function drawWire() {
  const segs = segments();
  if (!garlandOn || !segs || !segs.length) return;
  const W = P.wire;
  use(W);
  for (const s of segs) {
    gl.uniform4f(W.u.u_box, s[0], Math.min(s[1], s[3]) - 3, s[2], Math.max(s[1], s[3]) + s[4] + 3);
    gl.uniform4f(W.u.u_seg, s[0], s[1], s[2], s[3]);
    gl.uniform1f(W.u.u_sag, s[4]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}

// the bulbs' places along the wire, worked out once per layout of the pills
let bulbCache = null, bulbCount = 0;
function drawGarland() {
  const segs = segments();
  if (!segs || !segs.length) return;
  if (!bulbCache) {
    bulbCache = new Float32Array(8 * 512); bulbCount = 0;
    const x0 = segs[0][0], x1 = segs[segs.length - 1][2];
    for (let i = 0; x0 + (i + 0.5) * 36 <= x1 && bulbCount < 512; i++) {
      const bx = x0 + (i + 0.5) * 36, wy = wireAt(segs, bx);
      if (wy === null) continue;
      const o = bulbCount++ * 8;
      bulbCache[o] = bx; bulbCache[o + 1] = wy + 5; bulbCache[o + 3] = i;
    }
  }
  if (!bulbCount) return;
  const B = P.bulb;
  use(B, flakeVao);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T.sprite);
  gl.uniform1i(B.u.u_sprite, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, inst);
  gl.bufferData(gl.ARRAY_BUFFER, bulbCache.subarray(0, bulbCount * 8), gl.STREAM_DRAW);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, bulbCount);
}

const byY = (a, c) => c.y - a.y;

function drawFrame() {
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);

  for (const f of flakes) if (f.layer === "far") putFlake(f);
  flushFlakes();
  blit(fbDeco, decoRects(), true);
  if (garlandOn) drawGarland();
  for (const f of flakes) if (f.layer === "mid") putFlake(f);
  for (const b of bits) putFlake(b);
  flushFlakes();
  if (balls.length || chunks.length) {
    const Bp = P.ball;
    use(Bp);
    const all = chunks.length ? balls.concat(chunks).sort(byY) : balls.slice().sort(byY);
    for (const b of all) {
      const chunk = b.life !== undefined;
      gl.uniform4f(Bp.u.u_box, b.x - b.r * 1.3, b.y - b.r * 1.3, b.x + b.r * 1.3, b.y + b.r * 1.35);
      gl.uniform4f(Bp.u.u_ball, b.x, b.y, b.r, b.ang);
      gl.uniform1f(Bp.u.u_ground, b.ground ? 1 : 0);
      gl.uniform1f(Bp.u.u_alpha, chunk ? Math.min(1, b.life / 0.8) : 1);
      gl.uniform1f(Bp.u.u_seed, b.seed);
      gl.uniform1f(Bp.u.u_rough, chunk ? 3.2 : 1);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }
  for (const f of flakes) if (f.layer === "near") putFlake(f);
  flushFlakes();
  if (blizz.level > 0) {
    const Z = P.blizz;
    use(Z, null, true);
    gl.uniform1f(Z.u.u_level, blizz.level);
    gl.uniform1f(Z.u.u_open, blizz.out ? 1 - (1 - blizz.out) * (1 - blizz.out) : 0);
    gl.uniform4f(Z.u.u_box, 0, 0, vw, vh);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  if (deep.length) { deep.sort((a, b) => b.z - a.z); for (const f of deep) if (f.sx !== undefined) putDeep(f); flushFlakes(true); }
  blit(fbFrost, frostRects(), vw < frostSizes()[0] * 2);
  gl.bindVertexArray(null);
}

// ---------------------------------------------------------------- the loop
function step(dt) {
  time += dt;
  season += dt * speed;
  storm = Math.max(0, storm - dt / 6);
  cool(dt);
  stepFlakes(dt);
  if (balls.length) { stepBalls(dt / 2); stepBalls(dt / 2); }
  if (chunks.length) stepChunks(dt);
  if (blizz.on || blizz.out > 0) stepBlizzard(dt);
  growIn(dt);
  const t = now();
  if (t - lastSettle > 100) { lastSettle = t; for (const L of ledges) if (L.live && L.active) settle(L); }
}

const raf_ = (fn) => (self.requestAnimationFrame ? self.requestAnimationFrame(fn) : setTimeout(() => fn(now()), 16));
const caf_ = (id) => (self.cancelAnimationFrame ? self.cancelAnimationFrame(id) : clearTimeout(id));

function frame(t) {
  raf = raf_(frame);
  if (!running || paused) return;
  const away = now() - lastInput;
  if (t - lastDraw < 1000 / (away > 120000 ? 30 : FPS) - 2) return;
  if (away > 600000 && !flakes.length && !bits.length && !balls.length && !chunks.length && !deep.length && !blizz.on && !blizz.out && !heatOn && !decoDirty) {
    drawFrame();
    resting = true; caf_(raf); raf = 0;
    lastStats = 0; report(now());
    return;
  }
  const dt = Math.min(0.05, (t - (last || t)) / 1000);
  last = lastDraw = t;
  const t0 = now();
  step(dt);
  if (decoDirty || t0 - lastDeco > (t0 - mouse.at < 400 ? 0 : 200)) renderDeco();
  if (heatDirty || frostDirty || (season < 260 && t0 - lastFrost > 2000)) renderFrost();
  drawFrame();
  report(t0);
  cost = cost * 0.95 + (now() - t0) * 0.05;
}

// the page needs the snowballs to grab them, and the stand reads the numbers
function report(t) {
  if (balls.length || ballsSent) {
    self.postMessage({ t: "balls", list: balls.map((b) => [b.id, b.x, b.y, b.r]) });
    ballsSent = balls.length > 0;
  }
  if (t - lastStats > 500) {
    lastStats = t;
    self.postMessage({ t: "stats", stats: { cost: +cost.toFixed(2), flakes: flakes.length, bits: bits.length, balls: balls.length, chunks: chunks.length, ledges: ledges.length, live: ledges.filter((l) => l.live).length, active: ledges.filter((l) => l.active).length, masks: masks.length, res, fps: FPS, reduced: REDUCED, paused, resting, away: Math.round((now() - lastInput) / 1000), season: Math.round(season) } });
  }
}

let pending = 0;
function requestRender() {
  if (pending || !canvas) return;
  pending = raf_(() => { pending = 0; renderDeco(); renderFrost(); drawFrame(); report(now()); });
}

function fillTo(part) { for (const L of ledges) if (L.h) { for (let i = 0; i < L.n; i++) L.h[i] = Math.max(L.h[i], L.cap[i] * part * (0.8 + 0.2 * rnd())); for (let k = 0; k < 20; k++) settle(L); L.dirty = true; } decoDirty = true; }

function resume() { if (!running) return; paused = false; last = 0; frostDirty = decoDirty = true; if (REDUCED) requestRender(); else if (!raf) raf = raf_(frame); }
function wake() { lastInput = now(); if (resting && running && !paused) { resting = false; last = 0; if (!raf) raf = raf_(frame); } }
function pause() { paused = true; if (raf) caf_(raf); raf = 0; hand.ball = null; }

// ---------------------------------------------------------------- messages from the page
self.onmessage = (e) => {
  const m = e.data;
  switch (m.t) {
    case "init":
      REDUCED = !!m.reduced;
      if (m.season !== undefined) season = m.season;
      if (!setup(m.canvas)) { self.postMessage({ t: "failed" }); return; }
      resize(m.vw, m.vh, m.dpr);
      return;
    case "size": resize(m.vw, m.vh, m.dpr); if (REDUCED) requestRender(); return;
    case "layout": layout(m); if (resting) { resting = false; if (running && !paused && !raf) raf = raf_(frame); } return;
    case "start":
      running = true; lastInput = now();
      if (!REDUCED && !flakes.length) for (let i = 0; i < 200; i++) spawn(["far", "far", "mid", i % 24 ? "far" : "near"][i % 4], rnd() * vh);
      if (REDUCED) fillTo(Math.min(0.85, season / 360));
      resume();
      return;
    case "stop": running = false; pause(); return;
    case "pause": pause(); return;
    case "resume": resume(); return;
    case "move": wake(); pointer(m.x, m.y); return;
    case "input": wake(); return;
    case "away": lastInput = now() - m.ms; return;
    case "grab": { const b = balls.find((o) => o.id === m.id); if (b) grab(b); return; }
    case "roll": if (!REDUCED) grab(newBall(m.x, m.y, 7)); return;
    case "release": release(m.trail || [], m.at); return;
    case "blizzard": wake(); blizzard(); return;
    case "shake": wake(); if (now() - lastStorm > 1500) globe(m.x, m.y); return;
    case "clearBalls": hand.ball = null; balls.length = 0; chunks.length = 0; return;
    case "speed": speed = m.v; return;
    case "season": season = m.v; frostDirty = decoDirty = true; return;
    case "clear": for (const L of ledges) if (L.h) { L.h.fill(0); L.dirty = true; } decoDirty = true; return;
    case "garland": garlandOn = !!m.on; decoDirty = true; return;
    case "ball": newBall(m.x, m.y, m.r || 24).vy = 1; return;
    case "fill": fillTo(m.part); return;
  }
};
