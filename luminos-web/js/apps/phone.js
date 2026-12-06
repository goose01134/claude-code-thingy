/* ==========================================================================
   Phone: keypad, call history, favourites; call manager (L.call) and the
   in-call / incoming-call surfaces (Android: Dialer + InCallUI + Telecom).
   Calls are simulated: nothing is dialled for real.
   ========================================================================== */
(function (L) {
  "use strict";
  const h = L.h, S = L.settings;
  const LOG = L.data("calllog");
  const t0 = Date.now();
  const SEED = () => [
    { id: "l1", number: "4165550142", dir: "missed", time: t0 - 42 * 60e3, dur: 0 },
    { id: "l2", number: "6135550100", dir: "out", time: t0 - 26 * 3600e3, dur: 754e3 },
    { id: "l3", number: "6475550198", dir: "in", time: t0 - 51 * 3600e3, dur: 192e3 },
    { id: "l4", number: "4165550199", dir: "missed", time: t0 - 74 * 3600e3, dur: 0 },
    { id: "l5", number: "6045550131", dir: "out", time: t0 - 98 * 3600e3, dur: 1320e3 },
    { id: "l6", number: "5145550117", dir: "in", time: t0 - 146 * 3600e3, dur: 65e3 },
  ];
  let log = LOG.get(SEED);
  const saveLog = () => { LOG.set(log); L.emit("calllog"); };
  const DIR = {
    in: { icon: "phone-in", label: "Incoming" },
    out: { icon: "phone-out", label: "Outgoing" },
    missed: { icon: "phone-missed", label: "Missed" },
    declined: { icon: "phone-missed", label: "Declined" },
  };
  const LETTERS = { 2: "ABC", 3: "DEF", 4: "GHI", 5: "JKL", 6: "MNO", 7: "PQRS", 8: "TUV", 9: "WXYZ", 0: "+" };

  /* ---- Call manager ------------------------------------------------------ */
  const call = (L.call = {
    active: false, state: null, number: null, dir: null, start: 0, muted: false, speaker: false, held: false,
    label() { return call.state === "active" ? L.fmt.duration(Date.now() - call.start) : call.held ? "On hold" : "Calling"; },
    name() { return L.contacts.nameFor(call.number); },
    dial(number) {
      const d = L.contacts.digits(number);
      if (!d) return;
      if (["911", "112", "999"].includes(d)) {
        L.ui.dialog({ title: "Emergency call", body: "LUMINOS Web is a simulator and cannot place emergency calls. On the phone, this would call " + d + ". In an emergency, use a real phone." });
        return;
      }
      if (call.active) { L.ui.toast("You're already on a call"); incall.show(); return; }
      if (S.get("airplane")) { L.ui.dialog({ title: "Airplane mode is on", body: "Turn off Airplane mode to make calls.", actions: [{ label: "Cancel", value: 0 }, { label: "Turn off", value: 1 }] }).then((v) => v && S.set("airplane", false)); return; }
      Object.assign(call, { active: true, state: "dialing", number: d, dir: "out", start: 0, muted: false, speaker: false, held: false });
      clearTimeout(call._t);
      call._t = setTimeout(() => { if (call.state === "dialing") { call.state = "active"; call.start = Date.now(); L.emit("call"); } }, 2600);
      call.began();
    },
    began() {
      L.device.wakeLocks.add(call);
      L.notify.post({ id: "call-ongoing", app: "phone", icon: "phone", title: "Ongoing call", text: call.name(), ongoing: true, silent: true, run: () => incall.show() });
      L.emit("call");
      incall.show();
    },
    end() {
      if (!call.active) return;
      clearTimeout(call._t);
      const dur = call.state === "active" ? Date.now() - call.start : 0;
      log.unshift({ id: L.uid(), number: call.number, dir: call.dir, time: Date.now(), dur });
      saveLog();
      call.active = false; call.state = "ended"; call.lastDur = dur;
      L.device.wakeLocks.delete(call);
      L.notify.cancel("call-ongoing");
      L.emit("call");
    },

    /* Incoming call (from the simulator panel) */
    incoming(number) {
      if (call.active || L.shell.fullscreen.active() || L.device.state === "off") return;
      if (S.get("airplane")) { L.ui.toast("Incoming call blocked: Airplane mode is on"); return; }
      const c = L.contacts.byNumber(number);
      const name = c ? c.name : L.fmt.phone(number);
      let stopRing = () => {};
      if (S.get("ringer") === "sound") stopRing = L.sound.loop(S.get("ringtone"), "ring");
      let vib = 0;
      if (S.get("ringer") !== "silent") { L.vibrate(700); vib = setInterval(() => L.vibrate(700), 2200); }
      const silence = () => { stopRing(); clearInterval(vib); stopRing = () => {}; vib = 0; };
      let done = false;
      const finish = (how) => {
        if (done) return; done = true;
        clearTimeout(missT); silence(); close();
        if (how === "answer") {
          Object.assign(call, { active: true, state: "active", number: L.contacts.digits(number), dir: "in", start: Date.now(), muted: false, speaker: false, held: false });
          call.began();
          return;
        }
        log.unshift({ id: L.uid(), number: L.contacts.digits(number), dir: how === "missed" ? "missed" : "declined", time: Date.now(), dur: 0 });
        saveLog();
        if (how === "missed") missedNotif(number);
        if (how === "message") { L.messages && L.messages.send(number, "Can't talk right now. I'll call you back soon."); L.ui.toast("Message sent to " + name); }
      };
      const surface = h("div.fs-surface.incoming",
        h("div.call-pulse", L.ui.avatar(c ? c.name : "?", 104, c ? null : "#4B5670")),
        h("div.fs-title", name),
        h("div.fs-sub", c ? "Mobile · " + L.fmt.phone(number) : "Incoming call"),
        h("div.fs-sub", { style: "opacity:.6" }, c ? "Incoming call" : "Not in your contacts"),
        h("div.fs-bottom",
          h("div.incoming-quick", L.ui.button("Reply with message", { variant: "outline", icon: "message", cls: "on-dark", onClick: () => finish("message") })),
          L.ui.slideChoice({ left: "Decline", right: "Answer", onLeft: () => finish("decline"), onRight: () => finish("answer") })));
      const close = L.shell.fullscreen.show(surface, { onPowerKey: () => { silence(); return true; }, onVolumeKey: () => { silence(); return true; } });
      const missT = setTimeout(() => finish("missed"), 25000);
    },
  });

  function missedNotif(number) {
    const name = L.contacts.nameFor(number);
    const c = L.contacts.byNumber(number);
    L.notify.post({
      id: "missed-" + L.contacts.digits(number), app: "phone", icon: "phone-missed", title: "Missed call", text: name, avatar: c ? c.name : null,
      intent: { tab: "recents" },
      actions: [{ label: "Call back", run: () => call.dial(number) }, { label: "Message", intent: null, run: () => L.am.launch("messages", { intent: { action: "open", number } }) }],
    });
  }

  /* ---- In-call surface (shown over everything, minimisable) -------------- */
  const incall = {
    el: null, close: null,
    show() {
      if (!call.active && call.state !== "ended") return;
      if (this.el) return;
      if (L.shell.lock.isLocked() && L.device.state === "sleep") L.device.wake();
      const name = h("div.fs-title");
      const status = h("div.fs-sub");
      const body = h("div.incall-body");
      let pad = false;
      const ctl = (icon, label, active, fn, disabled) => h("button.incall-btn.tap", { "aria-pressed": String(!!active), "aria-label": label, disabled, onclick: fn }, h("span", L.icon(icon, 24)), label);
      const render = () => {
        name.textContent = call.name();
        status.textContent = call.state === "dialing" ? "Calling…" : call.state === "ended" ? "Call ended · " + L.fmt.duration(call.lastDur || 0) : call.held ? "On hold" : L.fmt.duration(Date.now() - call.start);
        L.clear(body);
        if (call.state === "ended") return;
        if (pad) {
          const dtmf = h("div.dtmf-display");
          body.append(dtmf, h("div.keypad.small", ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"].map((k) =>
            h("button.key.tap", { onclick: () => { L.sound.dtmf(k); dtmf.textContent += k; } }, k))),
          h("button.btn.btn-text.on-dark", { onclick: () => { pad = false; render(); }, style: "margin:8px auto 0;display:flex" }, "Hide keypad"));
          return;
        }
        const c = L.contacts.byNumber(call.number);
        body.append(h("div.incall-grid",
          ctl(call.muted ? "mic-off" : "mic", "Mute", call.muted, () => { call.muted = !call.muted; render(); }),
          ctl("keypad", "Keypad", false, () => { pad = true; render(); }),
          ctl("volume", "Speaker", call.speaker, () => { call.speaker = !call.speaker; L.ui.toast(call.speaker ? "Speaker on" : "Speaker off"); render(); }),
          ctl("pause", "Hold", call.held, () => { call.held = !call.held; render(); }, call.state !== "active"),
          ctl("message", "Message", false, () => { this.minimize(); L.am.launch("messages", { intent: { action: "open", number: call.number } }); }),
          c ? ctl("contacts", "Contact", false, () => { this.minimize(); L.am.launch("contacts", { intent: { action: "view", id: c.id } }); })
            : ctl("user-plus", "Add contact", false, () => { this.minimize(); L.am.launch("contacts", { intent: { action: "new", number: call.number } }); })));
      };
      const endBtn = h("button.end-call.tap", { "aria-label": "End call", onclick: () => { call.end(); render(); setTimeout(() => this.hide(), 1200); } }, L.icon("phone-end", 30, { stroke: 2 }));
      const c = L.contacts.byNumber(call.number);
      this.el = h("div.fs-surface.incall",
        h("button.incall-min.tap", { "aria-label": "Minimise call", onclick: () => this.minimize() }, L.icon("chevron-down", 24)),
        L.ui.avatar(c ? c.name : "?", 88, c ? null : "#4B5670"), name, status, body, h("div.fs-bottom", endBtn));
      this.el._render = render;
      this.unsub = L.on("tick", () => this.el && call.state !== "ended" && (status.textContent = call.state === "dialing" ? "Calling…" : call.held ? "On hold" : L.fmt.duration(Date.now() - call.start)));
      this.unsub2 = L.on("call", render);
      render();
      this.close = L.shell.fullscreen.show(this.el, { onBack: () => this.minimize(), onHome: () => this.minimize(), onPowerKey: () => false, onVolumeKey: () => { L.shell.volume.step(1); return true; } });
    },
    minimize() { this.hide(); },
    hide() {
      if (!this.el) return;
      this.unsub && this.unsub(); this.unsub2 && this.unsub2();
      this.close && this.close();
      this.el = null;
    },
  };
  L.call.showUI = () => incall.show();

  /* ---- App --------------------------------------------------------------- */
  L.apps.define("phone", {
    service() {
      const recentMissed = log.find((e) => e.dir === "missed" && Date.now() - e.time < 3 * 3600e3);
      if (recentMissed) setTimeout(() => {
        const name = L.contacts.nameFor(recentMissed.number), c = L.contacts.byNumber(recentMissed.number);
        L.notify.post({ id: "missed-" + recentMissed.number, app: "phone", icon: "phone-missed", title: "Missed call", text: name, avatar: c ? c.name : null, time: recentMissed.time, silent: true, intent: { tab: "recents" },
          actions: [{ label: "Call back", run: () => call.dial(recentMissed.number) }, { label: "Message", run: () => L.am.launch("messages", { intent: { action: "open", number: recentMissed.number } }) }] });
      }, 50);
      L.on("sim:call", () => {
        const pool = L.contacts.all();
        const pick = Math.random() < 0.15 ? "4165550188" : pool[Math.floor(Math.random() * pool.length)].phone;
        call.incoming(pick);
      });
    },

    create(ctx) {
      const root = ctx.root;
      let tab = "keypad";
      const views = h("div.phone-views");
      const tabs = L.ui.tabs([{ id: "keypad", label: "Keypad", icon: "keypad" }, { id: "recents", label: "Recents", icon: "history" }, { id: "contacts", label: "Contacts", icon: "contacts" }], (id) => show(id), "keypad");
      root.append(h("div.dialer", views, tabs));

      /* keypad */
      let number = "";
      const numEl = h("div.dial-number.num");
      const matchEl = h("button.dial-match.tap");
      const backBtn = L.ui.iconBtn("backspace", () => { number = number.slice(0, -1); paintNum(); }, { label: "Delete digit" });
      L.gesture(backBtn, { long: () => { number = ""; paintNum(); } });
      const paintNum = () => {
        numEl.textContent = number.length === 10 ? L.fmt.phone(number) : number;
        numEl.style.fontSize = number.length > 13 ? "26px" : "";
        backBtn.style.visibility = number ? "" : "hidden";
        const c = number.length >= 3 && (L.contacts.byNumber(number) || L.contacts.search(number)[0]);
        L.clear(matchEl);
        if (c) { matchEl.append(L.ui.avatar(c.name, 26), h("span", c.name), h("small", L.fmt.phone(c.phone))); matchEl.onclick = () => { number = L.contacts.digits(c.phone); paintNum(); }; }
        else if (number.length >= 3) matchEl.append(L.icon("user-plus", 18), h("span", "Add to contacts")), (matchEl.onclick = () => ctx.launch("contacts", { action: "new", number }));
        matchEl.style.visibility = number.length >= 3 ? "" : "hidden";
      };
      const press = (k) => { if (number.length < 18) { number += k; L.sound.dtmf(k); paintNum(); } };
      const keypad = h("div.keypad", ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"].map((k) => {
        const b = h("button.key.tap", { "aria-label": k, onclick: () => press(k) }, k, h("small", LETTERS[k] || (k === "1" ? " " : " ")));
        if (k === "0") L.gesture(b, { long: () => press("+") });
        return b;
      }));
      const callBtn = h("button.call-btn.tap", { "aria-label": "Call", onclick: () => {
        if (!number) { const last = log.find((e) => e.dir === "out"); if (last) { number = last.number; paintNum(); } return; }
        call.dial(number);
      } }, L.icon("phone", 28, { stroke: 2 }));
      const keypadView = h("div.pview.keypad-view", h("div.dial-top", numEl, matchEl), keypad, h("div.dial-actions", h("span", { style: "width:48px" }), callBtn, backBtn));
      paintNum();

      /* recents */
      const recentsBody = h("div.page-body.scroll-y");
      const recentsView = h("div.pview", h("header.app-bar", h("span.title", "Recents"), L.ui.iconBtn("more", (e) => ctx.menu(e.currentTarget, [{ label: "Clear call history", icon: "trash", danger: true, onClick: async () => { if (await ctx.confirm("Clear call history?", "All calls will be removed from Recents.", "Clear", true)) { log = []; saveLog(); } } }]), { label: "More" })), recentsBody);
      const entrySheet = (e) => {
        const c = L.contacts.byNumber(e.number);
        const name = c ? c.name : L.fmt.phone(e.number);
        const sh = ctx.sheet({ title: name, body: [
          h("div.t-small", { style: "padding:0 24px 12px" }, DIR[e.dir].label + " · " + L.fmt.date(new Date(e.time), { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + (e.dur ? " · " + L.fmt.duration(e.dur) : "")),
          h("div.group", { style: "margin:0 12px" },
            L.ui.row({ icon: "phone", hue: "var(--moss)", title: "Call", sub: L.fmt.phone(e.number), onClick: () => { sh.close(); call.dial(e.number); } }),
            L.ui.row({ icon: "message", hue: "var(--cobalt)", title: "Send message", onClick: () => { sh.close(); ctx.launch("messages", { action: "open", number: e.number }); } }),
            c ? L.ui.row({ icon: "contacts", hue: "var(--rose)", title: "View contact", onClick: () => { sh.close(); ctx.launch("contacts", { action: "view", id: c.id }); } })
              : L.ui.row({ icon: "user-plus", hue: "var(--rose)", title: "Add to contacts", onClick: () => { sh.close(); ctx.launch("contacts", { action: "new", number: e.number }); } }),
            L.ui.row({ icon: "trash", iconStyle: "bare", title: "Delete from history", cls: "danger", onClick: () => { sh.close(); log = log.filter((x) => x.id !== e.id); saveLog(); ctx.toast("Call deleted"); } })),
        ] });
      };
      const renderRecents = () => {
        L.clear(recentsBody);
        if (!log.length) { recentsBody.appendChild(L.ui.empty("history", "No calls yet", "Calls you make and receive will show up here.")); return; }
        let lastDay = "";
        const grp = [];
        log.forEach((e) => {
          const day = new Date(e.time).toDateString();
          const today = new Date().toDateString(), yest = new Date(Date.now() - 86400e3).toDateString();
          const label = day === today ? "Today" : day === yest ? "Yesterday" : L.fmt.date(new Date(e.time), { weekday: "long", month: "short", day: "numeric" });
          if (label !== lastDay) { grp.push(h("div.section-label", label)); grp.push(h("div.group")); lastDay = label; }
          const c = L.contacts.byNumber(e.number);
          const row = L.ui.row({
            avatar: c ? c.name : null, lead: c ? null : h("div.avatar", { style: "--size:40px;--hue:#4B5670" }, L.icon("user", 20)),
            title: c ? c.name : L.fmt.phone(e.number), cls: e.dir === "missed" || e.dir === "declined" ? "missed" : "",
            sub: h("span", { style: "display:inline-flex;align-items:center;gap:5px" }, L.icon(DIR[e.dir].icon, 14, { stroke: 2 }), DIR[e.dir].label + (e.dur ? " · " + L.fmt.duration(e.dur) : "")),
            trail: h("span", { style: "display:flex;align-items:center;gap:2px" }, L.fmt.relative(e.time), L.ui.iconBtn("phone", (ev) => { ev.stopPropagation(); call.dial(e.number); }, { label: "Call", cls: "sm accent" })),
            onClick: () => entrySheet(e),
          });
          grp[grp.length - 1].appendChild(row);
        });
        recentsBody.append(...grp, h("div", { style: "height:16px" }));
      };
      renderRecents();
      L.on("calllog", renderRecents); L.on("contacts", renderRecents);

      /* contacts / favourites */
      const favBody = h("div.page-body.scroll-y");
      const contactsView = h("div.pview", h("header.app-bar", h("span.title", "Contacts"), L.ui.iconBtn("user-plus", () => ctx.launch("contacts", { action: "new" }), { label: "New contact" })), favBody);
      const pickSheet = (c) => {
        const sh = ctx.sheet({ title: c.name, body: h("div.group", { style: "margin:0 12px" },
          L.ui.row({ icon: "phone", hue: "var(--moss)", title: "Call", sub: L.fmt.phone(c.phone), onClick: () => { sh.close(); call.dial(c.phone); } }),
          L.ui.row({ icon: "message", hue: "var(--cobalt)", title: "Send message", onClick: () => { sh.close(); ctx.launch("messages", { action: "open", number: c.phone }); } }),
          L.ui.row({ icon: "contacts", hue: "var(--rose)", title: "View contact", onClick: () => { sh.close(); ctx.launch("contacts", { action: "view", id: c.id }); } })) });
      };
      const renderFavs = () => {
        L.clear(favBody);
        const all = L.contacts.all(), favs = all.filter((c) => c.fav);
        if (favs.length) favBody.append(h("div.section-label", "Favourites"), h("div.fav-grid", favs.map((c) =>
          h("button.fav.tap", { onclick: () => call.dial(c.phone), "aria-label": "Call " + c.name }, L.ui.avatar(c.name, 60), h("span", c.name.split(" ")[0])))));
        favBody.append(h("div.section-label", "All contacts"), h("div.group", all.map((c) => L.ui.row({ avatar: c.name, title: c.name, sub: L.fmt.phone(c.phone), onClick: () => pickSheet(c) }))), h("div", { style: "height:16px" }));
      };
      renderFavs();
      L.on("contacts", renderFavs);

      views.append(keypadView, recentsView, contactsView);
      const show = (id) => {
        tab = id;
        [keypadView, recentsView, contactsView].forEach((v, i) => (v.hidden = ["keypad", "recents", "contacts"][i] !== id));
        tabs.select(id, true);
        if (id === "recents") L.notify.cancelWhere((n) => n.app === "phone" && n.title === "Missed call");
      };
      show("keypad");

      const onKey = (e) => {
        if (!ctx.isForeground() || tab !== "keypad" || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
        if (/^[0-9*#]$/.test(e.key)) { press(e.key); e.preventDefault(); }
        else if (e.key === "Enter") callBtn.click();
        else if (e.key === "Backspace" && number) { number = number.slice(0, -1); paintNum(); e.preventDefault(); e.stopImmediatePropagation(); }
      };
      window.addEventListener("keydown", onKey, true);

      return {
        onIntent(intent) {
          if (!intent) return;
          if (intent.tab) show(intent.tab);
          if (intent.action === "dial" && intent.number) { number = L.contacts.digits(intent.number); paintNum(); show("keypad"); }
          if (intent.action === "call" && intent.number) setTimeout(() => call.dial(intent.number), 200);
          if (intent.action === "show-call") setTimeout(() => incall.show(), 100);
        },
        onBack() { if (tab !== "keypad") { show("keypad"); return true; } return false; },
        onDestroy() { window.removeEventListener("keydown", onKey, true); },
      };
    },
  });
})(window.L = window.L || {});
