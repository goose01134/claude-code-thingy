/* ==========================================================================
   LUMINOS gesture arena
   One recognizer for mouse, touch and pen. Every element can register
   gesture specs with L.gesture(el, spec). On pointer-down, candidates are
   collected from the innermost element outwards; the first one whose axis
   and accept() match the movement claims the pointer (like Android's
   onInterceptTouchEvent chain). Elements with .scroll-y / .scroll-x become
   kinetic scrollers automatically, so lists drag-scroll with a mouse too.

   spec = {
     axis: 'x' | 'y' | 'both',
     accept(info) -> bool,  // may this spec claim the gesture?
     down(info), start(info), move(info), end(info),
     long(info)             // long-press (480 ms without moving)
   }
   info = { dx, dy, x, y, vx, vy, e, cancelled }  (dp units, velocity in dp/ms)
   ========================================================================== */
(function (L) {
  "use strict";
  const SLOP = 8;
  const LONG_MS = 480;
  let active = null;

  L.gesture = function (el, spec) {
    (el._lg || (el._lg = [])).push(spec);
    return el;
  };

  const scale = () => (L.device && L.device.scale) || 1;
  function screenRect() {
    const s = document.getElementById("screen");
    return s ? s.getBoundingClientRect() : { left: 0, top: 0 };
  }

  function collect(target) {
    const out = [];
    for (let n = target; n && n.nodeType === 1; n = n.parentNode) {
      if (!n._lgAuto && n.classList && (n.classList.contains("scroll-y") || n.classList.contains("scroll-x"))) {
        n._lgAuto = true;
        L.gesture(n, kinetic(n, n.classList.contains("scroll-x") ? "x" : "y"));
      }
      if (n._lg) for (const s of n._lg) out.push({ el: n, spec: s });
      if (n.id === "screen") break;
    }
    return out;
  }

  function info(e, extra) {
    const s = scale(), r = screenRect();
    const now = e.timeStamp || performance.now();
    const smp = active.samples;
    let vx = 0, vy = 0;
    const recent = smp.filter((p) => now - p.t < 90);
    if (recent.length > 1) {
      const a = recent[0], b = recent[recent.length - 1];
      const dt = Math.max(1, b.t - a.t);
      vx = (b.x - a.x) / dt / s; vy = (b.y - a.y) / dt / s;
    }
    return Object.assign({
      dx: (e.clientX - active.x0) / s,
      dy: (e.clientY - active.y0) / s,
      x: (e.clientX - r.left) / s,
      y: (e.clientY - r.top) / s,
      x0: (active.x0 - r.left) / s,
      y0: (active.y0 - r.top) / s,
      vx, vy, e, target: active.target,
    }, extra);
  }

  function suppressClick() {
    const block = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
    window.addEventListener("click", block, true);
    setTimeout(() => window.removeEventListener("click", block, true), 0);
  }

  document.addEventListener("pointerdown", (e) => {
    if (e.button > 0) return;
    if (active) { active.multi = true; return; }
    const cands = collect(e.target);
    if (!cands.length) return;
    active = {
      id: e.pointerId, x0: e.clientX, y0: e.clientY, cands, claimed: null, dead: false,
      samples: [{ x: e.clientX, y: e.clientY, t: e.timeStamp }], target: e.target,
    };
    const i = info(e);
    for (const c of cands) if (c.spec.down) c.spec.down(i);
    const lp = cands.find((c) => c.spec.long);
    if (lp) {
      active.lpTimer = setTimeout(() => {
        if (!active || active.claimed || active.dead) return;
        active.claimed = { el: lp.el, spec: { end: lp.spec.longEnd, move: lp.spec.longMove } };
        active.longFired = true;
        lp.spec.long(info(e));
      }, LONG_MS);
    }
  });

  window.addEventListener("pointermove", (e) => {
    if (!active || e.pointerId !== active.id) return;
    active.samples.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
    if (active.samples.length > 12) active.samples.shift();
    const i = info(e);
    if (!active.claimed && !active.dead) {
      if (Math.hypot(i.dx, i.dy) < SLOP) return;
      clearTimeout(active.lpTimer);
      const horiz = Math.abs(i.dx) > Math.abs(i.dy);
      for (const c of active.cands) {
        const sp = c.spec;
        if (!sp.move && !sp.end && !sp.start) continue;
        const ax = sp.axis || "both";
        if ((ax === "x" && !horiz) || (ax === "y" && horiz)) continue;
        if (sp.accept && !sp.accept(i)) continue;
        active.claimed = c;
        break;
      }
      if (!active.claimed) { active.dead = true; return; }
      try { active.claimed.el.setPointerCapture(e.pointerId); } catch (err) {}
      if (active.claimed.spec.start) active.claimed.spec.start(i);
    }
    if (active.claimed && active.claimed.spec.move) {
      e.preventDefault();
      active.claimed.spec.move(i);
    }
  }, { passive: false });

  function finish(e) {
    if (!active || e.pointerId !== active.id) return;
    clearTimeout(active.lpTimer);
    const c = active.claimed;
    if (c) {
      const i = info(e, { cancelled: e.type === "pointercancel" });
      if (c.spec.end) c.spec.end(i);
      suppressClick();
    } else if (active.dead) suppressClick();
    active = null;
  }
  window.addEventListener("pointerup", finish);
  window.addEventListener("pointercancel", finish);

  /* ---- Kinetic scrolling ---------------------------------------------- */
  function kinetic(el, axis) {
    let s0 = 0, raf = 0;
    const prop = axis === "y" ? "scrollTop" : "scrollLeft";
    const max = () => axis === "y" ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth;
    const stop = () => cancelAnimationFrame(raf);
    el.addEventListener("wheel", stop, { passive: true });
    return {
      axis,
      down: stop,
      accept(i) {
        const d = axis === "y" ? i.dy : i.dx;
        if (max() <= 1) return false;
        return d < 0 ? el[prop] < max() - 1 : el[prop] > 0;
      },
      start() { s0 = el[prop]; },
      move(i) { el[prop] = s0 - (axis === "y" ? i.dy : i.dx); },
      end(i) {
        let v = -(axis === "y" ? i.vy : i.vx);
        if (L.animScale() === 0 || Math.abs(v) < 0.05) return;
        let last = performance.now();
        const step = (t) => {
          const dt = Math.min(32, t - last); last = t;
          el[prop] += v * dt;
          v *= Math.pow(0.996, dt);
          if (Math.abs(v) > 0.02 && el[prop] > 0 && el[prop] < max()) raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
      },
    };
  }
  L.kinetic = kinetic;
})(window.L = window.L || {});
