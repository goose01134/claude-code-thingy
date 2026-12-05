/* Power menu: slides in on the RIGHT, next to the S4's power key.
   Hold the power key (or P) to open it. */
(function (L) {
  "use strict";
  const h = L.h, S = L.settings, $ = (id) => document.getElementById(id);

  L.shell.power = {
    open_: false,
    init() {
      const el = (this.el = $("power-menu"));
      this.scrim = h("div.scrim", { onclick: () => this.close() });
      this.panel = h("div.pm-panel", { role: "menu", "aria-label": "Power menu" });
      el.append(this.scrim, this.panel);
      L.on("settings", () => this.open_ && this.render());
    },
    isOpen() { return this.open_; },
    item(icon, label, cls, fn) { return h("button.pm-item.tap", { class: cls || "", role: "menuitem", onclick: fn }, h("span.pm-ic", L.icon(icon, 22)), label); },
    render() {
      const ringer = S.get("ringer");
      L.clear(this.panel).append(
        this.item("power", "Power off", "off", () => { this.close(); L.device.shutdown(false); }),
        this.item("restart", "Restart", "", () => { this.close(); L.device.shutdown(true); }),
        this.item("lock", "Lock now", "", () => { this.close(); L.shell.lock.lock(false); }),
        this.item("airplane", S.get("airplane") ? "Airplane mode on" : "Airplane mode", S.get("airplane") ? "on" : "", () => S.toggle("airplane")),
        h("div.pm-ringer", [["sound", "volume", "Sound"], ["vibrate", "vibrate", "Vibrate"], ["silent", "bell-off", "Silent"]].map(([m, ic, lb]) =>
          h("button.tap", { "aria-label": lb, "aria-pressed": String(ringer === m), onclick: () => { S.set("ringer", m); if (m === "vibrate") L.vibrate(200); } }, L.icon(ic, 22))))
      );
    },
    open() {
      if (this.open_ || L.device.state !== "on") return;
      L.shell.volume.close();
      L.shell.shade.close(false);
      this.open_ = true;
      this.render();
      this.el.classList.add("open");
      L.vibrate(40);
      L.animate(this.scrim, [{ opacity: 0 }, { opacity: 1 }], { duration: 220 });
      L.animate(this.panel, [{ opacity: 0, transform: "translateX(40px) scale(.96)" }, { opacity: 1, transform: "none" }], { duration: 300, easing: "out" });
      L.emit("shell");
    },
    close() {
      if (!this.open_) return;
      this.open_ = false;
      L.animate(this.scrim, [{ opacity: 1 }, { opacity: 0 }], { duration: 180 });
      L.animate(this.panel, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(40px)" }], { duration: 180, keep: true }).then((a) => { if (!this.open_) this.el.classList.remove("open"); a && a.cancel && a.cancel(); });
      L.emit("shell");
    },
  };
})(window.L = window.L || {});
