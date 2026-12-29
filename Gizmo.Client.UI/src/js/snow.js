// Grafit New Year mode, the page half. `:root { --giz-season: newyear; }` in the club's CSS (read by
// grafitTheme.sync) turns it on. The snow itself - falling, settling, the frost, the garland, the
// snowballs, the storm on the way in - is simulated and drawn in a worker (client_snow_worker.js) on a
// canvas handed over to it, so the shell's own thread only does what needs the page: ten times a second
// it tells the worker where the blocks that hold snow are (the tops of wide blocks and pills, the top
// bar's pills for the icicles and the garland), where popups, dialogs and tooltips are (the snow is cut
// out of them in their own shape, every frame while one opens, closes, fades or grows) and whether the
// curtain after sign-in is up; it passes the pointer on; and it decides
// whether a press grabs a snowball, starts rolling one or is the shell's. A snowball starts only on the
// shell's plain background, and one lying over something clickable lets the press through, so the
// mode never takes a click, a selection or a scroll from the shell.
// A block replaced in the same place (the home hero's next slide) keeps its snow. It runs only in the
// shell's own window (not the notification window), pauses while the shell is in the background, and
// stays still for people who turned animations off.
(function () {
  "use strict";

  const MIN = { panel: 220, card: 150, bar: 56 };
  const SELECTORS = [
    [".giz-home-hero, .giz-home-till, .giz-cart, .giz-jersey, .giz-time-line", "panel"],
    [".giz-app-card, .giz-product-card, .giz-time-pack", "card"],
    [".giz-global-search, .giz-top-bar__hud, .giz-top-bar__icons, .giz-app-filter__button, .giz-shop-groups, .giz-account__tabs, .giz-left-panel", "bar"],
  ];
  const EAVES = ".giz-global-search, .giz-top-bar__hud, .giz-top-bar__icons";
  const POPUPS = '[class*="dropdown"], [class*="popup"], [class*="tooltip"], .giz-rail-tip, .giz-dialog, [role=dialog], .giz-news-reader, .giz-boot';
  const NAMED = ".giz-rail-tip, .giz-dialog, [role=dialog], .giz-news-reader, .giz-boot";
  // a popup by its name is the block itself (giz-x-tooltip, giz-select__dropdown), not one of its parts
  // (giz-x-tooltip__name): a shop page has a hundred and more of those
  const POPUP_PART = /(dropdown|popup|tooltip)[^_]*$/;
  const popupLike = (el) => el.matches(NAMED) || [...el.classList].some((c) => POPUP_PART.test(c));
  const CONTROLS = "button, a, input, textarea, select, label, summary, [role=button], [role=tab], [contenteditable], [tabindex], .giz-app-card, .giz-product-card, .giz-dock-item";
  const ROOTS = "html, body, #app, .giz-root, .giz-login-content";
  const MAXMASK = 8;
  const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const now = () => performance.now();

  // the worker's file sits next to this bundle
  const WORKER_URL = (() => {
    const own = (document.currentScript && document.currentScript.src) || [...document.scripts].map((s) => s.src).find((s) => /client_internal_code\.js/.test(s)) || "";
    return own ? own.replace(/[^/?#]*([?#].*)?$/, "client_snow_worker.js") : "_content/Gizmo.Client.UI/client_snow_worker.js";
  })();

  let worker = null, canvas = null, failed = false, running = false, paused = false, wanted = false, waitMo = null;
  let season = 240, stats = {}, balls = [], masks = [], curtainUp = false, layoutKey = "", maskKey = "", tick = 0, nextId = 1;
  const recs = [], byEl = new WeakMap(), gone = [], drop = [];
  let eaveRecs = [];
  let sawLogin = false, inShell = false;
  const hand = { holding: false, press: null, timer: 0, swallow: false, trail: [] };
  const post = (m, transfer) => { if (worker) worker.postMessage(m, transfer || []); };

  // ---------------------------------------------------------------- what holds snow
  function kindOf(el) {
    const a = el.getAttribute("data-giz-snow");
    if (a && MIN[a]) return a;
    for (const [sel, kind] of SELECTORS) if (el.matches(sel)) return kind;
    return null;
  }

  function scrollParent(el) {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p);
      if (/(auto|scroll)/.test(o.overflowY + o.overflowX)) return p;
    }
    return null;
  }

  // the element that actually paints the block (a wrapper often does not)
  const paints = (el) => {
    const s = getComputedStyle(el);
    if (s.backgroundColor !== "rgba(0, 0, 0, 0)" || s.backgroundImage !== "none" || (s.backdropFilter && s.backdropFilter !== "none") || parseFloat(s.borderTopWidth) > 0) return true;
    const b = getComputedStyle(el, "::before");
    return b.content !== "none" && b.content !== "normal" && (b.backgroundColor !== "rgba(0, 0, 0, 0)" || b.backgroundImage !== "none" || (b.backdropFilter && b.backdropFilter !== "none"));
  };
  function painted(el) {
    if (paints(el)) return el;
    let best = null, area = 0;
    for (const d of el.querySelectorAll("*")) { const r = d.getBoundingClientRect(), a = r.width * r.height; if (a > area && r.width > 40 && paints(d)) { best = d; area = a; } }
    return best;
  }

  function scan() {
    const t = now();
    for (let i = recs.length - 1; i >= 0; i--) {
      const R = recs[i];
      if (R.box.isConnected) continue;
      recs.splice(i, 1);
      gone.push({ id: R.id, kind: R.kind, rect: R.rect, at: t });
    }
    while (gone.length && t - gone[0].at > 3000) drop.push(gone.shift().id);
    const sel = "[data-giz-snow]," + SELECTORS.map((d) => d[0]).join(",");
    for (const el of document.querySelectorAll(sel)) {
      if (byEl.has(el)) continue;
      byEl.set(el, true);
      const kind = kindOf(el);
      if (!kind) continue;
      const box = el.hasAttribute("data-giz-snow") ? el : painted(el);
      if (!box || byEl.get(box) === "box") continue;
      byEl.set(box, "box");
      // a block that took the place of one just gone keeps that one's snow (its id)
      const r = box.getBoundingClientRect();
      const was = gone.findIndex((g) => g.kind === kind && g.rect && Math.abs(g.rect.left - r.left) < 8 && Math.abs(g.rect.top - r.top) < 30 && Math.abs(g.rect.width - r.width) < 8);
      const id = was >= 0 ? gone.splice(was, 1)[0].id : nextId++;
      recs.push({ id, kind, box, clip: scrollParent(box), rad: -1, rect: null });
    }
    const seen = new Set(eaveRecs.map((E) => E.src));
    for (const el of document.querySelectorAll("[data-giz-eave]," + EAVES)) {
      if (seen.has(el)) continue;
      const box = el.hasAttribute("data-giz-eave") ? el : painted(el) || el;
      eaveRecs.push({ src: el, box, seed: 3 + eaveRecs.length * 17.3, rad: -1 });
    }
    eaveRecs = eaveRecs.filter((E) => E.box.isConnected);

    popupEls = findPopups();

    // into the shell from the sign-in screen: the storm; out of it: the snowballs are swept away
    const shell = !!document.querySelector(".giz-top-bar");
    if (!shell && document.querySelector(".giz-login-content, [class*='giz-signin']")) sawLogin = true;
    if (shell && !inShell && sawLogin) { sawLogin = false; post({ t: "blizzard" }); }
    if (!shell && inShell) { release(); post({ t: "clearBalls" }); balls = []; }
    inShell = shell;
    findMasks();
    measure();
  }

  // ---------------------------------------------------------------- popups, dialogs, tooltips
  const visible = (el) => (el.checkVisibility ? el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : !!el.offsetParent);
  // the popups are looked for in the page when it changes (scan); here only their places are read
  let popupEls = [], overEl = null, tipEl = null, maskMoving = false;
  const findPopups = () => [...document.querySelectorAll(POPUPS)].filter(popupLike);
  const finite = (a) => a.playState === "running" && !(a.effect && a.effect.getTiming().iterations === Infinity);
  const animating = (el) => el.getAnimations().some(finite);
  const opacity = (el) => { let a = 1; for (let e = el; e && e !== document.documentElement; e = e.parentElement) a *= +getComputedStyle(e).opacity; return a; };
  // a popup is often a wrapper (a whole column high) around the card that paints it: the card is the mask
  const shapes = new WeakMap();
  function shapeOf(el) {
    const known = shapes.get(el);
    if (known && known.isConnected && el.contains(known)) return known;
    const box = paints(el) ? el : painted(el);
    if (box) shapes.set(el, box);
    return box || el;
  }
  // the box as it is on screen: rounded like it, cut by its clip-path (the tag's drop), as opaque as it is
  function maskOf(box, r, s, a) {
    const k = box.offsetWidth ? r.width / box.offsetWidth : 1;
    let l = r.left, t = r.top, rt = r.right, b = r.bottom;
    const clip = /^inset\(([^)]*)\)/.exec(s.clipPath);
    if (clip) {
      const v = clip[1].split(" round ")[0].trim().split(/\s+/);
      const len = (x, whole) => (/%$/.test(x) ? parseFloat(x) / 100 * whole : parseFloat(x) * k) || 0;
      t += len(v[0], r.height); rt -= len(v[1] || v[0], r.width); b -= len(v[2] || v[0], r.height); l += len(v[3] || v[1] || v[0], r.width);
    }
    if (rt - l < 1 || b - t < 1) return null;
    const rad = (x) => Math.min((/%$/.test(x) ? parseFloat(x) / 100 * Math.min(r.width, r.height) : parseFloat(x) * k) || 0, (rt - l) / 2, (b - t) / 2);
    return [round(l), round(t), round(rt), round(b), round(rad(s.borderTopLeftRadius)), round(rad(s.borderTopRightRadius)), round(rad(s.borderBottomRightRadius)), round(rad(s.borderBottomLeftRadius)), Math.round(a * 100) / 100];
  }
  function findMasks() {
    const list = [];
    let moving = false;
    for (const el of popupEls) {
      if (list.length >= MAXMASK) break;
      if (!el.isConnected) continue;
      const r = el.getBoundingClientRect();
      if (r.width * r.height < 400 || r.bottom < 0 || r.top > innerHeight) continue;
      const s = getComputedStyle(el);
      if (!(s.position === "fixed" || s.position === "absolute") || +s.zIndex < 100 || !visible(el)) continue;
      const box = shapeOf(el);
      const m = box === el ? maskOf(el, r, s, opacity(el)) : maskOf(box, box.getBoundingClientRect(), getComputedStyle(box), opacity(box));
      if (!m || m[8] < 0.01) continue;
      if (list.some((o) => m[0] >= o[0] && m[1] >= o[1] && m[2] <= o[2] && m[3] <= o[3] && o[8] >= m[8])) continue;
      list.push(m);
      if (m[8] < 1 || animating(el) || (box !== el && animating(box))) moving = true;
    }
    // the top bar's tooltips are a pseudo-element under their item: the one under the pointer, and the
    // one still fading out after it
    for (let el = overEl; el && el.isConnected; el = el.parentElement) if (el.hasAttribute("data-tooltip")) { tipEl = el; break; }
    if (tipEl && tipEl.isConnected && list.length < MAXMASK) {
      const s = getComputedStyle(tipEl, "::after"), a = +s.opacity;
      if (a > 0.01 && s.content !== "none" && s.content !== "normal") {
        const r = tipEl.getBoundingClientRect(), cx = r.left + r.width / 2, outer = s.boxSizing === "border-box" ? 0 : 1;
        const w = parseFloat(s.width) + outer * (parseFloat(s.paddingLeft) + parseFloat(s.paddingRight) + parseFloat(s.borderLeftWidth) + parseFloat(s.borderRightWidth));
        const h = parseFloat(s.height) + outer * (parseFloat(s.paddingTop) + parseFloat(s.paddingBottom) + parseFloat(s.borderTopWidth) + parseFloat(s.borderBottomWidth));
        const top = r.top + (parseFloat(s.top) || r.height), rad = Math.min(parseFloat(s.borderTopLeftRadius) || 0, h / 2);
        if (w > 0 && h > 0) list.push([round(cx - w / 2), round(top), round(cx + w / 2), round(top + h), rad, rad, rad, rad, Math.round(a * 100) / 100]);
        if (a < 1) moving = true;
      }
    }
    // the reservation tag hanging from the HUD stays above the garland, the icicles and the snow
    const tag = document.querySelector(".giz-resv");
    if (tag && list.length < MAXMASK && visible(tag)) {
      const m = maskOf(tag, tag.getBoundingClientRect(), getComputedStyle(tag), opacity(tag));
      if (m) list.push(m);
      if (animating(tag)) moving = true;
    }
    masks = list;
    maskMoving = moving;
    const boot = document.querySelector(".giz-boot");
    curtainUp = !!(boot && visible(boot));
  }
  function sendMasks() {
    const key = JSON.stringify(masks) + curtainUp;
    if (key === maskKey) return;
    maskKey = key;
    post({ t: "masks", masks, curtain: curtainUp });
  }
  // after a press or a key, and while a popup changes, the masks follow it every frame (a popup opens in
  // the frame after the click that opens it, and a mask a moment late shows the snow over it or a hole
  // where it was)
  let followFrame = 0, followUntil = 0;
  function follow(ms) {
    followUntil = Math.max(followUntil, now() + ms);
    if (!followFrame && running && !paused) followFrame = requestAnimationFrame(followStep);
  }
  function followStep() {
    followFrame = 0;
    if (!running || paused) return;
    findMasks();
    sendMasks();
    if (maskMoving || now() < followUntil) followFrame = requestAnimationFrame(followStep);
  }
  function stopFollowing() { if (followFrame) cancelAnimationFrame(followFrame); followFrame = 0; followUntil = 0; }
  const kick = () => follow(700);
  const WATCHED = POPUPS + ", .giz-resv";
  const hasPopup = (n) => n.nodeType === 1 && (n.matches(WATCHED) || !!n.querySelector(WATCHED));
  const addsPopup = (rec) => [...rec.addedNodes].some(hasPopup);
  const touchesPopup = (rec) => !!(rec.target.closest && rec.target.closest(WATCHED))
    || (rec.type === "attributes" ? popupEls.some((el) => rec.target.contains(el)) : [...rec.removedNodes].some(hasPopup));
  const inMask = (x, y) => { for (const m of masks) if (x >= m[0] && y >= m[1] && x <= m[2] && y <= m[3]) return true; return false; };

  // ---------------------------------------------------------------- where everything is, for the worker
  const round = (v) => Math.round(v * 10) / 10;
  function measure() {
    if (!worker) return;
    const vw = innerWidth, vh = innerHeight, ledges = [];
    for (const R of recs) {
      if (!R.box.isConnected) continue;
      const r = R.box.getBoundingClientRect();
      R.rect = r;
      if (!(r.width >= MIN[R.kind] && r.height > 8 && r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw)) continue;
      if (R.rad < 0) R.rad = parseFloat(getComputedStyle(R.box).borderTopLeftRadius) || 0;
      const c = R.clip ? R.clip.getBoundingClientRect() : null;
      const cy1 = Math.min(vh, c ? c.bottom : vh);
      if (r.top < (c ? c.top : 0) - 2 || r.top > cy1) continue;
      ledges.push({ id: R.id, kind: R.kind, x: round(r.left), y: round(r.top), w: round(r.width), h: round(r.height), rad: Math.min(R.rad, r.height / 2, r.width / 2), cx0: Math.max(0, c ? c.left : 0), cy0: c ? c.top : 0, cx1: Math.min(vw, c ? c.right : vw), cy1 });
    }
    const eaves = [];
    for (const E of eaveRecs) {
      const r = E.box.getBoundingClientRect();
      if (!(r.width > 60 && r.bottom > 0 && r.top < vh * 0.4)) continue;
      if (E.rad < 0) E.rad = Math.min(parseFloat(getComputedStyle(E.box).borderBottomLeftRadius) || 0, r.height / 2);
      eaves.push({ x: round(r.left), y: round(r.top), w: round(r.width), h: round(r.height), rad: E.rad, seed: E.seed });
    }
    const m = { t: "layout", ledges, eaves, drop: drop.splice(0) };
    const key = JSON.stringify(m);
    if (key !== layoutKey) { layoutKey = key; post(m); }
    sendMasks();
  }

  // ten times a second, and every frame while the page scrolls
  let scrollFrame = 0;
  function onScroll() { if (!scrollFrame) scrollFrame = requestAnimationFrame(() => { scrollFrame = 0; if (masks.length) findMasks(); measure(); }); }
  function onResize() { post({ t: "size", vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio || 1 }); for (const R of recs) R.rad = -1; for (const E of eaveRecs) E.rad = -1; layoutKey = maskKey = ""; measure(); }
  let ticks = 0;
  function startTicking() { if (!tick) tick = setInterval(() => { if (++ticks % 3 === 0) findMasks(); measure(); }, 100); }
  function stopTicking() { if (tick) clearInterval(tick); tick = 0; }

  // ---------------------------------------------------------------- the pointer
  // the shell's plain background: no block, control, text or scrollbar between the point and the page
  function emptyAt(t, x, y) {
    if (!t || !t.closest || [...t.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return false;
    for (let el = t; el; el = el.parentElement) {
      if (el.matches(ROOTS)) return true;
      if (el.matches(CONTROLS) || paints(el)) return false;
      const s = getComputedStyle(el);
      if (s.cursor === "pointer" || s.cursor === "text") return false;
      if (/(auto|scroll)/.test(s.overflowX + s.overflowY)) {
        const r = el.getBoundingClientRect();
        if (x >= r.left + el.clientLeft + el.clientWidth || y >= r.top + el.clientTop + el.clientHeight) return false;
      }
    }
    return true;
  }

  // something under a snowball that a press is meant for
  function clickable(t) {
    for (let el = t; el && !el.matches(ROOTS); el = el.parentElement) if (el.matches(CONTROLS) || getComputedStyle(el).cursor === "pointer") return true;
    return false;
  }

  const ballAt = (x, y) => { for (let i = balls.length - 1; i >= 0; i--) { const b = balls[i]; if (!inMask(b[1], b[2]) && Math.hypot(x - b[1], y - b[2]) <= b[3] + 6) return b; } return null; };

  function hold(x, y) {
    hand.holding = true; hand.press = null; hand.swallow = true;
    hand.trail = [{ t: now(), x, y }];
    document.documentElement.setAttribute("data-giz-snow-hold", "");
    if (window.getSelection) getSelection().removeAllRanges();
  }

  function startRoll(x, y) { hold(x, y); post({ t: "roll", x, y }); }

  function onDown(e) {
    if (!running || paused || e.button !== 0 || REDUCED) return;
    const b = ballAt(e.clientX, e.clientY);
    if (b && !clickable(e.target)) { e.preventDefault(); e.stopPropagation(); hold(e.clientX, e.clientY); post({ t: "grab", id: b[0] }); return; }
    if (!emptyAt(e.target, e.clientX, e.clientY)) return;
    hand.press = { x: e.clientX, y: e.clientY };
    clearTimeout(hand.timer);
    hand.timer = setTimeout(() => { if (hand.press) startRoll(lastX, lastY); }, 220);
  }

  let lastX = 0, lastY = 0;
  function onMove(e) {
    lastX = e.clientX; lastY = e.clientY;
    if (!running || paused) return;
    if (hand.press && Math.hypot(e.clientX - hand.press.x, e.clientY - hand.press.y) > 14) { clearTimeout(hand.timer); startRoll(e.clientX, e.clientY); }
    if (hand.holding) {
      hand.trail.push({ t: now(), x: e.clientX, y: e.clientY });
      if (hand.trail.length > 16) hand.trail.shift();
      if (window.getSelection) getSelection().removeAllRanges();
    }
    post({ t: "move", x: e.clientX, y: e.clientY });
  }

  function release() {
    clearTimeout(hand.timer);
    hand.press = null;
    if (!hand.holding) return;
    hand.holding = false;
    document.documentElement.removeAttribute("data-giz-snow-hold");
    post({ t: "release", trail: hand.trail, at: now() });
    // the click that ends a hold comes in this same task; if it does not come (released outside the
    // window, Alt+Tab), the next click is the guest's again
    setTimeout(() => { hand.swallow = false; }, 0);
  }

  // keys and presses count as someone at the PC too (the worker slows down when nobody is)
  let lastInputPost = 0;
  function onInput() { const t = now(); if (t - lastInputPost > 1000) { lastInputPost = t; post({ t: "input" }); } }

  function onClick(e) { if (hand.swallow) { hand.swallow = false; e.preventDefault(); e.stopImmediatePropagation(); } }

  // a tooltip shows on hover and fades in: the masks follow it; while the page scrolls under a still
  // pointer hovers come every frame, so a few times a second is enough
  let hoverAt = 0;
  function onHover(e) {
    overEl = e.target;
    if (!running || paused) return;
    const t = now();
    if (t - hoverAt < 120) return;
    hoverAt = t;
    follow(300);
  }

  // ---------------------------------------------------------------- the worker
  let heard = false, viaBlob = false;
  function boot() {
    if (worker || failed) return !!worker;
    if (!HTMLCanvasElement.prototype.transferControlToOffscreen || !window.Worker) { failed = true; return false; }
    try {
      attach(new Worker(WORKER_URL));
    } catch (err) {
      failed = true; return false;
    }
    return true;
  }

  function attach(w) {
    worker = w; heard = false;
    canvas = document.createElement("canvas");
    canvas.className = "giz-snow-layer";
    document.body.appendChild(canvas);
    worker.onmessage = (e) => {
      const m = e.data;
      heard = true;
      if (m.t === "balls") balls = m.list;
      else if (m.t === "stats") stats = m.stats;
      else if (m.t === "failed") { failed = true; api.stop(); }
    };
    worker.onerror = () => { if (!heard && !viaBlob) fromBlob(); else { failed = true; api.stop(); } };
    const off = canvas.transferControlToOffscreen();
    post({ t: "init", canvas: off, vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio || 1, reduced: REDUCED, season }, [off]);
  }

  // the worker's file did not load as a worker: fetch it as the page fetches its other files and start
  // it from a blob, on a fresh canvas (the first one was handed to the worker that failed)
  function fromBlob() {
    viaBlob = true;
    worker.terminate(); worker = null;
    canvas.remove(); canvas = null;
    fetch(WORKER_URL)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((src) => {
        attach(new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" }))));
        if (!running) { canvas.classList.add("giz-snow-layer--off"); return; }
        post({ t: "start" });
        if (paused) post({ t: "pause" });
        layoutKey = maskKey = ""; scan();
      })
      .catch(() => { failed = true; api.stop(); });
  }

  let mo = null;
  function pause() { if (!running || paused) return; paused = true; release(); stopTicking(); stopFollowing(); post({ t: "pause" }); }
  function resume() { if (!running || !paused) return; paused = false; startTicking(); layoutKey = maskKey = ""; measure(); post({ t: "resume" }); }

  // ---------------------------------------------------------------- the season key
  const host = () => !!document.querySelector(".giz-root, .giz-login-content");
  function want(on) {
    wanted = !!on;
    if (!wanted) { if (waitMo) { waitMo.disconnect(); waitMo = null; } if (running) api.stop(); return; }
    if (running) return;
    if (host()) { api.start(); return; }
    if (waitMo) return;
    waitMo = new MutationObserver(() => {
      if (!host() && document.querySelector(".giz-notifications")) { waitMo.disconnect(); waitMo = null; return; }
      if (wanted && host()) { waitMo.disconnect(); waitMo = null; api.start(); }
    });
    waitMo.observe(document.documentElement, { childList: true, subtree: true });
  }

  // ---------------------------------------------------------------- public
  let scanTimer = 0;
  const api = window.grafitSnow = {
    want,
    start() {
      if (running || !boot()) return;
      running = true; paused = false;
      canvas.classList.remove("giz-snow-layer--off");
      layoutKey = maskKey = "";
      scan();
      // a block with snow taken out (the home hero's next slide) is matched with the one put in its place at
      // once, so its snow never leaves; anything else is looked at after a short pause. A popup that opens,
      // closes or changes gets its mask right away, before the frame that shows it
      mo = mo || new MutationObserver((list) => {
        if (list.some((rec) => rec.type === "childList")) {
          clearTimeout(scanTimer);
          if (recs.some((R) => !R.box.isConnected)) scan(); else scanTimer = setTimeout(scan, 120);
        }
        const adds = list.some(addsPopup);
        if (adds) popupEls = findPopups();
        if (adds || list.some(touchesPopup)) { findMasks(); sendMasks(); follow(400); }
      });
      mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style"] });
      addEventListener("pointermove", onMove, { passive: true });
      addEventListener("pointerdown", onDown, true);
      addEventListener("pointerup", release, true);
      addEventListener("pointercancel", release, true);
      addEventListener("blur", release);
      addEventListener("click", onClick, true);
      for (const type of ["pointerdown", "pointerup", "click", "keydown", "input"]) addEventListener(type, kick, { capture: true, passive: true });
      addEventListener("mouseover", onHover, { capture: true, passive: true });
      addEventListener("keydown", onInput, { capture: true, passive: true });
      addEventListener("pointerdown", onInput, { capture: true, passive: true });
      addEventListener("wheel", onInput, { capture: true, passive: true });
      addEventListener("scroll", onScroll, { capture: true, passive: true });
      addEventListener("resize", onResize);
      startTicking();
      post({ t: "start" });
      if (document.hidden || (window.GrafitActivity && window.GrafitActivity.isActive === false)) pause();
    },
    stop() {
      if (!running) return;
      release();
      running = false; paused = false;
      stopTicking();
      stopFollowing();
      if (mo) mo.disconnect();
      removeEventListener("pointermove", onMove);
      removeEventListener("pointerdown", onDown, true);
      removeEventListener("pointerup", release, true);
      removeEventListener("pointercancel", release, true);
      removeEventListener("blur", release);
      removeEventListener("click", onClick, true);
      for (const type of ["pointerdown", "pointerup", "click", "keydown", "input"]) removeEventListener(type, kick, true);
      removeEventListener("mouseover", onHover, true);
      removeEventListener("keydown", onInput, true);
      removeEventListener("pointerdown", onInput, true);
      removeEventListener("wheel", onInput, true);
      removeEventListener("scroll", onScroll, true);
      removeEventListener("resize", onResize);
      post({ t: "stop" });
      if (canvas) canvas.classList.add("giz-snow-layer--off");
      if (failed && canvas) { canvas.remove(); canvas = null; worker = null; }
    },
    pause, resume,
    stats() { return Object.assign({ recs: recs.length, masks: masks.length, worker: !!worker, failed, viaBlob }, stats); },
  };

  // controls for a test stand, only on a page that set window.grafitSnowStand before the shell's code
  if (window.grafitSnowStand === true) {
    Object.assign(api, {
      blizzard() { post({ t: "blizzard" }); },
      speed(v) { post({ t: "speed", v }); },
      season(v) { if (v !== undefined) { season = v; post({ t: "season", v }); } return season; },
      clear() { post({ t: "clear" }); },
      garland(on) { post({ t: "garland", on }); },
      ball(x, y, r) { post({ t: "ball", x, y, r }); },
      fill(part) { post({ t: "fill", part }); },
      away(ms) { post({ t: "away", ms }); },
    });
  }

  if (document.documentElement.getAttribute("data-giz-season") === "newyear") want(true);

  document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); else resume(); });
  if (window.GrafitActivity && window.GrafitActivity.subscribe) window.GrafitActivity.subscribe((active) => { if (active) resume(); else pause(); });
})();
