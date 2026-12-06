/* ==========================================================================
   Calendar: month grid, day agenda, events with reminders.
   L.calendar is the provider (Android: CalendarProvider + reminders).
   ========================================================================== */
(function (L) {
  "use strict";
  const h = L.h;
  const COLORS = [["flare", "#F04E23"], ["cobalt", "#2F5BFF"], ["lagoon", "#00A3A3"], ["moss", "#3E9A3A"], ["rose", "#E8406A"], ["orchid", "#A646C9"], ["sun", "#D98A00"]];
  const REMIND = [[null, "No reminder"], [0, "At start time"], [5, "5 minutes before"], [10, "10 minutes before"], [30, "30 minutes before"], [60, "1 hour before"], [1440, "1 day before"]];
  const key = (d) => d.getFullYear() + "-" + L.pad(d.getMonth() + 1) + "-" + L.pad(d.getDate());
  const parse = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const at = (k, hm) => { const d = parse(k); if (hm) { const [hh, mm] = hm.split(":").map(Number); d.setHours(hh, mm, 0, 0); } return d; };
  const hmLabel = (hm) => { const [hh, mm] = hm.split(":").map(Number); const d = new Date(); d.setHours(hh, mm, 0, 0); return L.fmt.time(d); };
  const colorOf = (id) => (COLORS.find((c) => c[0] === id) || COLORS[0])[1];

  /* Fixed-date public holidays (Canada). Moveable feasts are left out on purpose. */
  const HOLIDAYS = [["01-01", "New Year's Day"], ["07-01", "Canada Day"], ["11-11", "Remembrance Day"], ["12-25", "Christmas Day"], ["12-26", "Boxing Day"]];
  const holidaysOn = (k) => HOLIDAYS.filter(([md]) => k.slice(5) === md).map(([md, title]) => ({ id: "hol-" + k, title, date: k, start: null, color: "sun", holiday: true }));

  const STORE = L.data("calendar");
  const today0 = new Date();
  const seed = () => {
    const d = (n) => key(addDays(today0, n));
    return [
      { id: "e1", title: "Climbing with Dev", date: d(0), start: "18:30", end: "20:00", color: "moss", note: "Bouldering, new set", remind: 30 },
      { id: "e2", title: "Team stand-up", date: d(1), start: "09:00", end: "09:15", color: "cobalt", note: "", remind: 10 },
      { id: "e3", title: "Dentist", date: d(2), start: "14:15", end: "15:00", color: "rose", note: "Dr. Lee · 2nd floor", remind: 60 },
      { id: "e4", title: "Dinner at Mom's", date: d(((7 - today0.getDay()) % 7) || 7), start: "17:30", end: "21:00", color: "flare", note: "Bring dessert", remind: 60 },
      { id: "e5", title: "LUMINOS design review", date: d(5), start: "11:00", end: "12:00", color: "orchid", note: "Lock screen, boot animation, icon set", remind: 10 },
      { id: "e6", title: "Library books due", date: d(-2), start: null, color: "sun", note: "" },
      { id: "e7", title: "Grace's birthday", date: d(9), start: null, color: "rose", note: "" },
    ];
  };
  let events = STORE.get(seed);
  const save = () => { STORE.set(events); L.emit("calendar"); };
  const onDay = (k) => events.filter((e) => e.date === k).concat(holidaysOn(k)).sort((a, b) => (a.start || "00:00").localeCompare(b.start || "00:00") || (a.start ? 1 : -1));
  const whenLabel = (e) => {
    const d = parse(e.date), t = new Date(); t.setHours(0, 0, 0, 0);
    const diff = Math.round((d - t) / 86400e3);
    const day = diff === 0 ? "Today" : diff === 1 ? "Tomorrow" : diff < 7 && diff > 0 ? L.fmt.date(d, { weekday: "short" }) : L.fmt.date(d, { month: "short", day: "numeric" });
    return e.start ? day + " " + hmLabel(e.start) : day;
  };

  L.calendar = {
    events: () => events.slice(),
    onDay,
    get: (id) => events.find((e) => e.id === id),
    add(e) { const n = Object.assign({ id: "e" + L.uid(), color: "flare", note: "", remind: null, start: null, end: null }, e); events.push(n); save(); return n; },
    update(id, patch) { const e = L.calendar.get(id); if (e) { Object.assign(e, patch); delete e.notified; save(); } return e; },
    remove(id) { events = events.filter((e) => e.id !== id); save(); },
    /** Next n events from now (timed events not yet over, all-day events from today). */
    upcoming(n = 3) {
      const now = new Date(), t = key(now);
      return events.filter((e) => e.date > t || (e.date === t && (!e.start || at(e.date, e.end || e.start) > now)))
        .sort((a, b) => (a.date + (a.start || "00:00")).localeCompare(b.date + (b.start || "00:00")))
        .slice(0, n).map((e) => ({ id: e.id, title: e.title, when: whenLabel(e), date: e.date, color: colorOf(e.color) }));
    },
    key, parse,
  };

  /* ---- Reusable month grid --------------------------------------------- */
  function monthGrid(year, month, selected, onPick, opts = {}) {
    const first = new Date(year, month, 1);
    const start = addDays(first, -first.getDay());
    const tk = key(new Date());
    const grid = h("div.mgrid", { role: "grid" }, ["S", "M", "T", "W", "T", "F", "S"].map((d) => h("span.mg-wd", d)));
    for (let i = 0; i < 42; i++) {
      const d = addDays(start, i), k = key(d);
      if (i >= 35 && d.getMonth() !== month) break;
      const evs = opts.markers ? onDay(k) : [];
      grid.appendChild(h("button.mg-day.tap", {
        class: (d.getMonth() !== month ? "out " : "") + (k === tk ? "today " : "") + (k === selected ? "sel " : "") + (evs.some((e) => e.holiday) ? "hol" : ""),
        "aria-label": L.fmt.date(d, { weekday: "long", month: "long", day: "numeric" }) + (evs.length ? ", " + evs.length + " events" : ""),
        onclick: () => onPick(k),
      }, h("span", d.getDate()), h("i.mg-dots", evs.slice(0, 3).map((e) => h("b", { style: { background: colorOf(e.color) } })))));
    }
    return grid;
  }

  L.apps.define("calendar", {
    clearData() { L.data.clear("calendar"); events = STORE.get(seed); save(); },
    service() {
      const check = () => {
        const now = Date.now();
        let changed = false;
        events.forEach((e) => {
          if (e.remind == null || !e.start || e.notified) return;
          const t = +at(e.date, e.start);
          if (now >= t - e.remind * 60e3 && now < t + 30 * 60e3) {
            e.notified = true; changed = true;
            L.notify.post({ id: "cal-" + e.id, app: "calendar", icon: "calendar", title: e.title, text: (e.remind ? "In " + (e.remind >= 60 ? e.remind / 60 + " h" : e.remind + " min") + " · " : "Now · ") + hmLabel(e.start) + (e.note ? " · " + e.note : ""), intent: { action: "show", date: e.date, id: e.id } });
          }
        });
        if (changed) STORE.set(events);
      };
      L.on("minute", check);
      setTimeout(check, 3000);
    },

    create(ctx) {
      const stack = new L.ui.Stack();
      ctx.root.appendChild(stack.el);
      let view = new Date(); view.setDate(1);
      let selected = key(new Date());

      const monthTitle = h("button.cal-month.tap", { onclick: () => pickMonth() });
      const gridWrap = h("div.cal-grid-wrap");
      const agenda = h("div.cal-agenda");
      const head = h("div.cal-head", monthTitle, h("span", { style: "flex:1" }),
        L.ui.iconBtn("chevron-left", () => shift(-1), { label: "Previous month" }),
        L.ui.iconBtn("chevron-right", () => shift(1), { label: "Next month" }));
      const todayBtn = L.ui.button("Today", { variant: "tonal", onClick: () => goto(key(new Date())) });
      const main = L.ui.page({
        title: "Calendar", large: false,
        actions: [todayBtn, L.ui.iconBtn("more", (e) => ctx.menu(e.currentTarget, [
          { label: "Go to date…", icon: "calendar", onClick: () => pickMonth() },
          { label: "Restore sample events", icon: "refresh", onClick: async () => { if (await ctx.confirm("Restore sample events?", "Your events will be replaced by the sample set.", "Restore", true)) { events = seed(); save(); } } },
        ]), { label: "More options" })],
        body: [head, gridWrap, agenda, h("div", { style: "height:96px" })],
        after: h("button.fab.tap", { "aria-label": "New event", onclick: () => edit(null, selected) }, L.icon("plus", 26)),
      });
      stack.push(main, false);

      const render = (dir) => {
        monthTitle.replaceChildren(h("b", L.fmt.date(view, { month: "long" })), " " + view.getFullYear(), L.icon("chevron-down", 18));
        const g = monthGrid(view.getFullYear(), view.getMonth(), selected, (k) => { selected = k; const d = parse(k); if (d.getMonth() !== view.getMonth()) { view = new Date(d.getFullYear(), d.getMonth(), 1); render(d < view ? -1 : 1); } else render(); }, { markers: true });
        L.clear(gridWrap).appendChild(g);
        if (dir) L.animate(g, [{ transform: `translateX(${dir * 40}px)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 260, easing: "out" });
        renderAgenda();
        todayBtn.style.visibility = selected === key(new Date()) && view.getMonth() === new Date().getMonth() ? "hidden" : "";
      };
      const renderAgenda = () => {
        const d = parse(selected);
        const list = onDay(selected);
        const tk = key(new Date());
        const rel = selected === tk ? "Today" : selected === key(addDays(new Date(), 1)) ? "Tomorrow" : selected === key(addDays(new Date(), -1)) ? "Yesterday" : L.fmt.date(d, { weekday: "long" });
        L.clear(agenda).append(h("div.cal-day-label", h("b", rel), " · " + L.fmt.date(d, { month: "long", day: "numeric" })));
        if (!list.length) { agenda.appendChild(h("button.cal-empty.tap", { onclick: () => edit(null, selected) }, L.icon("plus", 20), "No events. Tap to add one.")); return; }
        list.forEach((e) => agenda.appendChild(h("button.ev-card.tap", { style: { "--c": colorOf(e.color) }, onclick: () => (e.holiday ? ctx.toast(e.title + " · public holiday") : detail(e.id)) },
          h("span.ev-time", e.start ? hmLabel(e.start) : "All day", e.end && e.start ? h("small", hmLabel(e.end)) : null),
          h("span.ev-body", h("b", e.title), e.holiday ? h("small", "Public holiday") : e.note ? h("small", e.note) : null))));
      };
      const shift = (n) => { view = new Date(view.getFullYear(), view.getMonth() + n, 1); render(n); };
      const goto = (k) => { selected = k; const d = parse(k); const dir = Math.sign(d.getFullYear() * 12 + d.getMonth() - (view.getFullYear() * 12 + view.getMonth())); view = new Date(d.getFullYear(), d.getMonth(), 1); render(dir); };
      L.gesture(gridWrap, { axis: "x", end: (i) => { if (Math.abs(i.dx) > 50 || Math.abs(i.vx) > 0.4) shift(i.dx < 0 ? 1 : -1); } });

      const pickMonth = () => {
        let y = view.getFullYear();
        const yearEl = h("b.mp-year");
        const months = h("div.mp-grid");
        const paint = () => {
          yearEl.textContent = y;
          L.clear(months);
          for (let m = 0; m < 12; m++) months.appendChild(h("button.mp-m.tap", { "aria-pressed": String(y === view.getFullYear() && m === view.getMonth()), onclick: () => { sh.close(); const dir = Math.sign((y * 12 + m) - (view.getFullYear() * 12 + view.getMonth())); view = new Date(y, m, 1); selected = key(view.getMonth() === new Date().getMonth() && y === new Date().getFullYear() ? new Date() : view); render(dir); } }, L.fmt.date(new Date(y, m, 1), { month: "short" })));
        };
        const sh = ctx.sheet({ title: "Go to month", body: [h("div.mp-head", L.ui.iconBtn("chevron-left", () => { y--; paint(); }, { label: "Previous year" }), yearEl, L.ui.iconBtn("chevron-right", () => { y++; paint(); }, { label: "Next year" })), months] });
        paint();
      };

      /* detail sheet */
      const detail = (id) => {
        const e = L.calendar.get(id);
        if (!e) return;
        const d = parse(e.date);
        const sh = ctx.sheet({ body: [
          h("div.ev-detail", { style: { "--c": colorOf(e.color) } },
            h("i.ev-swatch"), h("div", h("h3", e.title), h("p", L.fmt.date(d, { weekday: "long", month: "long", day: "numeric", year: "numeric" })),
              h("p", e.start ? hmLabel(e.start) + (e.end ? " – " + hmLabel(e.end) : "") : "All day"))),
          h("div.group", { style: "margin:4px 12px 12px" },
            L.ui.row({ icon: "bell", iconStyle: "bare", title: (REMIND.find((r) => r[0] === e.remind) || REMIND[0])[1], sub: "Reminder" }),
            e.note ? L.ui.row({ icon: "file-text", iconStyle: "bare", title: e.note, sub: "Note" }) : null),
          h("div.sheet-actions", { style: "padding:0 16px" },
            L.ui.button("Delete", { variant: "text", cls: "danger-text", icon: "trash", onClick: async () => { if (await ctx.confirm("Delete event?", "“" + e.title + "” will be removed.", "Delete", true)) { sh.close(); L.calendar.remove(e.id); ctx.toast("Event deleted", { action: "Undo", onAction: () => L.calendar.add(e) }); } } }),
            L.ui.button("Edit", { icon: "edit", onClick: () => { sh.close(); edit(e.id); } })),
        ] });
      };

      /* editor */
      const edit = (id, dateKey) => {
        const e = id ? L.calendar.get(id) : null;
        const st = e ? Object.assign({}, e) : { title: "", date: dateKey || selected, start: (() => { const n = new Date(); return L.pad(Math.min(23, n.getHours() + 1)) + ":00"; })(), end: null, color: "flare", note: "", remind: 10 };
        if (st.start && !st.end) { const [hh, mm] = st.start.split(":").map(Number); const e2 = Math.min(23 * 60 + 59, hh * 60 + mm + 60); st.end = L.pad(Math.floor(e2 / 60)) + ":" + L.pad(e2 % 60); }
        const title = L.ui.field({ label: "Title", value: st.title, placeholder: "Add title", maxlength: 60 });
        const note = L.ui.field({ label: "Note", value: st.note, placeholder: "Location, details…", maxlength: 140 });
        [title, note].forEach((f) => f.input.addEventListener("keydown", (ev) => { if (ev.key === "Enter") doSave(); }));
        const rows = h("div.group");
        const colorsEl = h("div.color-chips");
        const paint = () => {
          L.clear(rows).append(
            L.ui.switchRow({ icon: "sun", iconStyle: "bare", title: "All day", get: () => !st.start, set: (v) => { if (v) { st.start = null; st.end = null; } else { st.start = "09:00"; st.end = "10:00"; } paint(); } }),
            L.ui.row({ icon: "calendar", iconStyle: "bare", title: L.fmt.date(parse(st.date), { weekday: "short", month: "long", day: "numeric", year: "numeric" }), sub: "Date", onClick: pickDate }));
          if (st.start) rows.append(
            L.ui.row({ icon: "clock", iconStyle: "bare", title: hmLabel(st.start), sub: "Starts", onClick: () => pickTime("start") }),
            L.ui.row({ icon: "clock", iconStyle: "bare", title: hmLabel(st.end || st.start), sub: "Ends", onClick: () => pickTime("end") }));
          rows.append(L.ui.row({ icon: "bell", iconStyle: "bare", title: (REMIND.find((r) => r[0] === st.remind) || REMIND[0])[1], sub: "Reminder", onClick: pickRemind }));
          L.clear(colorsEl);
          COLORS.forEach(([cid, c]) => colorsEl.appendChild(h("button.color-chip.tap", { "aria-label": cid, "aria-pressed": String(st.color === cid), style: { "--c": c }, onclick: () => { st.color = cid; paint(); } })));
        };
        const pickDate = () => {
          let v = parse(st.date); v.setDate(1);
          const wrap = h("div", { style: "padding:0 12px" });
          const lab = h("b.mp-year");
          const draw = () => { lab.textContent = L.fmt.date(v, { month: "long", year: "numeric" }); L.clear(wrap).appendChild(monthGrid(v.getFullYear(), v.getMonth(), st.date, (k) => { st.date = k; sh.close(); paint(); })); };
          const sh = ctx.sheet({ title: "Date", body: [h("div.mp-head", L.ui.iconBtn("chevron-left", () => { v = new Date(v.getFullYear(), v.getMonth() - 1, 1); draw(); }, { label: "Previous month" }), lab, L.ui.iconBtn("chevron-right", () => { v = new Date(v.getFullYear(), v.getMonth() + 1, 1); draw(); }, { label: "Next month" })), wrap] });
          draw();
        };
        const pickTime = (which) => {
          const [hh, mm] = (st[which] || st.start).split(":").map(Number);
          const tp = L.ui.timePicker(hh, mm);
          const sh = ctx.sheet({ title: which === "start" ? "Starts" : "Ends", body: [tp, h("div.sheet-actions", { style: "padding:0 16px" }, h("span"), L.ui.button("Done", { icon: "check", onClick: () => {
            const t = tp.value(), v = L.pad(t.h) + ":" + L.pad(t.m);
            if (which === "start") {
              const dur = st.end ? (toMin(st.end) - toMin(st.start)) : 60;
              st.start = v; const e2 = Math.min(23 * 60 + 59, toMin(v) + Math.max(15, dur)); st.end = L.pad(Math.floor(e2 / 60)) + ":" + L.pad(e2 % 60);
            } else {
              if (toMin(v) <= toMin(st.start)) { ctx.toast("The end must be after the start"); return; }
              st.end = v;
            }
            sh.close(); paint();
          } }))] });
        };
        const toMin = (hm) => { const [a, b] = hm.split(":").map(Number); return a * 60 + b; };
        const pickRemind = () => {
          const sh = ctx.sheet({ title: "Reminder", body: h("div.group", { style: "margin:0 12px" }, REMIND.map(([v, l]) => L.ui.row({ title: l, trail: st.remind === v ? L.icon("check", 20) : null, cls: st.remind === v ? "selected" : "", onClick: () => { st.remind = v; sh.close(); paint(); } }))) });
        };
        const doSave = () => {
          st.title = title.input.value.trim();
          st.note = note.input.value.trim();
          if (!st.title) { ctx.toast("Add a title"); title.input.focus(); return; }
          if (e) L.calendar.update(e.id, st); else L.calendar.add(st);
          stack.pop();
          goto(st.date);
          ctx.toast(e ? "Event updated" : "Event added · " + whenLabel(st));
        };
        paint();
        const pg = L.ui.page({ title: e ? "Edit event" : "New event", large: false, back: () => stack.pop(),
          actions: [L.ui.button("Save", { variant: "text", onClick: doSave })],
          body: [h("div.page-pad", { style: "padding-bottom:4px" }, title.el), rows, h("div.section-label", "Colour"), colorsEl, h("div.page-pad", { style: "padding-top:14px" }, note.el)],
          onShow: () => { if (!e) setTimeout(() => title.input.focus(), 360); } });
        stack.push(pg);
      };

      render();
      L.on("calendar", () => render());
      L.on("minute", () => { if (stack.depth === 1) render(); });

      return {
        onIntent(intent) {
          if (!intent) return;
          stack.popToRoot();
          if (intent.action === "today") goto(key(new Date()));
          else if (intent.action === "show" && intent.date) { goto(intent.date); if (intent.id) setTimeout(() => detail(intent.id), 300); }
          else if (intent.action === "new") edit(null, intent.date || selected);
        },
        onBack() { return stack.pop(); },
      };
    },
  });
})(window.L = window.L || {});
