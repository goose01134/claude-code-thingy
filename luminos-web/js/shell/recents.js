/* Recent apps. The live app windows themselves shrink into cards (no
   screenshots), so what you see is the app's real current state.
   Swipe sideways to browse, swipe a card up to close that app, tap to
   return to it. Opened with the menu key (left capacitive key),
   long-press Home, or the on-screen recents button. */
(function (L) {
  "use strict";
  const h = L.h, $ = (id) => document.getElementById(id);
  const CS = 0.62;                   // card scale
  const CW = 360 * CS, CH = 640 * CS; // 223 x 397
  const STEP = CW + 18;
  const CY = 300;

  const rc = (L.shell.recents = {
    open_: false,
    f: 0,
    init() {
      this.bg = $("recents-bg");
      this.el = $("recents");
      L.gesture(this.el, {
        axis: "x",
        start: () => { this._f0 = this.f; },
        move: (i) => { this.f = L.clamp(this._f0 - i.dx / STEP, -0.4, this.tasks().length - 0.6); this.layout(false); },
        end: (i) => {
          const target = L.clamp(Math.round(this.f - i.vx * 2.2), 0, Math.max(0, this.tasks().length - 1));
          this.animateTo(target);
        },
      });
      this.el.addEventListener("click", (e) => { if (e.target === this.el) this.close(false); });
    },
    tasks() { return L.am.tasks; },
    isOpen() { return this.open_; },
    toggle() { this.open_ ? this.close(true) : this.open(); },

    pos(i) {
      const cx = 180 + (i - this.f) * STEP;
      return { cx, cy: CY, x: cx - 180, y: CY - 320 };
    },
    layout(animate, onlyNew) {
      const tasks = this.tasks();
      tasks.forEach((t, i) => {
        const p = this.pos(i);
        const tf = `translate(${p.x}px, ${p.y}px) scale(${CS})`;
        if (animate) {
          const from = t.win.style.transform || "none";
          L.animate(t.win, [{ transform: from }, { transform: tf }], { duration: 300, easing: "out" });
        }
        t.win.style.transform = tf;
        if (t._hit) { t._hit.style.left = p.cx - CW / 2 + "px"; t._hit.style.top = p.cy - CH / 2 + "px"; }
        if (t._head) { t._head.style.left = p.cx - CW / 2 + 4 + "px"; t._head.style.top = p.cy - CH / 2 - 36 + "px"; }
      });
    },
    animateTo(target) {
      const from = this.f, start = performance.now(), dur = Math.max(1, L.dur(280));
      const step = (now) => {
        const k = Math.min(1, (now - start) / dur), e = 1 - Math.pow(1 - k, 3);
        this.f = from + (target - from) * e;
        this.layout(false);
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },

    open() {
      if (this.open_) return;
      this.open_ = true;
      const tasks = this.tasks();
      const cur = L.am.current;
      this.f = Math.max(0, tasks.length - 1);
      if (cur) this.f = tasks.indexOf(cur);
      if (cur && tasks.length > 1) this.f = Math.max(0, tasks.indexOf(cur) - 0.0);
      $("windows").classList.add("recents-mode");
      $("windows").style.setProperty("--card-s", CS);
      this.bg.classList.add("open"); this.el.classList.add("open");
      L.animate(this.bg, [{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
      this.bg.style.opacity = 1;
      L.clear(this.el);
      if (!tasks.length) {
        this.el.appendChild(h("div.rc-empty", h("b", "No recent apps"), "Apps you open will appear here."));
      } else {
        tasks.forEach((t) => {
          t._hit = h("div.rc-card-hit", { style: `width:${CW}px;height:${CH}px`, role: "button", "aria-label": t.app.name, onclick: () => this.openTask(t) });
          t._head = h("div.rc-head", L.ui.appTile(t.app, 26), t.app.name);
          this.wireDismiss(t);
          this.el.append(t._head, t._hit);
        });
        this.el.appendChild(h("button.rc-clear.tap", { onclick: () => this.clearAll() }, L.icon("close", 18), "Clear all"));
      }
      // animate windows into place
      tasks.forEach((t, i) => {
        const p = this.pos(i);
        const tf = `translate(${p.x}px, ${p.y}px) scale(${CS})`;
        t.win.getAnimations().forEach((a) => a.cancel());
        t.win.style.clipPath = "";
        const fromTf = t === cur ? "none" : `translate(${p.x}px, ${p.y + 60}px) scale(${CS * 0.94})`;
        L.animate(t.win, [{ transform: fromTf, opacity: t === cur ? 1 : 0 }, { transform: tf, opacity: 1 }], { duration: 360, easing: "out", commit: false });
        t.win.style.transform = tf;
      });
      this.layout(false);
      L.shell.home.recede(true);
      if (cur) am_pause(cur);
      L.emit("shell");
    },
    wireDismiss(t) {
      L.gesture(t._hit, {
        axis: "y",
        accept: (i) => i.dy < 0,
        move: (i) => {
          const p = this.pos(this.tasks().indexOf(t));
          const dy = Math.min(0, i.dy);
          t.win.style.transform = `translate(${p.x}px, ${p.y + dy}px) scale(${CS})`;
          t.win.style.opacity = String(1 + dy / 500);
          t._head.style.opacity = t.win.style.opacity;
        },
        end: (i) => {
          if (i.dy < -140 || i.vy < -0.6) this.dismiss(t);
          else {
            const p = this.pos(this.tasks().indexOf(t));
            const tf = `translate(${p.x}px, ${p.y}px) scale(${CS})`;
            L.animate(t.win, [{ transform: t.win.style.transform, opacity: t.win.style.opacity }, { transform: tf, opacity: 1 }], { duration: 240, easing: "spring" });
            t.win.style.transform = tf; t.win.style.opacity = ""; t._head.style.opacity = "";
          }
        },
      });
    },
    dismiss(t) {
      const p = this.pos(this.tasks().indexOf(t));
      L.animate(t.win, [{ transform: t.win.style.transform, opacity: t.win.style.opacity || 1 }, { transform: `translate(${p.x}px, ${p.y - 520}px) scale(${CS})`, opacity: 0 }], { duration: 220, easing: "in", keep: true }).then(() => {
        t._hit.remove(); t._head.remove();
        L.am.kill(t.id);
        if (!this.tasks().length) { this.close(false); return; }
        this.f = L.clamp(this.f, 0, this.tasks().length - 1);
        this.f = Math.round(this.f);
        this.layout(true);
      });
    },
    clearAll() {
      const tasks = this.tasks().slice();
      tasks.forEach((t, i) => {
        const p = this.pos(i);
        L.animate(t.win, [{ transform: t.win.style.transform, opacity: 1 }, { transform: `translate(${p.x}px, ${p.y - 520}px) scale(${CS})`, opacity: 0 }], { duration: 240, delay: i * 30, easing: "in", keep: true });
      });
      setTimeout(() => { L.am.killAll(); this.close(false, true); }, L.dur(240 + tasks.length * 30));
    },
    /** Return to a task from Recents. */
    openTask(t) {
      const tasks = this.tasks();
      const i = tasks.indexOf(t);
      this.open_ = false;
      const others = tasks.filter((x) => x !== t);
      others.forEach((x) => L.animate(x.win, [{ opacity: 1 }, { opacity: 0 }], { duration: 200, keep: true }));
      setTimeout(() => {
        $("windows").classList.remove("recents-mode");
        others.forEach((x) => { x.win.getAnimations().forEach((a) => a.cancel()); x.win.style.transform = ""; x.win.style.opacity = ""; if (L.am.current !== x) x.win.classList.remove("visible"); });
      }, L.dur(360) + 10);
      L.animate(this.bg, [{ opacity: 1 }, { opacity: 0 }], { duration: 300 }).then(() => this.bg.classList.remove("open"));
      L.clear(this.el); this.el.classList.remove("open");
      const p = this.pos(i);
      L.animate(t.win, [{ transform: `translate(${p.x}px, ${p.y}px) scale(${CS})` }, { transform: "none" }], { duration: 340, easing: "out", commit: false });
      t.win.style.transform = ""; t.win.style.opacity = "";
      t.win.classList.add("visible");
      t.win.style.zIndex = 9999;
      setTimeout(() => (t.win.style.zIndex = ""), L.dur(360));
      L.am.tasks = tasks.filter((x) => x !== t).concat([t]);
      L.am.current = t;
      t.caller = null;
      L.shell.home.recede(true);
      t.inst.onResume && t.inst.onResume();
      L.emit("shell");
    },
    /** Close Recents: back to the previous app, or to Home. */
    close(toApp, instant) {
      if (!this.open_) return;
      const cur = L.am.current;
      if (toApp && cur && L.am.tasks.includes(cur)) { this.open_ = true; this.openTask(cur); return; }
      this.open_ = false;
      L.am.current = null;
      const tasks = this.tasks();
      const fin = () => {
        if (this.open_) return;
        $("windows").classList.remove("recents-mode");
        this.bg.classList.remove("open");
        tasks.forEach((t) => { t.win.getAnimations().forEach((a) => a.cancel()); t.win.style.transform = ""; t.win.style.opacity = ""; if (L.am.current !== t) t.win.classList.remove("visible"); });
      };
      if (instant) fin();
      else {
        tasks.forEach((t) => L.animate(t.win, [{ opacity: 1, transform: t.win.style.transform }, { opacity: 0, transform: t.win.style.transform + " translateY(40px)" }], { duration: 220, keep: true }));
        L.animate(this.bg, [{ opacity: 1 }, { opacity: 0 }], { duration: 240, keep: true });
        setTimeout(() => { this.bg.getAnimations().forEach((a) => a.cancel()); fin(); }, L.dur(250) + 10);
      }
      L.clear(this.el); this.el.classList.remove("open");
      L.shell.home.recede(false);
      L.emit("shell");
    },
  });
  function am_pause(t) { try { t.inst.onPause && t.inst.onPause(); } catch (e) { console.error(e); } }
})(window.L = window.L || {});
