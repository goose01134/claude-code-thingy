/* Home screen (Launcher) + wallpaper.
   Page 1: glance (date, sunset, next alarm, next event) + app grid.
   Page 2: live widgets (agenda, world clocks, battery & storage).
   Gestures: swipe sideways between pages, up for the app drawer, down for
   the shade. Long-press an icon for shortcuts, empty space for options. */
(function (L) {
  "use strict";
  const h = L.h, S = L.settings, $ = (id) => document.getElementById(id);
  const GRID = ["clock", "calendar", "gallery", "files", "calculator", "settings"];
  const DOCK = ["phone", "messages", "contacts", "browser"];
  const PAGE_W = 360;

  const SHORTCUTS = {
    phone: [["Keypad", "keypad", { tab: "keypad" }], ["Call history", "history", { tab: "recents" }]],
    messages: [["New message", "edit", { action: "compose" }]],
    contacts: [["New contact", "user-plus", { action: "new" }]],
    browser: [["New tab", "plus", { action: "new-tab" }], ["Bookmarks", "bookmark", { action: "bookmarks" }]],
    clock: [["New alarm", "alarm", { tab: "alarm", action: "new-alarm" }], ["Timer", "timer", { tab: "timer" }], ["Stopwatch", "stopwatch", { tab: "stopwatch" }]],
    calendar: [["New event", "plus", { action: "new-event" }], ["Today", "calendar", { action: "today" }]],
    gallery: [["Favourites", "heart", { album: "favourites" }]],
    files: [["Downloads", "download", { path: "/Download" }], ["Documents", "file-text", { path: "/Documents" }]],
    settings: [["Wi-Fi", "wifi", { page: "wifi" }], ["Display", "display", { page: "display" }], ["Battery", "battery", { page: "battery" }]],
  };

  const home = (L.shell.home = {
    page: 0,
    pages: 2,
    icons: {},

    init() {
      const el = (this.el = $("home"));
      this.track = h("div.home-track");
      this.pagesEl = h("div.home-pages", this.track);
      this.dots = h("div.page-dots", { "aria-hidden": "true" });
      this.dock = h("div.dock");
      el.append(this.pagesEl, this.dots, this.dock);
      this.page1 = h("div.home-page");
      this.page2 = h("div.home-page.scroll-y", { style: "padding-top:22px" });
      this.track.append(this.page1, this.page2);
      this.glance = h("div.glance");
      this.grid = h("div.app-grid.home-grid");
      this.page1.append(this.glance, this.grid);
      GRID.forEach((id) => this.grid.appendChild(this.iconFor(id)));
      DOCK.forEach((id) => this.dock.appendChild(this.iconFor(id)));
      for (let i = 0; i < this.pages; i++) this.dots.appendChild(h("i"));
      this.renderGlance();
      this.renderWidgets();
      this.goPage(0, false);
      this.wireGestures();
      this.renderWallpaper();
      ["minute", "alarms", "calendar", "battery", "worldclocks", "files"].forEach((e) => L.on(e, () => { this.renderGlance(); this.renderWidgets(); }));
      L.on("minute", () => { if ((S.get("wallpaper") || "horizon") === "horizon" && !S.get("saver")) this.renderWallpaper(); });
      L.on("set:wallpaper", () => this.renderWallpaper());
      L.on("set:use24h", () => { this.renderGlance(); this.renderWidgets(); });
      L.on("badge", ({ id, n }) => this.setBadge(id, n));
    },

    /* ---- Icons ------------------------------------------------------- */
    iconFor(id) {
      const app = L.apps.get(id);
      const tile = L.ui.appTile(app, 54);
      const wrap = h("span.tile-wrap", tile);
      const el = h("button.app-icon.tap", { "aria-label": app.name, "data-app": id, onclick: () => L.am.launch(id, { from: tile.getBoundingClientRect() }) }, wrap, h("span.lbl", app.name));
      L.gesture(el, { long: () => this.shortcutMenu(id, el) });
      (this.icons[id] = this.icons[id] || []).push(wrap);
      return el;
    },
    setBadge(id, n) {
      (this.icons[id] || []).forEach((w) => {
        let b = w.querySelector(".badge");
        if (!n) { b && b.remove(); return; }
        if (!b) { b = h("span.badge"); w.appendChild(b); }
        b.textContent = n > 99 ? "99+" : n;
      });
      L.shell.drawer && L.shell.drawer.setBadge && L.shell.drawer.setBadge(id, n);
    },
    shortcutMenu(id, anchor) {
      L.vibrate(30);
      const app = L.apps.get(id);
      const items = (SHORTCUTS[id] || []).map(([label, icon, intent]) => ({ label, icon, onClick: () => L.am.launch(id, { intent, from: anchor.getBoundingClientRect() }) }));
      items.push({ label: "App info", icon: "info", onClick: () => L.am.launch("settings", { intent: { page: "app", app: id } }) });
      L.ui.menu(anchor, items, { at: this.menuPos(anchor) });
    },
    menuPos(anchor) {
      const sr = $("screen").getBoundingClientRect(), r = anchor.getBoundingClientRect(), s = L.device.scale;
      const x = (r.left - sr.left) / s, y = (r.top - sr.top) / s;
      return { x: x - 20, y: y > 330 ? y - 4 - (((SHORTCUTS[anchor.dataset.app] || []).length + 1) * 46 + 12) : y + r.height / s + 4 };
    },
    /** Rect of an app's icon if it is visible right now (for app-close animation). */
    iconRect(id) {
      if (L.shell.lock.isLocked()) return null;
      const wraps = this.icons[id] || [];
      for (const w of wraps) {
        const tile = w.firstChild;
        const inDock = this.dock.contains(w);
        if (inDock || (this.page === 0 && this.grid.contains(w))) return tile.getBoundingClientRect();
      }
      return null;
    },

    /* ---- Pages and gestures ------------------------------------------ */
    goPage(i, animate = true) {
      this.page = L.clamp(i, 0, this.pages - 1);
      const x = -this.page * PAGE_W;
      if (animate) L.animate(this.track, [{ transform: this.track.style.transform || "translateX(0)" }, { transform: `translateX(${x}px)` }], { duration: 320, easing: "out" });
      this.track.style.transform = `translateX(${x}px)`;
      Array.from(this.dots.children).forEach((d, k) => d.classList.toggle("on", k === this.page));
    },
    back() { if (this.page !== 0) this.goPage(0); },
    wireGestures() {
      const el = this.el;
      L.gesture(this.pagesEl, {
        axis: "x",
        move: (i) => {
          let x = -this.page * PAGE_W + i.dx;
          const min = -(this.pages - 1) * PAGE_W;
          if (x > 0) x *= 0.3; if (x < min) x = min + (x - min) * 0.3;
          this.track.style.transform = `translateX(${x}px)`;
        },
        end: (i) => {
          let p = this.page;
          if (i.dx < -70 || i.vx < -0.4) p++;
          else if (i.dx > 70 || i.vx > 0.4) p--;
          const from = this.track.style.transform;
          this.page = L.clamp(p, 0, this.pages - 1);
          const x = -this.page * PAGE_W;
          L.animate(this.track, [{ transform: from }, { transform: `translateX(${x}px)` }], { duration: 300, easing: "out" });
          this.track.style.transform = `translateX(${x}px)`;
          Array.from(this.dots.children).forEach((d, k) => d.classList.toggle("on", k === this.page));
        },
      });
      L.gesture(el, {
        axis: "y",
        accept: (i) => i.dy < 0 || (i.dy > 0 && !(this.page === 1 && this.page2.scrollTop > 0)),
        start: (i) => { this._dir = i.dy < 0 ? "up" : "down"; if (this._dir === "up") L.shell.drawer.dragBegin(); else L.shell.shade.dragBegin(); },
        move: (i) => { if (this._dir === "up") L.shell.drawer.dragMove(i.dy); else L.shell.shade.dragMove(i.dy); },
        end: (i) => { if (this._dir === "up") L.shell.drawer.dragEnd(i.dy, i.vy); else L.shell.shade.dragEnd(i.dy, i.vy); },
        long: (i) => { if (!i.target.closest(".app-icon, .widget, .glance-chip")) this.optionsSheet(); },
      });
    },
    /** Home scales back slightly while an app or the drawer covers it. */
    recede(on) {
      this.el.style.transition = `transform ${L.dur(420)}ms var(--ease), opacity ${L.dur(420)}ms var(--ease)`;
      this.el.style.transform = on ? "scale(.94)" : "";
      this.el.style.opacity = on ? "0.6" : "";
    },

    /* ---- Glance & widgets -------------------------------------------- */
    renderGlance() {
      const d = new Date();
      const s = L.sun(d);
      const chips = [];
      chips.push(h("span.glance-chip", L.icon(s.isDay ? "sun" : "moon", 15, { stroke: 2 }), s.isDay ? "Sunset " + L.fmt.time(s.set) : "Sunrise " + L.fmt.time(s.rise)));
      const alarm = L.alarms && L.alarms.next();
      if (alarm) chips.push(h("button.glance-chip.tap", { onclick: () => L.am.launch("clock", { intent: { tab: "alarm" } }) }, L.icon("alarm", 15, { stroke: 2 }), alarm.label));
      const ev = L.calendar && L.calendar.upcoming(1)[0];
      if (ev) chips.push(h("button.glance-chip.tap", { onclick: () => L.am.launch("calendar", { intent: { action: "show", date: ev.date } }) }, L.icon("calendar", 15, { stroke: 2 }), ev.title + " · " + ev.when));
      L.clear(this.glance).append(
        h("button.glance-date.tap", { onclick: () => L.am.launch("calendar", { intent: { action: "today" } }), "aria-label": "Open calendar", style: "border-radius:14px;padding:2px 0" },
          h("b", L.fmt.date(d, { weekday: "long" })), L.fmt.date(d, { month: "long", day: "numeric" })),
        h("div.glance-chips", chips)
      );
    },
    renderWidgets() {
      const p = this.page2;
      const top = p.scrollTop;
      L.clear(p);
      // agenda
      const evs = (L.calendar && L.calendar.upcoming(4)) || [];
      p.appendChild(h("button.widget.w-agenda.tap", { onclick: () => L.am.launch("calendar", { intent: { action: "today" } }) },
        h("h4", L.icon("calendar", 15, { stroke: 2 }), "Coming up"),
        evs.length ? h("ul", evs.map((e) => h("li", h("time", e.when), h("i", { style: { background: e.color || "var(--flare)" } }), h("span", { style: "min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" }, e.title))))
          : h("p", { style: "margin:0;font-weight:600;opacity:.8" }, "Nothing scheduled. Tap to add an event.")));
      // world clocks
      const zones = ((L.worldClocks && L.worldClocks.list()) || []).slice(0, 3);
      p.appendChild(h("button.widget.tap", { onclick: () => L.am.launch("clock", { intent: { tab: "world" } }) },
        h("h4", L.icon("globe", 15, { stroke: 2 }), "World clocks"),
        zones.length ? h("div.w-world", zones.map((z) => { const [t, ap] = z.time.split(" "); return h("div", h("b", t, ap ? h("small", ap) : null), h("span", z.city)); })) : h("p", { style: "margin:0;font-weight:600;opacity:.8" }, "Add cities in Clock.")));
      // battery & storage
      const ring = L.ui.arcRing(76, 7, L.battery.level);
      ring.appendChild(h("span.ring-num", L.battery.pct + "%"));
      const used = (L.storageInfo && L.storageInfo().used) || 0, total = (L.storageInfo && L.storageInfo().total) || 1;
      p.appendChild(h("button.widget.w-stats.tap", { onclick: () => L.am.launch("settings", { intent: { page: "battery" } }) },
        ring,
        h("div",
          h("p", h("b", L.battery.charging ? "Charging" : "About " + Math.max(1, Math.round(L.battery.hoursLeft())) + " h left"), S.get("saver") ? "Battery saver on" : "Battery"),
          h("p", { style: "margin:0" }, h("b", L.fmt.bytes(used) + " of " + L.fmt.bytes(total)), "Storage used", h("div.w-bar", h("i", { style: { width: Math.round((used / total) * 100) + "%" } }))))));
      p.scrollTop = top;
    },

    /* ---- Options sheet (long-press on empty space) --------------------- */
    optionsSheet() {
      L.vibrate(30);
      const wallGrid = h("div", { style: "display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;padding:0 20px 8px" });
      const paint = () => {
        L.clear(wallGrid);
        L.wallpapers.forEach((w) => wallGrid.appendChild(h("button.tap", {
          "aria-label": w.name, "aria-pressed": String(S.get("wallpaper") === w.id),
          style: `aspect-ratio:9/14;border-radius:16px;background:center/cover ${L.svgURI(w.svg(new Date()))};box-shadow:${S.get("wallpaper") === w.id ? "0 0 0 3px var(--accent)" : "inset 0 0 0 1px var(--line)"};display:flex;align-items:flex-end;padding:8px;color:#fff;font:700 11.5px/1 var(--font-text);text-shadow:0 1px 4px rgba(0,0,0,.6)`,
          onclick: () => { S.set("wallpaper", w.id); paint(); },
        }, w.name)));
      };
      paint();
      const sheet = L.ui.sheet({
        title: "Wallpaper and style",
        body: [
          wallGrid,
          h("div.section-label", "Theme"),
          L.ui.seg([{ value: "auto", label: "Auto" }, { value: "day", label: "Day" }, { value: "night", label: "Night" }], S.get("theme"), (v) => S.set("theme", v)),
          h("div", { style: "padding:16px 20px 0" }, L.ui.button("Home and display settings", { variant: "tonal", block: true, icon: "sliders", onClick: () => { sheet.close(); L.am.launch("settings", { intent: { page: "display" } }); } })),
        ],
      });
    },

    /* ---- Wallpaper ----------------------------------------------------- */
    wallTone() {
      const id = S.get("wallpaper") || "horizon";
      if (id.startsWith("photo:")) return "dark";
      const w = L.wallpapers.find((x) => x.id === id);
      return w && w.tone === "light" ? "light" : "dark";
    },
    renderWallpaper() {
      const id = S.get("wallpaper") || "horizon";
      let bg;
      if (id.startsWith("photo:")) bg = L.svgURI(L.photoSVG(+id.slice(6)).svg);
      else bg = L.svgURI(L.wallpaperSVG(id, new Date()));
      $("wallpaper").style.backgroundImage = bg;
      this.el.classList.toggle("light-wall", this.wallTone() === "light");
      L.emit("wallpaper");
      L.emit("shell");
    },
  });
})(window.L = window.L || {});
