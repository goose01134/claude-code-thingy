/* ==========================================================================
   Settings (Android: Settings app + SettingsProvider). Every control here
   writes to L.settings, and the shell reacts live.
   ========================================================================== */
(function (L) {
  "use strict";
  const h = L.h, S = L.settings;

  /* ---- Search index (also used by the app drawer search) ------------------ */
  const IDX = [
    ["Network & internet", "network", "wifi", "var(--cobalt)", "", "wifi mobile data airplane hotspot internet"],
    ["Wi-Fi", "wifi", "wifi", "var(--cobalt)", "Network & internet", "wireless wlan network password"],
    ["Mobile network", "mobile", "data", "var(--cobalt)", "Network & internet", "lte cellular data roaming sim carrier"],
    ["Airplane mode", "network", "airplane", "var(--cobalt)", "Network & internet", "flight offline"],
    ["Hotspot & tethering", "hotspot", "hotspot", "var(--cobalt)", "Network & internet", "tether share internet"],
    ["Bluetooth", "bluetooth", "bluetooth", "var(--lagoon)", "Connected devices", "pair headphones speaker car"],
    ["Display", "display", "display", "var(--sun)", "", "brightness theme night dark day accent colour color font timeout"],
    ["Theme", "display", "theme", "var(--sun)", "Display", "dark mode night day auto sun"],
    ["Brightness", "display", "sun", "var(--sun)", "Display", "screen light"],
    ["Screen timeout", "display", "clock", "var(--sun)", "Display", "sleep lock after"],
    ["Font size", "display", "text-size", "var(--sun)", "Display", "text bigger smaller scale"],
    ["Accent colour", "display", "palette", "var(--sun)", "Display", "color theme highlight"],
    ["Wallpaper", "wallpaper", "image", "var(--flare)", "", "background horizon live photo"],
    ["Sound & vibration", "sound", "volume", "var(--orchid)", "", "volume ringtone ringer silent vibrate touch sounds"],
    ["Ringtone", "sound", "music", "var(--orchid)", "Sound & vibration", "ring call tone"],
    ["Notifications", "notifications", "bell", "var(--flare)", "", "do not disturb dnd alerts app notifications"],
    ["Do not disturb", "notifications", "dnd", "var(--flare)", "Notifications", "quiet silence dnd"],
    ["Battery", "battery", "battery", "var(--moss)", "", "power saver usage charge"],
    ["Battery saver", "battery", "leaf", "var(--moss)", "Battery", "power saving low"],
    ["Storage", "storage", "storage", "var(--lagoon)", "", "space memory files free up"],
    ["Apps", "apps", "apps", "var(--rose)", "", "applications app info force stop clear data permissions"],
    ["Lock screen & security", "lock", "lock", "var(--slate)", "", "pin password screen lock security swipe"],
    ["Location", "location", "location", "var(--moss)", "", "gps position sun latitude"],
    ["Navigation", "navigation", "gesture", "var(--slate)", "System", "buttons keys navigation bar back home recents swap"],
    ["Accessibility", "accessibility", "accessibility", "var(--cobalt)", "", "font motion animation touch reduce"],
    ["Date & time", "datetime", "clock", "var(--slate)", "System", "24 hour clock time zone"],
    ["System", "system", "info", "var(--slate)", "", "reset update language date"],
    ["Reset options", "reset", "restart", "var(--slate)", "System", "factory reset erase restore defaults"],
    ["About phone", "about", "info", "var(--slate)", "", "model build number version hardware galaxy s4 device name"],
    ["Developer options", "developer", "code", "var(--graphite)", "System", "animation scale show touches layout bounds debugging"],
  ];
  L.settingsIndex = IDX.map(([title, page, icon, hue, path, keywords]) => ({ title, page, icon, hue, path: path ? "Settings › " + path : "Settings", keywords }))
    .filter((s) => s.page !== "developer" || S.get("devOptions"));
  L.on("set:devOptions", () => { L.settingsIndex = IDX.map(([title, page, icon, hue, path, keywords]) => ({ title, page, icon, hue, path: path ? "Settings › " + path : "Settings", keywords })).filter((s) => s.page !== "developer" || S.get("devOptions")); });

  /* ---- Battery history (sampled by the system, shown on the Battery page) - */
  const HIST = L.data("batteryhist");
  let hist = HIST.get([]);
  const sample = () => {
    if (!L.device || L.device.state === "off") return;
    const last = hist[hist.length - 1];
    if (last && Date.now() - last.t < 55e3 && Math.abs(last.v - L.battery.level) < 0.01) return;
    hist.push({ t: Date.now(), v: L.battery.level, c: L.battery.charging });
    if (hist.length > 360) hist = hist.slice(-360);
    HIST.set(hist);
  };
  L.on("battery", sample);
  L.on("minute", sample);

  /* App data namespaces, for App info › Clear data */
  const DATA_NS = { phone: ["calllog"], messages: ["messages"], contacts: ["contacts"], clock: ["alarms", "worldclocks", "clock"], calendar: ["calendar"], gallery: ["gallery"], files: ["fs"], browser: ["browser"], calculator: ["calculator"], settings: ["batteryhist"] };
  const dataSize = (id) => (DATA_NS[id] || []).reduce((a, ns) => a + (JSON.stringify(L.data(ns).get(null)) || "").length * 2, 0);
  const PERMS = {
    phone: ["Phone", "Contacts", "Call logs"], messages: ["SMS", "Contacts", "Notifications"], contacts: ["Contacts"], browser: ["Network"],
    clock: ["Alarms & reminders", "Notifications"], calendar: ["Calendar", "Notifications"], gallery: ["Photos & media"], files: ["Files & media"], calculator: [], settings: ["System settings"],
  };

  const ACCENTS = [["flare", "Flare", "#F04E23"], ["cobalt", "Cobalt", "#2F5BFF"], ["lagoon", "Lagoon", "#00908F"], ["rose", "Rose", "#E8406A"], ["sun", "Sun", "#FFB21E"]];
  const TIMEOUTS = [[15, "15 seconds"], [30, "30 seconds"], [60, "1 minute"], [120, "2 minutes"], [300, "5 minutes"], [600, "10 minutes"], [0, "Never (simulator only)"]];
  const FONT = [[0.9, "Small"], [1, "Default"], [1.12, "Large"], [1.25, "Largest"]];
  const RINGER = { sound: "Sound", vibrate: "Vibrate", silent: "Silent" };
  const ANIM = [[0, "Animation off"], [0.5, "0.5×"], [1, "1×"], [1.5, "1.5×"], [2, "2×"], [5, "5× (slow motion)"]];
  const label = (list, v) => (list.find((x) => x[0] === v) || [v, String(v)])[1];

  L.apps.define("settings", {
    create(ctx) {
      const stack = new L.ui.Stack();
      ctx.root.appendChild(stack.el);

      /* ---- helpers --------------------------------------------------------- */
      const nav = (sc, o) => {
        const row = L.ui.row({ icon: o.icon, hue: o.hue, title: o.title, sub: o.sub ? " " : null, trail: o.trail === undefined ? "chevron" : o.trail, onClick: o.onClick || (() => open(o.page, o.params)) });
        const subEl = row.querySelector(".row-sub");
        if (typeof o.sub === "function") sc.live(() => (subEl.textContent = o.sub()), o.evs);
        else if (o.sub) subEl.textContent = o.sub;
        return row;
      };
      const info = (title, sub, icon) => L.ui.row({ title, sub: sub === "" ? " " : sub, icon, iconStyle: icon ? "bare" : undefined });
      const sw = (o) => L.ui.switchRow(o);
      const note = (text) => h("p.set-note", text);
      const choose = (title, options, current, o = {}) => new Promise((resolve) => {
        let sel = current;
        const rows = options.map(([v, lab, sub]) => {
          const r = h("button.radio-row.tap", { role: "radio", "aria-checked": String(v === current), onclick: () => {
            sel = v;
            rows.forEach((x) => x.setAttribute("aria-checked", String(x === r)));
            if (o.preview) o.preview(v); else close && close(v);
          } }, h("span.radio"), h("span.radio-text", lab, sub && h("small", sub)));
          return r;
        });
        let close = null;
        ctx.dialog({
          title, body: h("div.radio-list", rows), cancelValue: undefined,
          actions: o.preview ? [{ label: "Cancel", value: undefined }, { label: "OK", onClick: () => { setTimeout(() => resolve(sel), 0); }, value: "__ok" }] : [{ label: "Cancel", value: undefined }],
          onOpen: (box, c) => { close = c; },
        }).then((v) => { if (v == null) resolve(undefined); else if (v !== "__ok") resolve(v); });
      });
      const choiceRow = (sc, o) => nav(sc, { icon: o.icon, hue: o.hue, title: o.title, sub: () => label(o.options, S.get(o.key)), trail: null,
        onClick: async () => { const v = await choose(o.title, o.options, S.get(o.key), { preview: o.preview }); if (v !== undefined) S.set(o.key, v); } });
      const sliderRow = (sc, key, icon, lab) => {
        const sl = L.ui.slider({ value: S.get(key), icon, label: lab, onInput: (v) => S.set(key, Math.round(v * 100) / 100) });
        sc.on("set:" + key, (v) => sl.set(v));
        return h("div.slider-row", h("span.slider-label", lab), sl);
      };

      /* ---- page factory ---------------------------------------------------- */
      const open = (id, params = {}, animate = true) => {
        const def = PAGES[id];
        if (!def) return;
        if (def.when && !def.when()) { ctx.toast(def.whenMsg || "Not available"); return; }
        const offs = [];
        const sc = {
          params,
          on: (ev, fn) => offs.push(L.on(ev, fn)),
          live(fn, evs = ["settings"]) { fn(); evs.forEach((e) => offs.push(L.on(e, fn))); },
        };
        const title = typeof def.title === "function" ? def.title(params) : def.title;
        const pg = L.ui.page({ title, large: def.large !== false, back: () => stack.pop(), cls: "settings-page", actions: def.actions ? def.actions(sc) : null, body: [def.build(sc), h("div", { style: "height:32px" })], subtitle: def.subtitle });
        pg.id = id;
        pg.onDestroy = () => { offs.forEach((f) => f()); pg.el.querySelectorAll(".row").forEach((n) => n._cleanup && n._cleanup()); def.destroy && def.destroy(sc); };
        stack.push(pg, animate);
        return pg;
      };

      /* ---- pages ----------------------------------------------------------- */
      const PAGES = {
        network: { title: "Network & internet", build: (sc) => [
          h("div.group",
            nav(sc, { icon: "wifi", hue: "var(--cobalt)", title: "Wi-Fi", page: "wifi", sub: () => (S.get("wifi") ? S.get("wifiNet") || "On · not connected" : "Off") }),
            nav(sc, { icon: "data", hue: "var(--cobalt)", title: "Mobile network", page: "mobile", sub: () => (S.get("airplane") ? "Unavailable in Airplane mode" : S.get("data") ? "Mobile data on · LTE" : "Mobile data off") }),
            sw({ key: "airplane", icon: "airplane", hue: "var(--slate)", title: "Airplane mode", sub: "Turns off Wi-Fi, Bluetooth and mobile radios" }),
            nav(sc, { icon: "hotspot", hue: "var(--lagoon)", title: "Hotspot & tethering", page: "hotspot", sub: () => (S.get("hotspot") ? "Hotspot on" : "Off") })),
        ] },

        wifi: { title: "Wi-Fi", build: (sc) => {
          const body = h("div");
          let scanning = true;
          setTimeout(() => { scanning = false; render(); }, 1100);
          const connect = async (n) => {
            if (n.ssid === S.get("wifiNet")) {
              const sh = ctx.sheet({ title: n.ssid, body: [
                h("div.group", { style: "margin:0 12px 12px" }, info("Status", "Connected"), info("Signal strength", ["Weak", "Fair", "Good", "Excellent"][n.level]), info("Frequency", n.band), info("Security", n.secure ? "WPA2-Personal" : "None"), info("IP address", "192.168.1.47 (simulated)")),
                h("div", { style: "padding:0 16px" }, L.ui.button("Forget network", { variant: "outline", block: true, cls: "danger-text", icon: "trash", onClick: () => { sh.close(); S.set("wifiNet", ""); ctx.toast("Forgot " + n.ssid); } })),
              ] });
              return;
            }
            if (n.secure) {
              const pw = await ctx.prompt({ title: n.ssid, label: "Password", type: "password", placeholder: "At least 8 characters", ok: "Connect", message: "Networks are simulated. Any password of 8 or more characters connects." });
              if (pw == null) return;
              if (pw.length < 8) { ctx.toast("Password must be at least 8 characters"); return; }
            }
            ctx.toast("Connecting to " + n.ssid + "…");
            setTimeout(() => { S.set("wifiNet", n.ssid); ctx.toast("Connected to " + n.ssid); }, 900);
          };
          const render = () => {
            L.clear(body);
            if (!S.get("wifi")) { body.appendChild(L.ui.empty("wifi-off", "Wi-Fi is off", S.get("airplane") ? "Airplane mode is on. You can still turn Wi-Fi on." : "Turn on Wi-Fi to see available networks.")); return; }
            const cur = L.wifiNetworks.find((n) => n.ssid === S.get("wifiNet"));
            const netRow = (n) => L.ui.row({ lead: h("span.row-icon.bare", { html: L.statusGlyph.wifi(n.level) }), title: n.ssid, sub: n === cur ? "Connected" : (n.secure ? "Secured · " : "Open · ") + n.band, trail: n === cur ? L.icon("check", 20) : n.secure ? L.icon("lock", 16) : null, onClick: () => connect(n), cls: n === cur ? "selected" : "" });
            if (cur) body.append(h("div.section-label", "Current network"), h("div.group", netRow(cur)));
            body.append(h("div.section-label", scanning ? "Scanning…" : "Available networks"), h("div.group", L.wifiNetworks.filter((n) => n !== cur).map(netRow),
              L.ui.row({ icon: "plus", iconStyle: "bare", title: "Add network", onClick: async () => { const s = await ctx.prompt({ title: "Add network", label: "Network name (SSID)", ok: "Next" }); if (s && s.trim()) connect({ ssid: s.trim(), level: 2, secure: true, band: "2.4 GHz", hidden: true }); } })));
          };
          sc.on("set:wifi", render); sc.on("set:wifiNet", render);
          render();
          return [h("div.group.master", sw({ key: "wifi", title: "Use Wi-Fi", icon: "wifi", hue: "var(--cobalt)" })), body];
        } },

        mobile: { title: "Mobile network", build: (sc) => {
          const d = L.data("mobile"), m = d.get({ roaming: false, type: "LTE" });
          const dataRow = sw({ key: "data", icon: "data", hue: "var(--cobalt)", title: "Mobile data", sub: "Use the cellular network for internet" });
          sc.live(() => dataRow.classList.toggle("disabled", !!S.get("airplane")));
          const typeRow = nav(sc, { icon: "sim", hue: "var(--slate)", title: "Preferred network type", sub: () => m.type, trail: null, onClick: async () => { const v = await choose("Preferred network type", [["LTE", "LTE / 3G / 2G (recommended)"], ["3G", "3G / 2G"], ["2G", "2G only (saves battery)"]], m.type); if (v) { m.type = v; d.set(m); L.emit("settings", {}); } } });
          return [
            S.get("airplane") ? note("Airplane mode is on. Mobile network settings are unavailable until you turn it off.") : null,
            h("div.group", dataRow,
              sw({ get: () => m.roaming, set: (v) => { m.roaming = v; d.set(m); }, icon: "globe", hue: "var(--slate)", title: "Roaming", sub: "Use mobile data when travelling abroad" }),
              typeRow),
            h("div.section-label", "SIM"),
            h("div.group", info("Carrier", "Simulated network", "sim"), info("Phone number", "Unknown (no SIM in the simulator)", "phone"), info("Model radio", "SGH-I337M · LTE bands for Canadian carriers", "info")),
            note("LUMINOS Web doesn't use a real SIM. On the Galaxy S4 these settings will control the Qualcomm modem through Android's telephony stack."),
          ];
        } },

        hotspot: { title: "Hotspot & tethering", build: (sc) => {
          const d = L.data("hotspot"), hs = d.get({ name: S.get("deviceName") + " hotspot", pass: "lumen-" + (1000 + (L.hash(S.get("deviceName")) % 9000)) });
          let show = false;
          const passRow = L.ui.row({ icon: "lock", iconStyle: "bare", title: "Password", sub: "••••••••", trail: L.ui.iconBtn("display", (e) => { e.stopPropagation(); show = !show; passRow.querySelector(".row-sub").textContent = show ? hs.pass : "••••••••"; }, { label: "Show password", cls: "sm" }),
            onClick: async () => { const v = await ctx.prompt({ title: "Hotspot password", value: hs.pass, label: "Password", ok: "Save" }); if (v != null) { if (v.length < 8) ctx.toast("Use at least 8 characters"); else { hs.pass = v; d.set(hs); passRow.querySelector(".row-sub").textContent = show ? v : "••••••••"; } } } });
          const nameRow = L.ui.row({ icon: "hotspot", iconStyle: "bare", title: "Hotspot name", sub: hs.name, onClick: async () => { const v = await ctx.prompt({ title: "Hotspot name", value: hs.name, label: "Name", ok: "Save" }); if (v && v.trim()) { hs.name = v.trim(); d.set(hs); nameRow.querySelector(".row-sub").textContent = hs.name; } } });
          const hsRow = sw({ key: "hotspot", icon: "hotspot", hue: "var(--lagoon)", title: "Wi-Fi hotspot", sub: "Share this phone's mobile data" });
          sc.live(() => hsRow.classList.toggle("disabled", !!S.get("airplane")));
          return [h("div.group", hsRow), h("div.group", nameRow, passRow, info("Connected devices", "None", "apps")), note("Turning on the hotspot turns off Wi-Fi, because the radio is used to host the network.")];
        } },

        bluetooth: { title: "Bluetooth", build: (sc) => {
          const body = h("div");
          const render = () => {
            L.clear(body);
            if (!S.get("bluetooth")) { body.appendChild(L.ui.empty("bluetooth", "Bluetooth is off", "Turn it on to connect headphones, speakers and your car.")); return; }
            const ICON = { Headphones: "music", Car: "location", Speaker: "volume" };
            body.append(h("div.section-label", "Paired devices"), h("div.group", L.btDevices.map((d) => {
              const on = S.get("btDevice") === d.name;
              return L.ui.row({ icon: ICON[d.kind] || "bluetooth", iconStyle: on ? "soft" : "bare", title: d.name, sub: on ? "Connected · " + d.kind : d.kind, trail: on ? L.icon("check", 20) : null, cls: on ? "selected" : "",
                onClick: () => { if (on) { S.set("btDevice", ""); ctx.toast("Disconnected from " + d.name); } else { ctx.toast("Connecting to " + d.name + "…"); setTimeout(() => S.set("btDevice", d.name), 800); } } });
            }), L.ui.row({ icon: "plus", iconStyle: "bare", title: "Pair new device", onClick: () => {
              const sh = ctx.sheet({ title: "Pair new device", body: [h("div.scan-row", h("span.scan-dot"), "Searching for nearby devices…")] });
              setTimeout(() => { if (sh.el.isConnected) L.clear(sh.body).append(L.ui.empty("bluetooth", "No new devices found", "Nothing is in pairing mode nearby. Bluetooth is simulated in LUMINOS Web.")); }, 2600);
            } })), h("div.section-label", "This phone"), h("div.group", nav(sc, { icon: "edit", hue: "var(--slate)", title: "Device name", sub: () => S.get("deviceName"), trail: null, onClick: rename })));
          };
          sc.on("set:bluetooth", render); sc.on("set:btDevice", render); sc.on("set:deviceName", render);
          render();
          return [h("div.group.master", sw({ key: "bluetooth", title: "Use Bluetooth", icon: "bluetooth", hue: "var(--lagoon)" })), body];
        } },

        display: { title: "Display", build: (sc) => {
          const themeSeg = L.ui.seg([{ value: "auto", label: "Auto" }, { value: "day", label: "Day" }, { value: "night", label: "Night" }], S.get("theme"), (v) => S.set("theme", v));
          const themeNote = h("p.set-note.tight");
          sc.live(() => {
            themeSeg.set(S.get("theme"));
            const sun = L.sun();
            themeNote.textContent = S.get("saver") ? "Battery saver is on, so Night is used to save power."
              : S.get("theme") === "auto" ? "Follows the sun: Day from sunrise (" + L.fmt.time(sun.rise) + ") to sunset (" + L.fmt.time(sun.set) + "), Night after dark."
              : S.get("theme") === "day" ? "Light surfaces all day." : "Deep sky surfaces. Easier on the eyes at night.";
          });
          const sw8 = h("div.swatches", ACCENTS.map(([id, name, c]) => h("button.swatch.tap", { "aria-label": name, title: name, style: { "--c": c }, onclick: () => S.set("accent", id) }, h("span"), name)));
          sc.live(() => sw8.querySelectorAll(".swatch").forEach((b, i) => b.setAttribute("aria-pressed", String(ACCENTS[i][0] === S.get("accent")))));
          const fontSeg = L.ui.seg(FONT.map(([v, l]) => ({ value: v, label: l })), S.get("textScale"), (v) => S.set("textScale", v));
          sc.on("set:textScale", (v) => fontSeg.set(v));
          return [
            h("div.section-label", "Theme"), h("div.theme-preview", ["day", "night"].map((t) => h("div", { class: "lum-" + t }, h("span", "Aa"), h("i"), h("i")))), themeSeg, themeNote,
            h("div.section-label", "Accent colour"), sw8,
            h("div.section-label", "Brightness"), h("div.group.pad", sliderRow(sc, "brightness", "sun", "Brightness")),
            h("div.section-label", "Font size"), fontSeg, h("p.set-note.tight.font-sample", "The quick brown fox jumps over the lazy dog."),
            h("div.section-label", "More"),
            h("div.group",
              choiceRow(sc, { key: "timeout", icon: "clock", hue: "var(--sun)", title: "Screen timeout", options: TIMEOUTS }),
              nav(sc, { icon: "image", hue: "var(--flare)", title: "Wallpaper", page: "wallpaper", sub: () => { const w = L.wallpapers.find((x) => x.id === S.get("wallpaper")); return w ? w.name : "Photo from Gallery"; } }),
              nav(sc, { icon: "gesture", hue: "var(--slate)", title: "Navigation", page: "navigation", sub: () => (S.get("nav") === "bar" ? "On-screen buttons" : "Hardware keys") }),
              sw({ key: "rotationLock", icon: "rotate-lock", hue: "var(--slate)", title: "Lock to portrait", sub: "LUMINOS Web always shows portrait" })),
          ];
        } },

        wallpaper: { title: "Wallpaper", build: (sc) => {
          const grid = h("div.wall-grid");
          const render = () => {
            L.clear(grid);
            const cur = S.get("wallpaper");
            L.wallpapers.forEach((w) => grid.appendChild(h("button.wall-opt.tap", { "aria-pressed": String(cur === w.id), "aria-label": w.name, onclick: () => { S.set("wallpaper", w.id); ctx.toast("Wallpaper set: " + w.name); } },
              h("span.wall-img", { style: { backgroundImage: L.svgURI(w.svg(new Date())) } }, w.live ? h("em", "Live") : null), h("span.wall-name", w.name))));
            if (String(cur).startsWith("photo:")) {
              const p = L.photoSVG(+cur.slice(6));
              grid.appendChild(h("button.wall-opt.tap", { "aria-pressed": "true", "aria-label": "Photo" }, h("span.wall-img", { style: { backgroundImage: L.svgURI(p.svg) } }), h("span.wall-name", "Your photo")));
            }
          };
          sc.on("set:wallpaper", render);
          render();
          return [note("Horizon is a living wallpaper: the sky, the sun and the moon follow the real time of day."), grid,
            h("div", { style: "padding:8px 16px" }, L.ui.button("Choose from Gallery", { variant: "tonal", block: true, icon: "image", onClick: () => ctx.launch("gallery", { action: "pick-wallpaper" }) }))];
        } },

        sound: { title: "Sound & vibration", build: (sc) => {
          const ringSeg = L.ui.seg(Object.keys(RINGER).map((k) => ({ value: k, label: RINGER[k] })), S.get("ringer"), (v) => S.set("ringer", v));
          sc.on("set:ringer", (v) => ringSeg.set(v));
          const tones = (names) => names.map((n) => [n, n]);
          return [
            h("div.section-label", "Mode"), ringSeg,
            h("div.section-label", "Volume"),
            h("div.group.pad", sliderRow(sc, "volRing", "phone", "Ringtone"), sliderRow(sc, "volMedia", "music", "Media"), sliderRow(sc, "volNotif", "bell", "Notifications"), sliderRow(sc, "volAlarm", "alarm", "Alarms"), sliderRow(sc, "volCall", "phone-in", "In-call")),
            h("div.section-label", "Tones"),
            h("div.group",
              choiceRow(sc, { key: "ringtone", icon: "music", hue: "var(--orchid)", title: "Ringtone", options: tones(L.sound.names.ringtones), preview: (v) => L.sound.play(v, "ring", 0.25) }),
              choiceRow(sc, { key: "notifSound", icon: "bell", hue: "var(--orchid)", title: "Notification sound", options: tones(L.sound.names.notifications), preview: (v) => L.sound.play(v, "notif", 0.25) }),
              sw({ key: "touchSounds", icon: "gesture", hue: "var(--slate)", title: "Touch sounds", sub: "A soft tick when you tap" }),
              L.ui.row({ icon: "vibrate", hue: "var(--slate)", title: "Test vibration", sub: "The phone frame shakes, like the S4's motor", onClick: () => L.vibrate(400) })),
            note("All sounds are synthesized live; LUMINOS Web ships no audio files."),
          ];
        } },

        notifications: { title: "Notifications", build: (sc) => {
          const per = (id) => sw({ get: () => (S.get("appNotif") || {})[id] !== false, set: (v) => S.set("appNotif", Object.assign({}, S.get("appNotif"), { [id]: v })), lead: L.ui.appTile(L.apps.get(id), 34), title: L.apps.get(id).name });
          return [
            h("div.group", sw({ key: "dnd", icon: "dnd", hue: "var(--flare)", title: "Do not disturb", sub: "Silence notifications. Alarms and calls still ring." })),
            h("div.group", choiceRow(sc, { key: "notifSound", icon: "bell", hue: "var(--orchid)", title: "Notification sound", options: L.sound.names.notifications.map((n) => [n, n]), preview: (v) => L.sound.play(v, "notif", 0.25) }),
              L.ui.row({ icon: "bell", hue: "var(--cobalt)", title: "Send a test notification", sub: "See how alerts look", onClick: () => L.notify.post({ app: "settings", icon: "bell", title: "Test notification", text: "This is how LUMINOS alerts look. Swipe it away when you're done." }) })),
            h("div.section-label", "Allow notifications from"),
            h("div.group", L.apps.list.map((a) => per(a.id))),
          ];
        } },

        battery: { title: "Battery", build: (sc) => {
          const ring = L.ui.arcRing(132, 10, L.battery.level);
          const pct = h("b"), state = h("span.t-small"), left = h("span.t-small");
          const chart = h("div.batt-chart");
          sc.live(() => {
            ring.set(L.battery.level);
            pct.textContent = L.battery.pct + "%";
            state.textContent = L.battery.charging ? (L.battery.level >= 1 ? "Fully charged" : "Charging") : "On battery";
            const hrs = L.battery.hoursLeft();
            const mins = Math.round(hrs * 60);
            left.textContent = L.battery.charging ? "Plugged in" : "About " + (mins >= 60 ? Math.floor(mins / 60) + " h " + (mins % 60) + " min" : mins + " min") + " left (estimate)";
            const pts = hist.slice(-120);
            if (pts.length < 2) { chart.innerHTML = '<p class="set-note tight">History appears after a few minutes of use.</p>'; return; }
            const t0 = pts[0].t, t1 = pts[pts.length - 1].t || t0 + 1;
            const xy = pts.map((p) => [((p.t - t0) / Math.max(1, t1 - t0)) * 320, 90 - p.v * 84]);
            const d = xy.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
            chart.innerHTML = `<svg viewBox="0 0 320 96" width="100%" height="96" preserveAspectRatio="none"><path d="${d} L320 96 L0 96Z" fill="var(--accent-soft)"/><path d="${d}" fill="none" stroke="var(--accent)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg><div class="batt-axis"><span>${L.fmt.time(new Date(t0))}</span><span>Now</span></div>`;
          }, ["battery", "settings", "minute"]);
          return [
            h("div.batt-hero", h("div.batt-ring", ring, h("div.batt-center", pct, state)), left),
            h("div.group", sw({ key: "saver", icon: "leaf", hue: "var(--moss)", title: "Battery saver", sub: "Night theme, static wallpaper, slower drain" })),
            h("div.section-label", "Level since you started"), h("div.group.pad", chart),
            h("div.section-label", "Battery"), h("div.group", info("Capacity", "2600 mAh, removable (Galaxy S4 spec)", "battery"), info("Charging", "Use the simulator panel to plug in the charger", "charging")),
          ];
        } },

        storage: { title: "Storage", build: (sc) => {
          const body = h("div");
          sc.live(() => {
            const si = L.storageInfo ? L.storageInfo() : { used: 0, total: 16e9, categories: [] };
            const cats = si.categories || [];
            L.clear(body).append(
              h("div.store-hero", h("b", L.fmt.bytes(si.used)), h("span.t-small", "used of " + L.fmt.bytes(si.total))),
              h("div.store-bar", cats.map((c) => h("i", { style: { width: Math.max(0.6, (c.bytes / si.total) * 100) + "%", background: c.color }, title: c.label }))),
              h("div.group", cats.map((c) => L.ui.row({ lead: h("span.store-dot", { style: { background: c.color } }), title: c.label, sub: c.note || null, trail: L.fmt.bytes(c.bytes), onClick: c.open ? () => c.open() : undefined })),
                L.ui.row({ lead: h("span.store-dot", { style: { background: "var(--surface-2)" } }), title: "Free", trail: L.fmt.bytes(si.total - si.used) })),
              h("div", { style: "padding:4px 16px" }, L.ui.button("Free up space in Files", { variant: "tonal", block: true, icon: "folder", onClick: () => ctx.launch("files", { path: "/" }) })),
              note("16 GB model. A microSD card slot is supported by the hardware; card storage is not simulated yet."));
          }, ["files", "settings"]);
          return body;
        } },

        apps: { title: "Apps", build: (sc) => {
          const rows = L.apps.list.map((a) => {
            const r = L.ui.row({ lead: L.ui.appTile(a, 36), title: a.name, sub: " ", trail: "chevron", onClick: () => open("app", { app: a.id }) });
            sc.live(() => { r.querySelector(".row-sub").textContent = (L.am.get(a.id) ? "Running · " : "") + L.fmt.bytes(dataSize(a.id)) + " data"; }, ["tasks", "settings"]);
            return r;
          });
          return [note("All built-in. LUMINOS ships no extra apps."), h("div.group", rows)];
        } },

        app: { title: (p) => (L.apps.get(p.app) || { name: "App" }).name, large: false, build: (sc) => {
          const a = L.apps.get(sc.params.app);
          if (!a) return L.ui.empty("info", "App not found");
          const sizeRow = info("Data", "", "storage");
          const runRow = info("Status", "", "info");
          sc.live(() => { sizeRow.querySelector(".row-sub").textContent = L.fmt.bytes(dataSize(a.id)) + " stored on this phone"; runRow.querySelector(".row-sub").textContent = L.am.get(a.id) ? "Running" : "Not running"; }, ["tasks", "settings", "messages", "contacts", "calllog", "files", "alarms", "calendar"]);
          const perms = PERMS[a.id] || [];
          return [
            h("div.app-hero", L.ui.appTile(a, 72), h("b", a.name), h("span.t-small", a.pkg + " · 1.0")),
            h("div.app-actions",
              L.ui.button("Open", { variant: "tonal", icon: "external", onClick: () => ctx.launch(a.id) }),
              L.ui.button("Force stop", { variant: "outline", icon: "stop", disabled: a.id === "settings", onClick: async () => { if (!L.am.get(a.id)) { ctx.toast(a.name + " isn't running"); return; } if (await ctx.confirm("Force stop?", "If you force stop an app, unsaved changes in it may be lost.", "Force stop", true)) { L.am.kill(a.id); ctx.toast(a.name + " stopped"); } } })),
            h("div.group", runRow, sizeRow,
              sw({ get: () => (S.get("appNotif") || {})[a.id] !== false, set: (v) => S.set("appNotif", Object.assign({}, S.get("appNotif"), { [a.id]: v })), icon: "bell", hue: "var(--flare)", title: "Notifications" }),
              info("Permissions", perms.length ? perms.join(", ") : "No permissions", "shield")),
            a.id !== "settings" ? h("div", { style: "padding:4px 16px" }, L.ui.button("Clear data", { variant: "outline", block: true, cls: "danger-text", icon: "trash", onClick: async () => {
              if (!(await ctx.confirm("Clear " + a.name + " data?", "All of this app's data will be deleted and its samples restored. This can't be undone.", "Clear data", true))) return;
              L.am.kill(a.id);
              if (a.clearData) a.clearData(); else (DATA_NS[a.id] || []).forEach((ns) => L.data.clear(ns));
              L.emit("settings", {});
              ctx.toast(a.name + " data cleared");
            } })) : null,
          ];
        } },

        lock: { title: "Lock screen & security", build: (sc) => {
          const typeRow = nav(sc, { icon: "lock", hue: "var(--slate)", title: "Screen lock", sub: () => ({ none: "None", swipe: "Swipe", pin: "PIN" })[S.get("lockType")], trail: null, onClick: async () => {
            const cur = S.get("lockType");
            if (cur === "pin" && !(await verifyPin())) return;
            const v = await choose("Screen lock", [["none", "None", "No lock screen"], ["swipe", "Swipe", "Swipe up to unlock"], ["pin", "PIN", "4 to 8 digits"]], cur);
            if (v === undefined || v === cur && v !== "pin") return;
            if (v === "pin") { const pin = await newPin(); if (!pin) return; S.patch({ pin, lockType: "pin" }); ctx.toast("PIN set"); }
            else { S.patch({ lockType: v, pin: "" }); ctx.toast(v === "none" ? "Screen lock turned off" : "Swipe to unlock"); }
          } });
          return [
            h("div.group", typeRow,
              L.ui.row({ icon: "lock", iconStyle: "soft", title: "Lock now", sub: "Same as a short press of the power key", onClick: () => L.device.sleep() })),
            note("PINs are stored only in this browser and are for prototyping. They aren't a security feature of LUMINOS Web."),
          ];
        } },

        location: { title: "Location", build: () => [
          h("div.group", sw({ key: "location", icon: "location", hue: "var(--moss)", title: "Use location" })),
          h("div.section-label", "How LUMINOS uses location"),
          h("div.group", info("Sun model", "Horizon wallpaper and the Auto theme calculate sunrise and sunset for 45° N (Ottawa, Montréal)", "sun")),
          note("LUMINOS Web never asks your browser for your real location. On the phone, location will use the S4's GPS/GLONASS receiver."),
        ] },

        navigation: { title: "Navigation", build: (sc) => {
          const seg = L.ui.seg([{ value: "keys", label: "Hardware keys" }, { value: "bar", label: "On-screen" }], S.get("nav"), (v) => S.set("nav", v));
          sc.on("set:nav", (v) => seg.set(v));
          const swapRow = sw({ key: "swapKeys", icon: "gesture", hue: "var(--slate)", title: "Swap back and menu keys", sub: "Back on the left, Recents on the right" });
          sc.live(() => swapRow.classList.toggle("disabled", S.get("nav") === "bar"));
          return [
            h("div.section-label", "Buttons"), seg,
            note("The Galaxy S4 has a physical Home key and two capacitive keys. LUMINOS maps the left key to Recents and the right key to Back. On narrow screens the simulator always shows on-screen buttons."),
            h("div.group", swapRow),
            h("div.section-label", "Gestures"),
            h("div.group", info("Open notifications", "Swipe down from the top edge", "arrow-down"), info("All apps", "Swipe up on the home screen", "arrow-up"), info("Recents", "Hold Home, or press the Recents key", "nav-recents"), info("Power menu", "Hold the power key", "power"), info("Back", "Esc on your keyboard also works", "nav-back")),
          ];
        } },

        accessibility: { title: "Accessibility", build: (sc) => {
          const fontSeg = L.ui.seg(FONT.map(([v, l]) => ({ value: v, label: l })), S.get("textScale"), (v) => S.set("textScale", v));
          sc.on("set:textScale", (v) => fontSeg.set(v));
          return [
            h("div.section-label", "Text"), fontSeg, h("p.set-note.tight.font-sample", "Text in every app follows this size."),
            h("div.section-label", "Interaction"),
            h("div.group",
              sw({ key: "reduceMotion", icon: "accessibility", hue: "var(--cobalt)", title: "Reduce motion", sub: "Turn off animations and decorative movement" }),
              sw({ key: "touchSounds", icon: "volume", hue: "var(--slate)", title: "Touch sounds" }),
              sw({ key: "showTouches", icon: "gesture", hue: "var(--slate)", title: "Show taps", sub: "A dot follows your finger, for demos and recordings" })),
          ];
        } },

        datetime: { title: "Date & time", build: (sc) => {
          const now = info("Current time", "");
          sc.live(() => (now.querySelector(".row-sub").textContent = L.fmt.date(new Date(), { weekday: "long", year: "numeric", month: "long", day: "numeric" }) + " · " + L.fmt.time()), ["minute", "settings"]);
          let tz = "Local time";
          try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || tz; } catch (e) {}
          return [h("div.group", sw({ key: "use24h", icon: "clock", hue: "var(--slate)", title: "Use 24-hour format", sub: "13:00 instead of 1:00 PM" }), now, info("Time zone", tz), info("Automatic time", "Taken from this computer's clock"))];
        } },

        system: { title: "System", build: (sc) => [
          h("div.group",
            nav(sc, { icon: "clock", hue: "var(--slate)", title: "Date & time", page: "datetime", sub: () => (S.get("use24h") ? "24-hour" : "12-hour") }),
            nav(sc, { icon: "gesture", hue: "var(--slate)", title: "Navigation", page: "navigation" }),
            info("Languages", "English (Canada). More languages come with the firmware.", "globe"),
            L.ui.row({ icon: "refresh", hue: "var(--slate)", title: "System update", sub: "LUMINOS 0.1 · reference build", onClick: () => ctx.dialog({ title: "System update", body: "You're on the browser reference build. Firmware updates will arrive with the real Galaxy S4 build. Over-the-air updates are part of the firmware roadmap." }) }),
            nav(sc, { icon: "code", hue: "var(--graphite)", title: "Developer options", page: "developer", sub: () => (S.get("devOptions") ? "On" : "Tap Build number 7 times in About phone"), trail: undefined }),
            nav(sc, { icon: "restart", hue: "var(--danger)", title: "Reset options", page: "reset" })),
        ] },

        reset: { title: "Reset options", build: () => [
          h("div.group",
            L.ui.row({ icon: "sliders", hue: "var(--slate)", title: "Reset settings", sub: "Put every setting back to its default. Your data stays.", onClick: async () => {
              if (await ctx.confirm("Reset all settings?", "Display, sound, network and other settings go back to their defaults. Messages, contacts and files are kept.", "Reset", true)) { S.reset(); ctx.toast("Settings reset"); }
            } }),
            L.ui.row({ icon: "trash", hue: "var(--danger)", title: "Erase all data (factory reset)", sub: "Deletes everything and restarts the phone", onClick: async () => {
              if (!(await ctx.confirm("Erase everything?", "All contacts, messages, photos, files, alarms and settings in LUMINOS Web will be deleted. The phone restarts as new. This can't be undone.", "Erase", true))) return;
              L.device.shutdown(false, "Erasing…").then(() => { L.factoryReset(); location.reload(); });
            } })),
          note("This only affects the simulator's data in this browser. Nothing on your computer is touched."),
        ] },

        about: { title: "About phone", build: (sc) => {
          let taps = 0;
          const build = L.ui.row({ title: "Build number", sub: "LUMINOS 0.1 · LMW-REF-001", onClick: () => {
            if (S.get("devOptions")) { ctx.toast("Developer options are already on"); return; }
            taps++;
            if (taps >= 7) { S.set("devOptions", true); ctx.toast("You're now a developer!"); }
            else if (taps >= 3) ctx.toast((7 - taps) + (7 - taps === 1 ? " step" : " steps") + " away from being a developer");
          } });
          return [
            h("div.about-hero", L.logo(56, { ink: "currentColor" }), h("b", "LUMINOS"), h("span.t-small", "Version 0.1 · Web reference build")),
            h("div.group", nav(sc, { icon: "edit", hue: "var(--slate)", title: "Device name", sub: () => S.get("deviceName"), trail: null, onClick: rename }),
              info("Model", "Samsung Galaxy S4 · SGH-I337M (Canada)")),
            h("div.section-label", "Hardware"),
            h("div.group",
              info("Processor", "Qualcomm Snapdragon 600 (APQ8064T), quad-core Krait 300 at 1.9 GHz"),
              info("Graphics", "Adreno 320"),
              info("Memory", "2 GB RAM · 16 GB storage + microSD"),
              info("Display", "5.0″ Super AMOLED, 1080 × 1920, 441 ppi"),
              info("Cameras", "13 MP rear · 2 MP front"),
              info("Battery", "2600 mAh, removable")),
            h("div.section-label", "Software"),
            h("div.group",
              info("Android base", "To be decided. The firmware milestone is paused; see docs/DECISIONS.md"),
              info("Simulator", "360 × 640 dp at xxhdpi (×3) = 1080 × 1920 px"),
              build,
              L.ui.row({ title: "Open source licences", sub: "Fonts: Sora and Manrope (SIL Open Font Licence 1.1)", onClick: () => ctx.dialog({ title: "Licences", body: [h("p", "Sora: Copyright the Sora Project Authors. Manrope: Copyright the Manrope Project Authors. Both are licensed under the SIL Open Font License 1.1, included in assets/fonts."), h("p", "Icons, wallpapers, sounds and code are original to LUMINOS.")] }) })),
          ];
        } },

        developer: { title: "Developer options", when: () => S.get("devOptions"), whenMsg: "Tap Build number 7 times in About phone first", build: (sc) => {
          const master = sw({ key: "devOptions", icon: "code", hue: "var(--graphite)", title: "Use developer options" });
          sc.on("set:devOptions", (v) => { if (!v) { stack.pop(); ctx.toast("Developer options turned off"); } });
          const tasks = h("div.group");
          sc.live(() => {
            L.clear(tasks);
            if (!L.am.tasks.length) { tasks.appendChild(info("Running apps", "None")); return; }
            L.am.tasks.slice().reverse().forEach((t) => tasks.appendChild(L.ui.row({ lead: L.ui.appTile(t.app, 32), title: t.app.name, sub: "Started " + L.fmt.relative(t.created), trail: t.id === "settings" ? null : L.ui.button("Stop", { variant: "text", onClick: (e) => { e.stopPropagation(); L.am.kill(t.id); } }) })));
          }, ["tasks"]);
          return [
            h("div.group.master", master),
            h("div.section-label", "Drawing"),
            h("div.group",
              choiceRow(sc, { key: "animScale", icon: "play", hue: "var(--graphite)", title: "Animation scale", options: ANIM }),
              sw({ key: "showTouches", icon: "gesture", hue: "var(--graphite)", title: "Show taps" }),
              sw({ key: "layoutBounds", icon: "grid", hue: "var(--graphite)", title: "Show layout bounds", sub: "Outline every view, as on Android" })),
            h("div.section-label", "Startup"),
            h("div.group", sw({ key: "skipBoot", icon: "power", hue: "var(--graphite)", title: "Skip boot animation" })),
            h("div.section-label", "Running apps"), tasks,
          ];
        } },
      };

      /* PIN helpers */
      const askPin = (title, message) => ctx.prompt({ title, label: "PIN", type: "password", placeholder: "4 to 8 digits", message, ok: "Continue" });
      const newPin = async () => {
        const a = await askPin("Choose a PIN");
        if (a == null) return null;
        if (!/^\d{4,8}$/.test(a)) { ctx.toast("A PIN must be 4 to 8 digits"); return null; }
        const b = await askPin("Confirm your PIN", "Enter the same PIN again.");
        if (b == null) return null;
        if (a !== b) { ctx.toast("PINs didn't match. Try again."); return null; }
        return a;
      };
      const verifyPin = async () => {
        const v = await askPin("Enter your current PIN");
        if (v == null) return false;
        if (v !== S.get("pin")) { ctx.toast("Wrong PIN"); return false; }
        return true;
      };
      const rename = async () => {
        const v = await ctx.prompt({ title: "Device name", value: S.get("deviceName"), label: "Name", ok: "Rename", message: "Shown to Bluetooth devices and on your hotspot." });
        if (v && v.trim()) S.set("deviceName", v.trim().slice(0, 32));
      };

      /* ---- root ------------------------------------------------------------ */
      const rootOffs = [];
      const rsc = { params: {}, on: (e, f) => rootOffs.push(L.on(e, f)), live(fn, evs = ["settings"]) { fn(); evs.forEach((e) => rootOffs.push(L.on(e, fn))); } };
      const results = h("div");
      const groups = h("div");
      const search = h("input", { placeholder: "Search settings", "aria-label": "Search settings", oninput: () => renderSearch() });
      const renderSearch = () => {
        const q = search.value.trim().toLowerCase();
        groups.hidden = !!q;
        L.clear(results);
        if (!q) return;
        const hits = L.settingsIndex.filter((s) => (s.title + " " + s.keywords + " " + s.path).toLowerCase().includes(q));
        if (!hits.length) { results.appendChild(L.ui.empty("search", "No results", "Try “wifi”, “dark” or “pin”.")); return; }
        results.appendChild(h("div.group", hits.map((s) => L.ui.row({ icon: s.icon, hue: s.hue, title: s.title, sub: s.path, onClick: () => open(s.page) }))));
      };
      const card = h("button.device-card.tap", { onclick: () => open("about") }, h("span.dc-logo", L.logo(30, { ink: "#fff" })), h("span.dc-text", h("b"), h("small", "LUMINOS 0.1 · Galaxy S4")), L.icon("chevron-right", 20));
      rsc.live(() => (card.querySelector("b").textContent = S.get("deviceName")));
      const devRow = nav(rsc, { icon: "code", hue: "var(--graphite)", title: "Developer options", page: "developer" });
      rsc.live(() => (devRow.hidden = !S.get("devOptions")));
      groups.append(
        h("div.group",
          nav(rsc, { icon: "wifi", hue: "var(--cobalt)", title: "Network & internet", page: "network", sub: () => [S.get("airplane") ? "Airplane mode" : L.net.wifiConnected() ? S.get("wifiNet") : S.get("wifi") ? "Wi-Fi on" : "Wi-Fi off", S.get("hotspot") ? "Hotspot" : !S.get("airplane") && S.get("data") ? "Mobile data" : null].filter(Boolean).join(" · ") }),
          nav(rsc, { icon: "bluetooth", hue: "var(--lagoon)", title: "Bluetooth", page: "bluetooth", sub: () => (S.get("bluetooth") ? S.get("btDevice") ? "Connected to " + S.get("btDevice") : "On" : "Off") })),
        h("div.group",
          nav(rsc, { icon: "display", hue: "var(--sun)", title: "Display", page: "display", sub: () => "Theme: " + ({ auto: "Auto (follows the sun)", day: "Day", night: "Night" })[S.get("theme")] }),
          nav(rsc, { icon: "image", hue: "var(--flare)", title: "Wallpaper", page: "wallpaper", sub: () => { const w = L.wallpapers.find((x) => x.id === S.get("wallpaper")); return w ? w.name : "Photo"; } }),
          nav(rsc, { icon: "volume", hue: "var(--orchid)", title: "Sound & vibration", page: "sound", sub: () => RINGER[S.get("ringer")] + " · " + S.get("ringtone") }),
          nav(rsc, { icon: "bell", hue: "var(--flare)", title: "Notifications", page: "notifications", sub: () => (S.get("dnd") ? "Do not disturb is on" : "All apps allowed") })),
        h("div.group",
          nav(rsc, { icon: "battery", hue: "var(--moss)", title: "Battery", page: "battery", sub: () => L.battery.pct + "%" + (L.battery.charging ? " · charging" : S.get("saver") ? " · saver on" : ""), evs: ["settings", "battery"] }),
          nav(rsc, { icon: "storage", hue: "var(--lagoon)", title: "Storage", page: "storage", sub: () => { const si = L.storageInfo ? L.storageInfo() : null; return si ? L.fmt.bytes(si.used) + " of " + L.fmt.bytes(si.total) + " used" : ""; }, evs: ["settings", "files"] }),
          nav(rsc, { icon: "apps", hue: "var(--rose)", title: "Apps", page: "apps", sub: "10 built-in apps" })),
        h("div.group",
          nav(rsc, { icon: "lock", hue: "var(--slate)", title: "Lock screen & security", page: "lock", sub: () => ({ none: "None", swipe: "Swipe", pin: "PIN" })[S.get("lockType")] }),
          nav(rsc, { icon: "location", hue: "var(--moss)", title: "Location", page: "location", sub: () => (S.get("location") ? "On" : "Off") }),
          nav(rsc, { icon: "accessibility", hue: "var(--cobalt)", title: "Accessibility", page: "accessibility", sub: "Text size, motion, touch" })),
        h("div.group",
          nav(rsc, { icon: "info", hue: "var(--slate)", title: "System", page: "system", sub: "Date & time, navigation, reset" }),
          devRow,
          nav(rsc, { icon: "info", hue: "var(--slate)", title: "About phone", page: "about", sub: "Galaxy S4 · SGH-I337M" })));
      const root = L.ui.page({ title: "Settings", body: [card, h("div.search-field", L.icon("search", 20), search), results, groups, h("div", { style: "height:24px" })] });
      stack.push(root, false);

      return {
        onIntent(intent) {
          if (!intent || !intent.page) return;
          let id = intent.page === "apps" && intent.app ? "app" : intent.page;
          if (!PAGES[id]) return;
          stack.popToRoot();
          search.value = ""; renderSearch();
          if (id === "app") open("app", { app: intent.app }, false);
          else open(id, {}, false);
        },
        onBack() { if (search.value && stack.depth === 1) { search.value = ""; renderSearch(); return true; } return stack.pop(); },
        onDestroy() { rootOffs.forEach((f) => f()); },
      };
    },
  });
})(window.L = window.L || {});
