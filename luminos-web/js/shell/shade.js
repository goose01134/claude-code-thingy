/* Notification shade + quick settings + heads-up notifications.
   Pull down once: first row of tiles, brightness and notifications.
   Pull down again (or drag the tiles): all twelve tiles.
   Long-press a tile to open its settings page. */
(function (L) {
  "use strict";
  const h = L.h, S = L.settings, $ = (id) => document.getElementById(id);
  const ROW_H = 92;

  const ringerLabel = { sound: "Sound", vibrate: "Vibrate", silent: "Silent" };
  const TILES = [
    { id: "wifi", label: "Wi-Fi", icon: () => (S.get("wifi") ? "wifi" : "wifi-off"), on: () => S.get("wifi"), sub: () => (S.get("wifi") ? S.get("wifiNet") || "Not connected" : "Off"), tap: () => S.toggle("wifi"), page: "wifi" },
    { id: "bluetooth", label: "Bluetooth", icon: () => "bluetooth", on: () => S.get("bluetooth"), sub: () => (S.get("bluetooth") ? S.get("btDevice") || "On" : "Off"), tap: () => S.toggle("bluetooth"), page: "bluetooth" },
    { id: "data", label: "Mobile data", icon: () => "data", on: () => S.get("data") && !S.get("airplane"), sub: () => (S.get("airplane") ? "Airplane mode" : S.get("data") ? "LTE" : "Off"), tap: () => { if (S.get("airplane")) L.ui.toast("Turn off Airplane mode first"); else S.toggle("data"); }, page: "mobile" },
    { id: "airplane", label: "Airplane", icon: () => "airplane", on: () => S.get("airplane"), sub: () => (S.get("airplane") ? "On" : "Off"), tap: () => S.toggle("airplane"), page: "network" },
    { id: "torch", label: "Flashlight", icon: () => "torch", on: () => S.get("torch"), sub: () => (S.get("torch") ? "On" : "Off"), tap: () => S.toggle("torch") },
    { id: "dnd", label: "Do not disturb", icon: () => "dnd", on: () => S.get("dnd"), sub: () => (S.get("dnd") ? "On" : "Off"), tap: () => S.toggle("dnd"), page: "notifications" },
    { id: "saver", label: "Battery saver", icon: () => "leaf", on: () => S.get("saver"), sub: () => L.battery.pct + "%", tap: () => S.toggle("saver"), page: "battery" },
    { id: "theme", label: "Theme", icon: () => (S.get("theme") === "day" ? "sun" : S.get("theme") === "night" ? "moon" : "theme"), on: () => S.get("theme") !== "auto", sub: () => ({ auto: "Auto", day: "Day", night: "Night" })[S.get("theme")], tap: () => S.set("theme", { auto: "day", day: "night", night: "auto" }[S.get("theme")]), page: "display" },
    { id: "ringer", label: "Sound", icon: () => ({ sound: "volume", vibrate: "vibrate", silent: "bell-off" })[S.get("ringer")], on: () => S.get("ringer") !== "sound", sub: () => ringerLabel[S.get("ringer")], tap: () => S.set("ringer", { sound: "vibrate", vibrate: "silent", silent: "sound" }[S.get("ringer")]), page: "sound" },
    { id: "rotate", label: "Rotation", icon: () => (S.get("rotationLock") ? "rotate-lock" : "rotate"), on: () => !S.get("rotationLock"), sub: () => (S.get("rotationLock") ? "Portrait" : "Auto-rotate"), tap: () => { S.toggle("rotationLock"); if (!S.get("rotationLock")) L.ui.toast("LUMINOS Web stays in portrait; the setting is saved for the device build"); } },
    { id: "location", label: "Location", icon: () => "location", on: () => S.get("location"), sub: () => (S.get("location") ? "On" : "Off"), tap: () => S.toggle("location"), page: "location" },
    { id: "hotspot", label: "Hotspot", icon: () => "hotspot", on: () => S.get("hotspot"), sub: () => (S.get("hotspot") ? "Sharing data" : "Off"), tap: () => { if (S.get("airplane")) L.ui.toast("Turn off Airplane mode first"); else S.toggle("hotspot"); }, page: "hotspot" },
  ];

  const shade = (L.shell.shade = {
    open_: false,
    expanded: false,
    init() {
      const el = (this.el = $("shade"));
      this.whenEl = h("div.when");
      const head = h("div.shade-head", this.whenEl,
        L.ui.iconBtn("sliders", () => L.am.launch("settings"), { label: "Settings" }),
        L.ui.iconBtn("power", () => { this.close(false); L.shell.power.open(); }, { label: "Power menu" }));
      this.grid = h("div.qs-grid");
      this.tileEls = TILES.map((t) => {
        const face = h("span.qs-face");
        const b = h("button.qs-tile", { "aria-label": t.label, onclick: () => { t.tap(); } }, face, h("span.qs-lbl", t.label), h("span.qs-sub"));
        if (t.page) L.gesture(b, { long: () => { L.vibrate(30); L.am.launch("settings", { intent: { page: t.page } }); } });
        b._t = t;
        this.grid.appendChild(b);
        return b;
      });
      this.bright = L.ui.slider({ value: S.get("brightness"), icon: "sun", label: "Brightness", onInput: (v) => S.set("brightness", Math.max(0.08, v)) });
      this.qs = h("div.qs", this.grid, h("div.qs-bright", this.bright, L.ui.iconBtn("chevron-down", () => this.expand(!this.expanded), { label: "Expand quick settings", cls: "sm" })));
      this.clearBtn = L.ui.button("Clear all", { variant: "text", onClick: () => this.clearAll() });
      this.list = h("div.notif-list.scroll-y");
      this.grip = h("div.shade-grip", { role: "button", "aria-label": "Close", onclick: () => this.close() }, h("i"));
      el.append(head, this.qs, h("div.notif-head", h("b", "Notifications"), this.clearBtn), this.list, this.grip);
      this.renderTiles();
      this.renderList();
      this.setExpanded(false, false);
      ["settings", "battery"].forEach((e) => L.on(e, () => this.renderTiles()));
      L.on("set:brightness", (v) => this.bright.set(v));
      L.on("notifications", () => this.renderList());
      L.on("tick", () => this.open_ && this.renderWhen());
      L.on("headsup", (n) => this.headsUp(n));

      L.gesture(el, {
        axis: "y",
        accept: (i) => {
          const inList = this.list.contains(i.target);
          if (i.dy > 0) return !this.expanded && (!inList || this.list.scrollTop <= 0);
          return !inList || this.list.scrollTop + this.list.clientHeight >= this.list.scrollHeight - 1;
        },
        start: (i) => { this._mode = i.dy > 0 ? "expand" : "close"; },
        move: (i) => {
          if (this._mode === "expand") this.qsProgress(L.clamp(i.dy / 160, 0, 1));
          else this.el.style.transform = `translateY(${Math.min(0, i.dy)}px)`;
        },
        end: (i) => {
          if (this._mode === "expand") this.setExpanded(i.dy > 70 || i.vy > 0.4);
          else if (i.dy < -90 || i.vy < -0.5) this.close(true, Math.min(0, i.dy));
          else { L.animate(this.el, [{ transform: this.el.style.transform }, { transform: "translateY(0)" }], { duration: 220, easing: "out" }); this.el.style.transform = "translateY(0)"; }
        },
      });
    },
    isOpen() { return this.open_; },

    /* ---- open / close / drag ------------------------------------------ */
    dragBegin() {
      if (L.device.state !== "on") return;
      this.renderWhen(); this.renderTiles();
      this.setExpanded(false, false);
      this.el.classList.add("dragging");
      this.el.style.transform = "translateY(-100%)";
      this._dragging = true;
    },
    dragMove(dy) {
      if (!this._dragging) return;
      const y = Math.min(0, -640 + dy * 1.25);
      this.el.style.transform = `translateY(${y}px)`;
      if (dy > 420) this.qsProgress(L.clamp((dy - 420) / 160, 0, 1));
    },
    dragEnd(dy, vy) {
      if (!this._dragging) return;
      this._dragging = false;
      const y = Math.min(0, -640 + dy * 1.25);
      if (dy > 90 || vy > 0.4) this.open(dy > 520, y);
      else this.close(true, y);
    },
    open(expanded, fromY = -640) {
      this.open_ = true;
      this.el.classList.add("open");
      this.el.classList.remove("dragging");
      this.renderWhen(); this.renderTiles();
      this.setExpanded(!!expanded);
      L.animate(this.el, [{ transform: `translateY(${fromY}px)` }, { transform: "translateY(0)" }], { duration: 340, easing: "out" });
      this.el.style.transform = "translateY(0)";
      L.notify.markSeen();
      this.hideHeadsUp();
      L.emit("shell");
    },
    close(animate = true, fromY) {
      const was = this.open_ || this.el.classList.contains("dragging");
      this.open_ = false; this._dragging = false;
      this.el.classList.remove("dragging");
      if (!was) return;
      const done = () => { if (!this.open_) { this.el.classList.remove("open"); this.list.scrollTop = 0; } };
      if (!animate) { this.el.style.transform = "translateY(-100%)"; done(); }
      else {
        L.animate(this.el, [{ transform: `translateY(${fromY ?? 0}px)` }, { transform: "translateY(-100%)" }], { duration: 260, easing: "standard" }).then(done);
        this.el.style.transform = "translateY(-100%)";
      }
      L.emit("shell");
    },
    expand(v) { this.setExpanded(v); },
    qsProgress(p) {
      const rows = Math.ceil(TILES.length / 4);
      this.grid.style.transition = "none";
      this.grid.style.maxHeight = L.lerp(ROW_H, ROW_H * rows, p) + "px";
    },
    setExpanded(v, animate = true) {
      this.expanded = v;
      const rows = Math.ceil(TILES.length / 4);
      this.grid.style.transition = animate ? `max-height ${L.dur(300)}ms var(--ease)` : "none";
      this.grid.style.maxHeight = (v ? ROW_H * rows : ROW_H) + "px";
      this.grid.style.overflow = "hidden";
      const chev = this.qs.querySelector(".qs-bright .icon-btn");
      chev.style.transform = v ? "rotate(180deg)" : "";
      chev.setAttribute("aria-label", v ? "Collapse quick settings" : "Expand quick settings");
    },

    /* ---- rendering ----------------------------------------------------- */
    renderWhen() {
      const d = new Date();
      L.clear(this.whenEl).append(h("b", L.fmt.time(d)), h("span", L.fmt.date(d)));
    },
    renderTiles() {
      for (const b of this.tileEls) {
        const t = b._t;
        b.setAttribute("aria-pressed", String(!!t.on()));
        const face = b.firstChild;
        const name = t.icon();
        if (face._icon !== name) { L.clear(face).appendChild(L.icon(name, 22)); face._icon = name; }
        b.lastChild.textContent = t.sub();
      }
    },
    card(n, onDismiss) {
      const app = L.apps.get(n.app);
      const actions = (n.actions || []).map((a) => L.ui.button(a.label, { variant: "text", onClick: (e) => { e && e.stopPropagation && e.stopPropagation(); if (!n.keep && !n.ongoing) L.notify.cancel(n.id); if (a.run) a.run(); else L.am.launch(n.app, { intent: a.intent }); } }));
      const body = h("div.n-body", h("div.n-text", h("b", n.title), n.text && h("p", n.text)), n.avatar && L.ui.avatar(n.avatar, 38));
      const card = h("div.notif.tap", { role: "button", tabindex: 0, class: n.ongoing ? "ongoing" : "", onclick: (e) => { if (e.target.closest(".n-actions")) return; L.notify.open(n.id); } },
        h("div.n-top", L.ui.appTile(app, 20), app.name, h("time", n.ongoing ? "Ongoing" : L.fmt.relative(n.time))),
        body, actions.length ? h("div.n-actions", actions) : null);
      if (!n.ongoing) L.gesture(card, {
        axis: "x",
        move: (i) => { card.style.transform = `translateX(${i.dx}px)`; card.style.opacity = String(1 - Math.min(0.9, Math.abs(i.dx) / 300)); },
        end: (i) => {
          if (Math.abs(i.dx) > 110 || Math.abs(i.vx) > 0.6) {
            const dir = (i.dx || i.vx) > 0 ? 1 : -1;
            L.animate(card, [{ transform: card.style.transform, opacity: card.style.opacity }, { transform: `translateX(${dir * 400}px)`, opacity: 0 }], { duration: 200, keep: true }).then(onDismiss);
          } else { L.animate(card, [{ transform: card.style.transform, opacity: card.style.opacity }, { transform: "none", opacity: 1 }], { duration: 220, easing: "spring" }); card.style.transform = ""; card.style.opacity = ""; }
        },
      });
      return card;
    },
    renderList() {
      const list = L.notify.list;
      L.clear(this.list);
      this.clearBtn.style.visibility = list.some((n) => !n.ongoing) ? "visible" : "hidden";
      if (!list.length) { this.list.appendChild(L.ui.empty("bell", "All caught up", "New notifications will appear here.")); return; }
      list.forEach((n) => this.list.appendChild(this.card(n, () => L.notify.cancel(n.id))));
    },
    clearAll() {
      const cards = Array.from(this.list.querySelectorAll(".notif:not(.ongoing)"));
      cards.forEach((c, i) => L.animate(c, [{ transform: "none", opacity: 1 }, { transform: "translateX(380px)", opacity: 0 }], { duration: 220, delay: i * 40, keep: true }));
      setTimeout(() => L.notify.clearAll(), L.dur(220 + cards.length * 40));
    },

    /* ---- heads-up ------------------------------------------------------ */
    headsUp(n) {
      if (L.device.state !== "on" || this.open_ || L.shell.lock.isLocked() || L.shell.fullscreen.active()) return;
      if (L.am.isForeground(n.app) && n.quietInApp) return;
      this.hideHeadsUp(true);
      const host = $("headsup");
      const card = this.card(n, () => { L.notify.cancel(n.id); this.hideHeadsUp(true); });
      host.appendChild(card);
      L.animate(card, [{ transform: "translateY(-120%)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 360, easing: "out" });
      L.gesture(card, { axis: "y", accept: (i) => i.dy < 0, move: (i) => (card.style.transform = `translateY(${Math.min(0, i.dy)}px)`), end: (i) => { if (i.dy < -30) this.hideHeadsUp(); else card.style.transform = ""; } });
      card.addEventListener("click", () => this.hideHeadsUp(true));
      this._huT = setTimeout(() => this.hideHeadsUp(), 4200);
    },
    hideHeadsUp(instant) {
      clearTimeout(this._huT);
      const host = $("headsup");
      Array.from(host.children).forEach((c) => {
        if (instant) c.remove();
        else L.animate(c, [{ transform: c.style.transform || "none", opacity: 1 }, { transform: "translateY(-120%)", opacity: 0 }], { duration: 240, keep: true }).then(() => c.remove());
      });
    },
  });
})(window.L = window.L || {});
