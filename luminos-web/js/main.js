/* ==========================================================================
   Startup: device -> shell -> app services -> simulator panel -> power on.
   (Android equivalent: SystemServer starts services, SystemUI, Launcher.)
   ========================================================================== */
(function (L) {
  "use strict";
  const h = L.h, S = L.settings, $ = (id) => document.getElementById(id);

  function initSimPanel() {
    $("simLogo").appendChild(L.logo(40, { ink: "currentColor" }));
    document.querySelectorAll("[data-ic]").forEach((s) => s.replaceWith(L.icon(s.dataset.ic, 18)));
    $("kMenu").appendChild(L.icon("hw-menu", 20));
    $("kBack").appendChild(L.icon("hw-back", 20));
    const prefs = L.data("simulator");
    const p = prefs.get({ scale: "fit", frame: "black" });
    const segs = {
      scale: (v) => { $("stage").dataset.scale = v; L.device.fit(); },
      frame: (v) => { $("phone").dataset.frame = v; },
    };
    document.querySelectorAll(".sim-seg").forEach((seg) => {
      const ctl = seg.dataset.ctl;
      const paint = (v) => seg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === v)));
      seg.addEventListener("click", (e) => {
        const b = e.target.closest("button"); if (!b) return;
        p[ctl] = b.dataset.v; prefs.set(p); paint(b.dataset.v); segs[ctl](b.dataset.v);
      });
      paint(p[ctl]); segs[ctl](p[ctl]);
    });
    const chargeBtn = document.querySelector('[data-sim="charge"]');
    const paintCharge = () => {
      chargeBtn.setAttribute("aria-pressed", String(L.battery.charging));
      chargeBtn.querySelector("[data-label]").textContent = L.battery.charging ? "Unplug charger" : "Plug in charger";
    };
    L.on("battery", paintCharge); paintCharge();
    document.querySelectorAll("[data-sim]").forEach((b) => b.addEventListener("click", () => {
      const what = b.dataset.sim;
      if (what === "charge") L.battery.setCharging(!L.battery.charging);
      else if (what === "lowbat") L.battery.set(0.14);
      else if (L.device.state === "off") $("off").dispatchEvent(new PointerEvent("pointerdown"));
      else L.emit("sim:" + what);
    }));
    // Two-step reset inside the panel (works even while the phone is off).
    const reset = $("simReset");
    let armed = 0;
    reset.addEventListener("click", () => {
      if (!armed) {
        reset.textContent = "Click again to erase everything";
        armed = setTimeout(() => { armed = 0; reset.textContent = "Reset device"; }, 4000);
        return;
      }
      clearTimeout(armed);
      L.factoryReset();
      location.reload();
    });
  }

  function start() {
    L.device.init();
    ["statusbar", "navbar", "lock", "home", "drawer", "shade", "recents", "volume", "power"].forEach((n) => {
      try { L.shell[n].init(); } catch (e) { console.error("[LUMINOS] shell module failed:", n, e); }
    });
    L.apps.list.forEach((a) => { if (a.service) { try { a.service(); } catch (e) { console.error("[LUMINOS] service failed:", a.id, e); } } });
    L.shell.home.renderGlance();
    L.shell.home.renderWidgets();
    L.shell.statusbar.render();
    initSimPanel();
    L.device.powerOn();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})(window.L = window.L || {});
