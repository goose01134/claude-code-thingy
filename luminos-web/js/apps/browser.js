/* ==========================================================================
   Browser: tabs, history, bookmarks, search, and a set of built-in sites.
   LUMINOS Web does not load real web pages inside the simulator; addresses
   outside the built-in sites get an honest page with a link that opens in
   your own browser.
   ========================================================================== */
(function (L) {
  "use strict";
  const h = L.h, S = L.settings;
  const HOME = "luminos://start";

  /* ---- Built-in sites ------------------------------------------------------ */
  const a = (href, ...kids) => h("a.w-link", { "data-href": href, href: "#", role: "link" }, ...kids);
  const card = (href, title, text) => h("a.w-card", { "data-href": href, href: "#" }, h("b", title), h("span", text));

  const RECIPES = {
    "tomato-soup": { title: "Roasted tomato soup", time: "50 min", serves: 4, hue: "#E2552D",
      ing: [[1000, "g", "ripe tomatoes"], [1, "", "onion"], [4, "", "garlic cloves"], [500, "ml", "vegetable stock"], [2, "tbsp", "olive oil"], [0.5, "tsp", "salt"]],
      steps: ["Heat the oven to 220 °C.", "Halve the tomatoes, quarter the onion, and roast with the garlic and oil for 35 minutes.", "Blend with the stock until smooth.", "Simmer for 10 minutes and season to taste."] },
    "maple-oats": { title: "Maple overnight oats", time: "5 min + overnight", serves: 2, hue: "#C98A2E",
      ing: [[100, "g", "rolled oats"], [250, "ml", "milk or oat milk"], [120, "g", "plain yogurt"], [2, "tbsp", "maple syrup"], [1, "tbsp", "chia seeds"]],
      steps: ["Stir everything together in a jar.", "Cover and refrigerate overnight.", "Top with fruit in the morning."] },
    "lentil-curry": { title: "Weeknight lentil curry", time: "35 min", serves: 4, hue: "#B8862B",
      ing: [[250, "g", "red lentils"], [400, "ml", "coconut milk"], [1, "", "onion"], [2, "tbsp", "curry paste"], [400, "g", "chopped tomatoes"], [100, "g", "spinach"]],
      steps: ["Soften the onion with the curry paste.", "Add lentils, tomatoes, coconut milk and 300 ml water.", "Simmer 20 minutes, stirring now and then.", "Stir in the spinach until wilted."] },
    "bannock": { title: "Skillet bannock", time: "25 min", serves: 6, hue: "#A0703A",
      ing: [[300, "g", "flour"], [1, "tbsp", "baking powder"], [0.5, "tsp", "salt"], [3, "tbsp", "melted butter"], [250, "ml", "water"]],
      steps: ["Mix the dry ingredients.", "Add butter and water; stir into a soft dough.", "Press into a hot oiled skillet and cook 8–10 minutes per side."] },
  };

  const SITES = {
    "luminos.dev": { name: "LUMINOS", color: "#F04E23", render(path) {
      const nav = h("nav.w-nav", h("b", L.logo(20, { ink: "#F04E23" }), " LUMINOS"), a("https://luminos.dev/", "About"), a("https://luminos.dev/design", "Design"), a("https://luminos.dev/roadmap", "Roadmap"));
      if (path.startsWith("/design")) return { title: "Design · LUMINOS", el: h("div.w-page.w-lum", nav,
        h("h1", "Lumen design language"), h("p.w-lead", "An interface lit by the day. The Horizon wallpaper follows a real sun model, and the sun's arc repeats as the lock screen, the boot logo and progress rings."),
        h("h2", "Principles"), h("ul", h("li", h("b", "Light, not glass. "), "Solid surfaces. No live blur, which matters on the S4's Adreno 320."), h("li", h("b", "One accent. "), "Flare (#F04E23) by default, five to choose from."), h("li", h("b", "Numbers in Sora, words in Manrope. "), "Both open fonts, bundled."), h("li", h("b", "Every pixel maps to a dp. "), "360 × 640 dp is exactly 1080 × 1920 px at xxhdpi.")),
        h("div.w-swatches", ["#F04E23", "#FFB21E", "#2F5BFF", "#00A3A3", "#3E9A3A", "#E8406A", "#A646C9", "#0B1020"].map((c) => h("i", { style: { background: c } })))) };
      if (path.startsWith("/roadmap")) return { title: "Roadmap · LUMINOS", el: h("div.w-page.w-lum", nav,
        h("h1", "Roadmap"), h("p.w-lead", "Honest status, updated by hand."),
        h("ol.w-steps",
          h("li.done", h("b", "Design system"), h("span", "Tokens, icons, type, motion, wallpapers")),
          h("li.done", h("b", "OS shell (web)"), h("span", "Boot, lock, home, drawer, shade, recents, volume, power")),
          h("li.done", h("b", "Built-in apps (web)"), h("span", "Ten apps running in LUMINOS Web")),
          h("li", h("b", "Firmware research"), h("span", "Paused. Choose an Android base, inventory drivers and blobs, define a recovery path")),
          h("li", h("b", "Device bring-up"), h("span", "Boot on the SGH-I337M with a verified backup and recovery")),
          h("li", h("b", "Daily driver"), h("span", "Calls, data, camera, audio, battery life")))) };
      return { title: "LUMINOS: an OS lit by the day", el: h("div.w-page.w-lum", nav,
        h("div.w-hero", h("h1", "An operating system lit by the day."), h("p", "LUMINOS is a new OS being designed for the Samsung Galaxy S4 (SGH-I337M). You're using its browser reference build right now.")),
        h("div.w-cards", card("https://luminos.dev/design", "Design", "The Lumen design language"), card("https://luminos.dev/roadmap", "Roadmap", "What's done, what's next"), card("https://s4.guide/", "Hardware", "Galaxy S4 guide")),
        h("p.w-small", "The firmware milestone is paused while the interface is designed in the browser. Nothing here flashes or modifies a phone.")) };
    } },

    "s4.guide": { name: "S4 Guide", color: "#2F5BFF", render(path) {
      const nav = h("nav.w-nav.w-blue", h("b", "S4 Guide"), a("https://s4.guide/", "Overview"), a("https://s4.guide/specs", "Specs"), a("https://s4.guide/care", "Care"));
      if (path.startsWith("/specs")) {
        const rows = [["Model", "SGH-I337M (Canada)"], ["SoC", "Qualcomm Snapdragon 600 (APQ8064T)"], ["CPU", "Quad-core Krait 300, 1.9 GHz"], ["GPU", "Adreno 320"], ["RAM", "2 GB"], ["Storage", "16 GB + microSD"], ["Display", "5.0″ Super AMOLED, 1080 × 1920, 441 ppi"], ["Cameras", "13 MP rear, 2 MP front"], ["Battery", "2600 mAh, removable"], ["Size", "136.6 × 69.8 × 7.9 mm"], ["Weight", "130 g"], ["Launched with", "Android 4.2 (this unit last ran Android 5.0.1)"]];
        return { title: "Specifications · S4 Guide", el: h("div.w-page.w-guide", nav, h("h1", "Specifications"), h("table.w-table", rows.map(([k, v]) => h("tr", h("th", k), h("td", v)))), h("p.w-small", "Only widely documented figures are listed.")) };
      }
      if (path.startsWith("/care")) return { title: "Care · S4 Guide", el: h("div.w-page.w-guide", nav, h("h1", "Keeping an S4 going"),
        h("h2", "Battery"), h("p", "The battery is removable. An old cell that swells or drains quickly should be replaced; a swollen battery should not be used."),
        h("h2", "Storage"), h("p", "With 16 GB built in, a microSD card helps for photos and music."),
        h("h2", "Before changing software"), h("p", "Back up everything first, keep the original firmware safe, and make sure you have a tested way to restore it. Never flash anything you can't undo.")) };
      return { title: "S4 Guide: Galaxy S4 SGH-I337M", el: h("div.w-page.w-guide", nav,
        h("div.w-hero.blue", h("h1", "Galaxy S4"), h("p", "SGH-I337M · the Canadian model. A 2013 flagship that is still a capable pocket computer.")),
        h("div.w-cards", card("https://s4.guide/specs", "Specifications", "Chip, screen, cameras, battery"), card("https://s4.guide/care", "Care", "Battery, storage, backups"))) };
    } },

    "pantry.recipes": { name: "Pantry", color: "#C98A2E", render(path) {
      const nav = h("nav.w-nav.w-warm", h("b", "pantry"), a("https://pantry.recipes/", "All recipes"));
      const m = /^\/r\/([\w-]+)/.exec(path);
      const r = m && RECIPES[m[1]];
      if (r) {
        let serves = r.serves;
        const list = h("ul.w-ing");
        const servEl = h("b");
        const fmtQ = (q) => { const v = q * serves / r.serves; return v >= 10 ? Math.round(v) : Math.round(v * 4) / 4; };
        const paint = () => { servEl.textContent = serves + " servings"; L.clear(list); r.ing.forEach(([q, u, n]) => list.appendChild(h("li", h("label", h("input", { type: "checkbox" }), h("span", (fmtQ(q) + (u ? " " + u : "")) + " " + n))))); };
        paint();
        return { title: r.title + " · pantry", el: h("div.w-page.w-recipe", nav, h("div.w-rhero", { style: { background: r.hue } }, h("h1", r.title), h("p", r.time)),
          h("div.w-serves", h("button.w-btn", { onclick: () => { if (serves > 1) { serves--; paint(); } }, "aria-label": "Fewer servings" }, "−"), servEl, h("button.w-btn", { onclick: () => { if (serves < 12) { serves++; paint(); } }, "aria-label": "More servings" }, "+")),
          h("h2", "Ingredients"), list, h("h2", "Method"), h("ol", r.steps.map((s) => h("li", s)))) };
      }
      return { title: "pantry · simple recipes", el: h("div.w-page.w-recipe", nav, h("h1", "Simple recipes"), h("p.w-lead", "Short lists, honest times."),
        h("div.w-rgrid", Object.entries(RECIPES).map(([slug, x]) => h("a.w-rcard", { "data-href": "https://pantry.recipes/r/" + slug, href: "#" }, h("i", { style: { background: x.hue } }), h("b", x.title), h("span", x.time + " · serves " + x.serves))))) };
    } },
  };
  const INDEX = [
    ["https://luminos.dev/", "LUMINOS: an OS lit by the day", "luminos os operating system galaxy s4 about"],
    ["https://luminos.dev/design", "Lumen design language", "design colours fonts sora manrope principles accent"],
    ["https://luminos.dev/roadmap", "LUMINOS roadmap", "roadmap firmware status milestones android"],
    ["https://s4.guide/", "Galaxy S4 guide", "samsung galaxy s4 sgh-i337m canada"],
    ["https://s4.guide/specs", "Galaxy S4 specifications", "specs snapdragon 600 adreno 320 ram battery display camera"],
    ["https://s4.guide/care", "Keeping an S4 going", "battery replace storage microsd backup"],
    ["https://pantry.recipes/", "pantry · simple recipes", "recipes food cooking"],
  ].concat(Object.entries(RECIPES).map(([s, r]) => ["https://pantry.recipes/r/" + s, r.title, "recipe " + r.ing.map((i) => i[2]).join(" ")]));

  /* ---- URL helpers --------------------------------------------------------- */
  const toUrl = (input) => {
    const t = String(input || "").trim();
    if (!t) return HOME;
    if (/^luminos:\/\//i.test(t)) return t;
    if (/^https?:\/\//i.test(t)) return t;
    if (/^[^\s]+\.[a-z]{2,}(\/\S*)?$/i.test(t)) return "https://" + t;
    return "luminos://search?q=" + encodeURIComponent(t);
  };
  const parse = (u) => { try { const x = new URL(u); return { proto: x.protocol, host: x.hostname.replace(/^www\./, ""), path: x.pathname || "/", q: x.searchParams, raw: u }; } catch (e) { return { proto: "luminos:", host: "start", path: "/", q: new URLSearchParams(), raw: HOME }; } };
  const display = (u) => { const p = parse(u); if (p.proto === "luminos:") return p.host === "search" ? p.q.get("q") || "" : ""; return p.host + (p.path !== "/" ? p.path : ""); };

  L.apps.define("browser", {
    create(ctx) {
      const st = ctx.data.get({ tabs: [{ id: "t1", hist: [HOME], idx: 0 }], cur: "t1", bookmarks: [{ url: "https://luminos.dev/", title: "LUMINOS" }, { url: "https://s4.guide/specs", title: "Galaxy S4 specifications" }, { url: "https://pantry.recipes/", title: "pantry" }], history: [] });
      const save = () => ctx.data.set(st);
      const tab = () => st.tabs.find((t) => t.id === st.cur) || st.tabs[0];
      const url = () => tab().hist[tab().idx];

      const content = h("div.b-content.scroll-y");
      const progress = h("div.b-progress");
      const lockIc = h("span.b-lock");
      const addrText = h("span.b-addr-text");
      const addr = h("button.b-addr.tap", { onclick: () => editAddr() }, lockIc, addrText);
      const reloadBtn = L.ui.iconBtn("refresh", () => load(url(), { replace: true }), { label: "Reload", cls: "sm" });
      const bar = h("header.b-bar", addr, reloadBtn, progress);
      const backB = L.ui.iconBtn("arrow-left", () => nav(-1), { label: "Back" });
      const fwdB = L.ui.iconBtn("arrow-right", () => nav(1), { label: "Forward" });
      const starB = L.ui.iconBtn("bookmark", () => toggleBookmark(), { label: "Bookmark" });
      const tabsB = h("button.icon-btn.tap.b-tabs", { "aria-label": "Tabs", onclick: () => tabsView() }, h("span"));
      const menuB = L.ui.iconBtn("more", (e) => ctx.menu(e.currentTarget, [
        { label: "New tab", icon: "plus", onClick: () => newTab() },
        { label: "Home", icon: "home", onClick: () => load(HOME) },
        { label: "Bookmarks", icon: "bookmark", onClick: () => load("luminos://bookmarks") },
        { label: "History", icon: "history", onClick: () => load("luminos://history") },
        { label: "Share link", icon: "share", onClick: () => ctx.launch("messages", { action: "compose", text: url() }) },
      ]), { label: "Menu" });
      const toolbar = h("nav.b-toolbar", backB, fwdB, starB, tabsB, menuB);
      const shell = h("div.browser", bar, content, toolbar);
      ctx.root.appendChild(shell);

      /* links inside pages */
      content.addEventListener("click", (e) => {
        const l = e.target.closest("[data-href]");
        if (l) { e.preventDefault(); load(l.dataset.href); return; }
        const ext = e.target.closest("a[target=_blank]");
        if (ext) return; // real link: opens in the user's browser
        if (e.target.closest("a[href='#']")) e.preventDefault();
      });

      /* ---- page rendering ---- */
      let loadT = 0;
      const load = (u, opts = {}) => {
        u = toUrl(u);
        const t = tab();
        if (!opts.history) {
          if (opts.replace) t.hist[t.idx] = u;
          else { t.hist = t.hist.slice(0, t.idx + 1); t.hist.push(u); t.idx = t.hist.length - 1; }
        }
        save();
        clearTimeout(loadT);
        const internal = /^luminos:/.test(u);
        paintChrome();
        if (internal) { render(u); return; }
        progress.style.transition = "none"; progress.style.width = "0"; progress.style.opacity = "1";
        requestAnimationFrame(() => { progress.style.transition = "width .5s var(--ease)"; progress.style.width = "70%"; });
        content.classList.add("loading");
        loadT = setTimeout(() => { render(u); progress.style.width = "100%"; setTimeout(() => (progress.style.opacity = "0"), 200); content.classList.remove("loading"); }, L.net.online() ? 350 + Math.random() * 350 : 500);
      };
      const nav = (d) => { const t = tab(); const n = t.idx + d; if (n < 0 || n >= t.hist.length) return; t.idx = n; load(t.hist[n], { history: true }); };
      const render = (u) => {
        const p = parse(u);
        let page;
        if (p.proto === "luminos:") page = internalPage(p);
        else if (!L.net.online()) page = offlinePage(u);
        else if (SITES[p.host]) page = SITES[p.host].render(p.path);
        else page = externalPage(u, p);
        page.title = page.title || p.host;
        tab().title = page.title; tab().color = (SITES[p.host] && SITES[p.host].color) || null;
        if (p.proto !== "luminos:" || p.host === "search") {
          st.history.unshift({ url: u, title: page.title, time: Date.now() });
          if (st.history.length > 200) st.history.length = 200;
        }
        save();
        L.clear(content).appendChild(page.el);
        content.scrollTop = 0;
        paintChrome();
      };
      const paintChrome = () => {
        const u = url(), p = parse(u), t = tab();
        const secure = p.proto === "https:";
        lockIc.replaceChildren(p.proto === "luminos:" ? L.logo(16, { ink: "currentColor" }) : L.icon(secure ? "lock" : "info", 14, { stroke: 2.2 }));
        addrText.textContent = display(u) || (p.host === "start" ? "Search or type an address" : "luminos://" + p.host);
        addr.classList.toggle("placeholder", p.proto === "luminos:" && p.host !== "search");
        backB.disabled = t.idx <= 0; fwdB.disabled = t.idx >= t.hist.length - 1;
        const marked = st.bookmarks.some((b) => b.url === u);
        starB.classList.toggle("accent", marked);
        starB.replaceChildren(L.icon("bookmark", 24, { stroke: marked ? 2.4 : 1.8 }));
        if (marked) starB.querySelector("svg").setAttribute("fill", "currentColor");
        starB.disabled = p.proto === "luminos:" && p.host !== "search";
        tabsB.firstChild.textContent = st.tabs.length;
      };

      const internalPage = (p) => {
        if (p.host === "search") {
          const q = (p.q.get("q") || "").trim(), ql = q.toLowerCase();
          const words = ql.split(/\s+/).filter(Boolean);
          const hits = INDEX.filter(([u, t, k]) => words.length && words.every((w) => (t + " " + k + " " + u).toLowerCase().includes(w)));
          return { title: q + " · Search", el: h("div.w-page.w-search", h("p.w-small", hits.length ? "Results from sites built into LUMINOS Web" : "No built-in pages match."),
            hits.map(([u, t]) => h("a.w-result", { "data-href": u, href: "#" }, h("small", display(u)), h("b", t))),
            h("a.w-result.ext", { href: "https://duckduckgo.com/?q=" + encodeURIComponent(q), target: "_blank", rel: "noopener" }, h("small", "Opens outside the simulator"), h("b", "Search the web for “" + q + "”"))) };
        }
        if (p.host === "history") {
          const body = h("div.w-page.w-sys", h("div.w-sys-head", h("h1", "History"), st.history.length ? h("button.w-btn", { onclick: async () => { if (await ctx.confirm("Clear browsing history?", "All visited pages will be removed.", "Clear", true)) { st.history = []; save(); render("luminos://history"); } } }, "Clear") : null));
          if (!st.history.length) body.appendChild(L.ui.empty("history", "No history", "Pages you visit appear here."));
          let day = "";
          st.history.slice(0, 80).forEach((e) => {
            const d = L.fmt.date(new Date(e.time), { weekday: "long", month: "short", day: "numeric" });
            if (d !== day) { day = d; body.appendChild(h("div.section-label", d)); }
            body.appendChild(h("a.w-result", { "data-href": e.url, href: "#" }, h("small", L.fmt.time(new Date(e.time)) + " · " + display(e.url)), h("b", e.title)));
          });
          return { title: "History", el: body };
        }
        if (p.host === "bookmarks") {
          const body = h("div.w-page.w-sys", h("h1", "Bookmarks"));
          if (!st.bookmarks.length) body.appendChild(L.ui.empty("bookmark", "No bookmarks", "Tap the bookmark button on a page to save it."));
          st.bookmarks.forEach((b) => body.appendChild(h("div.w-bm", h("a.w-result", { "data-href": b.url, href: "#" }, h("small", display(b.url)), h("b", b.title)),
            L.ui.iconBtn("close", () => { st.bookmarks = st.bookmarks.filter((x) => x !== b); save(); render("luminos://bookmarks"); }, { label: "Remove bookmark", cls: "sm" }))));
          return { title: "Bookmarks", el: body };
        }
        // start page
        const input = h("input.w-start-input", { placeholder: "Search or type an address", "aria-label": "Search or type an address", enterkeyhint: "go" });
        input.addEventListener("keydown", (e) => { if (e.key === "Enter" && input.value.trim()) load(input.value); });
        const tiles = [["https://luminos.dev/", "LUMINOS", "#F04E23", "L"], ["https://s4.guide/", "S4 Guide", "#2F5BFF", "S4"], ["https://pantry.recipes/", "pantry", "#C98A2E", "p"], ["luminos://bookmarks", "Bookmarks", "#4B5670", "★"], ["luminos://history", "History", "#4B5670", "⟲"]];
        const recent = [];
        st.history.forEach((e) => { if (!recent.some((r) => r.url === e.url) && recent.length < 4) recent.push(e); });
        return { title: "Start", el: h("div.w-page.w-start",
          h("div.w-start-logo", L.logo(44, { ink: "currentColor" })),
          h("label.w-start-search", L.icon("search", 20), input),
          h("div.w-tiles", tiles.map(([u, t, c, g]) => h("a.w-tile", { "data-href": u, href: "#" }, h("i", { style: { background: c } }, g), h("span", t)))),
          recent.length ? h("div.w-recent", h("h3", "Recently visited"), recent.map((e) => h("a.w-result", { "data-href": e.url, href: "#" }, h("small", display(e.url)), h("b", e.title)))) : null,
          h("p.w-small.w-center", "Built-in sites work offline. Other addresses open in your own browser.")) };
      };
      const offlinePage = (u) => {
        const airplane = S.get("airplane");
        return { title: "No connection", el: h("div.w-page.w-sys.w-center-page", L.icon("wifi-off", 48, { stroke: 1.5 }), h("h1", "You're offline"),
          h("p", airplane ? "Airplane mode is on." : "Wi-Fi and mobile data are off."),
          h("div.w-row", airplane ? L.ui.button("Turn off Airplane mode", { variant: "tonal", onClick: () => { S.set("airplane", false); setTimeout(() => load(u, { replace: true }), 300); } })
            : L.ui.button("Turn on Wi-Fi", { variant: "tonal", icon: "wifi", onClick: () => { S.set("wifi", true); if (!S.get("wifiNet")) S.set("wifiNet", "Maplewood-5G"); setTimeout(() => load(u, { replace: true }), 300); } })),
          h("p.w-small", "luminos:// pages still work offline.")) };
      };
      const externalPage = (u, p) => ({ title: p.host, el: h("div.w-page.w-sys.w-center-page", L.icon("globe", 48, { stroke: 1.5 }), h("h1", p.host),
        h("p", "LUMINOS Web can't show real websites inside the simulator. On the phone, this browser will load the page normally."),
        h("div.w-row", h("a.btn.btn-filled.tap", { href: u, target: "_blank", rel: "noopener noreferrer" }, L.icon("external", 20), "Open in your browser")),
        h("p.w-small", u)) });

      /* ---- address editing ---- */
      const editAddr = () => {
        const input = h("input.b-input", { value: /^luminos:\/\/(start|history|bookmarks)/.test(url()) ? "" : url().replace(/^luminos:\/\/search\?q=/, "").replace(/%20/g, " "), placeholder: "Search or type an address", "aria-label": "Address", enterkeyhint: "go" });
        try { input.value = decodeURIComponent(input.value); } catch (e) {}
        const sugg = h("div.b-sugg.scroll-y");
        const layer = h("div.b-edit", h("div.b-edit-bar", input, L.ui.iconBtn("close", () => close(), { label: "Cancel", cls: "sm" })), sugg);
        const close = () => { off(); layer.remove(); };
        const off = L.backStack.push(close, layer);
        const go = (v) => { close(); load(v); };
        const paintSugg = () => {
          const q = input.value.trim().toLowerCase();
          L.clear(sugg);
          const seen = new Set();
          const pool = st.bookmarks.map((b) => ({ url: b.url, title: b.title, icon: "bookmark" })).concat(st.history.map((e) => ({ url: e.url, title: e.title, icon: "history" })), INDEX.map(([u, t]) => ({ url: u, title: t, icon: "globe" })));
          const hits = pool.filter((x) => (!q || (x.title + " " + x.url).toLowerCase().includes(q)) && !seen.has(x.url) && seen.add(x.url)).slice(0, 7);
          if (q) sugg.appendChild(L.ui.row({ icon: "search", iconStyle: "bare", title: input.value.trim(), sub: /\./.test(q) && !/\s/.test(q) ? "Go to address" : "Search", onClick: () => go(input.value) }));
          hits.forEach((x) => sugg.appendChild(L.ui.row({ icon: x.icon, iconStyle: "bare", title: x.title, sub: display(x.url), onClick: () => go(x.url) })));
        };
        input.addEventListener("input", paintSugg);
        input.addEventListener("keydown", (e) => { if (e.key === "Enter") go(input.value); });
        shell.appendChild(layer);
        paintSugg();
        setTimeout(() => { input.focus(); input.select(); }, 30);
      };

      /* ---- bookmarks & tabs ---- */
      const toggleBookmark = () => {
        const u = url();
        const i = st.bookmarks.findIndex((b) => b.url === u);
        if (i >= 0) { st.bookmarks.splice(i, 1); ctx.toast("Bookmark removed"); }
        else { st.bookmarks.unshift({ url: u, title: tab().title || display(u) }); ctx.toast("Bookmarked"); }
        save(); paintChrome();
      };
      const newTab = (u = HOME) => {
        const t = { id: "t" + L.uid(), hist: [], idx: -1 };
        st.tabs.push(t); st.cur = t.id;
        load(u);
      };
      const tabsView = () => {
        const grid = h("div.b-tabgrid");
        const layer = h("div.b-tabs-view", h("div.b-tabs-head", h("b", "Tabs"), h("span", { style: "flex:1" }), L.ui.button("New tab", { variant: "tonal", icon: "plus", onClick: () => { close(); newTab(); } }), L.ui.iconBtn("close", () => close(), { label: "Close", cls: "sm" })), grid);
        const close = () => { off(); L.animate(layer, [{ opacity: 1 }, { opacity: 0 }], { duration: 160 }).then(() => layer.remove()); };
        const off = L.backStack.push(close, layer);
        const paint = () => {
          L.clear(grid);
          st.tabs.forEach((t) => {
            const u = t.hist[t.idx] || HOME;
            grid.appendChild(h("div.b-tabcard.tap", { class: t.id === st.cur ? "cur" : "", role: "button", onclick: () => { st.cur = t.id; save(); close(); render(u); } },
              h("div.b-tabcard-top", { style: { background: t.color || "var(--surface-2)" } }, h("span", t.title || "New tab"),
                h("button.b-tabclose", { "aria-label": "Close tab", onclick: (e) => { e.stopPropagation(); closeTab(t.id); if (!layer.isConnected) return; paint(); } }, L.icon("close", 16, { stroke: 2.2 }))),
              h("div.b-tabcard-body", h("small", display(u) || "Start page"))));
          });
        };
        paint();
        shell.appendChild(layer);
        L.animate(layer, [{ opacity: 0, transform: "scale(1.04)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: "out" });
      };
      const closeTab = (id) => {
        st.tabs = st.tabs.filter((t) => t.id !== id);
        if (!st.tabs.length) st.tabs.push({ id: "t" + L.uid(), hist: [HOME], idx: 0 });
        if (!st.tabs.some((t) => t.id === st.cur)) st.cur = st.tabs[st.tabs.length - 1].id;
        save(); render(url());
      };

      const offNet = L.on("settings", () => paintChrome());
      render(url());

      return {
        onIntent(intent) {
          if (!intent || !intent.url) return;
          newTab(intent.url);
        },
        onBack() { const t = tab(); if (t.idx > 0) { nav(-1); return true; } return false; },
        onDestroy() { offNet(); clearTimeout(loadT); },
      };
    },
  });
})(window.L = window.L || {});
