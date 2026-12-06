/* Status bar: time, notification icons, connectivity, battery.
   Icon colour follows whatever is underneath (wallpaper tone, theme, app). */
(function (L) {
  "use strict";
  const h = L.h, S = L.settings, $ = (id) => document.getElementById(id);

  const sb = (L.shell.statusbar = {
    init() {
      const el = (this.el = $("statusbar"));
      this.left = h("div.sb-left");
      this.right = h("div.sb-right");
      el.append(this.left, this.right);
      ["minute", "settings", "battery", "notifications", "shell", "call", "alarms", "power", "theme"].forEach((e) => L.on(e, () => this.render()));
      // Only the label changes every second; the chip element stays put so taps on it never get lost.
      L.on("tick", () => { if (L.call && L.call.active && this.chip) this.chip.lastChild.textContent = L.call.label(); });
      // pull down from the status bar opens the shade
      L.gesture(el, {
        axis: "y",
        accept: (i) => i.dy > 0 && L.device.state === "on" && !L.shell.fullscreen.active() && !L.shell.shade.isOpen(),
        start: () => L.shell.shade.dragBegin(),
        move: (i) => L.shell.shade.dragMove(i.dy),
        end: (i) => L.shell.shade.dragEnd(i.dy, i.vy),
      });
      el.addEventListener("click", (e) => { if (e.target.closest(".call-chip")) L.am.launch("phone", { intent: { action: "show-call" } }); });
      this.render();
    },
    tone() {
      const s = L.shell, dev = L.device;
      const themeStyle = dev.currentTheme() === "night" ? "light" : "dark";
      const wall = s.home.wallTone() === "light" ? "dark" : "light";
      if (dev.state === "off" || dev.state === "booting") return "hidden";
      if (s.shade.isOpen()) return themeStyle;
      if (s.fullscreen.active()) return "light";
      if (s.lock.isLocked()) return wall;
      if (s.recents.isOpen()) return "light";
      if (s.drawer.isOpen()) return themeStyle;
      if (L.am.current) { const v = L.am.current.sb; return v === "light" || v === "dark" ? v : themeStyle; }
      return wall;
    },
    render() {
      const tone = this.tone();
      this.el.classList.toggle("dark", tone === "dark");
      this.el.classList.toggle("hidden", tone === "hidden");
      const L1 = [], R = [];
      if (L.call && L.call.active) {
        if (!this.chip) this.chip = h("span.call-chip", { role: "button", tabindex: 0, "aria-label": "Return to call" }, L.icon("phone", 12, { stroke: 2.2 }), h("span"));
        this.chip.lastChild.textContent = L.call.label();
        L1.push(this.chip);
      }
      else L1.push(h("span.sb-time", L.fmt.timeParts().hm));
      const seen = new Set();
      const icons = h("span.sb-notifs");
      for (const n of L.notify.list) {
        const key = n.icon || n.app;
        if (seen.has(key) || seen.size >= 4) continue;
        seen.add(key);
        const app = L.apps.get(n.app);
        icons.appendChild(L.icon(n.icon || (app && app.glyph) || "bell", 14, { stroke: 2 }));
      }
      L1.push(icons);
      if (L.alarms && L.alarms.next()) R.push(L.icon("alarm", 15, { stroke: 2 }));
      if (S.get("dnd")) R.push(L.icon("dnd", 15, { stroke: 2 }));
      if (S.get("ringer") === "vibrate") R.push(L.icon("vibrate", 15, { stroke: 2 }));
      if (S.get("ringer") === "silent") R.push(L.icon("bell-off", 15, { stroke: 2 }));
      if (S.get("torch")) R.push(L.icon("torch", 15, { stroke: 2 }));
      if (S.get("bluetooth")) R.push(L.icon("bluetooth", 15, { stroke: 2 }));
      if (S.get("hotspot")) R.push(L.icon("hotspot", 15, { stroke: 2 }));
      if (S.get("airplane")) R.push(L.icon("airplane", 15, { stroke: 2 }));
      if (L.net.wifiConnected()) R.push(h("span", { html: L.statusGlyph.wifi(3) }));
      if (!S.get("airplane")) {
        if (L.net.dataOn() && !L.net.wifiConnected()) R.push(h("span.sb-net", "LTE"));
        R.push(h("span", { html: L.statusGlyph.signal(3, false) }));
      }
      R.push(h("span.sb-pct", L.battery.pct + "%"));
      R.push(h("span", { html: L.statusGlyph.battery(L.battery.level, L.battery.charging, S.get("saver")) }));
      Array.from(this.left.childNodes).forEach((n) => !L1.includes(n) && n.remove());
      L1.forEach((n) => this.left.appendChild(n));
      L.clear(this.right).append(...R);
    },
  });
})(window.L = window.L || {});
