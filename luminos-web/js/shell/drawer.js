/* App drawer: follows the finger up from Home; search covers apps,
   contacts, settings pages and the web. Drag down (from the top of the
   list) or press Back/Home to close. */
(function (L) {
  "use strict";
  const h = L.h, $ = (id) => document.getElementById(id);
  const H = 640;

  const drawer = (L.shell.drawer = {
    open_: false,
    init() {
      const el = (this.el = $("drawer"));
      this.input = h("input", { type: "search", placeholder: "Search apps, contacts, settings", "aria-label": "Search", autocomplete: "off", id: "drawer-search" });
      this.input.addEventListener("input", () => this.render());
      this.input.addEventListener("keydown", (e) => { if (e.key === "Enter") { const first = this.body.querySelector(".tap"); first && first.click(); } });
      this.body = h("div.drawer-body.scroll-y");
      el.append(h("div.drawer-grip"), h("label.search-field", L.icon("search", 20), this.input), this.body);
      this.icons = {};
      this.render();
      L.gesture(el, {
        axis: "y",
        accept: (i) => i.dy > 0 && this.body.scrollTop <= 0,
        start: () => el.classList.add("dragging"),
        move: (i) => this.setPos(Math.max(0, i.dy)),
        end: (i) => { if (i.dy > 140 || i.vy > 0.5) this.close(); else this.openAnim(i.dy); },
      });
      L.on("contacts", () => this.input.value && this.render());
    },
    isOpen() { return this.open_; },
    setPos(y) {
      this.el.style.transform = `translateY(${y}px)`;
      const p = 1 - y / H;
      const home = $("home");
      home.style.transition = "none";
      home.style.opacity = String(1 - p * 0.7);
      home.style.transform = `scale(${1 - p * 0.06})`;
    },
    dragBegin() { if (L.shell.lock.isLocked()) return; this.el.classList.add("dragging"); this.setPos(H); },
    dragMove(dy) { if (!this.el.classList.contains("dragging")) return; this.setPos(L.clamp(H + dy * 1.1, 0, H)); },
    dragEnd(dy, vy) {
      if (!this.el.classList.contains("dragging")) return;
      if (dy < -120 || vy < -0.45) this.openAnim(L.clamp(H + dy * 1.1, 0, H));
      else this.close(true, false, L.clamp(H + dy * 1.1, 0, H));
    },
    open() { this.openAnim(H); },
    openAnim(from) {
      this.open_ = true;
      this.el.classList.add("open");
      this.el.classList.remove("dragging");
      L.animate(this.el, [{ transform: `translateY(${from}px)` }, { transform: "translateY(0)" }], { duration: 360, easing: "out" });
      this.el.style.transform = "translateY(0)";
      const home = $("home");
      home.style.transition = `opacity ${L.dur(360)}ms, transform ${L.dur(360)}ms var(--ease)`;
      home.style.opacity = "0.3"; home.style.transform = "scale(.94)";
      L.emit("shell");
    },
    close(animate = true, instant, from) {
      const wasOpen = this.open_ || this.el.classList.contains("dragging");
      this.open_ = false;
      this.el.classList.remove("dragging");
      if (!wasOpen) return;
      const done = () => { if (!this.open_) { this.el.classList.remove("open"); this.input.value = ""; this.render(); this.body.scrollTop = 0; this.input.blur(); } };
      if (!L.am.current) L.shell.home.recede(false);
      if (instant || !animate) { this.el.style.transform = `translateY(${H}px)`; done(); }
      else {
        const start = from != null ? `translateY(${from}px)` : getComputedStyle(this.el).transform;
        L.animate(this.el, [{ transform: start === "none" ? "translateY(0)" : start }, { transform: `translateY(${H}px)` }], { duration: 280, easing: "standard" }).then(done);
        this.el.style.transform = `translateY(${H}px)`;
      }
      L.emit("shell");
    },
    back() { if (this.input.value) { this.input.value = ""; this.render(); return true; } return false; },
    setBadge(id, n) {
      const w = this.icons[id];
      if (!w) return;
      let b = w.querySelector(".badge");
      if (!n) { b && b.remove(); return; }
      if (!b) { b = h("span.badge"); w.appendChild(b); }
      b.textContent = n > 99 ? "99+" : n;
    },

    render() {
      const q = this.input.value.trim().toLowerCase();
      L.clear(this.body);
      const apps = L.apps.list.slice().sort((a, b) => a.name.localeCompare(b.name));
      const icon = (app) => {
        const tile = L.ui.appTile(app, 54);
        const wrap = h("span.tile-wrap", tile);
        this.icons[app.id] = wrap;
        const n = L.apps.badges[app.id];
        if (n) wrap.appendChild(h("span.badge", String(n)));
        const el = h("button.app-icon.tap", { "aria-label": app.name, "data-app": app.id, onclick: () => L.am.launch(app.id, { from: tile.getBoundingClientRect() }) }, wrap, h("span.lbl", app.name));
        L.gesture(el, { long: () => L.shell.home.shortcutMenu(app.id, el) });
        return el;
      };
      if (!q) { this.body.appendChild(h("div.app-grid", apps.map(icon))); return; }
      const appHits = apps.filter((a) => a.name.toLowerCase().includes(q));
      if (appHits.length) this.body.append(h("div.result-label", "Apps"), h("div.app-grid", appHits.map(icon)));
      const people = L.contacts.search(q).slice(0, 4);
      if (people.length) this.body.append(h("div.result-label", "Contacts"), h("div.group", people.map((c) =>
        L.ui.row({ avatar: c.name, title: c.name, sub: L.fmt.phone(c.phone), onClick: () => L.am.launch("contacts", { intent: { action: "view", id: c.id } }) }))));
      const sets = (L.settingsIndex || []).filter((s) => (s.title + " " + (s.keywords || "")).toLowerCase().includes(q)).slice(0, 5);
      if (sets.length) this.body.append(h("div.result-label", "Settings"), h("div.group", sets.map((s) =>
        L.ui.row({ icon: s.icon, hue: s.hue, title: s.title, sub: s.path, onClick: () => L.am.launch("settings", { intent: { page: s.page } }) }))));
      const raw = this.input.value.trim();
      this.body.append(h("div.result-label", "Web"), h("div.group", L.ui.row({ icon: "globe", hue: "var(--orchid)", title: "Search for “" + raw + "”", sub: "Opens Browser", onClick: () => L.am.launch("browser", { intent: { url: raw } }) })));
    },
  });
})(window.L = window.L || {});
