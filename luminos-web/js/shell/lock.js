/* Lock screen (Keyguard).
   Swipe up anywhere to unlock; with a PIN set, the pad appears after the
   swipe. The Arc shows today's sun path with sunrise and sunset times and
   lines up with the sun in the Horizon wallpaper. */
(function (L) {
  "use strict";
  const h = L.h, S = L.settings, $ = (id) => document.getElementById(id);
  const ARC = { horizon: 400, height: 192, inset: 34 };

  const lock = (L.shell.lock = {
    locked: false,
    pending: null,

    init() {
      const el = (this.el = $("lock"));
      this.wall = h("div.lock-wall");
      this.content = h("div.lock-content");
      this.timeEl = h("div.lock-time");
      this.dateEl = h("div.lock-date");
      this.alarmEl = h("div.lock-alarm");
      this.arcSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      this.arcSvg.setAttribute("class", "arc");
      this.arcSvg.setAttribute("viewBox", "0 0 360 640");
      this.riseEl = h("div.arc-label", { style: "left:16px" });
      this.setEl = h("div.arc-label", { style: "right:16px" });
      this.notifEl = h("div.lock-notifs");
      this.hint = h("div.lock-hint", h("span.chev", L.icon("chevron-up", 20, { stroke: 2.2 })), "Swipe up to unlock");
      this.torchBtn = h("button.lock-corner.tap", { "aria-label": "Flashlight", "aria-pressed": "false", onclick: (e) => { e.stopPropagation(); S.toggle("torch"); } }, L.icon("torch", 22));
      const phoneBtn = h("button.lock-corner.tap", { "aria-label": "Phone", onclick: (e) => { e.stopPropagation(); this.requestUnlock(() => L.am.launch("phone")); } }, L.icon("phone", 22));
      this.content.append(
        this.arcSvg,
        h("div.lock-clock", this.timeEl, this.dateEl, this.alarmEl),
        this.riseEl, this.setEl, this.notifEl,
        h("div.lock-bottom", phoneBtn, this.hint, this.torchBtn)
      );
      el.append(this.wall, h("div.lock-shade"), this.content);
      el.style.display = "none";

      L.gesture(el, {
        axis: "y",
        accept: (i) => i.dy < 0 && !this.pinEl && L.device.state === "on",
        move: (i) => {
          const d = Math.min(0, i.dy);
          this.content.style.transform = `translateY(${d * 0.7}px)`;
          this.content.style.opacity = String(1 + d / 360);
        },
        end: (i) => {
          if (i.dy < -110 || i.vy < -0.5) this.proceed();
          else {
            L.animate(this.content, [{ transform: this.content.style.transform, opacity: this.content.style.opacity }, { transform: "none", opacity: 1 }], { duration: 300, easing: "spring" });
            this.content.style.transform = ""; this.content.style.opacity = "";
          }
        },
      });
      this.content.addEventListener("click", (e) => {
        if (e.target.closest("button")) return;
        L.animate(this.hint, [{ transform: "none" }, { transform: "translateY(-14px)", offset: 0.35 }, { transform: "none" }], { duration: 520, easing: "spring" });
      });
      ["minute", "notifications", "settings", "alarms", "theme"].forEach((ev) => L.on(ev, () => this.locked && this.render()));
      L.on("set:torch", (v) => this.torchBtn.setAttribute("aria-pressed", String(!!v)));
      L.on("wallpaper", () => this.render());
    },

    isLocked() { return this.locked; },

    lock(fromBoot) {
      if (S.get("lockType") === "none") {
        if (fromBoot) { this.locked = false; this.el.style.display = "none"; L.emit("shell"); }
        return;
      }
      this.locked = true;
      this.hidePin(true);
      this.el.style.display = "block";
      this.content.style.transform = ""; this.content.style.opacity = "";
      this.el.style.opacity = ""; this.el.style.transform = "";
      L.shell.drawer.isOpen() && L.shell.drawer.close(false, true);
      L.shell.recents.isOpen() && L.shell.recents.close(false, true);
      this.render();
      L.emit("shell");
    },
    onWake() { if (this.locked) this.render(); },
    back() { if (this.pinEl) this.hidePin(); },

    /** Something wants to happen that needs the device unlocked. */
    requestUnlock(then) {
      this.pending = then || null;
      if (!this.locked) { const p = this.pending; this.pending = null; p && p(); return; }
      this.proceed();
    },
    proceed() {
      if (S.get("lockType") === "pin" && S.get("pin")) this.showPin();
      else this.unlock();
    },
    unlock() {
      if (!this.locked) return;
      this.locked = false;
      L.sound.play("unlock", "system");
      L.notify.markSeen();
      const el = this.el;
      L.animate(el, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-40px)" }], { duration: 300, easing: "standard", commit: false, keep: true })
        .then((a) => { if (!this.locked) el.style.display = "none"; a && a.cancel && a.cancel(); this.hidePin(true); });
      const under = L.am.current ? L.am.current.win : $("home");
      L.animate(under, [{ transform: "scale(.94)", opacity: 0.4 }, { transform: "none", opacity: 1 }], { duration: 420, easing: "out", commit: false });
      L.emit("shell");
      const p = this.pending; this.pending = null;
      if (p) setTimeout(p, L.dur(120));
    },

    /* ---- PIN --------------------------------------------------------- */
    showPin() {
      if (this.pinEl) return;
      let entry = "";
      const pin = S.get("pin");
      const dots = h("div.pin-dots");
      const title = h("h4", "Enter PIN");
      const paint = () => { L.clear(dots); for (let i = 0; i < Math.max(4, pin.length); i++) dots.appendChild(h("i", { class: i < entry.length ? "on" : "" })); };
      const press = (k) => {
        if (k === "del") entry = entry.slice(0, -1);
        else if (entry.length < pin.length) entry += k;
        paint();
        if (entry.length === pin.length) {
          if (entry === pin) setTimeout(() => this.unlock(), 120);
          else {
            title.textContent = "Wrong PIN, try again";
            L.vibrate(300);
            dots.classList.remove("shake"); void dots.offsetWidth; dots.classList.add("shake");
            entry = ""; setTimeout(paint, 300);
          }
        }
      };
      const letters = { 2: "ABC", 3: "DEF", 4: "GHI", 5: "JKL", 6: "MNO", 7: "PQRS", 8: "TUV", 9: "WXYZ" };
      const key = (k) => h("button.pin-key.tap", { onclick: () => press(String(k)), "aria-label": String(k) }, String(k), h("small", letters[k] || " "));
      const pad = h("div.pin-pad",
        [1, 2, 3, 4, 5, 6, 7, 8, 9].map(key),
        h("button.pin-key.fn.tap", { onclick: () => this.hidePin() }, "Cancel"),
        key(0),
        h("button.pin-key.fn.tap", { onclick: () => press("del"), "aria-label": "Delete" }, L.icon("backspace", 24)));
      this.pinEl = h("div.pin", title, dots, pad);
      this.pinKeys = (e) => {
        if (!this.pinEl) return;
        if (/^\d$/.test(e.key)) press(e.key);
        else if (e.key === "Backspace") { e.stopPropagation(); press("del"); }
      };
      window.addEventListener("keydown", this.pinKeys, true);
      paint();
      this.el.appendChild(this.pinEl);
      this.content.style.opacity = 0;
      L.animate(this.pinEl, [{ opacity: 0, transform: "translateY(30px)" }, { opacity: 1, transform: "none" }], { duration: 300, easing: "out" });
    },
    hidePin(instant) {
      if (!this.pinEl) return;
      window.removeEventListener("keydown", this.pinKeys, true);
      const p = this.pinEl; this.pinEl = null;
      this.content.style.transform = ""; this.content.style.opacity = "";
      if (instant) p.remove();
      else L.animate(p, [{ opacity: 1 }, { opacity: 0 }], { duration: 200 }).then(() => p.remove());
      if (!instant) this.pending = null;
    },

    /* ---- Rendering ----------------------------------------------------- */
    render() {
      const d = new Date();
      const tp = L.fmt.timeParts(d);
      L.append(L.clear(this.timeEl), [tp.hm, tp.ampm ? h("small", tp.ampm) : null]);
      this.dateEl.textContent = L.fmt.date(d);
      const next = L.alarms && L.alarms.next();
      L.clear(this.alarmEl);
      if (next) this.alarmEl.append(L.icon("alarm", 14, { stroke: 2 }), next.label);
      this.alarmEl.style.display = next ? "" : "none";
      this.wall.style.backgroundImage = $("wallpaper").style.backgroundImage;
      this.renderArc(d);
      this.renderNotifs();
      this.torchBtn.setAttribute("aria-pressed", String(!!S.get("torch")));
    },
    renderArc(d) {
      const s = L.sun(d);
      const pts = [];
      for (let i = 0; i <= 48; i++) { const p = L.arcPoint(i / 48, 360, ARC.horizon, ARC.height, ARC.inset); pts.push(p.x.toFixed(1) + " " + p.y.toFixed(1)); }
      const full = "M" + pts.join(" L");
      const cut = Math.round(s.p * 48);
      const done = "M" + pts.slice(0, cut + 1).join(" L");
      const now = L.arcPoint(s.p, 360, ARC.horizon, ARC.height, ARC.inset);
      const horizonWall = (S.get("wallpaper") || "horizon") === "horizon";
      this.arcSvg.innerHTML = `
        <path d="${full}" fill="none" stroke="rgba(255,255,255,.45)" stroke-width="1.4" stroke-dasharray="2 6" stroke-linecap="round"/>
        <path d="${done}" fill="none" stroke="rgba(255,255,255,.85)" stroke-width="1.6" stroke-linecap="round"/>
        <line x1="${ARC.inset - 14}" y1="${ARC.horizon}" x2="${360 - ARC.inset + 14}" y2="${ARC.horizon}" stroke="rgba(255,255,255,.35)" stroke-width="1"/>
        ${horizonWall ? `<circle cx="${now.x}" cy="${now.y}" r="25" fill="none" stroke="rgba(255,255,255,.7)" stroke-width="1.3"/>`
          : `<circle cx="${now.x}" cy="${now.y}" r="7" fill="${s.isDay ? "#FFD15C" : "#EEF0F8"}"/><circle cx="${now.x}" cy="${now.y}" r="16" fill="none" stroke="rgba(255,255,255,.6)" stroke-width="1.2"/>`}`;
      const rise = [L.icon("arrow-up", 13, { stroke: 2.2 }), L.fmt.time(s.rise)];
      const set = [L.icon("arrow-down", 13, { stroke: 2.2 }), L.fmt.time(s.set)];
      L.clear(this.riseEl).append(...(s.isDay ? rise : set));
      L.clear(this.setEl).append(...(s.isDay ? set : rise));
      this.riseEl.title = s.isDay ? "Sunrise" : "Sunset";
      this.setEl.title = s.isDay ? "Sunset" : "Next sunrise";
    },
    renderNotifs() {
      const list = L.notify.list;
      L.clear(this.notifEl);
      list.slice(0, 2).forEach((n) => {
        const app = L.apps.get(n.app);
        this.notifEl.appendChild(h("button.lock-notif.tap", { onclick: (e) => { e.stopPropagation(); this.requestUnlock(() => L.notify.open(n.id)); } },
          L.ui.appTile(app, 26), h("div", { style: "min-width:0;flex:1" }, h("b", n.title), h("span", n.text)), h("time", L.fmt.relative(n.time))));
      });
      if (list.length > 2) this.notifEl.appendChild(h("div.lock-more", "+" + (list.length - 2) + " more notifications"));
    },
  });
})(window.L = window.L || {});
