/* ==========================================================================
   Files: browse internal storage, open, edit text, rename, copy, move,
   delete. L.fs is a small virtual file system persisted in the browser
   (Android: the /sdcard shared storage + MediaStore). 16 GB device.
   ========================================================================== */
(function (L) {
  "use strict";
  const h = L.h;
  const STORE = L.data("fs");
  const TOTAL = 16e9;
  const SYSTEM = 3.2e9; // estimate for the LUMINOS system image; replaced by real numbers once firmware exists
  const APPS_SIZE = 186e6;

  const DAY = 86400e3, now = Date.now();
  const TEXT = {
    welcome: "Welcome to LUMINOS\n\nThis is the browser reference build of LUMINOS, an operating system being designed for the Samsung Galaxy S4 (SGH-I337M).\n\nEverything here runs inside your browser: files, messages and settings are stored only on this computer.\n\nTry this:\n• Swipe down from the top for notifications and quick settings.\n• Swipe up on the home screen for all apps.\n• Hold the power key for the power menu.\n• Edit this file and tap Save.\n",
    shopping: "Shopping list\n\n- Oat milk\n- Coffee beans\n- Lemons\n- Rice\n- Dish soap\n- Birthday card for Grace\n",
    notes: "# Galaxy S4 (SGH-I337M) hardware notes\n\nSoC: Qualcomm Snapdragon 600 (APQ8064T), quad-core Krait 300 at 1.9 GHz\nGPU: Adreno 320\nRAM: 2 GB\nStorage: 16 GB + microSD\nDisplay: 5.0\" Super AMOLED, 1080 x 1920, 441 ppi\nCameras: 13 MP rear, 2 MP front\nBattery: 2600 mAh, removable\nSize: 136.6 x 69.8 x 7.9 mm, 130 g\n\nOpen questions for the firmware milestone:\n- Which Android base? (to be decided)\n- Which hardware blocks have working open drivers?\n",
    budget: "Item,Cost (CAD)\nTrain to Québec City,94.00\nHostel (2 nights),118.00\nFood,120.00\nMuseum pass,32.00\nTotal,364.00\n",
    soup: "Roasted tomato soup\n\n1. Roast 1 kg tomatoes, 1 onion and 4 garlic cloves at 220 °C for 35 min.\n2. Blend with 500 ml stock.\n3. Simmer 10 min, season, finish with olive oil.\n",
  };
  const photo = (i, daysAgo, seed) => {
    const d = new Date(now - daysAgo * DAY - (i * 37 % 600) * 60e3);
    const name = "IMG_" + d.getFullYear() + L.pad(d.getMonth() + 1) + L.pad(d.getDate()) + "_" + L.pad(d.getHours()) + L.pad(d.getMinutes()) + L.pad(i * 7 % 60) + ".jpg";
    return ["/DCIM/Camera/" + name, { type: "file", mime: "image/jpeg", seed, size: Math.round(2.3e6 + ((seed * 7919) % 1800) * 1000), mtime: +d }];
  };
  const seed = () => {
    const n = {};
    const dir = (p, t = now - 200 * DAY) => (n[p] = { type: "dir", mtime: t });
    const txt = (p, content, t, mime = "text/plain") => (n[p] = { type: "file", mime, content, size: new Blob([content]).size, mtime: t });
    ["/", "/DCIM", "/DCIM/Camera", "/Pictures", "/Pictures/Screenshots", "/Documents", "/Download", "/Music", "/Movies"].forEach((p) => dir(p));
    txt("/Documents/Welcome to LUMINOS.txt", TEXT.welcome, now - 1 * DAY);
    txt("/Documents/Shopping list.txt", TEXT.shopping, now - 3 * 3600e3);
    txt("/Documents/S4 hardware notes.md", TEXT.notes, now - 6 * DAY, "text/markdown");
    txt("/Documents/Trip budget.csv", TEXT.budget, now - 20 * DAY, "text/csv");
    txt("/Download/roasted-tomato-soup.txt", TEXT.soup, now - 12 * DAY);
    [[0, 11], [0, 23], [1, 5], [2, 31], [4, 47], [6, 2], [9, 19], [13, 64], [18, 8], [27, 71], [33, 40], [41, 13], [58, 90], [74, 27], [96, 52]].forEach(([d, s], i) => { const [p, node] = photo(i, d, s); n[p] = node; });
    return n;
  };
  let nodes = STORE.get(seed);
  const save = () => { STORE.set(nodes); L.emit("files"); };

  const norm = (p) => ("/" + p.split("/").filter(Boolean).join("/")).replace(/\/+$/, "") || "/";
  const parent = (p) => norm(p.split("/").slice(0, -1).join("/"));
  const base = (p) => p.split("/").filter(Boolean).pop() || "Internal storage";
  const ext = (p) => (base(p).includes(".") ? base(p).split(".").pop().toLowerCase() : "");
  const join = (a, b) => norm(a + "/" + b);
  const kindOf = (node) => node.type === "dir" ? "folder" : /^image\//.test(node.mime) ? "image" : /^text\//.test(node.mime) ? "text" : /^audio\//.test(node.mime) ? "audio" : "other";
  const uniqueName = (dir, name) => {
    if (!nodes[join(dir, name)]) return name;
    const dot = name.lastIndexOf("."), stem = dot > 0 ? name.slice(0, dot) : name, ex = dot > 0 ? name.slice(dot) : "";
    for (let i = 2; ; i++) { const n = stem + " (" + i + ")" + ex; if (!nodes[join(dir, n)]) return n; }
  };
  const subtree = (p) => Object.keys(nodes).filter((k) => k === p || k.startsWith(p === "/" ? "/" : p + "/"));
  const MIME = { txt: "text/plain", md: "text/markdown", csv: "text/csv", json: "text/plain", log: "text/plain", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png" };

  const fs = (L.fs = {
    norm, parent, base, ext, join, kindOf,
    exists: (p) => !!nodes[norm(p)],
    stat: (p) => { const n = nodes[norm(p)]; return n ? Object.assign({ path: norm(p), name: base(p) }, n) : null; },
    list(p, { hidden = false } = {}) {
      p = norm(p);
      return Object.keys(nodes).filter((k) => k !== p && parent(k) === p && (hidden || !base(k).startsWith("."))).map((k) => fs.stat(k));
    },
    walk(p = "/", { hidden = false } = {}) { return subtree(norm(p)).filter((k) => nodes[k].type === "file" && (hidden || !k.split("/").some((s) => s.startsWith(".")))).map((k) => fs.stat(k)); },
    read: (p) => { const n = nodes[norm(p)]; return n ? n.content || "" : null; },
    write(p, content, meta = {}) {
      p = norm(p);
      if (!nodes[parent(p)]) fs.mkdir(parent(p));
      const prev = nodes[p] || {};
      nodes[p] = Object.assign({ type: "file", mime: MIME[ext(p)] || "text/plain" }, prev, meta, { content, size: new Blob([content]).size, mtime: Date.now() });
      save(); return fs.stat(p);
    },
    addFile(p, meta) { p = norm(p); nodes[p] = Object.assign({ type: "file", mtime: Date.now() }, meta); save(); return fs.stat(p); },
    mkdir(p) { p = norm(p); if (nodes[p]) return fs.stat(p); if (p !== "/" && !nodes[parent(p)]) fs.mkdir(parent(p)); nodes[p] = { type: "dir", mtime: Date.now() }; save(); return fs.stat(p); },
    remove(p) { subtree(norm(p)).forEach((k) => delete nodes[k]); save(); },
    rename(p, name) {
      p = norm(p);
      name = name.trim();
      if (!name || /[\/\\]/.test(name)) throw new Error("That name isn't allowed");
      const to = join(parent(p), name);
      if (to === p) return to;
      if (nodes[to]) throw new Error("Something with that name already exists here");
      return fs.move(p, parent(p), name);
    },
    move(p, destDir, newName) {
      p = norm(p); destDir = norm(destDir);
      if (destDir === p || destDir.startsWith(p + "/")) throw new Error("Can't move a folder into itself");
      const name = newName || uniqueName(destDir, base(p));
      const to = join(destDir, name);
      subtree(p).forEach((k) => { nodes[to + k.slice(p.length)] = nodes[k]; delete nodes[k]; });
      save(); return to;
    },
    copy(p, destDir) {
      p = norm(p); destDir = norm(destDir);
      if (destDir === p || destDir.startsWith(p + "/")) throw new Error("Can't copy a folder into itself");
      const to = join(destDir, uniqueName(destDir, base(p)));
      subtree(p).forEach((k) => { nodes[to + k.slice(p.length)] = Object.assign({}, nodes[k], { mtime: Date.now() }); });
      save(); return to;
    },
    size(p) { return subtree(norm(p)).reduce((a, k) => a + (nodes[k].size || 0), 0); },
    search(q) { q = q.toLowerCase(); return fs.walk("/").filter((f) => f.name.toLowerCase().includes(q)); },
    reset() { nodes = seed(); save(); },
  });

  L.storageInfo = () => {
    const files = fs.walk("/", { hidden: true });
    const sum = (fn) => files.filter(fn).reduce((a, f) => a + (f.size || 0), 0);
    const images = sum((f) => kindOf(f) === "image");
    const docs = sum((f) => kindOf(f) === "text");
    const other = sum((f) => !["image", "text"].includes(kindOf(f)));
    const cats = [
      { label: "System", note: "LUMINOS system image (estimate)", bytes: SYSTEM, color: "var(--slate)" },
      { label: "Apps", note: "10 built-in apps and their data", bytes: APPS_SIZE, color: "var(--rose)", open: () => L.am.launch("settings", { intent: { page: "apps" } }) },
      { label: "Images", bytes: images, color: "var(--flare)", open: () => L.am.launch("gallery") },
      { label: "Documents", bytes: docs, color: "var(--lagoon)", open: () => L.am.launch("files", { intent: { path: "/Documents" } }) },
    ];
    if (other) cats.push({ label: "Other", bytes: other, color: "var(--sun)", open: () => L.am.launch("files", { intent: { path: "/" } }) });
    return { total: TOTAL, used: cats.reduce((a, c) => a + c.bytes, 0), categories: cats };
  };

  /* ---- UI helpers ------------------------------------------------------------- */
  const ICON = { folder: ["folder", "var(--lagoon)"], image: ["image", "var(--flare)"], text: ["file-text", "var(--cobalt)"], audio: ["music", "var(--orchid)"], other: ["file", "var(--slate)"] };
  const thumb = (f, size = 40) => {
    const k = kindOf(f);
    if (k === "image" && f.seed != null) return h("span.f-thumb", { style: { width: size + "px", height: size + "px", backgroundImage: L.svgURI(L.photoSVG(f.seed).svg) } });
    const [ic, hue] = ICON[k];
    return h("span.f-icon", { style: { "--hue": hue, width: size + "px", height: size + "px" } }, L.icon(ic, Math.round(size * 0.5), { stroke: 2 }));
  };
  const describe = (f) => f.type === "dir" ? (fs.list(f.path).length || "No") + " items" : L.fmt.bytes(f.size || 0) + " · " + L.fmt.relative(f.mtime);

  L.apps.define("files", {
    clearData() { fs.reset(); },
    create(ctx) {
      const stack = new L.ui.Stack();
      ctx.root.appendChild(stack.el);
      const prefs = ctx.data.get({ sort: "name", view: "list" });
      const savePrefs = () => ctx.data.set(prefs);

      /* ---- open handlers ---- */
      const openFile = (f) => {
        const k = kindOf(f);
        if (k === "image") ctx.launch("gallery", { action: "view", path: f.path });
        else if (k === "text") editor(f.path);
        else ctx.dialog({ title: "Can't open " + f.name, body: "LUMINOS Web has no app for ." + (ext(f.path) || "this kind of") + " files yet." });
      };

      /* ---- file actions ---- */
      const actions = (f, anchor) => ctx.menu(anchor, [
        { label: "Open", icon: "external", onClick: () => (f.type === "dir" ? folder(f.path) : openFile(f)) },
        { label: "Rename", icon: "edit", onClick: () => rename(f) },
        { label: "Copy to…", icon: "copy", onClick: () => pickFolder("Copy to", f, (dest) => { try { fs.copy(f.path, dest); ctx.toast("Copied to " + base(dest)); } catch (e) { ctx.toast(e.message); } }) },
        { label: "Move to…", icon: "folder", onClick: () => pickFolder("Move to", f, (dest) => { try { fs.move(f.path, dest); ctx.toast("Moved to " + base(dest)); } catch (e) { ctx.toast(e.message); } }) },
        f.type === "file" && kindOf(f) === "text" ? { label: "Send in Messages", icon: "send", onClick: () => ctx.launch("messages", { action: "compose", text: (fs.read(f.path) || "").slice(0, 600) }) } : null,
        { label: "Details", icon: "info", onClick: () => details(f) },
        { label: "Delete", icon: "trash", danger: true, onClick: () => del(f) },
      ]);
      const rename = async (f) => {
        const v = await ctx.prompt({ title: "Rename", value: f.name, label: "Name", ok: "Rename" });
        if (v == null || v.trim() === f.name) return;
        try { fs.rename(f.path, v); ctx.toast("Renamed"); } catch (e) { ctx.toast(e.message); }
      };
      const del = async (f) => {
        const n = f.type === "dir" ? fs.walk(f.path).length : 0;
        if (!(await ctx.confirm("Delete " + f.name + "?", f.type === "dir" ? (n ? "This folder and the " + n + " files in it will be deleted." : "This empty folder will be deleted.") : "This file will be deleted permanently.", "Delete", true))) return;
        fs.remove(f.path); L.sound.play("trash"); ctx.toast(f.name + " deleted");
      };
      const details = (f) => ctx.sheet({ title: f.name, body: h("div.group", { style: "margin:0 12px" },
        L.ui.row({ title: "Location", sub: "Internal storage" + parent(f.path).replace(/\//g, " › ").replace(/ › $/, "") }),
        L.ui.row({ title: "Size", sub: L.fmt.bytes(f.type === "dir" ? fs.size(f.path) : f.size || 0) }),
        L.ui.row({ title: "Modified", sub: L.fmt.date(new Date(f.mtime), { weekday: "short", year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) }),
        L.ui.row({ title: "Type", sub: f.type === "dir" ? "Folder" : f.mime || "File" }),
        kindOf(f) === "image" ? L.ui.row({ title: "Resolution", sub: "3096 × 4128 · 13 MP camera" }) : null) });
      const pickFolder = (title, f, done) => {
        let cur = "/";
        const list = h("div.group", { style: "margin:0 12px" });
        const crumb = h("div.f-crumb");
        const draw = () => {
          crumb.textContent = cur === "/" ? "Internal storage" : "Internal storage › " + cur.slice(1).replace(/\//g, " › ");
          L.clear(list);
          if (cur !== "/") list.appendChild(L.ui.row({ icon: "arrow-left", iconStyle: "bare", title: "Up one level", onClick: () => { cur = parent(cur); draw(); } }));
          const dirs = fs.list(cur).filter((x) => x.type === "dir" && x.path !== f.path);
          dirs.sort((a, b) => a.name.localeCompare(b.name)).forEach((d) => list.appendChild(L.ui.row({ lead: thumb(d, 34), title: d.name, trail: "chevron", onClick: () => { cur = d.path; draw(); } })));
          if (!dirs.length) list.appendChild(L.ui.row({ title: "No folders here", sub: "Choose this folder below" }));
        };
        const sh = ctx.sheet({ title, body: [crumb, list, h("div.sheet-actions", { style: "padding:12px 16px 0" }, L.ui.button("New folder", { variant: "text", icon: "folder-plus", onClick: async () => { const v = await ctx.prompt({ title: "New folder", label: "Name", ok: "Create" }); if (v && v.trim()) { try { const p = join(cur, v.trim()); if (fs.exists(p)) throw new Error("That folder already exists"); fs.mkdir(p); cur = p; draw(); } catch (e) { ctx.toast(e.message); } } } }),
          L.ui.button(title.split(" ")[0] + " here", { icon: "check", onClick: () => { sh.close(); done(cur); } }))] });
        draw();
      };
      const newItem = (dir, anchor) => ctx.menu(anchor, [
        { label: "New folder", icon: "folder-plus", onClick: async () => { const v = await ctx.prompt({ title: "New folder", label: "Name", ok: "Create" }); if (!v || !v.trim()) return; const p = join(dir, v.trim()); if (fs.exists(p)) { ctx.toast("That name is already used here"); return; } if (/[\/\\]/.test(v)) { ctx.toast("That name isn't allowed"); return; } fs.mkdir(p); } },
        { label: "New text file", icon: "file-plus", onClick: async () => { let v = await ctx.prompt({ title: "New text file", label: "Name", value: "Untitled.txt", ok: "Create" }); if (!v || !v.trim()) return; v = v.trim(); if (!/\.\w+$/.test(v)) v += ".txt"; const name = uniqueName(dir, v); fs.write(join(dir, name), ""); editor(join(dir, name)); } },
      ]);

      /* ---- rows ---- */
      const sortList = (list) => list.sort((a, b) => (a.type === b.type ? 0 : a.type === "dir" ? -1 : 1) || (prefs.sort === "date" ? b.mtime - a.mtime : prefs.sort === "size" ? (b.type === "dir" ? fs.size(b.path) : b.size) - (a.type === "dir" ? fs.size(a.path) : a.size) : a.name.localeCompare(b.name, undefined, { numeric: true })));
      const fileRow = (f) => {
        const row = L.ui.row({ lead: thumb(f), title: f.name, sub: describe(f), onClick: () => (f.type === "dir" ? folder(f.path) : openFile(f)),
          trail: L.ui.iconBtn("more", (e) => { e.stopPropagation(); actions(f, e.currentTarget); }, { label: "Options for " + f.name, cls: "sm" }) });
        L.gesture(row, { long: () => actions(f, row) });
        return row;
      };
      const fileTile = (f) => {
        const t = h("button.f-tile.tap", { onclick: () => (f.type === "dir" ? folder(f.path) : openFile(f)) }, thumb(f, 92), h("span", f.name));
        L.gesture(t, { long: () => actions(f, t) });
        return t;
      };

      /* ---- home ---- */
      const homeBody = h("div");
      const searchInput = h("input", { placeholder: "Search files", "aria-label": "Search files" });
      const renderHome = () => {
        const q = searchInput.value.trim();
        L.clear(homeBody);
        if (q) {
          const hits = fs.search(q);
          homeBody.append(h("div.section-label", hits.length + (hits.length === 1 ? " result" : " results")), hits.length ? h("div.group", hits.map(fileRow)) : L.ui.empty("search", "No files found", "Nothing matches “" + q + "”."));
          return;
        }
        const si = L.storageInfo();
        const cats = [["Images", "image", "var(--flare)", () => ctx.launch("gallery"), fs.walk("/").filter((f) => kindOf(f) === "image").length],
          ["Documents", "file-text", "var(--cobalt)", () => folder("/Documents"), fs.walk("/Documents").length],
          ["Downloads", "download", "var(--lagoon)", () => folder("/Download"), fs.walk("/Download").length],
          ["Music", "music", "var(--orchid)", () => folder("/Music"), fs.walk("/Music").length],
          ["Video", "video", "var(--rose)", () => folder("/Movies"), fs.walk("/Movies").length]];
        const recent = fs.walk("/").sort((a, b) => b.mtime - a.mtime).slice(0, 4);
        homeBody.append(
          h("button.f-storage.tap", { onclick: () => ctx.launch("settings", { page: "storage" }) },
            h("span.f-st-top", h("b", L.fmt.bytes(si.used)), h("span", "of " + L.fmt.bytes(si.total) + " used")),
            h("span.store-bar", si.categories.map((c) => h("i", { style: { width: Math.max(0.8, (c.bytes / si.total) * 100) + "%", background: c.color } }))),
            h("span.f-st-sub", L.fmt.bytes(si.total - si.used) + " free · Internal storage")),
          h("div.f-cats", cats.map(([lab, ic, hue, fn, n]) => h("button.f-cat.tap", { onclick: fn, style: { "--hue": hue } }, h("span", L.icon(ic, 22, { stroke: 2 })), h("b", lab), h("small", n + (n === 1 ? " file" : " files"))))),
          h("div.section-label", "Recent"), recent.length ? h("div.group", recent.map(fileRow)) : L.ui.empty("history", "No recent files"),
          h("div.section-label", "Storage"), h("div.group", L.ui.row({ icon: "storage", hue: "var(--lagoon)", title: "Internal storage", sub: L.fmt.bytes(si.total - si.used) + " free of " + L.fmt.bytes(si.total), trail: "chevron", onClick: () => folder("/") }),
            L.ui.row({ icon: "sim", hue: "var(--slate)", title: "SD card", sub: "Not simulated. The S4 has a microSD slot.", cls: "disabled-look" })));
      };
      searchInput.addEventListener("input", renderHome);
      const home = L.ui.page({ title: "Files", body: [h("div.search-field", L.icon("search", 20), searchInput), homeBody, h("div", { style: "height:24px" })] });
      stack.push(home, false);

      /* ---- folder ---- */
      const gotoFolder = (target) => {
        if (stack.top.path === target) return;
        while (stack.depth > 1 && stack.top.path && stack.top.path !== target && (target === "/" || stack.top.path.startsWith(target + "/"))) stack.pop(false);
        if (stack.top.path !== target) folder(target, false);
      };
      const folder = (path, animate = true) => {
        path = norm(path);
        if (!fs.exists(path)) { ctx.toast("Folder not found"); return; }
        const body = h("div");
        const crumbs = h("div.f-crumbs.scroll-x");
        const viewBtn = L.ui.iconBtn(prefs.view === "grid" ? "list" : "grid", () => { prefs.view = prefs.view === "grid" ? "list" : "grid"; savePrefs(); viewBtn.replaceChildren(L.icon(prefs.view === "grid" ? "list" : "grid", 24)); render(); }, { label: "Change view" });
        const pg = L.ui.page({
          title: path === "/" ? "Internal storage" : base(path), large: false, back: () => stack.pop(),
          actions: [viewBtn, L.ui.iconBtn("sort", (e) => ctx.menu(e.currentTarget, [["name", "Name"], ["date", "Date modified"], ["size", "Size"]].map(([v, l]) => ({ label: (prefs.sort === v ? "✓ " : "") + "Sort by " + l.toLowerCase(), icon: "sort", onClick: () => { prefs.sort = v; savePrefs(); render(); } }))), { label: "Sort" })],
          body: [crumbs, body, h("div", { style: "height:96px" })],
          after: h("button.fab.tap", { "aria-label": "New", onclick: (e) => newItem(path, e.currentTarget) }, L.icon("plus", 26)),
        });
        const render = () => {
          if (!fs.exists(path)) { if (stack.top === pg) stack.pop(); return; }
          const parts = path === "/" ? [] : path.slice(1).split("/");
          L.clear(crumbs).appendChild(h("button.crumb.tap", { class: path === "/" ? "cur" : "", onclick: () => gotoFolder("/") }, "Internal storage"));
          parts.forEach((p, i) => crumbs.append(L.icon("chevron-right", 14), h("button.crumb.tap", { class: i === parts.length - 1 ? "cur" : "", onclick: () => gotoFolder("/" + parts.slice(0, i + 1).join("/")) }, p)));
          requestAnimationFrame(() => (crumbs.scrollLeft = crumbs.scrollWidth));
          const list = sortList(fs.list(path));
          L.clear(body);
          if (!list.length) { body.appendChild(L.ui.empty("folder", "This folder is empty", "Tap + to add a folder or a text file.")); return; }
          body.appendChild(prefs.view === "grid" ? h("div.f-grid", list.map(fileTile)) : h("div.group", list.map(fileRow)));
        };
        pg.path = path;
        render();
        const off = L.on("files", render);
        pg.onDestroy = off;
        stack.push(pg, animate);
      };

      /* ---- text editor ---- */
      const editor = (path) => {
        const f = fs.stat(path);
        if (!f) return;
        const ta = h("textarea.editor", { spellcheck: "false", "aria-label": "File contents" });
        ta.value = fs.read(path);
        let saved = ta.value;
        const info = h("span.editor-info");
        const saveBtn = L.ui.button("Save", { variant: "text", onClick: () => doSave() });
        const sync = () => { const v = ta.value; info.textContent = (v.trim() ? v.trim().split(/\s+/).length : 0) + " words · " + v.length + " characters" + (v !== saved ? " · unsaved" : ""); saveBtn.disabled = v === saved; };
        const doSave = () => { fs.write(path, ta.value); saved = ta.value; sync(); ctx.toast("Saved"); };
        ta.addEventListener("input", sync);
        ta.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); doSave(); } });
        const close = async () => {
          if (ta.value !== saved) {
            const v = await ctx.dialog({ title: "Save changes?", body: "You have unsaved changes to " + f.name + ".", actions: [{ label: "Discard", value: "discard", danger: true }, { label: "Cancel", value: null }, { label: "Save", value: "save" }] });
            if (v === "save") doSave(); else if (v !== "discard") return;
          }
          stack.pop();
        };
        const pg = L.ui.page({ title: f.name, large: false, back: close, actions: [saveBtn, L.ui.iconBtn("more", (e) => ctx.menu(e.currentTarget, [
          { label: "Send in Messages", icon: "send", onClick: () => ctx.launch("messages", { action: "compose", text: ta.value.slice(0, 600) }) },
          { label: "Details", icon: "info", onClick: () => details(fs.stat(path)) },
        ]), { label: "More options" })], body: [ta], after: h("div.editor-foot", info), cls: "editor-page", onShow: () => setTimeout(() => ta.focus(), 360) });
        pg.isEditor = true; pg.close = close;
        sync();
        stack.push(pg);
      };

      renderHome();
      L.on("files", renderHome);

      return {
        onIntent(intent) {
          if (!intent) return;
          if (intent.path) { stack.popToRoot(); folder(intent.path, false); }
          if (intent.action === "open" && intent.file) { const f = fs.stat(intent.file); f && openFile(f); }
        },
        onBack() { if (stack.top && stack.top.isEditor) { stack.top.close(); return true; } if (stack.depth === 1 && searchInput.value) { searchInput.value = ""; renderHome(); return true; } return stack.pop(); },
      };
    },
  });
})(window.L = window.L || {});
