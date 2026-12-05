/* ==========================================================================
   App manifest (like AndroidManifest.xml for the built-in apps).
   Identity lives here; behaviour is attached by each app file via
   L.apps.define(id, { create(ctx) { ... } }).
   ========================================================================== */
(function (L) {
  "use strict";
  const h = L.h;

  const MANIFEST = [
    { id: "phone", name: "Phone", glyph: "phone", c1: "#2F8A2C", c2: "#5CBF52", pkg: "os.luminos.phone" },
    { id: "messages", name: "Messages", glyph: "message", c1: "#2350E8", c2: "#5C82FF", pkg: "os.luminos.messages" },
    { id: "contacts", name: "Contacts", glyph: "contacts", c1: "#D8335D", c2: "#FF6F8E", pkg: "os.luminos.contacts" },
    { id: "browser", name: "Browser", glyph: "globe", c1: "#8E36B3", c2: "#C978E6", pkg: "os.luminos.browser" },
    { id: "clock", name: "Clock", glyph: "clock", c1: "#141A33", c2: "#2B3560", pkg: "os.luminos.clock", renderTile: clockTile },
    { id: "calendar", name: "Calendar", glyph: "calendar", c1: "#fff", c2: "#fff", tile: "paper", pkg: "os.luminos.calendar", renderTile: calendarTile },
    { id: "gallery", name: "Gallery", glyph: "image", c1: "#F04E23", c2: "#FFB21E", pkg: "os.luminos.gallery" },
    { id: "files", name: "Files", glyph: "folder", c1: "#00888A", c2: "#2BC9BE", pkg: "os.luminos.files" },
    { id: "calculator", name: "Calculator", glyph: "calculator", c1: "#3A4260", c2: "#5E6B8F", pkg: "os.luminos.calculator" },
    { id: "settings", name: "Settings", glyph: "sliders", c1: "#4B5670", c2: "#7C89A6", pkg: "os.luminos.settings" },
  ];

  /* Live tiles --------------------------------------------------------------- */
  function clockTile(tile, size) {
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 40 40");
    svg.setAttribute("width", size * 0.72); svg.setAttribute("height", size * 0.72);
    svg.style.position = "relative";
    svg.innerHTML = `<circle cx="20" cy="20" r="17" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="1.5"/>
      ${Array.from({ length: 12 }, (_, i) => `<line x1="20" y1="4.5" x2="20" y2="${i % 3 ? 6 : 7.5}" stroke="rgba(255,255,255,.6)" stroke-width="1.4" stroke-linecap="round" transform="rotate(${i * 30} 20 20)"/>`).join("")}
      <line class="hh" x1="20" y1="20" x2="20" y2="11" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>
      <line class="mh" x1="20" y1="20" x2="20" y2="7.5" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>
      <circle cx="20" cy="20" r="2.2" fill="#F04E23"/>`;
    tile.appendChild(svg);
    const paint = () => {
      const d = new Date();
      svg.querySelector(".hh").setAttribute("transform", `rotate(${(d.getHours() % 12) * 30 + d.getMinutes() / 2} 20 20)`);
      svg.querySelector(".mh").setAttribute("transform", `rotate(${d.getMinutes() * 6} 20 20)`);
    };
    paint();
    L.on("minute", paint);
  }
  function calendarTile(tile, size) {
    const wd = h("span", { style: `position:relative;font:800 ${Math.round(size * 0.17)}px/1 var(--font-text);color:var(--flare);margin-top:${size * 0.06}px` });
    const day = h("span", { style: `position:relative;font:400 ${Math.round(size * 0.46)}px/1 var(--font-display);letter-spacing:-.04em;color:#10131C` });
    const col = h("span", { style: "display:flex;flex-direction:column;align-items:center;gap:1px" }, wd, day);
    tile.appendChild(col);
    const paint = () => {
      const d = new Date();
      wd.textContent = L.fmt.date(d, { weekday: "short" });
      day.textContent = d.getDate();
    };
    paint();
    L.on("minute", paint);
  }

  const byId = {};
  MANIFEST.forEach((m) => (byId[m.id] = m));

  L.apps = {
    list: MANIFEST,
    get: (id) => byId[id],
    define(id, impl) { Object.assign(byId[id], impl); },
    badges: {},
    setBadge(id, n) { L.apps.badges[id] = n; L.emit("badge", { id, n }); },
  };
})(window.L = window.L || {});
