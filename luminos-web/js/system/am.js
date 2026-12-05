/* ==========================================================================
   Activity manager (ActivityManagerService + WindowManager, simplified)
   - one task per app; its window stays alive in memory, so app state is
     preserved until the task is removed from Recents or the device restarts
   - back: transient UI -> app's own back stack -> calling app -> home
   - transitions: "bloom" (circular reveal from the icon), "rise" (app to
     app), and shrink-to-icon on Home
   ========================================================================== */
(function (L) {
  "use strict";
  const h = L.h;
  const $ = (id) => document.getElementById(id);
  let z = 10;

  function toScreen(rect) {
    const sr = $("screen").getBoundingClientRect(), s = L.device.scale;
    return { x: (rect.left + rect.width / 2 - sr.left) / s, y: (rect.top + rect.height / 2 - sr.top) / s, w: rect.width / s, h: rect.height / s };
  }

  function makeCtx(app, task) {
    const root = task.root;
    return {
      id: app.id, app, win: task.win, root,
      data: L.data(app.id),
      launch: (id, intent) => L.am.launch(id, { intent, fromApp: true }),
      dialog: (o) => L.ui.dialog(Object.assign({ host: root }, o)),
      confirm: (t, b, ok, danger) => L.ui.confirm(t, b, ok, danger, root),
      prompt: (o) => L.ui.prompt(Object.assign({ host: root }, o)),
      sheet: (o) => L.ui.sheet(Object.assign({ host: root }, o)),
      menu: (anchor, items, o = {}) => L.ui.menu(anchor, items, Object.assign({ host: root }, o)),
      toast: L.ui.toast,
      notify: (n) => L.notify.post(Object.assign({ app: app.id }, n)),
      setStatusBar(style) { task.sb = style; L.emit("shell"); },
      isForeground: () => L.am.isForeground(app.id),
      finish: () => L.am.back(true),
    };
  }

  const am = (L.am = {
    tasks: [],
    current: null,
    get: (id) => am.tasks.find((t) => t.id === id),
    isForeground(id) {
      return !!am.current && am.current.id === id && L.device.state === "on" && !L.shell.lock.isLocked() && !L.shell.recents.isOpen();
    },

    create(app) {
      const win = h("div.window", { "data-app": app.id });
      const root = h("div.app-root");
      win.appendChild(root);
      $("windows").appendChild(win);
      const task = { id: app.id, app, win, root, inst: {}, sb: "auto", created: Date.now() };
      task.ctx = makeCtx(app, task);
      try { task.inst = app.create(task.ctx) || {}; }
      catch (e) {
        console.error("[LUMINOS] app crashed on start:", app.id, e);
        root.appendChild(L.ui.empty("info", app.name + " stopped", String(e.message || e)));
      }
      am.tasks.push(task);
      L.emit("tasks", am.tasks);
      return task;
    },

    launch(id, opts = {}) {
      const app = L.apps.get(id);
      if (!app || !app.create) return null;
      if (L.device.state !== "on") return null;
      if (L.shell.lock.isLocked()) { L.shell.lock.requestUnlock(() => am.launch(id, opts)); return null; }
      L.shell.shade.close(false);
      L.shell.power.close();
      L.backStack.closeIn($("overlays"));
      let task = am.get(id);
      const fresh = !task;
      if (!task) task = am.create(app);
      am.tasks = am.tasks.filter((t) => t !== task);
      am.tasks.push(task);
      if (opts.intent && task.inst.onIntent) { try { task.inst.onIntent(opts.intent, fresh); } catch (e) { console.error(e); } }
      if (L.shell.recents.isOpen()) { L.shell.recents.openTask(task); return task; }
      const prev = am.current;
      if (prev === task) { L.emit("shell"); return task; }
      task.caller = opts.fromApp && prev ? prev.id : null;
      am.current = task;
      const kind = opts.from ? "bloom" : prev ? "rise" : "bloom";
      am.show(task, kind, opts.from);
      if (prev) { am.pause(prev); am.hideLater(prev, L.dur(kind === "rise" ? 320 : 460)); }
      if (L.shell.drawer.isOpen()) setTimeout(() => L.shell.drawer.close(false, true), L.dur(460));
      task.inst.onResume && task.inst.onResume();
      L.emit("shell");
      return task;
    },

    show(task, kind, from) {
      const win = task.win;
      win.getAnimations().forEach((a) => a.cancel());
      win.classList.add("visible");
      win.style.zIndex = ++z;
      if (kind === "bloom") {
        const pt = from ? toScreen(from) : { x: 180, y: 380 };
        const R = Math.hypot(Math.max(pt.x, 360 - pt.x), Math.max(pt.y, 640 - pt.y)) + 4;
        L.animate(win, [
          { clipPath: `circle(26px at ${pt.x}px ${pt.y}px)`, transform: "scale(.94)", opacity: 0.4 },
          { clipPath: `circle(${R}px at ${pt.x}px ${pt.y}px)`, transform: "scale(1)", opacity: 1 },
        ], { duration: 460, easing: "out", commit: false });
        L.shell.home.recede(true);
      } else if (kind === "rise") {
        L.animate(win, [{ transform: "translateY(7%)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 320, easing: "out", commit: false });
      }
    },
    hideLater(task, ms) {
      clearTimeout(task._hideT);
      task._hideT = setTimeout(() => { if (am.current !== task && !L.shell.recents.isOpen()) task.win.classList.remove("visible"); }, ms + 20);
    },
    pause(task) { try { task.inst.onPause && task.inst.onPause(); } catch (e) { console.error(e); } },

    /** Send the foreground app to the background and show Home. */
    home(instant) {
      const t = am.current;
      L.shell.home.recede(false);
      if (!t) { L.emit("shell"); return; }
      am.current = null;
      am.pause(t);
      L.emit("shell");
      const win = t.win;
      if (instant || L.animScale() === 0) { win.classList.remove("visible"); return; }
      const icon = L.shell.home.iconRect(t.id);
      let frames;
      if (icon) {
        const p = toScreen(icon);
        frames = [
          { clipPath: `circle(740px at ${p.x}px ${p.y}px)`, transform: "scale(1)", opacity: 1 },
          { clipPath: `circle(27px at ${p.x}px ${p.y}px)`, transform: "scale(.96)", opacity: 0.85, offset: 0.85 },
          { clipPath: `circle(27px at ${p.x}px ${p.y}px)`, transform: "scale(.96)", opacity: 0 },
        ];
      } else frames = [{ transform: "scale(1)", opacity: 1 }, { transform: "scale(.9)", opacity: 0 }];
      L.animate(win, frames, { duration: 380, easing: "standard", keep: true, commit: false }).then((a) => {
        if (am.current !== t && !L.shell.recents.isOpen()) win.classList.remove("visible");
        a && a.cancel && a.cancel();
      });
    },

    back() {
      if (L.shell.handleBack()) return;
      const t = am.current;
      if (!t) { L.shell.home.back(); return; }
      if (L.backStack.pop((host) => t.win.contains(host))) return;
      if (t.inst.onBack) { try { if (t.inst.onBack()) return; } catch (e) { console.error(e); } }
      const caller = t.caller && am.get(t.caller);
      t.caller = null;
      if (caller) {
        am.current = caller;
        am.pause(t);
        caller.win.classList.add("visible");
        caller.win.style.zIndex = z - 1;
        t.win.style.zIndex = ++z;
        caller.inst.onResume && caller.inst.onResume();
        L.animate(t.win, [{ transform: "none", opacity: 1 }, { transform: "translateY(7%)", opacity: 0 }], { duration: 260, easing: "in", keep: true, commit: false }).then((a) => {
          if (am.current !== t) t.win.classList.remove("visible");
          a && a.cancel && a.cancel();
          caller.win.style.zIndex = ++z;
        });
        L.emit("shell");
      } else am.home();
    },

    kill(id) {
      const t = am.get(id);
      if (!t) return;
      try { t.inst.onDestroy && t.inst.onDestroy(); } catch (e) { console.error(e); }
      L.backStack.closeIn(t.win);
      t.win.remove();
      am.tasks = am.tasks.filter((x) => x !== t);
      am.tasks.forEach((x) => { if (x.caller === id) x.caller = null; });
      if (am.current === t) { am.current = null; L.shell.home.recede(false); }
      L.emit("tasks", am.tasks);
      L.emit("shell");
    },
    killAll() { am.tasks.slice().forEach((t) => am.kill(t.id)); },
  });
})(window.L = window.L || {});
