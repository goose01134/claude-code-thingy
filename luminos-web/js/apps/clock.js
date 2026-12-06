/* ==========================================================================
   Clock: alarms, world clocks, stopwatch, timer.
   L.alarms (AlarmManager-style scheduler) and the timer/stopwatch engines run
   as a service, so they keep going when the app is closed.
   ========================================================================== */
(function (L) {
  "use strict";
  const h = L.h, S = L.settings;
  const DAYS = ["S", "M", "T", "W", "T", "F", "S"];
  const DAYN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  /* ---- Alarms ------------------------------------------------------------- */
  const AST = L.data("alarms");
  let alarms = AST.get(() => [
    { id: "a1", h: 6, m: 45, days: [1, 2, 3, 4, 5], label: "Wake up", on: true },
    { id: "a2", h: 9, m: 0, days: [0, 6], label: "Sleep in", on: false },
    { id: "a3", h: 18, m: 30, days: [], label: "Climbing", on: false },
  ]);
  const saveAlarms = () => { AST.set(alarms); L.emit("alarms"); };
  const timeLabel = (hh, mm) => { const d = new Date(); d.setHours(hh, mm, 0, 0); return L.fmt.time(d); };
  function nextDate(a, from = new Date()) {
    if (a.snoozeUntil && a.snoozeUntil > +from) return new Date(a.snoozeUntil);
    if (!a.on) return null;
    for (let i = 0; i < 8; i++) {
      const d = new Date(from); d.setDate(d.getDate() + i); d.setHours(a.h, a.m, 0, 0);
      if (d <= from) continue;
      if (!a.days.length || a.days.includes(d.getDay())) return d;
    }
    return null;
  }
  const repeatLabel = (a) => {
    const d = a.days.slice().sort();
    if (!d.length) return "Once";
    if (d.length === 7) return "Every day";
    if (d.join() === "1,2,3,4,5") return "Weekdays";
    if (d.join() === "0,6") return "Weekends";
    return d.map((x) => DAYN[x]).join(", ");
  };
  const untilLabel = (date) => {
    const mins = Math.max(1, Math.round((date - Date.now()) / 60e3));
    const dd = Math.floor(mins / 1440), hh = Math.floor((mins % 1440) / 60), mm = mins % 60;
    return "in " + [dd && dd + " d", hh && hh + " h", (!dd && mm) && mm + " min"].filter(Boolean).join(" ");
  };
  L.alarms = {
    list: () => alarms.slice().sort((a, b) => a.h * 60 + a.m - (b.h * 60 + b.m)),
    get: (id) => alarms.find((a) => a.id === id),
    next() {
      let best = null;
      for (const a of alarms) { const d = nextDate(a); if (d && (!best || d < best.date)) best = { alarm: a, date: d }; }
      if (!best) return null;
      const soon = best.date - Date.now() < 20 * 3600e3;
      return { alarm: best.alarm, date: best.date, label: (soon ? "" : DAYN[best.date.getDay()] + " ") + L.fmt.time(best.date) };
    },
    add(a) { const n = Object.assign({ id: "a" + L.uid(), days: [], label: "", on: true }, a); alarms.push(n); saveAlarms(); return n; },
    update(id, patch) { const a = L.alarms.get(id); if (a) { Object.assign(a, patch); if (patch.on === false) a.snoozeUntil = 0; saveAlarms(); } return a; },
    remove(id) { alarms = alarms.filter((a) => a.id !== id); L.notify.cancel("snooze-" + id); saveAlarms(); },
    untilLabel, repeatLabel, nextDate,
  };

  /* ---- Ringing surface ------------------------------------------------------ */
  let ringing = null;
  function ring(a) {
    if (ringing) ringing.dismiss(true);
    if (L.device.state === "off") return;
    const stop = L.sound.loop("Alarm", "alarm");
    let vib = 0;
    if (S.get("ringer") !== "silent") { L.vibrate(500); vib = setInterval(() => L.vibrate(500), 1200); }
    const big = h("div.alarm-time", timeLabel(a.h, a.m).replace(/\s?[AP]M$/i, ""));
    const ampm = (timeLabel(a.h, a.m).match(/[AP]M$/i) || [""])[0];
    const finish = () => { stop(); clearInterval(vib); clearTimeout(missT); close(); ringing = null; };
    const snooze = () => {
      finish();
      const until = Date.now() + 10 * 60e3;
      L.alarms.update(a.id, { snoozeUntil: until });
      L.notify.post({ id: "snooze-" + a.id, app: "clock", icon: "snooze", title: "Snoozed alarm", text: (a.label || "Alarm") + " · until " + L.fmt.time(new Date(until)), ongoing: true, silent: true, intent: { tab: "alarm" },
        actions: [{ label: "Dismiss", run: () => { L.alarms.update(a.id, { snoozeUntil: 0 }); L.notify.cancel("snooze-" + a.id); } }] });
      L.ui.toast("Snoozed for 10 minutes");
    };
    const dismiss = (silent) => { finish(); L.notify.cancel("snooze-" + a.id); if (a.snoozeUntil) L.alarms.update(a.id, { snoozeUntil: 0 }); if (!silent) L.ui.toast(a.label ? a.label + " dismissed" : "Alarm dismissed"); };
    const surface = h("div.fs-surface.alarm-ring",
      h("div.alarm-sun"),
      h("div.alarm-label", L.icon("alarm", 18, { stroke: 2 }), a.label || "Alarm"),
      h("div.alarm-big", big, h("small", ampm)),
      h("div.fs-sub", L.fmt.date(new Date())),
      h("div.fs-bottom",
        h("div", { style: "display:flex;justify-content:center;margin-bottom:18px" }, L.ui.button("Snooze 10 min", { variant: "outline", icon: "snooze", cls: "on-dark", onClick: snooze })),
        L.ui.slideChoice({ left: "Snooze", right: "Dismiss", onLeft: snooze, onRight: () => dismiss(), knobIcon: "alarm", leftColor: "#FFB21E", rightColor: "#F04E23" })));
    const close = L.shell.fullscreen.show(surface, { onPowerKey: () => { snooze(); return true; }, onVolumeKey: () => { snooze(); return true; } });
    const missT = setTimeout(() => { finish(); L.notify.post({ app: "clock", icon: "alarm", title: "Missed alarm", text: (a.label || "Alarm") + " · " + timeLabel(a.h, a.m), intent: { tab: "alarm" } }); }, 60e3);
    ringing = { dismiss };
  }

  /* ---- Timer & stopwatch engines ------------------------------------------- */
  const CST = L.data("clock");
  const cs = CST.get({ timer: { dur: 5 * 60e3, endAt: 0, left: 0, running: false }, sw: { start: 0, acc: 0, running: false, laps: [] } });
  const saveCs = () => { CST.set(cs); L.emit("clockstate"); };
  const timer = {
    remaining: () => (cs.timer.running ? Math.max(0, cs.timer.endAt - Date.now()) : cs.timer.left || cs.timer.dur),
    active: () => cs.timer.running || cs.timer.left > 0,
    start(dur) {
      if (dur) { cs.timer.dur = dur; cs.timer.left = 0; }
      const ms = cs.timer.left || cs.timer.dur;
      cs.timer.endAt = Date.now() + ms; cs.timer.running = true; cs.timer.left = 0;
      saveCs(); timer.notif();
    },
    pause() { if (!cs.timer.running) return; cs.timer.left = Math.max(1, cs.timer.endAt - Date.now()); cs.timer.running = false; saveCs(); timer.notif(); },
    reset() { cs.timer.running = false; cs.timer.left = 0; saveCs(); L.notify.cancel("timer"); },
    add(ms) { if (cs.timer.running) cs.timer.endAt += ms; else if (cs.timer.left) cs.timer.left += ms; else cs.timer.dur += ms; saveCs(); timer.notif(); },
    notif() {
      if (!timer.active()) { L.notify.cancel("timer"); return; }
      L.notify.post({ id: "timer", app: "clock", icon: "timer", title: cs.timer.running ? "Timer running" : "Timer paused", text: cs.timer.running ? "Ends at " + L.fmt.time(new Date(cs.timer.endAt)) : L.fmt.duration(cs.timer.left) + " left", ongoing: true, silent: true, intent: { tab: "timer" },
        actions: cs.timer.running ? [{ label: "Pause", run: () => timer.pause() }, { label: "+1 min", run: () => timer.add(60e3) }] : [{ label: "Resume", run: () => timer.start() }, { label: "Reset", run: () => timer.reset() }] });
    },
    done() {
      cs.timer.running = false; cs.timer.left = 0; saveCs();
      L.notify.cancel("timer");
      if (L.device.state === "off") return;
      const stop = L.sound.loop("Alarm", "alarm");
      if (S.get("ringer") !== "silent") L.vibrate(800);
      const fin = () => { stop(); close(); };
      const surface = h("div.fs-surface.timer-done",
        h("div.td-ring", L.icon("timer", 56, { stroke: 1.5 })),
        h("div.fs-title", "Time's up"),
        h("div.fs-sub", L.fmt.duration(cs.timer.dur) + " timer"),
        h("div.fs-bottom", h("div.td-actions",
          L.ui.button("+1 min", { variant: "outline", cls: "on-dark", onClick: () => { fin(); timer.start(60e3); } }),
          L.ui.button("Stop", { icon: "stop", onClick: fin }))));
      const close = L.shell.fullscreen.show(surface, { onPowerKey: () => { fin(); return true; }, onVolumeKey: () => { fin(); return true; } });
      setTimeout(fin, 60e3);
    },
  };
  const sw = {
    elapsed: () => cs.sw.acc + (cs.sw.running ? Date.now() - cs.sw.start : 0),
    start() { cs.sw.start = Date.now(); cs.sw.running = true; saveCs(); },
    stop() { cs.sw.acc = sw.elapsed(); cs.sw.running = false; saveCs(); },
    reset() { cs.sw.acc = 0; cs.sw.running = false; cs.sw.laps = []; saveCs(); },
    lap() { cs.sw.laps.unshift(sw.elapsed()); saveCs(); },
  };
  L.timer = timer; L.stopwatch = sw;
  const fmtSw = (ms) => { const t = Math.floor(ms / 10); const cs_ = t % 100, s = Math.floor(t / 100) % 60, m = Math.floor(t / 6000) % 60, hr = Math.floor(t / 360000); return (hr ? hr + ":" + L.pad(m) : L.pad(m)) + ":" + L.pad(s) + "." + L.pad(cs_); };
  const fmtTimer = (ms) => { const t = Math.ceil(ms / 1000); const s = t % 60, m = Math.floor(t / 60) % 60, hr = Math.floor(t / 3600); return (hr ? hr + ":" + L.pad(m) : m) + ":" + L.pad(s); };

  /* ---- World clocks ---------------------------------------------------------- */
  const CITIES = [
    ["Vancouver", "America/Vancouver"], ["Calgary", "America/Edmonton"], ["Winnipeg", "America/Winnipeg"], ["Toronto", "America/Toronto"], ["Montréal", "America/Toronto"], ["Halifax", "America/Halifax"], ["St. John's", "America/St_Johns"],
    ["Los Angeles", "America/Los_Angeles"], ["Chicago", "America/Chicago"], ["New York", "America/New_York"], ["Mexico City", "America/Mexico_City"], ["São Paulo", "America/Sao_Paulo"], ["Buenos Aires", "America/Argentina/Buenos_Aires"],
    ["Reykjavík", "Atlantic/Reykjavik"], ["London", "Europe/London"], ["Lisbon", "Europe/Lisbon"], ["Paris", "Europe/Paris"], ["Berlin", "Europe/Berlin"], ["Rome", "Europe/Rome"], ["Athens", "Europe/Athens"], ["Istanbul", "Europe/Istanbul"], ["Moscow", "Europe/Moscow"],
    ["Cairo", "Africa/Cairo"], ["Lagos", "Africa/Lagos"], ["Nairobi", "Africa/Nairobi"], ["Johannesburg", "Africa/Johannesburg"], ["Dubai", "Asia/Dubai"], ["Mumbai", "Asia/Kolkata"], ["Bangkok", "Asia/Bangkok"], ["Singapore", "Asia/Singapore"],
    ["Hong Kong", "Asia/Hong_Kong"], ["Shanghai", "Asia/Shanghai"], ["Seoul", "Asia/Seoul"], ["Tokyo", "Asia/Tokyo"], ["Sydney", "Australia/Sydney"], ["Auckland", "Pacific/Auckland"], ["Honolulu", "Pacific/Honolulu"],
  ];
  const WST = L.data("worldclocks");
  let world = WST.get(() => [["Vancouver", "America/Vancouver"], ["London", "Europe/London"], ["Tokyo", "Asia/Tokyo"]]);
  const zoneParts = (tz, d = new Date()) => {
    try {
      const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, hour: "numeric", minute: "2-digit", hourCycle: S.get("use24h") ? "h23" : "h12", year: "numeric", month: "2-digit", day: "2-digit" });
      const p = {}; f.formatToParts(d).forEach((x) => (p[x.type] = x.value));
      const local = new Date(+p.year, +p.month - 1, +p.day, 0, 0);
      const today = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      const dayDiff = Math.round((local - today) / 86400e3);
      const hr24 = +new Intl.DateTimeFormat("en-CA", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(d);
      const asLocal = new Date(d.toLocaleString("en-US", { timeZone: tz }));
      const offH = Math.round((asLocal - new Date(d.toLocaleString("en-US"))) / 36e5 * 2) / 2;
      return { time: p.hour + ":" + p.minute + (p.dayPeriod ? " " + p.dayPeriod.toUpperCase().replace(/\./g, "") : ""), dayDiff, hr24, offH };
    } catch (e) { return { time: "--:--", dayDiff: 0, hr24: 12, offH: 0 }; }
  };
  L.worldClocks = {
    list: () => world.map(([city, tz]) => Object.assign({ city, tz }, zoneParts(tz))),
    add(city, tz) { if (world.some((w) => w[0] === city)) return; world.push([city, tz]); WST.set(world); L.emit("worldclocks"); },
    remove(city) { world = world.filter((w) => w[0] !== city); WST.set(world); L.emit("worldclocks"); },
  };

  /* ---- App ---------------------------------------------------------------- */
  L.apps.define("clock", {
    clearData() { alarms = []; world = []; L.data.clear("alarms"); L.data.clear("worldclocks"); L.data.clear("clock"); alarms = AST.get(() => []); world = WST.get(() => []); cs.timer = { dur: 5 * 60e3, endAt: 0, left: 0, running: false }; cs.sw = { start: 0, acc: 0, running: false, laps: [] }; L.notify.cancel("timer"); L.emit("alarms"); L.emit("worldclocks"); },
    service() {
      let last = Date.now();
      L.on("tick", () => {
        const now = new Date();
        if (L.device.state !== "off") {
          for (const a of alarms) {
            const d = nextDate(a, new Date(last));
            if (d && d <= now && now - d < 90e3) {
              if (!a.days.length && !a.snoozeUntil) a.on = false;
              a.snoozeUntil = 0;
              saveAlarms();
              L.notify.cancel("snooze-" + a.id);
              ring(a);
              break;
            }
          }
          if (cs.timer.running && Date.now() >= cs.timer.endAt) timer.done();
        }
        last = +now;
      });
      if (timer.active()) timer.notif();
    },

    create(ctx) {
      let tab = "alarm";
      const views = h("div.phone-views");
      const tabs = L.ui.tabs([{ id: "alarm", label: "Alarm", icon: "alarm" }, { id: "world", label: "World", icon: "globe" }, { id: "stopwatch", label: "Stopwatch", icon: "stopwatch" }, { id: "timer", label: "Timer", icon: "timer" }], (id) => show(id), "alarm");
      ctx.root.appendChild(h("div.dialer", views, tabs));
      let loop = 0;

      /* alarm */
      const alarmBody = h("div");
      const nextEl = h("div.clock-sub");
      const alarmView = h("div.pview", h("header.app-bar", h("span.title", "Alarm")), h("div.page-body.scroll-y", h("div.clock-hero", nextEl), alarmBody, h("div", { style: "height:96px" })),
        h("button.fab.tap", { "aria-label": "Add alarm", onclick: () => editAlarm(null) }, L.icon("plus", 26)));
      const renderAlarms = () => {
        const n = L.alarms.next();
        nextEl.textContent = n ? "Next alarm " + untilLabel(n.date) + " · " + n.label : "No alarms on";
        L.clear(alarmBody);
        const list = L.alarms.list();
        if (!list.length) { alarmBody.appendChild(L.ui.empty("alarm", "No alarms", "Tap + to add one.")); return; }
        list.forEach((a) => {
          const sw8 = L.ui.switchEl(a.on, (v) => { L.alarms.update(a.id, { on: v }); if (v) { const d = nextDate(L.alarms.get(a.id)); d && ctx.toast("Alarm set " + untilLabel(d)); } });
          const t = timeLabel(a.h, a.m);
          const card = h("div.alarm-card.tap", { class: a.on ? "on" : "", role: "button", tabindex: 0, onclick: (e) => { if (!e.target.closest(".switch")) editAlarm(a); } },
            h("div.ac-main", h("div.ac-time", t.replace(/\s?[AP]M$/i, ""), h("small", (t.match(/[AP]M$/i) || [""])[0])), h("div.ac-meta", (a.label ? a.label + " · " : "") + repeatLabel(a) + (a.snoozeUntil > Date.now() ? " · snoozed" : ""))),
            sw8);
          L.gesture(card, { long: () => ctx.menu(card, [{ label: "Edit", icon: "edit", onClick: () => editAlarm(a) }, { label: "Preview alarm", icon: "play", onClick: () => ring(a) }, { label: "Delete", icon: "trash", danger: true, onClick: () => { L.alarms.remove(a.id); ctx.toast("Alarm deleted", { action: "Undo", onAction: () => L.alarms.add(a) }); } }]) });
          alarmBody.appendChild(card);
        });
      };
      const editAlarm = (a) => {
        const now = new Date();
        const tp = L.ui.timePicker(a ? a.h : (now.getHours() + 1) % 24, a ? a.m : 0);
        let days = a ? a.days.slice() : [];
        const chips = h("div.day-chips", DAYS.map((d, i) => {
          const b = h("button.day-chip.tap", { "aria-pressed": String(days.includes(i)), "aria-label": DAYN[i], onclick: () => { days = days.includes(i) ? days.filter((x) => x !== i) : days.concat(i); b.setAttribute("aria-pressed", String(days.includes(i))); } }, d);
          return b;
        }));
        const lab = L.ui.field({ label: "Label", value: a ? a.label : "", placeholder: "Wake up, gym, meds…", maxlength: 40 });
        const sh = ctx.sheet({ title: a ? "Edit alarm" : "New alarm", body: [tp, h("div.page-pad", h("div.field", h("span", "Repeat"), chips), lab.el,
          h("div.sheet-actions", a ? L.ui.button("Delete", { variant: "text", cls: "danger-text", icon: "trash", onClick: () => { sh.close(); L.alarms.remove(a.id); ctx.toast("Alarm deleted"); } }) : h("span"),
            L.ui.button("Save", { icon: "check", onClick: () => {
              const v = tp.value();
              const patch = { h: v.h, m: v.m, days, label: lab.input.value.trim(), on: true, snoozeUntil: 0 };
              const saved = a ? L.alarms.update(a.id, patch) : L.alarms.add(patch);
              sh.close();
              const d = nextDate(saved);
              if (d) ctx.toast("Alarm set " + untilLabel(d));
            } })))] });
      };

      /* world */
      const localTime = h("div.world-local"), localDate = h("div.clock-sub");
      const worldBody = h("div");
      const worldView = h("div.pview", h("header.app-bar", h("span.title", "World clock")), h("div.page-body.scroll-y", h("div.clock-hero", localTime, localDate), worldBody, h("div", { style: "height:96px" })),
        h("button.fab.tap", { "aria-label": "Add city", onclick: () => addCity() }, L.icon("plus", 26)));
      const renderWorld = () => {
        const tp = L.fmt.timeParts();
        L.clear(localTime).append(tp.hm, tp.ampm ? h("small", tp.ampm) : "");
        localDate.textContent = "Local time · " + L.fmt.date(new Date());
        L.clear(worldBody);
        const list = L.worldClocks.list();
        if (!list.length) { worldBody.appendChild(L.ui.empty("globe", "No cities", "Tap + to add a city.")); return; }
        worldBody.appendChild(h("div.group", list.map((z) => {
          const day = z.hr24 >= 7 && z.hr24 < 19;
          const rel = (z.dayDiff === 0 ? "Today" : z.dayDiff > 0 ? "Tomorrow" : "Yesterday") + ", " + (z.offH === 0 ? "same time" : (z.offH > 0 ? "+" : "−") + Math.abs(z.offH) + " h");
          const row = L.ui.row({ lead: h("span.world-dot", { class: day ? "day" : "night" }, L.icon(day ? "sun" : "moon", 18, { stroke: 2 })), title: z.city, sub: rel, trail: h("span.world-time", z.time),
            onLong: () => ctx.menu(row, [{ label: "Remove " + z.city, icon: "trash", danger: true, onClick: () => L.worldClocks.remove(z.city) }]) });
          return row;
        })), h("p.set-note", "Touch and hold a city to remove it."));
      };
      const addCity = () => {
        const results = h("div.group");
        const input = h("input", { placeholder: "Search cities", "aria-label": "Search cities" });
        const render = () => {
          const q = input.value.trim().toLowerCase();
          L.clear(results);
          const have = new Set(world.map((w) => w[0]));
          const hits = CITIES.filter(([c]) => !have.has(c) && c.toLowerCase().includes(q));
          if (!hits.length) { results.appendChild(L.ui.row({ title: "No cities found" })); return; }
          hits.forEach(([c, tz]) => results.appendChild(L.ui.row({ title: c, sub: zoneParts(tz).time, onClick: () => { L.worldClocks.add(c, tz); sh.close(); ctx.toast(c + " added"); } })));
        };
        input.addEventListener("input", render);
        const sh = ctx.sheet({ title: "Add city", body: [h("div.search-field", L.icon("search", 20), input), results] });
        render();
        setTimeout(() => input.focus(), 350);
      };

      /* stopwatch */
      const swTime = h("div.sw-time.num");
      const swRing = h("div.sw-ring", h("i.sw-hand"));
      const lapsEl = h("div.laps.scroll-y");
      const swPrimary = h("button.round-btn.primary.tap", { onclick: () => { cs.sw.running ? sw.stop() : sw.start(); paintSw(); } });
      const swSecondary = h("button.round-btn.tap", { onclick: () => { cs.sw.running ? sw.lap() : sw.reset(); paintSw(); } });
      const swView = h("div.pview", h("header.app-bar", h("span.title", "Stopwatch")), h("div.sw-face", swRing, swTime), lapsEl, h("div.round-actions", swSecondary, swPrimary));
      const paintSw = () => {
        const e = sw.elapsed();
        swTime.textContent = fmtSw(e);
        swRing.querySelector(".sw-hand").style.transform = `rotate(${(e % 60000) / 60000 * 360}deg)`;
        swPrimary.replaceChildren(L.icon(cs.sw.running ? "pause" : "play", 28, { stroke: 2 }));
        swPrimary.setAttribute("aria-label", cs.sw.running ? "Stop" : "Start");
        swSecondary.textContent = cs.sw.running ? "Lap" : "Reset";
        swSecondary.disabled = !cs.sw.running && e === 0;
        if (lapsEl.childElementCount !== cs.sw.laps.length) {
          L.clear(lapsEl);
          const laps = cs.sw.laps;
          const splits = laps.map((t, i) => t - (laps[i + 1] || 0));
          const best = Math.min(...splits), worst = Math.max(...splits);
          laps.forEach((t, i) => lapsEl.appendChild(h("div.lap", { class: laps.length > 2 && splits[i] === best ? "best" : laps.length > 2 && splits[i] === worst ? "worst" : "" }, h("span", "Lap " + (laps.length - i)), h("span.num", "+" + fmtSw(splits[i])), h("b.num", fmtSw(t)))));
        }
      };

      /* timer */
      const tRing = L.ui.arcRing(248, 10, 1);
      const tTime = h("div.timer-time.num");
      const tEnd = h("div.clock-sub");
      const hw = L.ui.wheel(Array.from({ length: 24 }, (_, i) => L.pad(i)), 0), mw = L.ui.wheel(Array.from({ length: 60 }, (_, i) => L.pad(i)), 5), sw2 = L.ui.wheel(Array.from({ length: 60 }, (_, i) => L.pad(i)), 0);
      const picker = h("div.timer-pick", h("div.wheel-labels", h("span", "hours"), h("span", "min"), h("span", "sec")), h("div.wheel-row", hw, h("span.wheel-sep", ":"), mw, h("span.wheel-sep", ":"), sw2),
        h("div.chips", { style: "justify-content:center" }, [1, 3, 5, 10, 15, 30].map((m) => L.ui.chip(m + " min", false, () => { hw.set(Math.floor(m / 60), true); mw.set(m % 60, true); sw2.set(0, true); }))));
      const face = h("div.timer-face", tRing, h("div.timer-center", tTime, tEnd));
      const tPrimary = h("button.round-btn.primary.tap", { onclick: () => {
        if (cs.timer.running) timer.pause();
        else if (timer.active()) timer.start();
        else { const ms = ((hw.value() * 60 + mw.value()) * 60 + sw2.value()) * 1000; if (!ms) { ctx.toast("Set a time first"); return; } timer.start(ms); }
        paintTimer();
      } });
      const tReset = h("button.round-btn.tap", { onclick: () => { timer.reset(); paintTimer(); } }, "Reset");
      const tAdd = h("button.round-btn.tap", { onclick: () => { timer.add(60e3); paintTimer(); } }, "+1:00");
      const timerView = h("div.pview", h("header.app-bar", h("span.title", "Timer")), h("div.timer-stage", picker, face), h("div.round-actions", tReset, tPrimary, tAdd));
      const paintTimer = () => {
        const act = timer.active();
        picker.hidden = act; face.hidden = !act;
        tReset.style.visibility = tAdd.style.visibility = act ? "" : "hidden";
        tPrimary.replaceChildren(L.icon(cs.timer.running ? "pause" : "play", 28, { stroke: 2 }));
        tPrimary.setAttribute("aria-label", cs.timer.running ? "Pause" : "Start");
        if (act) {
          const r = timer.remaining();
          tTime.textContent = fmtTimer(r);
          tTime.style.fontSize = r >= 3600e3 ? "46px" : "";
          tRing.set(r / Math.max(r, cs.timer.dur));
          tEnd.textContent = cs.timer.running ? "Ends " + L.fmt.time(new Date(cs.timer.endAt)) : "Paused";
          face.classList.toggle("paused", !cs.timer.running);
        }
      };

      views.append(alarmView, worldView, swView, timerView);
      const V = { alarm: alarmView, world: worldView, stopwatch: swView, timer: timerView };
      const tickers = () => {
        clearInterval(loop);
        if (!ctx.isForeground()) return;
        if (tab === "stopwatch") loop = setInterval(paintSw, 47);
        else if (tab === "timer") loop = setInterval(paintTimer, 200);
      };
      const show = (id) => {
        tab = id;
        for (const k in V) V[k].hidden = k !== id;
        tabs.select(id, true);
        ({ alarm: renderAlarms, world: renderWorld, stopwatch: paintSw, timer: paintTimer })[id]();
        tickers();
      };
      L.on("alarms", () => tab === "alarm" && renderAlarms());
      L.on("minute", () => { if (tab === "alarm") renderAlarms(); if (tab === "world") renderWorld(); });
      L.on("worldclocks", () => tab === "world" && renderWorld());
      L.on("set:use24h", () => show(tab));
      L.on("clockstate", () => { if (tab === "timer") paintTimer(); if (tab === "stopwatch") paintSw(); });
      show("alarm");

      return {
        onIntent(intent) { if (intent && intent.tab && V[intent.tab]) show(intent.tab); },
        onResume() { setTimeout(() => show(tab), 0); },
        onPause() { clearInterval(loop); },
        onBack() { if (tab !== "alarm") { show("alarm"); return true; } return false; },
        onDestroy() { clearInterval(loop); },
      };
    },
  });
})(window.L = window.L || {});
