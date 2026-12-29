// Grafit New Year mode, the page half. `:root { --giz-season: newyear; }` in the club's CSS (read by
// grafitTheme.sync) turns it on. The snow itself - falling, settling, the frost, the garland, the
// snowballs, the storm on the way in - is simulated and drawn in a worker (client_snow_worker.js) on a
// canvas handed over to it, so the shell's own thread only does what needs the page: ten times a second
// it tells the worker where the blocks that hold snow are (the tops of wide blocks and pills, the top
// bar's pills for the icicles and the garland), where popups, dialogs and tooltips are (the snow is cut
// out of them) and whether the curtain after sign-in is up; it passes the pointer on; and it decides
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
  let season = 240, stats = {}, balls = [], masks = [], curtainUp = false, layoutKey = "", tick = 0, nextId = 1;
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

    popupEls = [...document.querySelectorAll(POPUPS)].filter(popupLike);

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
  let popupEls = [], overEl = null;
  function findMasks() {
    const list = [];
    for (const el of popupEls) {
      if (list.length >= MAXMASK) break;
      if (!el.isConnected) continue;
      const r = el.getBoundingClientRect();
      if (r.width * r.height < 400 || r.bottom < 0 || r.top > innerHeight) continue;
      const s = getComputedStyle(el);
      if (!(s.position === "fixed" || s.position === "absolute") || +s.zIndex < 100 || !visible(el)) continue;
      if (list.some((m) => r.left >= m[0] && r.top >= m[1] && r.right <= m[2] && r.bottom <= m[3])) continue;
      list.push([r.left, r.top, r.right, r.bottom]);
    }
    // the top bar's tooltips are a pseudo-element under their item, the one under the pointer
    for (let el = overEl; el && el.isConnected; el = el.parentElement) {
      if (!el.hasAttribute("data-tooltip") || !el.matches(":hover")) continue;
      if (list.length >= MAXMASK || el.classList.contains("open")) break;
      const s = getComputedStyle(el, "::after");
      if (s.content === "none" || s.content === "normal") continue;
      const r = el.getBoundingClientRect(), w = parseFloat(s.width) + 8 || 160, h = parseFloat(s.height) + 8 || 40, cx = r.left + r.width / 2;
      list.push([cx - w / 2, r.bottom - 2, cx + w / 2, r.bottom + h + 8]);
    }
    masks = list;
    const boot = document.querySelector(".giz-boot");
    curtainUp = !!(boot && visible(boot));
  }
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
      // the reservation tag hanging from the HUD: the eave dips under it, so the icicles and the
      // garland hang from the tag's own edge instead of over its words
      const tag = E.src.querySelector(".giz-resv");
      const g = tag ? tag.getBoundingClientRect() : null;
      if (g && g.width > 0 && g.left > r.left + 16 && g.right < r.right - 16 && g.top <= r.bottom + 2) {
        const tagRad = Math.min(parseFloat(getComputedStyle(tag).borderBottomLeftRadius) || 0, g.height / 2);
        eaves.push({ x: round(r.left), y: round(r.top), w: round(g.left - r.left), h: round(r.height), rad: E.rad, seed: E.seed });
        eaves.push({ x: round(g.left), y: round(g.top), w: round(g.width), h: round(g.height), rad: tagRad, seed: E.seed + 5.1 });
        eaves.push({ x: round(g.right), y: round(r.top), w: round(r.right - g.right), h: round(r.height), rad: E.rad, seed: E.seed + 9.7 });
        continue;
      }
      eaves.push({ x: round(r.left), y: round(r.top), w: round(r.width), h: round(r.height), rad: E.rad, seed: E.seed });
    }
    const m = { t: "layout", ledges, eaves, masks, curtain: curtainUp, drop: drop.splice(0) };
    const key = JSON.stringify(m);
    if (key === layoutKey) return;
    layoutKey = key;
    post(m);
  }

  // ten times a second, and every frame while the page scrolls
  let scrollFrame = 0;
  function onScroll() { if (!scrollFrame) scrollFrame = requestAnimationFrame(() => { scrollFrame = 0; measure(); }); }
  function onResize() { post({ t: "size", vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio || 1 }); for (const R of recs) R.rad = -1; for (const E of eaveRecs) E.rad = -1; layoutKey = ""; measure(); }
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

  // a tooltip shows on hover: look for it right away and once more when its fade-in is done; while the
  // page scrolls under a still pointer hovers come every frame, so a few times a second is enough
  let hoverTimers = [], hoverAt = 0;
  function onHover(e) {
    overEl = e.target;
    if (!running || paused) return;
    const t = now();
    if (t - hoverAt < 120) return;
    hoverAt = t;
    hoverTimers.forEach(clearTimeout);
    const again = () => { findMasks(); measure(); };
    hoverTimers = [setTimeout(again, 30), setTimeout(again, 200)];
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
        layoutKey = ""; scan();
      })
      .catch(() => { failed = true; api.stop(); });
  }

  let mo = null;
  function pause() { if (!running || paused) return; paused = true; release(); stopTicking(); post({ t: "pause" }); }
  function resume() { if (!running || !paused) return; paused = false; startTicking(); layoutKey = ""; measure(); post({ t: "resume" }); }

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
      layoutKey = "";
      scan();
      // a block with snow taken out (the home hero's next slide) is matched with the one put in its place at
      // once, so its snow never leaves; anything else is looked at after a short pause
      mo = mo || new MutationObserver(() => {
        clearTimeout(scanTimer);
        if (recs.some((R) => !R.box.isConnected)) scan(); else scanTimer = setTimeout(scan, 120);
      });
      mo.observe(document.body, { childList: true, subtree: true });
      addEventListener("pointermove", onMove, { passive: true });
      addEventListener("pointerdown", onDown, true);
      addEventListener("pointerup", release, true);
      addEventListener("pointercancel", release, true);
      addEventListener("blur", release);
      addEventListener("click", onClick, true);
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
      if (mo) mo.disconnect();
      removeEventListener("pointermove", onMove);
      removeEventListener("pointerdown", onDown, true);
      removeEventListener("pointerup", release, true);
      removeEventListener("pointercancel", release, true);
      removeEventListener("blur", release);
      removeEventListener("click", onClick, true);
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
