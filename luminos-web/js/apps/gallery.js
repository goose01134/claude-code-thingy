/* ==========================================================================
   Gallery: photos by month, albums, viewer with swipe and zoom, favourites,
   recently deleted (30 days), set as wallpaper.
   Photos are image files in L.fs (DCIM/Camera, Pictures/...).
   ========================================================================== */
(function (L) {
  "use strict";
  const h = L.h, S = L.settings;
  const TRASH = "/.Trash";
  const KEEP_DAYS = 30;
  const G = L.data("gallery");
  const st = () => G.get({ favs: [], cols: 4 });
  const setSt = (patch) => { G.set(Object.assign(st(), patch)); L.emit("gallery"); };
  const cache = {};
  const imgURI = (seed) => cache[seed] || (cache[seed] = L.svgURI(L.photoSVG(seed).svg));

  const photos = () => L.fs.walk("/").filter((f) => L.fs.kindOf(f) === "image").sort((a, b) => b.mtime - a.mtime);
  const trashed = () => (L.fs.exists(TRASH) ? L.fs.list(TRASH, { hidden: true }).filter((f) => f.type === "file") : []).sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));
  const isFav = (f) => st().favs.includes(f.name);
  const toggleFav = (f) => { const s = st(); const on = !s.favs.includes(f.name); setSt({ favs: on ? s.favs.concat(f.name) : s.favs.filter((n) => n !== f.name) }); return on; };
  const trash = (f) => {
    L.fs.mkdir(TRASH);
    const to = L.fs.move(f.path, TRASH);
    L.fs.addFile(to, Object.assign({}, L.fs.stat(to), { orig: L.fs.parent(f.path), deletedAt: Date.now(), path: undefined, name: undefined }));
    return to;
  };
  const restore = (f) => {
    const dest = f.orig || "/DCIM/Camera";
    if (!L.fs.exists(dest)) L.fs.mkdir(dest);
    const to = L.fs.move(f.path, dest);
    const n = L.fs.stat(to);
    delete n.orig; delete n.deletedAt; delete n.path; delete n.name;
    L.fs.addFile(to, n);
    return to;
  };
  const daysLeft = (f) => Math.max(0, KEEP_DAYS - Math.floor((Date.now() - (f.deletedAt || Date.now())) / 86400e3));

  L.apps.define("gallery", {
    clearData() { L.data.clear("gallery"); },
    service() {
      // Purge items deleted more than 30 days ago.
      trashed().forEach((f) => { if (daysLeft(f) <= 0) L.fs.remove(f.path); });
    },

    create(ctx) {
      const stack = new L.ui.Stack();
      ctx.root.appendChild(stack.el);
      let picking = false; // set when opened to choose a wallpaper

      /* ---- grid --------------------------------------------------------- */
      const grid = (list, opts = {}) => {
        const cols = st().cols;
        const wrap = h("div");
        if (!list.length) { wrap.appendChild(L.ui.empty(opts.emptyIcon || "image", opts.emptyTitle || "No photos", opts.emptyText || "")); return wrap; }
        const cell = (f, i) => {
          const b = h("button.g-cell.tap", { style: { backgroundImage: imgURI(f.seed) }, "aria-label": f.name, onclick: () => viewer(list, i, opts) },
            isFav(f) && !opts.trash ? h("span.g-fav", L.icon("heart", 14, { stroke: 2.4 })) : null,
            opts.trash ? h("span.g-days", daysLeft(f) + " d") : null);
          L.gesture(b, { long: () => cellMenu(f, b, opts) });
          return b;
        };
        if (opts.byMonth) {
          let cur = "", g = null;
          list.forEach((f, i) => {
            const m = L.fmt.date(new Date(f.mtime), { month: "long", year: "numeric" });
            if (m !== cur) { cur = m; wrap.appendChild(h("div.section-label", m)); g = h("div.g-grid", { style: { "--cols": cols } }); wrap.appendChild(g); }
            g.appendChild(cell(f, i));
          });
        } else wrap.appendChild(h("div.g-grid", { style: { "--cols": cols } }, list.map(cell)));
        return wrap;
      };
      const cellMenu = (f, anchor, opts) => ctx.menu(anchor, opts.trash ? [
        { label: "Restore", icon: "refresh", onClick: () => { restore(f); ctx.toast("Restored"); } },
        { label: "Delete forever", icon: "trash", danger: true, onClick: () => deleteForever(f) },
      ] : [
        { label: isFav(f) ? "Remove from favourites" : "Add to favourites", icon: "heart", onClick: () => toggleFav(f) },
        { label: "Set as wallpaper", icon: "image", onClick: () => setWallpaper(f) },
        { label: "Details", icon: "info", onClick: () => info(f) },
        { label: "Delete", icon: "trash", danger: true, onClick: () => del(f) },
      ]);

      /* ---- actions ------------------------------------------------------ */
      const setWallpaper = async (f) => {
        const v = await ctx.dialog({ title: "Set as wallpaper?", body: h("div.g-wall-prev", { style: { backgroundImage: imgURI(f.seed) } }), actions: [{ label: "Cancel", value: false }, { label: "Set wallpaper", value: true }] });
        if (!v) return false;
        S.set("wallpaper", "photo:" + f.seed);
        ctx.toast("Wallpaper set");
        if (picking) { picking = false; stack.popToRoot(); setTimeout(() => L.am.back(), 250); }
        return true;
      };
      const del = async (f) => {
        trash(f);
        L.sound.play("trash");
        ctx.toast("Moved to Recently deleted", { action: "Undo", onAction: () => { const t = trashed().find((x) => x.name === f.name); t && restore(t); } });
        return true;
      };
      const deleteForever = async (f) => {
        if (!(await ctx.confirm("Delete forever?", "This photo will be permanently deleted from this phone.", "Delete", true))) return false;
        L.fs.remove(f.path); ctx.toast("Deleted");
        return true;
      };
      const info = (f) => ctx.sheet({ title: "Details", body: h("div.group", { style: "margin:0 12px" },
        L.ui.row({ icon: "image", iconStyle: "bare", title: f.name, sub: (f.orig || L.fs.parent(f.path)).replace(/^\//, "Internal storage/").replace(/\//g, " › ") }),
        L.ui.row({ icon: "calendar", iconStyle: "bare", title: L.fmt.date(new Date(f.mtime), { weekday: "long", year: "numeric", month: "long", day: "numeric" }), sub: L.fmt.time(new Date(f.mtime)) }),
        L.ui.row({ icon: "storage", iconStyle: "bare", title: L.fmt.bytes(f.size), sub: "3096 × 4128 · 13 MP rear camera" }),
        L.ui.row({ icon: "info", iconStyle: "bare", title: "Simulated photo", sub: "Generated scene: " + L.photoSVG(f.seed).kind })) });

      /* ---- viewer ------------------------------------------------------- */
      const viewer = (list, index, opts = {}) => {
        list = list.slice();
        let i = index, zoom = 1, px = 0, py = 0, chrome = true;
        const img = h("div.pv-img");
        const stage = h("div.pv-stage", img);
        const title = h("div.pv-title", h("b"), h("small"));
        const top = h("div.pv-top", L.ui.iconBtn("arrow-left", () => stack.pop(), { label: "Back" }), title, L.ui.iconBtn("info", () => info(list[i]), { label: "Details" }));
        const btn = (icon, label, fn, cls) => h("button.pv-btn.tap", { onclick: fn, class: cls || "" }, L.icon(icon, 22), label);
        const bottom = h("div.pv-bottom");
        const counter = h("div.pv-count");
        const el = h("section.pv", stage, top, bottom, counter);
        const remove = (removed) => {
          if (!removed) return;
          list.splice(i, 1);
          if (!list.length) { stack.pop(); return; }
          i = Math.min(i, list.length - 1);
          show(0);
        };
        const paint = () => {
          const f = list[i];
          title.querySelector("b").textContent = L.fmt.date(new Date(f.mtime), { month: "long", day: "numeric", year: "numeric" });
          title.querySelector("small").textContent = L.fmt.time(new Date(f.mtime)) + " · " + f.name;
          counter.textContent = (i + 1) + " / " + list.length;
          L.clear(bottom);
          if (opts.trash) bottom.append(btn("refresh", "Restore", () => { restore(list[i]); ctx.toast("Restored"); remove(true); }), btn("trash", "Delete", async () => remove(await deleteForever(list[i])), "danger"));
          else {
            const fav = isFav(f);
            bottom.append(
              btn("heart", fav ? "Saved" : "Favourite", () => { const on = toggleFav(list[i]); paint(); ctx.toast(on ? "Added to favourites" : "Removed from favourites"); }, fav ? "on" : ""),
              btn("send", "Share", () => ctx.launch("messages", { action: "compose", text: "📷 " + f.name })),
              btn("image", "Wallpaper", () => setWallpaper(list[i]), picking ? "hl" : ""),
              btn("trash", "Delete", async () => remove(await del(list[i]))));
          }
        };
        const applyT = () => { img.style.transform = `translate(${px}px, ${py}px) scale(${zoom})`; };
        const show = (dir) => {
          zoom = 1; px = 0; py = 0;
          img.style.backgroundImage = imgURI(list[i].seed);
          applyT();
          if (dir) L.animate(img, [{ transform: `translateX(${dir * 60}px)`, opacity: 0.2 }, { transform: "none", opacity: 1 }], { duration: 240, easing: "out" });
          paint();
        };
        const go = (d) => { if (i + d < 0 || i + d >= list.length) { L.animate(img, [{ transform: `translateX(${-d * 24}px)` }, { transform: "none" }], { duration: 260, easing: "spring" }); return; } i += d; show(d); };
        const toggleChrome = () => { chrome = !chrome; el.classList.toggle("bare", !chrome); };
        let lastTap = 0, tapT = 0;
        stage.addEventListener("click", (e) => {
          const now = Date.now();
          if (now - lastTap < 300) {
            clearTimeout(tapT);
            if (zoom > 1) { zoom = 1; px = 0; py = 0; }
            else {
              const r = stage.getBoundingClientRect(), s = L.device.scale;
              const cx = (e.clientX - r.left) / s - 180, cy = (e.clientY - r.top) / s - 320;
              zoom = 2.4; px = -cx * 1.4; py = -cy * 1.4;
            }
            L.animate(img, [{ transform: img.style.transform }, { transform: `translate(${px}px, ${py}px) scale(${zoom})` }], { duration: 260, easing: "out" });
            applyT();
            lastTap = 0;
          } else { lastTap = now; tapT = setTimeout(toggleChrome, 300); }
        });
        L.gesture(stage, {
          axis: "both",
          move: (g) => {
            if (zoom > 1) { img.style.transform = `translate(${px + g.dx}px, ${py + g.dy}px) scale(${zoom})`; return; }
            if (Math.abs(g.dy) > Math.abs(g.dx) && g.dy > 0) { img.style.transform = `translateY(${g.dy}px) scale(${1 - Math.min(0.25, g.dy / 1200)})`; el.style.background = `rgba(0,0,0,${1 - Math.min(0.7, g.dy / 400)})`; }
            else img.style.transform = `translateX(${g.dx}px)`;
          },
          end: (g) => {
            if (zoom > 1) { const lim = 180 * (zoom - 1); px = L.clamp(px + g.dx, -lim, lim); py = L.clamp(py + g.dy, -lim * 1.4, lim * 1.4); applyT(); return; }
            el.style.background = "";
            if (Math.abs(g.dy) > Math.abs(g.dx) && (g.dy > 110 || g.vy > 0.7)) { stack.pop(); return; }
            if (g.dx < -60 || g.vx < -0.45) go(1);
            else if (g.dx > 60 || g.vx > 0.45) go(-1);
            else { L.animate(img, [{ transform: img.style.transform }, { transform: "none" }], { duration: 220, easing: "out" }); applyT(); }
          },
        });
        const onKey = (e) => {
          if (!ctx.isForeground() || stack.top !== pg) return;
          if (e.key === "ArrowRight") { go(1); e.preventDefault(); e.stopImmediatePropagation(); }
          if (e.key === "ArrowLeft") { go(-1); e.preventDefault(); e.stopImmediatePropagation(); }
        };
        window.addEventListener("keydown", onKey, true);
        const pg = { el, onShow: () => { ctx.setStatusBar("light"); ctx.win.classList.add("dark-bg"); }, onDestroy: () => { window.removeEventListener("keydown", onKey, true); ctx.setStatusBar("auto"); ctx.win.classList.remove("dark-bg"); } };
        show(0);
        stack.push(pg);
        if (picking) setTimeout(() => ctx.toast("Tap Wallpaper to use this photo"), 400);
      };

      /* ---- pages -------------------------------------------------------- */
      const photosBody = h("div");
      const albumsBody = h("div");
      let tab = "photos";
      const tabs = L.ui.tabs([{ id: "photos", label: "Photos", icon: "image" }, { id: "albums", label: "Albums", icon: "grid" }], (id) => { tab = id; paintTabs(); }, "photos");
      const banner = h("div.g-banner", L.icon("image", 18, { stroke: 2 }), h("span", "Choose a photo for your wallpaper"), L.ui.button("Cancel", { variant: "text", onClick: () => { picking = false; banner.hidden = true; L.am.back(); } }));
      banner.hidden = true;
      const root = L.ui.page({
        title: "Gallery",
        actions: [L.ui.iconBtn("more", (e) => ctx.menu(e.currentTarget, [
          { label: st().cols === 4 ? "Larger thumbnails" : "Smaller thumbnails", icon: "grid", onClick: () => setSt({ cols: st().cols === 4 ? 3 : 4 }) },
          { label: "Open in Files", icon: "folder", onClick: () => ctx.launch("files", { path: "/DCIM/Camera" }) },
        ]), { label: "More options" })],
        body: [banner, photosBody, albumsBody, h("div", { style: "height:24px" })],
        after: tabs,
      });
      stack.push(root, false);
      const renderPhotos = () => {
        const list = photos();
        L.clear(photosBody).append(h("div.g-sub", list.length + (list.length === 1 ? " photo" : " photos") + " · " + L.fmt.bytes(list.reduce((a, f) => a + f.size, 0))), grid(list, { byMonth: true, emptyText: "Photos you take will appear here." }));
      };
      const renderAlbums = () => {
        const all = photos();
        const inDir = (d) => (f) => f.path.startsWith(d + "/");
        const albums = [["Camera", inDir("/DCIM/Camera")], ["Favourites", isFav], ["Screenshots", inDir("/Pictures/Screenshots")]];
        L.fs.list("/Pictures").filter((d) => d.type === "dir" && d.name !== "Screenshots").forEach((d) => albums.push([d.name, inDir(d.path)]));
        const tr = trashed();
        L.clear(albumsBody).append(h("div.g-albums", albums.map(([name, fn]) => {
          const list = all.filter(fn);
          return h("button.g-album.tap", { onclick: () => albumPage(name, () => photos().filter(fn)) },
            h("span.g-album-cover", { style: list[0] ? { backgroundImage: imgURI(list[0].seed) } : null }, list[0] ? null : L.icon(name === "Favourites" ? "heart" : "image", 28)), h("b", name), h("small", list.length + (list.length === 1 ? " item" : " items")));
        })),
          h("div.group", { style: "margin-top:12px" }, L.ui.row({ icon: "trash", hue: "var(--slate)", title: "Recently deleted", sub: tr.length ? tr.length + " items · kept for " + KEEP_DAYS + " days" : "Empty", trail: "chevron", onClick: () => trashPage() })));
      };
      const albumPage = (name, getList) => {
        const body = h("div");
        const pg = L.ui.page({ title: name, back: () => stack.pop(), body: [body, h("div", { style: "height:24px" })] });
        const render = () => { const list = getList(); L.clear(body).append(h("div.g-sub", list.length + " items"), grid(list, { emptyTitle: name === "Favourites" ? "No favourites yet" : "No photos", emptyIcon: name === "Favourites" ? "heart" : "image", emptyText: name === "Favourites" ? "Tap the heart on a photo to add it here." : "" })); };
        render();
        const off1 = L.on("files", render), off2 = L.on("gallery", render);
        pg.onDestroy = () => { off1(); off2(); };
        stack.push(pg);
      };
      const trashPage = () => {
        const body = h("div");
        const pg = L.ui.page({ title: "Recently deleted", back: () => stack.pop(),
          actions: [L.ui.iconBtn("more", (e) => ctx.menu(e.currentTarget, [
            { label: "Restore all", icon: "refresh", onClick: () => { const t = trashed(); t.forEach(restore); ctx.toast(t.length + " restored"); } },
            { label: "Empty", icon: "trash", danger: true, onClick: async () => { const t = trashed(); if (!t.length) return; if (await ctx.confirm("Empty Recently deleted?", t.length + " items will be permanently deleted.", "Empty", true)) { t.forEach((f) => L.fs.remove(f.path)); ctx.toast("Emptied"); } } },
          ]), { label: "More options" })],
          body: [h("p.set-note", "Items are deleted permanently after " + KEEP_DAYS + " days."), body, h("div", { style: "height:24px" })] });
        const render = () => { L.clear(body).appendChild(grid(trashed(), { trash: true, emptyIcon: "trash", emptyTitle: "Nothing here", emptyText: "Deleted photos stay here for 30 days." })); };
        render();
        const off = L.on("files", render);
        pg.onDestroy = off;
        stack.push(pg);
      };
      const paintTabs = () => { photosBody.hidden = tab !== "photos"; albumsBody.hidden = tab !== "albums"; tabs.select(tab, true); };
      const renderAll = () => { renderPhotos(); renderAlbums(); };
      renderAll(); paintTabs();
      L.on("files", renderAll);
      L.on("gallery", renderAll);

      return {
        onIntent(intent) {
          if (!intent) return;
          if (intent.action === "pick-wallpaper") { stack.popToRoot(); picking = true; banner.hidden = false; tab = "photos"; paintTabs(); }
          else if (intent.action === "view" && intent.path) {
            stack.popToRoot();
            const list = photos(), i = list.findIndex((f) => f.path === intent.path);
            if (i >= 0) setTimeout(() => viewer(list, i), 0); else ctx.toast("Photo not found");
          }
        },
        onBack() {
          if (stack.depth > 1) return stack.pop();
          if (picking) { picking = false; banner.hidden = true; }
          return false;
        },
      };
    },
  });
})(window.L = window.L || {});
