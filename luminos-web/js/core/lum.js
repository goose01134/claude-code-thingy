/* ==========================================================================
   LUMINOS core runtime
   - h(): tiny DOM builder used by every component
   - event bus (L.on / L.emit)
   - settings store (persistent, observable)  -> Android: Settings.System/Secure
   - per-app data store                        -> Android: SharedPreferences
   - motion helpers that honour the animation scale
   - synthesized sound engine (no audio files)
   ========================================================================== */
(function (L) {
  "use strict";

  /* ---- DOM builder ------------------------------------------------------- */
  function h(tag, props, ...kids) {
    let el;
    if (typeof tag === "string") {
      const m = tag.split(/(?=[.#])/);
      el = document.createElement(m[0] || "div");
      for (const part of m.slice(1)) {
        if (part[0] === ".") el.classList.add(part.slice(1));
        else if (part[0] === "#") el.id = part.slice(1);
      }
    } else el = tag;
    if (props && (typeof props !== "object" || props instanceof Node || Array.isArray(props))) {
      kids.unshift(props);
      props = null;
    }
    if (props) {
      for (const k in props) {
        const v = props[k];
        if (v == null || v === false) continue;
        if (k === "class") String(v).split(/\s+/).filter(Boolean).forEach((c) => el.classList.add(c));
        else if (k === "style") {
          if (typeof v === "string") el.style.cssText += v;
          else for (const s in v) s.startsWith("--") ? el.style.setProperty(s, v[s]) : (el.style[s] = v[s]);
        } else if (k === "html") el.innerHTML = v;
        else if (k === "text") el.textContent = v;
        else if (k === "ref") v(el);
        else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k in el && !k.includes("-") && typeof v !== "string") el[k] = v;
        else el.setAttribute(k, v === true ? "" : v);
      }
    }
    append(el, kids);
    return el;
  }
  function append(el, kids) {
    for (const k of kids) {
      if (k == null || k === false || k === true) continue;
      if (Array.isArray(k)) append(el, k);
      else el.appendChild(k instanceof Node ? k : document.createTextNode(String(k)));
    }
    return el;
  }
  L.h = h;
  L.append = append;
  L.$ = (s, r = document) => r.querySelector(s);
  L.$$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  L.clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };

  /* ---- Event bus -------------------------------------------------------- */
  const listeners = new Map();
  L.on = function (name, fn) {
    if (!listeners.has(name)) listeners.set(name, new Set());
    listeners.get(name).add(fn);
    return () => listeners.get(name).delete(fn);
  };
  L.emit = function (name, payload) {
    const set = listeners.get(name);
    if (set) for (const fn of Array.from(set)) {
      try { fn(payload); } catch (e) { console.error("[LUMINOS] listener for", name, e); }
    }
  };

  /* ---- Small utilities -------------------------------------------------- */
  L.clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  L.lerp = (a, b, t) => a + (b - a) * t;
  L.uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
  L.hash = (s) => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; };
  L.rng = (seed) => { let s = (seed % 2147483646) + 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
  L.pad = (n, w = 2) => String(n).padStart(w, "0");
  L.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const AVATAR_HUES = ["#F04E23", "#2F5BFF", "#00A3A3", "#3E9A3A", "#E8406A", "#A646C9", "#D98A00", "#4B5670"];
  L.avatarColor = (name) => AVATAR_HUES[L.hash(name || "?") % AVATAR_HUES.length];
  L.initials = (name) => (name || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

  /* ---- Persistent storage (safe when localStorage is unavailable) ------- */
  const mem = {};
  const store = {
    get(key) {
      try { const v = localStorage.getItem(key); return v == null ? (key in mem ? mem[key] : null) : JSON.parse(v); }
      catch (e) { return key in mem ? mem[key] : null; }
    },
    set(key, val) {
      mem[key] = val;
      try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* private mode */ }
    },
    remove(key) {
      delete mem[key];
      try { localStorage.removeItem(key); } catch (e) {}
    },
    keys() {
      const out = new Set(Object.keys(mem));
      try { for (let i = 0; i < localStorage.length; i++) out.add(localStorage.key(i)); } catch (e) {}
      return Array.from(out).filter((k) => k && k.startsWith("luminos."));
    },
  };
  L.storage = store;

  /* ---- Settings --------------------------------------------------------- */
  const DEFAULTS = {
    theme: "auto",            // auto | day | night  (auto follows the sun)
    accent: "flare",
    textScale: 1,
    brightness: 0.85,
    wallpaper: "horizon",
    timeout: 120,             // seconds, 0 = never
    use24h: false,
    lockType: "swipe",        // none | swipe | pin
    pin: "",
    nav: "keys",              // keys | bar
    swapKeys: false,
    wifi: true,
    wifiNet: "Maplewood-5G",
    bluetooth: false,
    btDevice: "",
    data: true,
    airplane: false,
    hotspot: false,
    location: true,
    torch: false,
    dnd: false,
    saver: false,
    rotationLock: true,
    ringer: "sound",          // sound | vibrate | silent
    volRing: 0.7, volMedia: 0.6, volNotif: 0.7, volAlarm: 0.8, volCall: 0.7,
    touchSounds: false,
    ringtone: "Daybreak",
    notifSound: "Glint",
    devOptions: false,
    animScale: 1,
    showTouches: false,
    layoutBounds: false,
    reduceMotion: false,
    appNotif: {},
    deviceName: "Galaxy S4",
    skipBoot: false,
  };
  const SKEY = "luminos.settings.v1";
  let settings = Object.assign({}, DEFAULTS, store.get(SKEY) || {});
  L.settings = {
    defaults: DEFAULTS,
    get: (k) => settings[k],
    all: () => Object.assign({}, settings),
    set(k, v) {
      if (settings[k] === v && typeof v !== "object") return;
      settings[k] = v;
      store.set(SKEY, settings);
      L.emit("set:" + k, v);
      L.emit("settings", { key: k, value: v });
    },
    patch(obj) { for (const k in obj) this.set(k, obj[k]); },
    toggle(k) { this.set(k, !settings[k]); return settings[k]; },
    reset() { settings = Object.assign({}, DEFAULTS); store.set(SKEY, settings); for (const k in settings) L.emit("set:" + k, settings[k]); L.emit("settings", {}); },
    watch(k, fn) { fn(settings[k]); return L.on("set:" + k, fn); },
  };

  /* ---- Per-app data ----------------------------------------------------- */
  L.data = function (ns) {
    const key = "luminos.data." + ns;
    return {
      get(def) { const v = store.get(key); return v == null ? (typeof def === "function" ? def() : def) : v; },
      set(v) { store.set(key, v); },
      clear() { store.remove(key); },
    };
  };
  L.data.clear = (ns) => store.remove("luminos.data." + ns);
  L.factoryReset = () => { store.keys().forEach((k) => store.remove(k)); };

  /* ---- Motion ----------------------------------------------------------- */
  const EASE = {
    standard: "cubic-bezier(.2,0,0,1)",
    out: "cubic-bezier(.05,.7,.1,1)",
    in: "cubic-bezier(.3,0,.8,.15)",
    spring: "cubic-bezier(.34,1.36,.64,1)",
    linear: "linear",
  };
  L.ease = EASE;
  L.animScale = () => (settings.reduceMotion ? 0 : settings.animScale);
  L.dur = (ms) => ms * L.animScale();
  /** Web Animations wrapper; resolves when finished. Duration is scaled. */
  L.animate = function (el, frames, opts = {}) {
    const d = L.dur(opts.duration ?? 240);
    if (!el || !el.animate) return Promise.resolve();
    const a = el.animate(frames, {
      duration: Math.max(d, 1),
      easing: EASE[opts.easing] || opts.easing || EASE.standard,
      delay: L.dur(opts.delay || 0),
      fill: opts.fill || "both",
    });
    return a.finished.then(() => {
      if (opts.commit !== false && a.commitStyles) { try { a.commitStyles(); } catch (e) {} }
      if (!opts.keep) a.cancel();
      return a;
    }).catch(() => a);
  };
  /** Wait for the next frame(s). */
  L.frame = () => new Promise((r) => requestAnimationFrame(() => r()));

  /* ---- Formatting ------------------------------------------------------- */
  L.fmt = {
    timeParts(d = new Date(), use24 = settings.use24h) {
      const H = d.getHours(), M = d.getMinutes();
      if (use24) return { hm: L.pad(H) + ":" + L.pad(M), ampm: "" };
      return { hm: ((H + 11) % 12 + 1) + ":" + L.pad(M), ampm: H < 12 ? "AM" : "PM" };
    },
    time(d = new Date(), use24 = settings.use24h) {
      const p = L.fmt.timeParts(d, use24);
      return p.ampm ? p.hm + " " + p.ampm : p.hm;
    },
    date(d = new Date(), opts = { weekday: "long", month: "long", day: "numeric" }) {
      return new Intl.DateTimeFormat("en-CA", opts).format(d);
    },
    relative(ts) {
      const now = Date.now(), d = new Date(ts), diff = now - ts;
      if (diff < 60e3) return "Now";
      if (diff < 3600e3) return Math.floor(diff / 60e3) + " min";
      const today = new Date(); today.setHours(0, 0, 0, 0);
      if (ts >= today.getTime()) return L.fmt.time(d);
      if (ts >= today.getTime() - 86400e3) return "Yesterday";
      if (diff < 6 * 86400e3) return L.fmt.date(d, { weekday: "short" });
      return L.fmt.date(d, { month: "short", day: "numeric" });
    },
    duration(ms, withCs) {
      const neg = ms < 0; ms = Math.abs(ms);
      const h = Math.floor(ms / 3600e3), m = Math.floor(ms / 60e3) % 60, s = Math.floor(ms / 1000) % 60, cs = Math.floor(ms / 10) % 100;
      let out = (h ? h + ":" + L.pad(m) : m) + ":" + L.pad(s);
      if (withCs) out += "." + L.pad(cs);
      return (neg ? "-" : "") + out;
    },
    /** Decimal units, as phones label storage (16 GB = 16 000 000 000 bytes). */
    bytes(n) {
      const f = (v, d) => v.toFixed(d).replace(/\.0+$/, "");
      n = Math.max(0, Math.round(n));
      if (n < 1e3) return n + " B";
      if (n < 1e6) return f(n / 1e3, n < 1e4 ? 1 : 0) + " KB";
      if (n < 1e9) return f(n / 1e6, n < 1e8 ? 1 : 0) + " MB";
      return f(n / 1e9, n < 1e11 ? 1 : 0) + " GB";
    },
    phone(num) {
      const d = String(num).replace(/\D/g, "");
      if (d.length === 10) return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
      if (d.length === 11 && d[0] === "1") return `+1 (${d.slice(1, 4)}) ${d.slice(4, 7)}-${d.slice(7)}`;
      return num;
    },
  };

  /* ---- Sound: synthesized with Web Audio -------------------------------- */
  let ctx = null;
  function ac() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (e) { return null; }
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  }
  // Unlock audio on the first user gesture (browser autoplay policy).
  window.addEventListener("pointerdown", () => ac(), { once: true, capture: true });

  function note(c, freq, t, dur, { type = "sine", gain = 0.2, attack = 0.008, release = 0.18 } = {}) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + release);
    o.connect(g); g.connect(c.destination);
    o.start(t); o.stop(t + dur + release + 0.05);
  }
  const N = (n) => 440 * Math.pow(2, (n - 69) / 12); // midi -> Hz
  const TONES = {
    // ringtones (one phrase; looped by L.sound.loop)
    Daybreak: { len: 2.2, play: (c, t, g) => [72, 76, 79, 84, 79, 84].forEach((n, i) => note(c, N(n), t + i * 0.16, 0.14, { gain: g, type: "triangle" })) },
    Meridian: { len: 2.0, play: (c, t, g) => [67, 74, 71, 79].forEach((n, i) => note(c, N(n), t + i * 0.22, 0.2, { gain: g })) },
    Lantern: { len: 2.4, play: (c, t, g) => [64, 71, 76, 71, 64, 71].forEach((n, i) => note(c, N(n), t + i * 0.18, 0.12, { gain: g, type: "sine" })) },
    // notification sounds
    Glint: { len: 0.5, play: (c, t, g) => { note(c, N(88), t, 0.06, { gain: g }); note(c, N(95), t + 0.09, 0.12, { gain: g * 0.8 }); } },
    Ripple: { len: 0.6, play: (c, t, g) => [84, 88, 91].forEach((n, i) => note(c, N(n), t + i * 0.07, 0.07, { gain: g * 0.8 })) },
    Pebble: { len: 0.4, play: (c, t, g) => note(c, N(79), t, 0.1, { gain: g, type: "triangle" }) },
    // system
    Alarm: { len: 1.2, play: (c, t, g) => [0, 0.16, 0.32, 0.48].forEach((d) => note(c, N(88), t + d, 0.09, { gain: g, type: "square" })) },
    tap: { len: 0.05, play: (c, t, g) => note(c, 1800, t, 0.006, { gain: g * 0.25, release: 0.02, type: "triangle" }) },
    unlock: { len: 0.3, play: (c, t, g) => { note(c, N(76), t, 0.05, { gain: g * 0.5 }); note(c, N(83), t + 0.06, 0.08, { gain: g * 0.5 }); } },
    lock: { len: 0.3, play: (c, t, g) => { note(c, N(83), t, 0.05, { gain: g * 0.5 }); note(c, N(76), t + 0.06, 0.08, { gain: g * 0.5 }); } },
    charge: { len: 0.5, play: (c, t, g) => [72, 79, 84].forEach((n, i) => note(c, N(n), t + i * 0.08, 0.1, { gain: g * 0.6 })) },
    send: { len: 0.25, play: (c, t, g) => { note(c, N(79), t, 0.04, { gain: g * 0.45 }); note(c, N(91), t + 0.05, 0.06, { gain: g * 0.4 }); } },
    pop: { len: 0.2, play: (c, t, g) => note(c, N(86), t, 0.05, { gain: g * 0.5, type: "triangle" }) },
    trash: { len: 0.3, play: (c, t, g) => { note(c, N(67), t, 0.05, { gain: g * 0.4 }); note(c, N(60), t + 0.06, 0.08, { gain: g * 0.35 }); } },
    boot: { len: 2, play: (c, t, g) => [60, 67, 72, 76].forEach((n, i) => note(c, N(n), t + i * 0.28, 0.9, { gain: g * 0.35, attack: 0.08, release: 0.9 })) },
  };
  const DTMF = { 1: [697, 1209], 2: [697, 1336], 3: [697, 1477], 4: [770, 1209], 5: [770, 1336], 6: [770, 1477], 7: [852, 1209], 8: [852, 1336], 9: [852, 1477], "*": [941, 1209], 0: [941, 1336], "#": [941, 1477] };

  function streamGain(stream) {
    const mode = settings.ringer;
    if ((stream === "ring" || stream === "notif" || stream === "system") && mode !== "sound") return 0;
    const v = { ring: settings.volRing, notif: settings.volNotif, media: settings.volMedia, alarm: settings.volAlarm, call: settings.volCall, system: settings.volNotif * 0.6 }[stream] ?? 0.5;
    return v * 0.32;
  }
  L.sound = {
    names: { ringtones: ["Daybreak", "Meridian", "Lantern"], notifications: ["Glint", "Ripple", "Pebble"] },
    play(name, stream = "system", gainOverride) {
      const c = ac(); const tone = TONES[name];
      const g = gainOverride ?? streamGain(stream);
      if (!c || !tone || g <= 0) return;
      tone.play(c, c.currentTime + 0.01, g);
    },
    dtmf(key) {
      const c = ac(); const f = DTMF[key]; const g = streamGain("media") * 0.5;
      if (!c || !f || g <= 0) return;
      const t = c.currentTime + 0.005;
      f.forEach((fr) => note(c, fr, t, 0.12, { gain: g, release: 0.04 }));
    },
    /** Loop a tone until the returned stop() is called. */
    loop(name, stream = "ring") {
      const tone = TONES[name] || TONES.Daybreak;
      let alive = true, timer = 0;
      const tick = () => {
        if (!alive) return;
        L.sound.play(name, stream);
        timer = setTimeout(tick, tone.len * 1000);
      };
      tick();
      return () => { alive = false; clearTimeout(timer); };
    },
  };

  /* ---- System clock: 'tick' every second, 'minute' on minute change ----- */
  let lastMinute = -1;
  setInterval(() => {
    const d = new Date();
    L.emit("tick", d);
    if (d.getMinutes() !== lastMinute) { lastMinute = d.getMinutes(); L.emit("minute", d); }
  }, 1000);

  /* ---- Haptics: shakes the simulated device ----------------------------- */
  L.vibrate = function (ms = 300) {
    const total = Array.isArray(ms) ? ms.reduce((a, b) => a + b, 0) : ms;
    try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {}
    const phone = document.getElementById("phone");
    if (!phone) return;
    phone.classList.add("vibrating");
    clearTimeout(L.vibrate._t);
    L.vibrate._t = setTimeout(() => phone.classList.remove("vibrating"), total);
  };
  /** Alert = ring/notify sound + vibration according to ringer mode. */
  L.alert = function (kind = "notif") {
    const mode = settings.ringer;
    if (mode === "silent") return;
    if (mode === "vibrate" || kind === "ring") L.vibrate(kind === "ring" ? 600 : 280);
    if (mode === "sound" && kind === "notif") L.sound.play(settings.notifSound, "notif");
  };
})(window.L = window.L || {});
