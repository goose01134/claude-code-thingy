/* ==========================================================================
   Messages: conversations, compose, simulated delivery and replies.
   L.messages is the messaging service (Android: Telephony SMS provider +
   the Messaging app). Nothing is sent for real.
   ========================================================================== */
(function (L) {
  "use strict";
  const h = L.h;
  const STORE = L.data("messages");
  const now = Date.now(), M = 60e3, H = 3600e3;
  const SEED = () => [
    { id: "t1", number: "6135550100", unread: 1, msgs: [
      { id: "m1", me: false, text: "Are you still coming for dinner on Sunday?", time: now - 30 * H },
      { id: "m2", me: true, text: "Yes! I'll bring dessert.", time: now - 29.6 * H, status: "read" },
      { id: "m3", me: false, text: "Perfect. Your dad found the old photo albums, so plan to stay a while 😊", time: now - 18 * M },
    ] },
    { id: "t2", number: "6475550198", unread: 0, msgs: [
      { id: "m4", me: false, text: "Climbing Thursday at 7?", time: now - 52 * H },
      { id: "m5", me: true, text: "I'm in. Bouldering or ropes?", time: now - 51.8 * H, status: "read" },
      { id: "m6", me: false, text: "Bouldering, new set went up on Monday", time: now - 51.7 * H },
    ] },
    { id: "t3", number: "4165550142", unread: 0, msgs: [
      { id: "m7", me: false, text: "I sent the slides for Friday. Can you check the timeline on page 4?", time: now - 3 * 24 * H },
      { id: "m8", me: true, text: "Looks good. I moved the testing milestone one week later.", time: now - 3 * 24 * H + 40 * M, status: "delivered" },
    ] },
    { id: "t4", number: "6045550131", unread: 0, msgs: [
      { id: "m9", me: true, text: "Happy birthday Grace! 🎉", time: now - 6 * 24 * H, status: "read" },
      { id: "m10", me: false, text: "Thank you!! Coffee soon?", time: now - 6 * 24 * H + 2 * H },
    ] },
  ];
  let threads = STORE.get(SEED);
  const save = () => { STORE.set(threads); L.emit("messages"); badge(); };
  const unreadTotal = () => threads.reduce((a, t) => a + (t.unread || 0), 0);
  const badge = () => L.apps.setBadge("messages", unreadTotal());

  const REPLIES = {
    question: ["Good question. Let me check and get back to you.", "Hmm, I think so? I'll confirm tonight.", "Not sure yet!"],
    thanks: ["Anytime!", "Of course 🙂", "No problem at all."],
    hello: ["Hey! How's it going?", "Hi! 👋", "Hey you."],
    generic: ["Sounds good!", "Ha, love it.", "Okay, talk soon.", "Got it 👍", "Deal.", "On my way in a bit."],
    incoming: ["Are you free later?", "Just saw the sunrise from the lookout. Unreal.", "Did you get my email?", "Running 10 minutes late, sorry!", "Want to grab lunch tomorrow?", "Call me when you have a sec.", "The package arrived, thanks!"],
  };
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const replyFor = (text) => {
    const t = text.toLowerCase();
    if (/\?\s*$/.test(t)) return pick(REPLIES.question);
    if (/thank|thx|merci/.test(t)) return pick(REPLIES.thanks);
    if (/^(hi|hey|hello|bonjour|yo)\b/.test(t)) return pick(REPLIES.hello);
    return pick(REPLIES.generic);
  };

  const threadFor = (number, create) => {
    const d = L.contacts.digits(number);
    let t = threads.find((x) => x.number === d);
    if (!t && create) { t = { id: "t" + L.uid(), number: d, unread: 0, msgs: [] }; threads.unshift(t); }
    return t;
  };
  const lastTime = (t) => (t.msgs.length ? t.msgs[t.msgs.length - 1].time : 0);
  let viewing = null; // number of the open conversation when the app is in front
  const typing = new Set();

  /* ---- Service ------------------------------------------------------------ */
  const svc = (L.messages = {
    threads: () => threads.slice().sort((a, b) => lastTime(b) - lastTime(a)),
    thread: (number) => threadFor(number, false),
    typing: (number) => typing.has(L.contacts.digits(number)),
    send(number, text) {
      text = String(text || "").trim();
      if (!text) return null;
      const t = threadFor(number, true);
      const m = { id: L.uid(), me: true, text, time: Date.now(), status: "sending" };
      t.msgs.push(m);
      save();
      const airplane = L.settings.get("airplane");
      setTimeout(() => {
        if (airplane || L.settings.get("airplane")) { m.status = "failed"; save(); return; }
        m.status = "sent"; save(); L.sound.play("send", "system");
        setTimeout(() => { m.status = "delivered"; save(); }, 1400);
        // Contacts in the address book write back (simulated).
        if (L.contacts.byNumber(t.number) && Math.random() < 0.85) {
          setTimeout(() => { typing.add(t.number); L.emit("messages"); }, 2600);
          setTimeout(() => {
            typing.delete(t.number);
            m.status = "read";
            svc.receive(t.number, replyFor(text));
          }, 2600 + 1800 + Math.random() * 1800);
        }
      }, 650);
      return m;
    },
    retry(number, id) {
      const t = threadFor(number, false); if (!t) return;
      const m = t.msgs.find((x) => x.id === id); if (!m) return;
      t.msgs = t.msgs.filter((x) => x !== m); save();
      svc.send(number, m.text);
    },
    receive(number, text) {
      const t = threadFor(number, true);
      t.msgs.push({ id: L.uid(), me: false, text, time: Date.now() });
      const inFront = viewing === t.number && L.am.isForeground("messages");
      if (inFront) { L.sound.play("pop", "notif"); save(); return; }
      t.unread = (t.unread || 0) + 1;
      save();
      const c = L.contacts.byNumber(t.number);
      L.notify.post({
        id: "msg-" + t.number, app: "messages", icon: "message", title: c ? c.name : L.fmt.phone(t.number),
        text: t.unread > 1 ? text + "  ·  " + t.unread + " new" : text, avatar: c ? c.name : null,
        intent: { action: "open", number: t.number },
        actions: [{ label: "Reply", intent: { action: "open", number: t.number, focus: true } }, { label: "Mark as read", run: () => svc.markRead(t.number) }],
      });
    },
    markRead(number) {
      const t = threadFor(number, false);
      if (!t) return;
      if (t.unread) { t.unread = 0; save(); }
      L.notify.cancel("msg-" + t.number);
    },
    markUnread(number) { const t = threadFor(number, false); if (t) { t.unread = Math.max(1, t.unread || 0); save(); } },
    remove(number) { threads = threads.filter((t) => t.number !== L.contacts.digits(number)); L.notify.cancel("msg-" + L.contacts.digits(number)); save(); },
    deleteMsg(number, id) { const t = threadFor(number, false); if (t) { t.msgs = t.msgs.filter((m) => m.id !== id); save(); } },
  });

  /* ---- Helpers -------------------------------------------------------------- */
  const dayLabel = (time) => {
    const d = new Date(time), today = new Date();
    if (d.toDateString() === today.toDateString()) return "Today";
    if (d.toDateString() === new Date(Date.now() - 86400e3).toDateString()) return "Yesterday";
    return L.fmt.date(d, { weekday: "long", month: "short", day: "numeric" });
  };
  const STATUS = { sending: "Sending…", sent: "Sent", delivered: "Delivered", read: "Read", failed: "Not sent · tap to retry" };
  const nameOf = (number) => L.contacts.nameFor(number);
  const avatarFor = (number, size) => { const c = L.contacts.byNumber(number); return c ? L.ui.avatar(c.name, size) : h("div.avatar", { style: { "--size": size + "px", "--hue": "#4B5670" } }, L.icon("user", Math.round(size / 2))); };

  /* ---- App ------------------------------------------------------------------ */
  L.apps.define("messages", {
    service() {
      badge();
      L.on("sim:message", () => {
        const pool = L.contacts.all();
        const c = pool[Math.floor(Math.random() * pool.length)];
        svc.receive(c.phone, pick(REPLIES.incoming));
      });
    },

    create(ctx) {
      const stack = new L.ui.Stack();
      ctx.root.appendChild(stack.el);
      let convo = null; // currently open conversation page

      /* list */
      let query = "";
      const listBody = h("div");
      const search = h("div.search-field", L.icon("search", 20), h("input", { placeholder: "Search conversations", "aria-label": "Search conversations", oninput: (e) => { query = e.target.value.trim().toLowerCase(); renderList(); } }));
      const list = L.ui.page({
        title: "Messages",
        actions: [L.ui.iconBtn("more", (e) => ctx.menu(e.currentTarget, [
          { label: "Mark all as read", icon: "check", onClick: () => threads.forEach((t) => svc.markRead(t.number)) },
          { label: "Message settings", icon: "sliders", onClick: () => ctx.launch("settings", { page: "app", app: "messages" }) },
        ]), { label: "More options" })],
        body: [search, listBody, h("div", { style: "height:96px" })],
        after: h("button.fab.wide.tap", { onclick: () => openNew(), "aria-label": "Start chat" }, L.icon("edit", 20), "Start chat"),
      });
      stack.push(list, false);

      const renderList = () => {
        L.clear(listBody);
        let ts = svc.threads();
        if (query) ts = ts.filter((t) => nameOf(t.number).toLowerCase().includes(query) || t.number.includes(query.replace(/\D/g, "") || "~") || t.msgs.some((m) => m.text.toLowerCase().includes(query)));
        if (!ts.length) { listBody.appendChild(query ? L.ui.empty("search", "No matches", "Try a name, number or word.") : L.ui.empty("message", "No conversations", "Start a chat with someone in your contacts.")); return; }
        const grp = h("div.group");
        ts.forEach((t) => {
          const last = t.msgs[t.msgs.length - 1];
          const snippet = svc.typing(t.number) ? "typing…" : last ? (last.me ? "You: " : "") + last.text : "No messages yet";
          const row = L.ui.row({
            lead: avatarFor(t.number, 44), title: nameOf(t.number), sub: snippet, cls: "thread-row" + (t.unread ? " unread" : ""),
            trail: h("span.thread-trail", last ? L.fmt.relative(last.time) : "", t.unread ? h("span.unread-dot", String(t.unread)) : null),
            onClick: () => openThread(t.number),
            onLong: (el) => ctx.menu(el, [
              t.unread ? { label: "Mark as read", icon: "check", onClick: () => svc.markRead(t.number) } : { label: "Mark as unread", icon: "message", onClick: () => svc.markUnread(t.number) },
              { label: "Call", icon: "phone", onClick: () => L.call.dial(t.number) },
              { label: "Delete conversation", icon: "trash", danger: true, onClick: () => delThread(t.number) },
            ]),
          });
          grp.appendChild(row);
        });
        listBody.appendChild(grp);
      };
      const delThread = async (number) => {
        if (await ctx.confirm("Delete conversation?", "All messages with " + nameOf(number) + " will be deleted from this phone.", "Delete", true)) {
          svc.remove(number);
          if (convo && convo.number === L.contacts.digits(number)) stack.pop();
          ctx.toast("Conversation deleted");
        }
      };

      /* conversation */
      const openThread = (number, opts = {}) => {
        number = L.contacts.digits(number);
        if (convo && convo.number === number) { if (opts.text) convo.setDraft(opts.text); if (opts.focus) convo.focus(); return; }
        stack.popToRoot();
        convo = conversation(number, opts);
        stack.push(convo, opts.animate !== false);
      };
      const conversation = (number, opts) => {
        const c = L.contacts.byNumber(number);
        const scroller = h("div.bubbles.scroll-y");
        const input = h("textarea.composer-input", { rows: 1, placeholder: "Message", "aria-label": "Message", maxlength: 1000 });
        const sendBtn = h("button.send-btn.tap", { "aria-label": "Send", disabled: true, onclick: () => doSend() }, L.icon("send", 22, { stroke: 2 }));
        const counter = h("span.composer-count");
        const composer = h("div.composer", h("div.composer-field", input, counter), sendBtn);
        const titleBtn = h("button.convo-title.tap", { onclick: () => (c ? ctx.launch("contacts", { action: "view", id: c.id }) : ctx.launch("contacts", { action: "new", number })) },
          avatarFor(number, 34), h("span", h("b", nameOf(number)), h("small", c ? L.fmt.phone(number) : "Tap to add to contacts")));
        const bar = h("header.app-bar.convo-bar",
          L.ui.iconBtn("arrow-left", () => stack.pop(), { label: "Back" }), titleBtn,
          L.ui.iconBtn("phone", () => L.call.dial(number), { label: "Call" }),
          L.ui.iconBtn("more", (e) => ctx.menu(e.currentTarget, [
            c ? { label: "View contact", icon: "contacts", onClick: () => ctx.launch("contacts", { action: "view", id: c.id }) } : { label: "Add to contacts", icon: "user-plus", onClick: () => ctx.launch("contacts", { action: "new", number }) },
            { label: "Delete conversation", icon: "trash", danger: true, onClick: () => delThread(number) },
          ]), { label: "More options" }));
        const el = h("section.page.convo", bar, scroller, composer);
        const autosize = () => { input.style.height = "auto"; input.style.height = Math.min(120, input.scrollHeight) + "px"; };
        const syncSend = () => {
          const v = input.value.trim();
          sendBtn.disabled = !v;
          counter.textContent = input.value.length > 140 ? input.value.length + "/1000" : "";
          autosize();
        };
        input.addEventListener("input", syncSend);
        input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); doSend(); } });
        const doSend = () => {
          const v = input.value.trim();
          if (!v) return;
          if (L.settings.get("airplane")) ctx.toast("Airplane mode is on. The message will fail to send.");
          svc.send(number, v);
          input.value = ""; syncSend(); input.focus();
        };
        let lastCount = -1;
        const render = () => {
          const t = svc.thread(number);
          const msgs = t ? t.msgs : [];
          const atBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 40;
          L.clear(scroller);
          if (!msgs.length) scroller.appendChild(h("div.convo-empty", avatarFor(number, 72), h("b", nameOf(number)), h("span.t-small", c ? "Say hello. Messages are simulated and never leave this browser." : L.fmt.phone(number))));
          let lastDay = "", lastMine = -1;
          msgs.forEach((m, i) => { if (m.me) lastMine = i; });
          msgs.forEach((m, i) => {
            const dl = dayLabel(m.time);
            if (dl !== lastDay) { scroller.appendChild(h("div.day-sep", dl + " · " + L.fmt.time(new Date(m.time)))); lastDay = dl; }
            const prev = msgs[i - 1], next = msgs[i + 1];
            const joinPrev = prev && prev.me === m.me && m.time - prev.time < 5 * 60e3;
            const joinNext = next && next.me === m.me && next.time - m.time < 5 * 60e3;
            const b = h("div.bubble", { class: (m.me ? "me" : "them") + (joinPrev ? " jp" : "") + (joinNext ? " jn" : "") + (m.status === "failed" ? " failed" : "") }, m.text);
            L.gesture(b, { long: () => ctx.menu(b, [
              { label: "Copy text", icon: "copy", onClick: () => { try { navigator.clipboard.writeText(m.text); } catch (e) {} ctx.toast("Copied"); } },
              { label: "Delete", icon: "trash", danger: true, onClick: () => svc.deleteMsg(number, m.id) },
            ]) });
            if (m.status === "failed") b.addEventListener("click", () => svc.retry(number, m.id));
            scroller.appendChild(b);
            if (i === lastMine && m.status) scroller.appendChild(h("div.msg-status", { class: m.status === "failed" ? "failed" : "" }, m.status === "failed" ? L.icon("info", 14, { stroke: 2 }) : null, STATUS[m.status]));
          });
          if (svc.typing(number)) scroller.appendChild(h("div.bubble.them.typing", h("i"), h("i"), h("i")));
          if (atBottom || msgs.length !== lastCount) requestAnimationFrame(() => (scroller.scrollTop = scroller.scrollHeight));
          lastCount = msgs.length;
        };
        render();
        const off = L.on("messages", render);
        const offC = L.on("contacts", () => { titleBtn.querySelector("b").textContent = nameOf(number); });
        if (opts.text) { input.value = opts.text; syncSend(); }
        return {
          el, number,
          onShow() { viewing = number; svc.markRead(number); setTimeout(() => render(), 0); if (opts.focus) setTimeout(() => input.focus(), 380); },
          onDestroy() { off(); offC(); if (viewing === number) viewing = null; if (convo && convo.number === number) convo = null; },
          setDraft(t) { input.value = t; syncSend(); },
          focus() { input.focus(); },
        };
      };

      /* new message */
      const openNew = (prefill = "") => {
        const results = h("div");
        const to = h("input.to-input", { placeholder: "Name or number", "aria-label": "To", inputmode: "text" });
        const go = (number) => { stack.pop(false); openThread(number, { focus: true, animate: false }); };
        const render = () => {
          const q = to.value.trim();
          L.clear(results);
          const d = L.contacts.digits(q);
          const rows = [];
          if (d.length >= 3 && !L.contacts.byNumber(d)) rows.push(L.ui.row({ icon: "message", hue: "var(--cobalt)", title: "Send to " + L.fmt.phone(d), onClick: () => go(d) }));
          const cs = q ? L.contacts.search(q) : L.contacts.all();
          cs.forEach((c) => rows.push(L.ui.row({ avatar: c.name, title: c.name, sub: L.fmt.phone(c.phone), onClick: () => go(c.phone) })));
          if (!rows.length) results.appendChild(L.ui.empty("contacts", "No contacts found", "Type a phone number to message someone new."));
          else results.append(h("div.section-label", q ? "Results" : "All contacts"), h("div.group", rows));
        };
        to.addEventListener("input", render);
        to.addEventListener("keydown", (e) => { if (e.key === "Enter") { const first = results.querySelector(".row"); if (first) first.click(); } });
        const pg = L.ui.page({
          title: "New message", large: false, back: () => stack.pop(),
          body: [h("label.to-field", h("span", "To"), to), results, h("div", { style: "height:24px" })],
          onShow: () => setTimeout(() => to.focus(), 360),
        });
        to.value = prefill;
        render();
        stack.push(pg);
      };

      renderList();
      L.on("messages", renderList);
      L.on("contacts", renderList);

      return {
        onIntent(intent) {
          if (!intent) return;
          if (intent.action === "open" && intent.number) openThread(intent.number, { focus: intent.focus, animate: false });
          else if (intent.action === "compose") intent.number ? openThread(intent.number, { text: intent.text, focus: true, animate: false }) : (stack.popToRoot(), openNew());
          else if (intent.action === "new") { stack.popToRoot(); openNew(); }
        },
        onResume() { if (convo) { viewing = convo.number; svc.markRead(convo.number); } },
        onPause() { viewing = null; },
        onBack() { return stack.pop(); },
      };
    },
  });
})(window.L = window.L || {});
