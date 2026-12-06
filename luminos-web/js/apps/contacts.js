/* ==========================================================================
   Contacts: list with alphabet index, detail, create / edit / delete.
   Data lives in the shared contacts provider (L.contacts).
   ========================================================================== */
(function (L) {
  "use strict";
  const h = L.h;

  L.apps.define("contacts", {
    create(ctx) {
      const stack = new L.ui.Stack();
      ctx.root.appendChild(stack.el);

      /* ---- list ---------------------------------------------------------- */
      let query = "";
      const listBody = h("div");
      const index = h("div.az-index", { "aria-hidden": "true" });
      const searchInput = h("input", { placeholder: "Search contacts", "aria-label": "Search contacts", oninput: (e) => { query = e.target.value.trim(); renderList(); } });
      const list = L.ui.page({
        title: "Contacts", cls: "contacts-list",
        subtitle: "\u00a0",
        actions: [L.ui.iconBtn("more", (e) => ctx.menu(e.currentTarget, [
          { label: "Restore sample contacts", icon: "refresh", onClick: async () => { if (await ctx.confirm("Restore sample contacts?", "Your changes to contacts will be replaced by the original sample list.", "Restore", true)) { L.contacts.reset(); ctx.toast("Sample contacts restored"); } } },
        ]), { label: "More options" })],
        body: [h("div.search-field", L.icon("search", 20), searchInput), listBody, h("div", { style: "height:96px" })],
        after: [index, h("button.fab.tap", { "aria-label": "New contact", onclick: () => openEdit(null) }, L.icon("plus", 26))],
      });
      stack.push(list, false);
      const sub = list.el.querySelector(".large-title small");

      const renderList = () => {
        const all = L.contacts.all();
        sub.textContent = all.length + (all.length === 1 ? " contact" : " contacts");
        L.clear(listBody); L.clear(index);
        const cs = query ? L.contacts.search(query) : all;
        if (!cs.length) { listBody.appendChild(query ? L.ui.empty("search", "No contacts found", "Nothing matches “" + query + "”.") : L.ui.empty("contacts", "No contacts", "Tap + to add someone.")); return; }
        const row = (c) => L.ui.row({ avatar: c.name, title: c.name, sub: c.note || null, trail: c.fav ? L.icon("star", 16, { stroke: 2 }) : null, onClick: () => openDetail(c.id), onLong: (el) => quickMenu(el, c) });
        if (!query) {
          const favs = all.filter((c) => c.fav);
          if (favs.length) listBody.append(h("div.section-label", "Favourites"), h("div.fav-strip.scroll-x", favs.map((c) =>
            h("button.fav.tap", { onclick: () => openDetail(c.id), "aria-label": c.name }, L.ui.avatar(c.name, 56), h("span", c.name.split(" ")[0])))));
        }
        let letter = "", grp = null;
        cs.forEach((c) => {
          const l = query ? "Results" : (c.name[0] || "#").toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
          if (l !== letter) {
            letter = l;
            const lab = h("div.section-label", { "data-letter": l }, l);
            grp = h("div.group");
            listBody.append(lab, grp);
            if (!query) index.appendChild(h("button", { onclick: () => list.body.scrollTo({ top: lab.offsetTop - 8, behavior: L.animScale() ? "smooth" : "auto" }) }, l));
          }
          grp.appendChild(row(c));
        });
        index.hidden = !!query || cs.length < 8;
      };
      const quickMenu = (el, c) => ctx.menu(el, [
        { label: "Call", icon: "phone", onClick: () => L.call.dial(c.phone) },
        { label: "Send message", icon: "message", onClick: () => ctx.launch("messages", { action: "open", number: c.phone }) },
        { label: c.fav ? "Remove from favourites" : "Add to favourites", icon: "star", onClick: () => L.contacts.update(c.id, { fav: !c.fav }) },
        { label: "Edit", icon: "edit", onClick: () => openEdit(c.id) },
        { label: "Delete", icon: "trash", danger: true, onClick: () => del(c) },
      ]);
      const del = async (c, after) => {
        if (await ctx.confirm("Delete " + c.name + "?", "This contact will be removed from this phone.", "Delete", true)) {
          L.contacts.remove(c.id);
          L.sound.play("trash");
          ctx.toast(c.name + " deleted", { action: "Undo", onAction: () => L.contacts.add(c) });
          after && after();
        }
      };

      /* ---- detail -------------------------------------------------------- */
      const openDetail = (id, animate = true) => {
        const c0 = L.contacts.get(id);
        if (!c0) { ctx.toast("Contact not found"); return; }
        const body = h("div");
        const favBtn = L.ui.iconBtn("star", () => { const c = L.contacts.get(id); L.contacts.update(id, { fav: !c.fav }); ctx.toast(!c.fav ? "Added to favourites" : "Removed from favourites"); }, { label: "Favourite" });
        const pg = L.ui.page({
          title: c0.name, large: false, back: () => stack.pop(), cls: "contact-page",
          actions: [favBtn, L.ui.iconBtn("edit", () => openEdit(id), { label: "Edit" }), L.ui.iconBtn("more", (e) => ctx.menu(e.currentTarget, [
            { label: "Share contact", icon: "share", onClick: () => { const c = L.contacts.get(id); ctx.launch("messages", { action: "compose", text: c.name + "\n" + L.fmt.phone(c.phone) + (c.email ? "\n" + c.email : "") }); } },
            { label: "Delete", icon: "trash", danger: true, onClick: () => del(L.contacts.get(id), () => stack.pop()) },
          ]), { label: "More options" })],
          body,
        });
        const render = () => {
          const c = L.contacts.get(id);
          if (!c) return;
          pg.setTitle(c.name);
          favBtn.classList.toggle("accent", !!c.fav);
          favBtn.setAttribute("aria-pressed", String(!!c.fav));
          favBtn.replaceChildren(L.icon("star", 24, { stroke: c.fav ? 2.4 : 1.8 }));
          if (c.fav) favBtn.querySelector("svg").setAttribute("fill", "currentColor");
          const action = (icon, label, fn, hue) => h("button.c-action.tap", { onclick: fn, style: { "--hue": hue } }, h("span", L.icon(icon, 22, { stroke: 2 })), label);
          const rows = [
            L.ui.row({ icon: "phone", hue: "var(--moss)", title: L.fmt.phone(c.phone), sub: "Mobile", onClick: () => L.call.dial(c.phone), onLong: () => copy(L.fmt.phone(c.phone)),
              trail: L.ui.iconBtn("message", (e) => { e.stopPropagation(); ctx.launch("messages", { action: "open", number: c.phone }); }, { label: "Message", cls: "sm" }) }),
          ];
          if (c.email) rows.push(L.ui.row({ icon: "message", iconStyle: "soft", title: c.email, sub: "Email · tap to copy", onClick: () => copy(c.email) }));
          if (c.note) rows.push(L.ui.row({ icon: "file-text", iconStyle: "soft", title: c.note, sub: "Note" }));
          const calls = L.data("calllog").get([]).filter((e) => e.number === L.contacts.digits(c.phone)).slice(0, 4);
          const DIRL = { in: ["phone-in", "Incoming"], out: ["phone-out", "Outgoing"], missed: ["phone-missed", "Missed"], declined: ["phone-missed", "Declined"] };
          L.append(L.clear(body), [
            h("div.c-hero", L.ui.avatar(c.name, 96), h("h2", c.name), c.note ? h("span.t-small", c.note) : null),
            h("div.c-actions",
              action("phone", "Call", () => L.call.dial(c.phone), "var(--moss)"),
              action("message", "Message", () => ctx.launch("messages", { action: "open", number: c.phone }), "var(--cobalt)"),
              action("video", "Video", () => ctx.dialog({ title: "Video calling", body: "Video calls need a camera stack that LUMINOS Web doesn't simulate. On the Galaxy S4 this would use the 2 MP front camera." }), "var(--orchid)"),
              action("share", "Share", () => ctx.launch("messages", { action: "compose", text: c.name + "\n" + L.fmt.phone(c.phone) }), "var(--lagoon)")),
            h("div.section-label", "Contact info"), h("div.group", rows),
            calls.length ? h("div.section-label", "Recent calls") : null,
            calls.length ? h("div.group", calls.map((e) => L.ui.row({ icon: DIRL[e.dir][0], iconStyle: "bare", title: DIRL[e.dir][1] + (e.dur ? " · " + L.fmt.duration(e.dur) : ""), sub: L.fmt.date(new Date(e.time), { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }), cls: e.dir === "missed" ? "missed" : "" }))) : null,
            h("div", { style: "height:24px" })]);
        };
        const copy = (t) => { try { navigator.clipboard.writeText(t); } catch (e) {} ctx.toast("Copied " + t); };
        render();
        const off = L.on("contacts", () => { if (!L.contacts.get(id)) { if (stack.top === pg) stack.pop(); return; } render(); });
        const off2 = L.on("calllog", render);
        pg.onDestroy = () => { off(); off2(); };
        stack.push(pg, animate);
      };

      /* ---- edit / new ---------------------------------------------------- */
      const openEdit = (id, preset = {}, animate = true) => {
        const c = id ? L.contacts.get(id) : null;
        const name = L.ui.field({ label: "Name", value: c ? c.name : preset.name || "", placeholder: "Full name" });
        const phone = L.ui.field({ label: "Phone", value: c ? L.fmt.phone(c.phone) : preset.number ? L.fmt.phone(preset.number) : "", placeholder: "(555) 555-0100", type: "tel", inputmode: "tel" });
        const email = L.ui.field({ label: "Email", value: c ? c.email : "", placeholder: "name@example.com", type: "email" });
        const note = L.ui.field({ label: "Note", value: c ? c.note : "", placeholder: "Work, family, how you met…" });
        const fav = L.ui.switchRow({ icon: "star", hue: "var(--sun)", title: "Favourite", get: () => (c ? !!c.fav : false), set: () => {} });
        const avatarWrap = h("div.c-hero.edit");
        const paintAvatar = () => L.clear(avatarWrap).appendChild(L.ui.avatar(name.input.value.trim() || "?", 88, name.input.value.trim() ? null : "#4B5670"));
        name.input.addEventListener("input", paintAvatar);
        paintAvatar();
        [name, phone, email, note].forEach((f) => f.input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); }));
        const save = () => {
          const v = { name: name.input.value.trim(), phone: L.contacts.digits(phone.input.value), email: email.input.value.trim(), note: note.input.value.trim(), fav: fav.sw.get() };
          if (!v.name && !v.phone) { ctx.toast("Add a name or a phone number"); name.input.focus(); return; }
          if (!v.name) v.name = L.fmt.phone(v.phone);
          if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) { ctx.toast("That email address doesn't look right"); email.input.focus(); return; }
          const dupe = v.phone && L.contacts.byNumber(v.phone);
          if (dupe && (!c || dupe.id !== c.id)) { ctx.toast(L.fmt.phone(v.phone) + " already belongs to " + dupe.name); phone.input.focus(); return; }
          if (c) { L.contacts.update(c.id, v); stack.pop(); ctx.toast("Contact saved"); }
          else { const n = L.contacts.add(v); stack.pop(false); openDetail(n.id, false); ctx.toast(v.name + " added"); }
        };
        const pg = L.ui.page({
          title: c ? "Edit contact" : "New contact", large: false, back: () => stack.pop(),
          actions: [L.ui.button("Save", { variant: "text", onClick: save })],
          body: [avatarWrap, h("div.page-pad", name.el, phone.el, email.el, note.el), h("div.group", fav),
            c ? h("div", { style: "padding:8px 16px 24px" }, L.ui.button("Delete contact", { variant: "outline", block: true, cls: "danger-text", icon: "trash", onClick: () => del(c, () => { stack.popToRoot(); }) })) : null],
          onShow: () => { if (!c) setTimeout(() => (preset.number ? name : name).input.focus(), 360); },
        });
        stack.push(pg, animate);
      };

      renderList();
      L.on("contacts", renderList);

      return {
        onIntent(intent, fresh) {
          if (!intent) return;
          if (intent.action === "view" && intent.id) { stack.popToRoot(); openDetail(intent.id, false); }
          else if (intent.action === "new") { stack.popToRoot(); openEdit(null, { number: intent.number, name: intent.name }, false); }
          else if (intent.action === "edit" && intent.id) { stack.popToRoot(); openEdit(intent.id, {}, false); }
        },
        onBack() { return stack.pop(); },
      };
    },
  });
})(window.L = window.L || {});
