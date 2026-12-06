/* Full-screen system surfaces (incoming call, ringing alarm, timer done).
   They wake the screen, sit above the lock screen and hold a wake lock. */
(function (L) {
  "use strict";
  const h = L.h, $ = (id) => document.getElementById(id);
  const stack = [];

  L.shell.fullscreen = {
    active: () => stack.length > 0,
    /** show(el, {onPowerKey, onVolumeKey}) -> close() */
    show(el, opts = {}) {
      if (L.device.state === "sleep") L.device.wake();
      L.shell.closeTransient();
      const entry = { el, opts };
      stack.push(entry);
      L.device.wakeLocks.add(entry);
      $("fullscreen").appendChild(el);
      L.animate(el, [{ opacity: 0, transform: "scale(1.04)" }, { opacity: 1, transform: "none" }], { duration: 360, easing: "out" });
      L.emit("shell");
      let closed = false;
      return () => {
        if (closed) return; closed = true;
        const i = stack.indexOf(entry);
        if (i >= 0) stack.splice(i, 1);
        L.device.wakeLocks.delete(entry);
        L.animate(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 240 }).then(() => el.remove());
        L.emit("shell");
      };
    },
    onBack() { const top = stack[stack.length - 1]; if (top && top.opts.onBack) top.opts.onBack(); },
    /** Returns true when Home may proceed (the surface minimised itself). */
    onHome() { const top = stack[stack.length - 1]; if (!top) return true; if (top.opts.onHome) { top.opts.onHome(); return true; } return false; },
    onPowerKey() { const top = stack[stack.length - 1]; return !!(top && top.opts.onPowerKey && top.opts.onPowerKey() !== false); },
    onVolumeKey() { const top = stack[stack.length - 1]; return !!(top && top.opts.onVolumeKey && top.opts.onVolumeKey() !== false); },
  };

  /** A horizontal slide control: drag the knob left or right to choose. */
  L.ui.slideChoice = ({ left, right, onLeft, onRight, knobIcon = "phone", leftColor = "#FF4B3E", rightColor = "#2FA84F" }) => {
    const knob = h("div.slide-knob", L.icon(knobIcon, 26, { stroke: 2 }));
    const track = h("div.slide-track", h("span", { style: "display:flex;align-items:center;gap:6px" }, L.icon("chevron-left", 18), left), h("span", { style: "display:flex;align-items:center;gap:6px" }, right, L.icon("chevron-right", 18)), knob);
    const max = 120;
    L.gesture(knob, {
      axis: "x",
      move: (i) => {
        const x = L.clamp(i.dx, -max, max);
        knob.style.transform = `translateX(${x}px)`;
        knob.style.background = x < -20 ? L.mixColor("#ffffff", leftColor, Math.min(1, -x / max)) : x > 20 ? L.mixColor("#ffffff", rightColor, Math.min(1, x / max)) : "#fff";
        knob.style.color = Math.abs(x) > 60 ? "#fff" : "#10131C";
      },
      end: (i) => {
        if (i.dx <= -max * 0.8) onLeft();
        else if (i.dx >= max * 0.8) onRight();
        else { L.animate(knob, [{ transform: knob.style.transform }, { transform: "translateX(0)" }], { duration: 260, easing: "spring" }); knob.style.transform = ""; knob.style.background = ""; knob.style.color = ""; }
      },
    });
    // Accessible fallback: tapping a side label also chooses it
    track.children[0].addEventListener("click", onLeft);
    track.children[1].addEventListener("click", onRight);
    track.children[0].style.cursor = track.children[1].style.cursor = "pointer";
    return track;
  };
})(window.L = window.L || {});
