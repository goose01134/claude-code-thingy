/* Boot animation: the horizon draws, the arc rises, the sun climbs to the
   top of its path and blooms, then the wordmark settles. ~3 s.
   Android target: bootanimation.zip (part0 intro, part1 loop) rendered from
   these same keyframes. */
(function (L) {
  "use strict";
  const h = L.h, $ = (id) => document.getElementById(id);

  L.shell.boot = {
    async play(skip) {
      const el = $("boot");
      el.style.display = "grid";
      L.clear(el);
      if (skip || L.animScale() === 0) {
        await L.sleep(250);
        await L.animate(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 300 });
        el.style.display = "none"; el.style.opacity = "";
        return;
      }
      const stage = h("div.boot-stage");
      stage.innerHTML = `<svg viewBox="0 0 48 48" width="150" height="150" style="left:25px;top:0">
        <defs><radialGradient id="bootGlow"><stop offset="0" stop-color="#FF8A4D" stop-opacity=".9"/><stop offset="1" stop-color="#FF8A4D" stop-opacity="0"/></radialGradient></defs>
        <circle class="b-glow" cx="24" cy="12.5" r="14" fill="url(#bootGlow)" opacity="0"/>
        <path class="b-line-l" d="M24 38.5H5" stroke="#EEF1FA" stroke-width="3.4" stroke-linecap="round" fill="none" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/>
        <path class="b-line-r" d="M24 38.5H43" stroke="#EEF1FA" stroke-width="3.4" stroke-linecap="round" fill="none" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/>
        <path class="b-arc" d="M10 33a14 14 0 0 1 28 0" stroke="#EEF1FA" stroke-width="3.4" stroke-linecap="round" fill="none" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/>
        <circle class="b-dot" cx="0" cy="0" r="4.6" fill="#F04E23" opacity="0"/></svg>`;
      const word = h("div.wordmark", "LUMINOS");
      const sub = h("div.boot-sub", "Galaxy S4 · SGH-I337M");
      word.style.opacity = 0; sub.style.opacity = 0;
      stage.append(word, sub);
      el.appendChild(stage);
      L.sound.play("boot", "media", 0.18);
      const q = (s) => stage.querySelector(s);
      const draw = (node, delay, dur) => L.animate(node, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: dur, delay, easing: "out" });
      draw(q(".b-line-l"), 0, 600); draw(q(".b-line-r"), 0, 600);
      draw(q(".b-arc"), 350, 900);
      // the sun climbs along a circle of radius 20.5 around (24,33): 180deg -> 90deg
      const frames = [];
      for (let i = 0; i <= 12; i++) {
        const a = Math.PI - (Math.PI / 2) * (i / 12);
        frames.push({ transform: `translate(${(24 + 20.5 * Math.cos(a)).toFixed(2)}px, ${(33 - 20.5 * Math.sin(a)).toFixed(2)}px)`, opacity: i === 0 ? 0 : 1 });
      }
      L.animate(q(".b-dot"), frames, { duration: 1000, delay: 700, easing: "standard" });
      L.animate(q(".b-glow"), [{ opacity: 0, transform: "scale(.4)" }, { opacity: 1, transform: "scale(1.3)", offset: 0.5 }, { opacity: 0.55, transform: "scale(1)" }], { duration: 900, delay: 1600, easing: "out" });
      q(".b-glow").style.transformOrigin = "24px 12.5px";
      L.animate(word, [{ opacity: 0, letterSpacing: ".6em", transform: "translateY(6px)" }, { opacity: 1, letterSpacing: ".32em", transform: "none" }], { duration: 900, delay: 1700, easing: "out" });
      L.animate(sub, [{ opacity: 0 }, { opacity: 1 }], { duration: 600, delay: 2200 });
      await L.sleep(L.dur(3300));
      await L.animate(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 450 });
      el.style.display = "none"; el.style.opacity = "";
      L.clear(el);
    },
  };
})(window.L = window.L || {});
