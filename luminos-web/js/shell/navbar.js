/* Optional on-screen navigation bar (Settings > Navigation > On-screen bar).
   The S4 has hardware keys, so this is off by default; it is forced on in
   frameless mode (narrow viewports) where the frame's keys are hidden. */
(function (L) {
  "use strict";
  const $ = (id) => document.getElementById(id);
  L.shell.navbar = {
    init() {
      const el = $("navbar");
      el.append(
        L.ui.iconBtn("nav-back", () => L.device.pressBack(), { label: "Back" }),
        L.ui.iconBtn("nav-home", () => L.device.pressHome(false), { label: "Home" }),
        L.ui.iconBtn("nav-recents", () => L.device.pressMenu(), { label: "Recent apps" })
      );
      L.gesture(el.children[1], { long: () => L.device.pressHome(true) });
      const tone = () => {
        const overWall = !L.am.current || L.shell.lock.isLocked() || L.shell.recents.isOpen();
        el.classList.toggle("over-wall", overWall && !L.shell.drawer.isOpen() && !L.shell.shade.isOpen());
      };
      ["shell", "tasks", "theme"].forEach((e) => L.on(e, tone));
      tone();
    },
  };
})(window.L = window.L || {});
