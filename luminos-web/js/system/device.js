/* ==========================================================================
   Device: the simulated Galaxy S4 (SGH-I337M)
   Power states: off -> booting -> on <-> sleep -> off
   Hardware: power key (right), volume rocker (left), physical home key,
   capacitive menu key (left, mapped to Recents) and back key (right),
   notification LED. Keyboard shortcuts mirror the keys.
   ========================================================================== */
(function (L) {
  "use strict";
  const S = L.settings, h = L.h;
  const $ = (id) => document.getElementById(id);
  L.shell = L.shell || {};

  const LAYERS = ["wallpaper", "home", "drawer", "recents-bg", "windows", "recents", "lock", "statusbar", "navbar", "headsup", "shade", "fullscreen", "volume", "power-menu", "overlays", "dim", "boot", "off"];

  const device = (L.device = {
    state: "off",
    scale: 1,
    frameless: false,
    wakeLocks: new Set(),
    lastActivity: Date.now(),
    screen: null,

    init() {
      const screen = (this.screen = $("screen"));
      for (const id of LAYERS) screen.appendChild(h("div.layer", { id }));
      $("off").appendChild(h("div.off-hint", { id: "offHint" }));
      this.wireKeys();
      this.wireScale();
      this.wireActivity();
      this.wireTheme();
      this.wireLed();
      $("off").addEventListener("pointerdown", () => {
        const hint = $("offHint");
        hint.textContent = this.state === "off" ? "Hold the power key to turn on" : "Press the power or home key to wake";
        hint.classList.add("show");
        clearTimeout(this._hintT);
        this._hintT = setTimeout(() => hint.classList.remove("show"), 1800);
      });
      L.on("tick", () => this.checkTimeout());
    },

    /* ---- Power ---------------------------------------------------------- */
    async powerOn() {
      if (this.state !== "off") return;
      this.setState("booting");
      const off = $("off");
      L.animate(off, [{ opacity: 1 }, { opacity: 0 }], { duration: 300 }).then(() => (off.style.display = "none"));
      await L.shell.boot.play(S.get("skipBoot"));
      this.setState("on");
      L.shell.lock.lock(true);
      L.shell.home.goPage(0, false);
      L.emit("booted");
    },
    sleep() {
      if (this.state !== "on") return;
      L.shell.closeTransient();
      this.setState("sleep");
      const off = $("off");
      off.style.display = "block";
      L.animate(off, [{ opacity: 0 }, { opacity: 1 }], { duration: 220 });
      if (S.get("lockType") !== "none") L.shell.lock.lock(false);
      L.sound.play("lock", "system");
    },
    wake() {
      if (this.state !== "sleep") return;
      this.setState("on");
      this.lastActivity = Date.now();
      const off = $("off");
      L.animate(off, [{ opacity: 1 }, { opacity: 0 }], { duration: 260 }).then(() => (off.style.display = "none"));
      L.shell.lock.onWake && L.shell.lock.onWake();
    },
    async shutdown(restart, reason) {
      if (this.state === "off" || this.state === "booting") return;
      L.shell.closeTransient();
      const scr = h("div.shutdown", h("div", L.logo(64, { ink: "#EEF1FA" }), reason || (restart ? "Restarting…" : "Powering off…")));
      $("boot").appendChild(scr);
      $("boot").style.display = "block";
      L.animate(scr, [{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
      await L.sleep(Math.max(500, L.dur(1600)));
      L.am.killAll(true);
      L.shell.lock.lock(true);
      scr.remove();
      $("boot").style.display = "none";
      const off = $("off");
      off.style.display = "block"; off.style.opacity = 1;
      this.setState("off");
      if (restart) { await L.sleep(900); this.powerOn(); }
    },
    setState(s) { this.state = s; L.emit("power", s); this.updateLed(); this.updateKeys(); },
    keepAwake() { return this.wakeLocks.size > 0; },

    /* ---- Screen timeout ------------------------------------------------- */
    wireActivity() {
      const bump = () => { this.lastActivity = Date.now(); if (this._dimmed) { this._dimmed = false; this.applyBrightness(); } };
      ["pointerdown", "wheel", "keydown"].forEach((ev) => this.screen.addEventListener(ev, bump, { passive: true, capture: true }));
      this.bump = bump;
      // capacitive keys light up whenever the screen is touched
      this.screen.addEventListener("pointerdown", () => this.lightKeys(), true);
    },
    checkTimeout() {
      const t = S.get("timeout");
      if (this.state !== "on" || !t || this.keepAwake()) return;
      const idle = (Date.now() - this.lastActivity) / 1000;
      if (idle > t) { this._dimmed = false; this.sleep(); }
      else if (idle > t - 5 && !this._dimmed) { this._dimmed = true; $("dim").style.opacity = 0.55; }
    },

    /* ---- Hardware keys -------------------------------------------------- */
    wireKeys() {
      const hold = (el, onShort, onLong, ms = 650) => {
        let t = 0, longed = false;
        const down = (e) => { e.preventDefault(); el.classList.add("down"); longed = false; t = setTimeout(() => { longed = true; onLong && onLong(); }, ms); };
        const up = () => { if (!el.classList.contains("down")) return; el.classList.remove("down"); clearTimeout(t); if (!longed) onShort && onShort(); };
        el.addEventListener("pointerdown", down);
        el.addEventListener("pointerup", up);
        el.addEventListener("pointerleave", () => { if (el.classList.contains("down")) { el.classList.remove("down"); clearTimeout(t); } });
        el.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && !e.repeat) down(e); });
        el.addEventListener("keyup", (e) => { if (e.key === "Enter" || e.key === " ") up(); });
        return { down, up };
      };
      this.keys = {
        power: hold($("kPower"), () => this.pressPower(false), () => this.pressPower(true)),
        home: hold($("kHome"), () => this.pressHome(false), () => this.pressHome(true), 550),
        menu: hold($("kMenu"), () => this.pressMenu()),
        back: hold($("kBack"), () => this.pressBack()),
      };
      const repeat = (el, dir) => {
        let t = 0, r = 0;
        const stop = () => { clearTimeout(t); clearInterval(r); el.classList.remove("down"); };
        el.addEventListener("pointerdown", (e) => { e.preventDefault(); el.classList.add("down"); this.pressVolume(dir); t = setTimeout(() => (r = setInterval(() => this.pressVolume(dir), 140)), 420); });
        el.addEventListener("pointerup", stop); el.addEventListener("pointerleave", stop);
        el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this.pressVolume(dir); } });
      };
      repeat($("kVolUp"), 1);
      repeat($("kVolDown"), -1);

      // Keyboard shortcuts (ignored while typing in a field)
      let pDown = 0, hDown = false;
      window.addEventListener("keydown", (e) => {
        const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key === "Escape") { e.preventDefault(); if (typing) e.target.blur(); this.pressBack(); return; }
        if (typing) return;
        const k = e.key.toLowerCase();
        if (k === "h" || e.key === "Home") {
          // Like the physical key: a short press goes Home on release, holding opens Recents.
          e.preventDefault();
          if (!e.repeat) { hDown = true; this._hTimer = setTimeout(() => { hDown = false; this.pressHome(true); }, 550); }
        }
        else if (k === "r" || k === "m") { e.preventDefault(); this.pressMenu(); }
        else if (e.key === "Backspace" && !e.target.closest(".lslider,.wheel")) { e.preventDefault(); this.pressBack(); }
        else if (e.key === "+" || e.key === "=" || e.key === "]") { e.preventDefault(); this.pressVolume(1); }
        else if (e.key === "-" || e.key === "_" || e.key === "[") { e.preventDefault(); this.pressVolume(-1); }
        else if (k === "p" && !e.repeat) { e.preventDefault(); pDown = Date.now(); this._pTimer = setTimeout(() => { pDown = 0; this.pressPower(true); }, 650); }
      });
      window.addEventListener("keyup", (e) => {
        if (e.key.toLowerCase() === "p" && pDown) { clearTimeout(this._pTimer); pDown = 0; this.pressPower(false); }
        if ((e.key.toLowerCase() === "h" || e.key === "Home") && hDown) { clearTimeout(this._hTimer); hDown = false; this.pressHome(false); }
      });
    },
    lightKeys() {
      if (this.state !== "on") return;
      [$("kMenu"), $("kBack")].forEach((k) => k.classList.add("lit"));
      clearTimeout(this._litT);
      this._litT = setTimeout(() => [$("kMenu"), $("kBack")].forEach((k) => k.classList.remove("lit")), 1600);
    },
    updateKeys() { if (this.state !== "on") [$("kMenu"), $("kBack")].forEach((k) => k.classList.remove("lit")); },
    pressPower(long) {
      this.bump && this.bump();
      if (long) {
        if (this.state === "off") this.powerOn();
        else if (this.state === "on" || this.state === "sleep") { if (this.state === "sleep") this.wake(); L.shell.power.open(); }
        return;
      }
      if (L.shell.fullscreen && L.shell.fullscreen.onPowerKey && L.shell.fullscreen.onPowerKey()) return;
      if (this.state === "on") this.sleep();
      else if (this.state === "sleep") this.wake();
      else if (this.state === "off") $("off").dispatchEvent(new PointerEvent("pointerdown"));
    },
    pressHome(long) {
      this.bump && this.bump();
      if (this.state === "sleep") { this.wake(); return; }
      if (this.state !== "on") return;
      this.lightKeys();
      if (long) { L.shell.goRecents(); return; }
      L.shell.goHome();
    },
    pressMenu() {
      if (this.state !== "on") return;
      this.bump && this.bump(); this.lightKeys();
      S.get("swapKeys") ? L.am.back() : L.shell.goRecents();
    },
    pressBack() {
      if (this.state !== "on") return;
      this.bump && this.bump(); this.lightKeys();
      S.get("swapKeys") ? L.shell.goRecents() : L.am.back();
    },
    pressVolume(dir) {
      if (this.state !== "on") return;
      this.bump && this.bump();
      if (L.shell.fullscreen && L.shell.fullscreen.onVolumeKey && L.shell.fullscreen.onVolumeKey()) return;
      L.shell.volume.step(dir);
    },

    /* ---- Scaling -------------------------------------------------------- */
    wireScale() {
      const stage = $("stage"), holder = $("holder"), sim = $("sim");
      const fit = () => {
        const narrow = window.innerWidth < 560;
        this.frameless = narrow;
        sim.toggleAttribute("data-frameless", narrow);
        const mode = stage.dataset.scale || "fit";
        const fw = narrow ? 360 : 403, fh = narrow ? 640 : 789;
        const pad = narrow ? 0 : 40;
        let s;
        if (mode === "actual" && !narrow) s = 3 / (window.devicePixelRatio || 1);
        else s = Math.min((stage.clientWidth - pad) / fw, (stage.clientHeight - pad) / fh);
        s = Math.max(0.3, Math.min(s, narrow ? 4 : 1.6));
        this.scale = s;
        holder.style.setProperty("--scale", s);
        $("phone").style.setProperty("--scale", s);
        this.applyNav();
      };
      this.fit = fit;
      const ro = new ResizeObserver(fit);
      ro.observe(stage);
      window.addEventListener("resize", fit);
      fit();
    },

    /* ---- Theme, accent, text size, brightness, debug overlays ---------- */
    currentTheme() {
      const t = S.get("theme");
      if (S.get("saver")) return "night";
      return t === "auto" ? L.autoTheme() : t;
    },
    wireTheme() {
      const apply = () => {
        const sc = this.screen;
        const theme = this.currentTheme();
        const changed = sc.dataset.theme !== theme;
        sc.dataset.theme = theme;
        sc.dataset.accent = S.get("accent");
        sc.style.setProperty("--ts", S.get("textScale"));
        sc.style.setProperty("--anim", L.animScale());
        sc.classList.toggle("still", L.animScale() === 0);
        sc.classList.toggle("show-touches", !!S.get("showTouches"));
        sc.classList.toggle("layout-bounds", !!S.get("layoutBounds"));
        if (changed) L.emit("theme", theme);
      };
      this.applyTheme = apply;
      ["theme", "accent", "textScale", "animScale", "reduceMotion", "saver", "showTouches", "layoutBounds"].forEach((k) => L.on("set:" + k, apply));
      L.on("minute", apply);
      apply();
      L.on("set:brightness", () => this.applyBrightness());
      this.applyBrightness();
      L.on("set:nav", () => this.applyNav());
      // show touches
      this.screen.addEventListener("pointerdown", (e) => {
        if (!S.get("showTouches")) return;
        const r = this.screen.getBoundingClientRect(), s = this.scale;
        const dot = h("i.touch-dot");
        const place = (ev) => { dot.style.left = (ev.clientX - r.left) / s + "px"; dot.style.top = (ev.clientY - r.top) / s + "px"; };
        place(e); this.screen.appendChild(dot);
        const mv = (ev) => place(ev);
        const up = () => { dot.remove(); window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
        window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
      }, true);
    },
    applyBrightness() { $("dim").style.opacity = ((1 - S.get("brightness")) * 0.72).toFixed(3); },
    applyNav() {
      if (!this.screen) return;
      const bar = this.frameless || S.get("nav") === "bar";
      this.screen.classList.toggle("nav-bar", bar);
      this.screen.style.setProperty("--nav-h", bar ? "48px" : "0px");
      L.emit("nav", bar);
    },

    /* ---- Notification LED ----------------------------------------------- */
    wireLed() {
      ["notifications", "battery", "power"].forEach((ev) => L.on(ev, () => this.updateLed()));
    },
    updateLed() {
      const led = $("led");
      if (!led) return;
      let st = "";
      if (L.battery && L.battery.charging) st = L.battery.level >= 1 ? "charged" : "charging";
      else if (this.state === "sleep" && L.notify && L.notify.unseen) st = "pulse";
      led.dataset.state = st;
    },
  });

  /* ---- Shell coordination: what "home", "back" and "recents" mean ------- */
  Object.assign(L.shell, {
    /** Close transient system UI (shade, volume, power menu, drawer, recents). */
    closeTransient() {
      const s = L.shell;
      s.power && s.power.close();
      s.volume && s.volume.close();
      s.shade && s.shade.close(false);
      s.recents && s.recents.isOpen() && s.recents.close(false);
    },
    goHome() {
      const s = L.shell;
      if (s.fullscreen.active() && !s.fullscreen.onHome()) return;
      if (s.lock.isLocked()) return;
      const hadOverlay = (s.shade && s.shade.isOpen()) || (s.power && s.power.isOpen());
      s.power.close(); s.volume.close(); s.shade.close();
      L.backStack.closeIn(document.getElementById("overlays"));
      if (s.recents.isOpen()) { s.recents.close(false); L.am.home(true); return; }
      if (s.drawer.isOpen()) { s.drawer.close(); return; }
      if (L.am.current) { L.am.home(); return; }
      if (!hadOverlay) s.home.goPage(0);
    },
    goRecents() {
      const s = L.shell;
      if (s.lock.isLocked() || L.device.state !== "on") return;
      s.power.close(); s.volume.close(); s.shade.close(false);
      if (s.drawer.isOpen()) s.drawer.close(false);
      s.recents.toggle();
    },
    /** Back for system surfaces; returns true when consumed. */
    handleBack() {
      const s = L.shell;
      if (s.power.isOpen()) { s.power.close(); return true; }
      if (s.volume.isOpen()) { s.volume.close(); return true; }
      if (L.backStack.pop((host) => document.getElementById("overlays").contains(host))) return true;
      if (s.shade.isOpen()) { s.shade.close(); return true; }
      if (s.fullscreen && s.fullscreen.active()) { s.fullscreen.onBack(); return true; }
      if (s.lock.isLocked()) { s.lock.back && s.lock.back(); return true; }
      if (s.recents.isOpen()) { s.recents.close(true); return true; }
      if (s.drawer.isOpen()) { if (!s.drawer.back()) s.drawer.close(); return true; }
      return false;
    },
  });
})(window.L = window.L || {});
