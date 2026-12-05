/* Volume panel: appears on the LEFT edge because the Galaxy S4's volume
   rocker is on the left side. Ring volume at zero switches to vibrate. */
(function (L) {
  "use strict";
  const h = L.h, S = L.settings, $ = (id) => document.getElementById(id);
  const STREAMS = {
    ring: { key: "volRing", label: "Ring", icon: "bell" },
    media: { key: "volMedia", label: "Media", icon: "music" },
    notif: { key: "volNotif", label: "Alerts", icon: "message" },
    alarm: { key: "volAlarm", label: "Alarm", icon: "alarm" },
    call: { key: "volCall", label: "Call", icon: "phone" },
  };
  const MODE_ICON = { sound: "volume", vibrate: "vibrate", silent: "bell-off" };

  const vol = (L.shell.volume = {
    open_: false,
    init() {
      const el = (this.el = $("volume"));
      this.modeBtn = h("button.vol-mode.tap", { "aria-label": "Ringer mode", onclick: () => { S.set("ringer", { sound: "vibrate", vibrate: "silent", silent: "sound" }[S.get("ringer")]); if (S.get("ringer") === "vibrate") L.vibrate(200); this.poke(); } });
      this.slider = L.ui.slider({ vertical: true, label: "Volume", onInput: (v) => this.setLevel(v), onChange: () => this.feedback() });
      this.label = h("div.vol-label");
      el.append(this.modeBtn, this.slider, this.label, h("button.vol-more.tap", { "aria-label": "All volume controls", onclick: () => this.allSheet() }, L.icon("more", 20)));
      el.addEventListener("pointerdown", () => this.poke());
      L.on("settings", () => this.open_ && this.render());
    },
    stream() { return L.call && L.call.active ? "call" : "ring"; },
    isOpen() { return this.open_; },
    open() {
      if (L.device.state !== "on") return;
      this.render();
      if (!this.open_) {
        this.open_ = true;
        this.el.classList.add("open");
        L.animate(this.el, [{ opacity: 0, transform: "translateX(-24px)" }, { opacity: 1, transform: "none" }], { duration: 240, easing: "out" });
      }
      this.poke();
    },
    poke() { clearTimeout(this._t); this._t = setTimeout(() => this.close(), 3000); },
    close() {
      if (!this.open_) return;
      this.open_ = false;
      clearTimeout(this._t);
      L.animate(this.el, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(-24px)" }], { duration: 200, keep: true }).then((a) => { if (!this.open_) this.el.classList.remove("open"); a && a.cancel && a.cancel(); });
    },
    step(dir) {
      const st = this.stream();
      const k = STREAMS[st].key;
      let v = S.get(k);
      if (st === "ring") {
        const mode = S.get("ringer");
        if (dir < 0 && mode === "vibrate") { S.set("ringer", "silent"); this.open(); return; }
        if (dir > 0 && mode !== "sound") { S.set("ringer", "sound"); if (v < 0.1) S.set(k, 0.1); this.open(); this.feedback(); return; }
        if (dir < 0 && v <= 0.1 && mode === "sound") { S.set(k, 0); S.set("ringer", "vibrate"); L.vibrate(200); this.open(); return; }
      }
      v = L.clamp(Math.round((v + dir * 0.1) * 10) / 10, 0, 1);
      S.set(k, v);
      this.open();
      this.feedback();
    },
    setLevel(v) {
      const st = this.stream();
      S.set(STREAMS[st].key, Math.round(v * 20) / 20);
      if (st === "ring") {
        if (v < 0.03 && S.get("ringer") === "sound") S.set("ringer", "vibrate");
        else if (v >= 0.03 && S.get("ringer") !== "sound") S.set("ringer", "sound");
      }
      this.poke();
    },
    feedback() {
      const st = this.stream();
      if (st === "ring") L.sound.play(S.get("notifSound"), "ring");
      else if (st === "call") L.sound.play("tap", "call");
    },
    render() {
      const st = this.stream();
      const mode = S.get("ringer");
      L.clear(this.modeBtn).appendChild(L.icon(MODE_ICON[mode], 22));
      this.modeBtn.style.display = st === "ring" ? "" : "none";
      const v = st === "ring" && mode !== "sound" ? 0 : S.get(STREAMS[st].key);
      this.slider.set(v);
      this.slider.setIcon(st === "ring" ? (mode === "sound" ? "bell" : MODE_ICON[mode]) : STREAMS[st].icon);
      this.label.textContent = STREAMS[st].label;
    },
    allSheet() {
      this.close();
      const rows = ["ring", "media", "notif", "alarm"].map((st) => {
        const s = STREAMS[st];
        const sl = L.ui.slider({ value: S.get(s.key), icon: s.icon, label: s.label + " volume", onInput: (v) => S.set(s.key, Math.round(v * 20) / 20), onChange: () => L.sound.play(st === "alarm" ? "Alarm" : st === "media" ? "Glint" : S.get("notifSound"), st) });
        return h("div", { style: "padding:6px 20px 10px" }, h("div.t-small", { style: "margin:0 0 6px 4px" }, s.label), sl);
      });
      const sheet = L.ui.sheet({ title: "Volume", body: [rows, h("div", { style: "padding:10px 20px 0" }, L.ui.button("Sound settings", { variant: "tonal", block: true, icon: "volume", onClick: () => { sheet.close(); L.am.launch("settings", { intent: { page: "sound" } }); } }))] });
    },
  });
})(window.L = window.L || {});
