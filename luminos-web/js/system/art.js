/* ==========================================================================
   LUMINOS art: sun model, wallpapers and generated photos.
   All imagery is procedural SVG (original, scalable, exportable to PNG at
   1080 x 1920 for the Android build via tools/export-wallpapers.mjs).
   ========================================================================== */
(function (L) {
  "use strict";

  /* ---- Sun model (approximate, latitude 45 N) --------------------------- */
  const LAT = 45 * Math.PI / 180;
  L.sun = function (d = new Date()) {
    const start = new Date(d.getFullYear(), 0, 0);
    const n = Math.floor((d - start) / 86400000);
    const decl = -23.44 * Math.PI / 180 * Math.cos(2 * Math.PI / 365 * (n + 10));
    const w0 = Math.acos(L.clamp(-Math.tan(LAT) * Math.tan(decl), -1, 1)) * 180 / Math.PI;
    const dayLen = (2 * w0) / 15; // hours
    const noon = 12.5;
    const rise = noon - dayLen / 2, set = noon + dayLen / 2;
    const t = d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
    const isDay = t >= rise && t <= set;
    let p, alt;
    if (isDay) { p = (t - rise) / (set - rise); alt = Math.sin(p * Math.PI); }
    else {
      const nightLen = 24 - dayLen;
      const since = t > set ? t - set : t + 24 - set;
      p = since / nightLen;
      alt = -Math.sin(p * Math.PI) * 0.6;
      // twilight: the first and last ~50 minutes after sunset / before sunrise
      const edge = Math.min(since, nightLen - since);
      if (edge < 0.85) alt = -(edge / 0.85) * 0.25;
      else alt = -0.25 - (Math.sin(p * Math.PI) - Math.sin((0.85 / nightLen) * Math.PI)) * 0.1;
    }
    const toDate = (hrs) => { const x = new Date(d); x.setHours(Math.floor(hrs), Math.round((hrs % 1) * 60), 0, 0); return x; };
    return { isDay, p, alt, rise: toDate(rise), set: toDate(set), morning: t < noon, phase: alt > 0.3 ? "day" : alt > -0.05 ? (t < noon ? "dawn" : "dusk") : "night" };
  };
  /** Position on the horizon arc used by the wallpaper and the lock screen. */
  L.arcPoint = (p, W = 360, horizon = 400, height = 250, inset = 34) => ({
    x: inset + p * (W - inset * 2),
    y: horizon - Math.sin(p * Math.PI) * height,
  });
  /** The theme the system should use when Settings > Theme is Auto. */
  L.autoTheme = (d = new Date()) => (L.sun(d).alt > -0.05 ? "day" : "night");

  /* ---- Colour helpers --------------------------------------------------- */
  const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const toHex = (a) => "#" + a.map((v) => Math.round(L.clamp(v, 0, 255)).toString(16).padStart(2, "0")).join("");
  const mix = (a, b, t) => { const A = hex(a), B = hex(b); return toHex(A.map((v, i) => v + (B[i] - v) * t)); };
  L.mixColor = mix;

  /* ---- Horizon: the living wallpaper ------------------------------------ */
  const KEYS = [
    { a: -0.35, top: "#04070F", mid: "#0A1029", hor: "#141C42", ridge: "#0B112B", w1: "#0E1534", w2: "#03050C", shore: "#020308" },
    { a: -0.12, top: "#0D1438", mid: "#2E2A66", hor: "#B65C63", ridge: "#221F48", w1: "#47396A", w2: "#080B24", shore: "#05061A" },
    { a: 0.04, top: "#24357C", mid: "#C46C8A", hor: "#FFAA6A", ridge: "#55406C", w1: "#D9927C", w2: "#252862", shore: "#130E2C" },
    { a: 0.3, top: "#2D63D6", mid: "#76A3EC", hor: "#FFE0B6", ridge: "#6385C0", w1: "#8BB0EA", w2: "#22448C", shore: "#14295A" },
    { a: 1.01, top: "#1D58DE", mid: "#5A94EE", hor: "#CDE6FF", ridge: "#5A84CB", w1: "#6C9CE6", w2: "#1C3D8A", shore: "#10245A" },
  ];
  function palette(alt, evening) {
    let i = 0;
    while (i < KEYS.length - 2 && alt > KEYS[i + 1].a) i++;
    const A = KEYS[i], B = KEYS[i + 1];
    const t = L.clamp((alt - A.a) / (B.a - A.a), 0, 1);
    const out = {};
    for (const k of ["top", "mid", "hor", "ridge", "w1", "w2", "shore"]) out[k] = mix(A[k], B[k], t);
    if (evening && alt < 0.3) { out.mid = mix(out.mid, "#D2547A", 0.18); out.hor = mix(out.hor, "#FF7A45", 0.15); }
    return out;
  }

  function horizon(d = new Date()) {
    const s = L.sun(d);
    const P = palette(s.alt, !s.morning);
    const pt = L.arcPoint(s.p);
    const night = !s.isDay;
    const r = L.rng(L.hash(d.toDateString()));
    let stars = "";
    const starA = L.clamp(-s.alt * 3 - 0.15, 0, 1);
    if (starA > 0) for (let i = 0; i < 70; i++) {
      const x = r() * 360, y = r() * 360, rr = r() * 1.1 + 0.3;
      stars += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${rr.toFixed(2)}" fill="#fff" opacity="${(starA * (0.35 + r() * 0.65)).toFixed(2)}"/>`;
    }
    const bodyColor = night ? "#EEF0F8" : mix("#FFD9A0", "#FFF6E6", L.clamp(s.alt * 1.6, 0, 1));
    const glowColor = night ? "#9FB2FF" : mix("#FF9A55", "#FFF2D0", L.clamp(s.alt * 1.4, 0, 1));
    const bodyR = night ? 13 : 17;
    const reflect = night ? 0.25 : L.clamp(1 - s.alt, 0.25, 0.9);
    const moonMask = night ? `<mask id="moon"><rect width="360" height="640" fill="#fff"/><circle cx="${pt.x + 6}" cy="${pt.y - 4}" r="${bodyR}" fill="#000"/></mask>` : "";
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 640" preserveAspectRatio="xMidYMid slice">
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.top}"/><stop offset=".55" stop-color="${P.mid}"/><stop offset="1" stop-color="${P.hor}"/></linearGradient>
<linearGradient id="water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.w1}"/><stop offset="1" stop-color="${P.w2}"/></linearGradient>
<radialGradient id="glow"><stop offset="0" stop-color="${glowColor}" stop-opacity=".75"/><stop offset=".35" stop-color="${glowColor}" stop-opacity=".22"/><stop offset="1" stop-color="${glowColor}" stop-opacity="0"/></radialGradient>
<linearGradient id="streak" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${glowColor}" stop-opacity="${(0.55 * reflect).toFixed(2)}"/><stop offset="1" stop-color="${glowColor}" stop-opacity="0"/></linearGradient>
${moonMask}
</defs>
<rect width="360" height="400" fill="url(#sky)"/>
${stars}
<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="${night ? 70 : 120}" fill="url(#glow)"/>
<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="${bodyR}" fill="${bodyColor}" ${night ? 'mask="url(#moon)"' : ""}/>
<path d="M0 392 C40 370 70 378 104 366 C140 354 168 372 204 368 C246 363 270 340 312 352 C334 358 348 366 360 362 V401 H0Z" fill="${P.ridge}"/>
<rect y="400" width="360" height="240" fill="url(#water)"/>
<path d="M${(pt.x - 26).toFixed(1)} 401 h52 l-14 239 h-24z" fill="url(#streak)"/>
${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="${(pt.x - 20 + ((i * 37) % 23)).toFixed(1)}" y="${410 + i * 16}" width="${30 - i * 3}" height="1.6" rx=".8" fill="${glowColor}" opacity="${((0.5 - i * 0.07) * reflect).toFixed(2)}"/>`).join("")}
<path d="M0 560 C60 548 120 566 180 590 C230 610 290 620 360 616 V640 H0Z" fill="${P.shore}" opacity=".92"/>
</svg>`;
  }

  /* ---- Static wallpapers ------------------------------------------------ */
  const SVG = (inner, bg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 640" preserveAspectRatio="xMidYMid slice"><rect width="360" height="640" fill="${bg}"/>${inner}</svg>`;

  function tide() {
    const bands = ["#0E4C6E", "#0F6C86", "#12879A", "#2AA6A8", "#7CCDBB", "#E9F1E4"];
    let s = "";
    bands.forEach((c, i) => {
      const y = 300 + i * 52, a = 26 - i * 2;
      s += `<path d="M0 ${y} C 70 ${y - a} 120 ${y + a} 180 ${y} S 290 ${y - a} 360 ${y} V640 H0Z" fill="${c}"/>`;
    });
    return SVG(`<defs><linearGradient id="t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0A2A45"/><stop offset="1" stop-color="#1A5A7A"/></linearGradient></defs><rect width="360" height="640" fill="url(#t)"/><circle cx="250" cy="170" r="54" fill="#F4E9C8" opacity=".92"/>${s}`, "#0A2A45");
  }
  function strata() {
    const cols = ["#2B1A2E", "#5A2333", "#A2352C", "#F04E23", "#FF8A3D", "#FFB21E", "#FFD98A", "#FFF1D6"];
    let s = "";
    cols.forEach((c, i) => {
      const y = -120 + i * 110;
      s += `<path d="M-40 ${y + 200} C 80 ${y + 120} 200 ${y + 260} 400 ${y + 120} V ${y + 900} H -40 Z" fill="${c}"/>`;
    });
    return SVG(s, "#2B1A2E");
  }
  function lumen() {
    return SVG(`<defs><radialGradient id="g" cx=".5" cy=".46" r=".6"><stop offset="0" stop-color="#243068"/><stop offset="1" stop-color="#070A16"/></radialGradient>
<linearGradient id="a" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#F04E23" stop-opacity="0"/><stop offset=".5" stop-color="#FF7A45"/><stop offset="1" stop-color="#FFB21E" stop-opacity="0"/></linearGradient></defs>
<rect width="360" height="640" fill="url(#g)"/>
<path d="M30 420 A150 150 0 0 1 330 420" fill="none" stroke="url(#a)" stroke-width="3"/>
<path d="M30 420 A150 150 0 0 1 330 420" fill="none" stroke="url(#a)" stroke-width="18" opacity=".18"/>
<line x1="0" y1="420.5" x2="360" y2="420.5" stroke="#3A4680" stroke-width="1"/>
<circle cx="180" cy="270" r="9" fill="#FFE2C2"/><circle cx="180" cy="270" r="40" fill="#FF8A4D" opacity=".16"/>`, "#070A16");
  }
  function fern() {
    let s = "";
    const cols = ["#C9E7B4", "#9FD18A", "#6CB45E", "#3E9A3A", "#257A2B", "#145A21"];
    cols.forEach((c, i) => {
      const y = 260 + i * 62;
      s += `<path d="M-20 ${y + 40} Q ${60 + i * 30} ${y - 40} ${180 + (i % 2 ? 40 : -30)} ${y + 10} T 380 ${y - 10} V 700 H -20 Z" fill="${c}"/>`;
    });
    return SVG(`<defs><linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F6F1DC"/><stop offset="1" stop-color="#E4EFD0"/></linearGradient></defs><rect width="360" height="640" fill="url(#f)"/><circle cx="96" cy="150" r="38" fill="#FFB21E" opacity=".85"/>${s}`, "#F6F1DC");
  }
  function paper() {
    let s = "";
    for (let i = 0; i < 9; i++) s += `<path d="M${-60 + i * 8} 470 A${240 - i * 22} ${240 - i * 22} 0 0 1 ${420 - i * 8} 470" fill="none" stroke="#10131C" stroke-opacity="${0.08 + i * 0.018}" stroke-width="1.2"/>`;
    return SVG(`${s}<line x1="0" y1="470.5" x2="360" y2="470.5" stroke="#10131C" stroke-opacity=".14"/><circle cx="180" cy="${470 - 52}" r="7" fill="#F04E23"/>`, "#F3F1EC");
  }

  L.wallpapers = [
    { id: "horizon", name: "Horizon", live: true, svg: horizon, tone: "auto" },
    { id: "tide", name: "Tide", svg: tide, tone: "dark" },
    { id: "strata", name: "Strata", svg: strata, tone: "dark" },
    { id: "lumen", name: "Lumen", svg: lumen, tone: "dark" },
    { id: "fern", name: "Fern", svg: fern, tone: "light" },
    { id: "paper", name: "Paper", svg: paper, tone: "light" },
  ];
  L.wallpaperSVG = (id, d) => {
    if (id && id.startsWith("photo:")) return null;
    const w = L.wallpapers.find((x) => x.id === id) || L.wallpapers[0];
    return w.svg(d || new Date());
  };
  L.svgURI = (svg) => "url(\"data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg) + "\")";
  L.svgSrc = (svg) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);

  /* ---- Generated photos (Gallery sample library) ------------------------ */
  const SCENES = ["peaks", "coast", "city", "dunes", "lake", "aurora", "forest", "field"];
  L.photoSVG = function (seed) {
    const r = L.rng(seed * 7919 + 13);
    const kind = SCENES[seed % SCENES.length];
    const W = 360, H = 480;
    const pick = (arr) => arr[Math.floor(r() * arr.length)];
    const skyTop = pick(["#1D3F8C", "#2D63D6", "#0E1A3E", "#4A3A7A", "#F28C5B", "#6FA8DC", "#22355E"]);
    const skyBot = pick(["#FFC890", "#CFE6FF", "#FF8A5B", "#F7D9C4", "#A9C7F0", "#FFE6B0"]);
    let g = `<defs><linearGradient id="s${seed}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${skyTop}"/><stop offset="1" stop-color="${skyBot}"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#s${seed})"/>`;
    const sunX = 40 + r() * 280, sunY = 60 + r() * 160;
    if (kind !== "city" && kind !== "forest") g += `<circle cx="${sunX}" cy="${sunY}" r="${14 + r() * 22}" fill="#FFF3D6" opacity=".9"/>`;
    const ridge = (y, amp, col, seg = 7) => {
      let d = `M0 ${y}`;
      for (let i = 1; i <= seg; i++) d += ` L${(W / seg) * i} ${y - r() * amp + amp / 2}`;
      return `<path d="${d} V${H} H0Z" fill="${col}"/>`;
    };
    switch (kind) {
      case "peaks":
        g += ridge(250, 140, "#7A8FC0", 5) + ridge(300, 120, "#4D5F94", 6) + ridge(360, 80, "#2A3566", 8);
        break;
      case "coast":
        g += `<rect y="300" width="${W}" height="180" fill="#2C6E9E"/>` + `<path d="M0 360 C80 340 160 380 360 350 V480 H0Z" fill="#E8D3A8"/>` + `<path d="M0 330 C90 320 200 345 360 325 V355 C200 370 100 350 0 362Z" fill="#fff" opacity=".35"/>`;
        break;
      case "city": {
        g += `<rect y="380" width="${W}" height="100" fill="#141A33"/>`;
        let x = 0;
        while (x < W) { const w = 20 + r() * 34, h = 90 + r() * 200; g += `<rect x="${x}" y="${390 - h}" width="${w}" height="${h + 10}" fill="${pick(["#1C2547", "#232D57", "#2A3566"])}"/>`; for (let wy = 400 - h; wy < 380; wy += 14) if (r() > 0.55) g += `<rect x="${x + 4}" y="${wy}" width="${w - 8}" height="4" fill="#FFD98A" opacity=".7"/>`; x += w + 2; }
        break;
      }
      case "dunes":
        g += `<path d="M0 320 Q 120 250 220 320 T 360 300 V480 H0Z" fill="#E59A55"/><path d="M0 380 Q 140 320 260 390 T 360 370 V480 H0Z" fill="#C9743A"/><path d="M0 430 Q 160 390 360 440 V480 H0Z" fill="#9E5528"/>`;
        break;
      case "lake":
        g += ridge(270, 60, "#3D5A6E", 9) + `<rect y="280" width="${W}" height="200" fill="#5E8FB3"/><rect y="280" width="${W}" height="200" fill="url(#s${seed})" opacity=".35" transform="scale(1,-1) translate(0,-760)"/>`;
        break;
      case "aurora":
        g = `<rect width="${W}" height="${H}" fill="#060B1E"/>` + Array.from({ length: 40 }, () => `<circle cx="${r() * W}" cy="${r() * 260}" r="${r() * 1.2 + 0.3}" fill="#fff" opacity="${r()}"/>`).join("") +
          `<path d="M-20 200 C 80 120 160 240 380 140" stroke="#3FE0A8" stroke-width="40" fill="none" opacity=".35"/><path d="M-20 230 C 100 160 200 260 380 180" stroke="#5CC8FF" stroke-width="24" fill="none" opacity=".3"/>` + ridge(360, 60, "#0B1226", 9);
        break;
      case "forest":
        g += ridge(300, 40, "#3E6B4A", 6);
        for (let i = 0; i < 22; i++) { const x = r() * W, hh = 80 + r() * 120, y = 330 + r() * 120; g += `<path d="M${x} ${y - hh} L${x + hh * 0.22} ${y} H${x - hh * 0.22}Z" fill="${pick(["#1F4A2C", "#285E36", "#173B22"])}"/>`; }
        break;
      default:
        g += `<path d="M0 330 Q 180 300 360 330 V480 H0Z" fill="#8FBF5A"/><path d="M0 390 Q 200 360 360 400 V480 H0Z" fill="#5E9A3A"/>`;
        for (let i = 0; i < 30; i++) g += `<circle cx="${r() * W}" cy="${400 + r() * 70}" r="${2 + r() * 3}" fill="${pick(["#FFD15C", "#FF7A45", "#fff"])}"/>`;
    }
    return { kind, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">${g}</svg>` };
  };
})(window.L = window.L || {});
