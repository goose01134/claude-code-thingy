/* ==========================================================================
   System services
   L.battery   -> BatteryManager / BatteryService
   L.net       -> ConnectivityManager (rules for airplane mode, hotspot)
   L.notify    -> NotificationManager
   L.contacts  -> ContactsProvider (shared by Phone, Messages, Contacts)
   ========================================================================== */
(function (L) {
  "use strict";
  const S = L.settings;

  /* ---- Battery ---------------------------------------------------------- */
  const bstore = L.data("battery");
  const b = bstore.get({ level: 0.78, charging: false });
  let warned = { 15: b.level <= 0.15, 5: b.level <= 0.05 };
  L.battery = {
    get level() { return b.level; },
    get charging() { return b.charging; },
    get pct() { return Math.round(b.level * 100); },
    setCharging(v) {
      if (b.charging === v) return;
      b.charging = v; bstore.set(b);
      if (v && L.device && L.device.state !== "off") { L.sound.play("charge", "system"); L.ui.toast("Charging · " + L.battery.pct + "%"); }
      L.emit("battery", b);
    },
    set(level) { b.level = L.clamp(level, 0, 1); bstore.set(b); warned = { 15: b.level <= 0.15, 5: b.level <= 0.05 }; L.emit("battery", b); },
    /** Rough estimate of hours left at the current drain. */
    hoursLeft() { const perHour = S.get("saver") ? 0.08 : 0.13; return b.level / perHour; },
  };
  setInterval(() => {
    const st = L.device && L.device.state;
    if (!st || st === "off" || st === "booting") { if (b.charging && b.level < 1) { b.level = Math.min(1, b.level + 0.01); bstore.set(b); L.emit("battery", b); } return; }
    const before = b.level;
    if (b.charging) b.level = Math.min(1, b.level + 0.01);
    else {
      let drain = st === "on" ? 0.01 / 40 : 0.01 / 240; // per 6 s: ~1% per 4 min screen-on
      if (S.get("saver")) drain *= 0.55;
      if (S.get("torch")) drain *= 1.6;
      b.level = Math.max(0, b.level - drain);
    }
    bstore.set(b);
    if (Math.round(before * 100) !== Math.round(b.level * 100)) L.emit("battery", b);
    if (b.charging && before < 1 && b.level >= 1) L.notify.post({ id: "battery-full", app: "settings", icon: "battery", title: "Battery full", text: "100% · unplug to save power" });
    for (const t of [15, 5]) {
      if (!b.charging && !warned[t] && b.level <= t / 100) {
        warned[t] = true;
        L.notify.post({ id: "battery-low", app: "settings", icon: "battery", title: "Battery low · " + t + "%", text: "Turn on Battery saver to keep going longer.", actions: [{ label: "Battery saver", run: () => S.set("saver", true) }] });
      }
      if (b.charging) warned[t] = b.level <= t / 100;
    }
    if (b.level <= 0 && !b.charging) L.device.shutdown(false, "Battery empty");
  }, 6000);

  /* ---- Connectivity rules ---------------------------------------------- */
  const prev = L.data("airplane-prev");
  L.on("set:airplane", (on) => {
    if (on) {
      prev.set({ wifi: S.get("wifi"), bluetooth: S.get("bluetooth"), data: S.get("data"), hotspot: S.get("hotspot") });
      S.patch({ wifi: false, bluetooth: false, data: false, hotspot: false });
    } else {
      const p = prev.get({ wifi: true, bluetooth: false, data: true, hotspot: false });
      S.patch({ wifi: p.wifi, bluetooth: p.bluetooth, data: p.data });
    }
  });
  L.on("set:hotspot", (on) => { if (on) { if (S.get("wifi")) S.set("wifi", false); if (!S.get("data")) S.set("data", true); } });
  L.on("set:wifi", (on) => { if (on && S.get("hotspot")) S.set("hotspot", false); });
  L.net = {
    wifiConnected: () => S.get("wifi") && !!S.get("wifiNet"),
    cellular: () => !S.get("airplane"),
    dataOn: () => S.get("data") && !S.get("airplane"),
    online: () => L.net.wifiConnected() || L.net.dataOn(),
  };
  L.wifiNetworks = [
    { ssid: "Maplewood-5G", level: 3, secure: true, band: "5 GHz" },
    { ssid: "Maplewood", level: 3, secure: true, band: "2.4 GHz" },
    { ssid: "TheGrindCafe-Guest", level: 2, secure: false, band: "2.4 GHz" },
    { ssid: "BELL-4417", level: 2, secure: true, band: "2.4 GHz" },
    { ssid: "rogers-B7C1", level: 1, secure: true, band: "5 GHz" },
    { ssid: "Library-Public", level: 1, secure: false, band: "2.4 GHz" },
  ];
  L.btDevices = [
    { name: "Pebble Buds", kind: "Headphones" },
    { name: "Car audio", kind: "Car" },
    { name: "Kitchen speaker", kind: "Speaker" },
  ];

  /* ---- Notifications ---------------------------------------------------- */
  let list = [];
  L.notify = {
    get list() { return list.slice(); },
    get unseen() { return list.some((n) => n.unseen); },
    post(n) {
      const appOk = (S.get("appNotif") || {})[n.app] !== false;
      if (!appOk) return null;
      n = Object.assign({}, n);
      n.id = n.id || L.uid();
      n.time = n.time || Date.now();
      const i = list.findIndex((x) => x.id === n.id);
      const isNew = i < 0;
      if (isNew) { n.unseen = !n.silent; list.unshift(n); }
      else list[i] = Object.assign({}, list[i], n);
      L.emit("notifications", list);
      if (isNew && !n.silent && !n.ongoing) {
        const dnd = S.get("dnd") && !n.priority;
        if (!dnd) { L.alert("notif"); L.emit("headsup", n); }
      }
      return n.id;
    },
    get(id) { return list.find((n) => n.id === id); },
    cancel(id) { const before = list.length; list = list.filter((n) => n.id !== id); if (list.length !== before) L.emit("notifications", list); },
    cancelWhere(fn) { list = list.filter((n) => !fn(n)); L.emit("notifications", list); },
    clearAll() { list = list.filter((n) => n.ongoing); L.emit("notifications", list); },
    markSeen() { let ch = false; list.forEach((n) => { if (n.unseen) { n.unseen = false; ch = true; } }); if (ch) L.emit("notifications", list); },
    open(id) {
      const n = list.find((x) => x.id === id);
      if (!n) return;
      if (!n.ongoing && !n.keep) L.notify.cancel(id);
      if (n.run) n.run();
      else L.am.launch(n.app, { intent: n.intent });
    },
  };

  /* ---- Contacts provider ------------------------------------------------ */
  const SAMPLE = [
    ["Amara Okafor", "4165550142", true, "amara.okafor@example.com", "Work"],
    ["Ben Tremblay", "5145550117", true, "ben.t@example.com", ""],
    ["Chloé Gagnon", "4185550163", false, "", ""],
    ["Dev Patel", "6475550198", true, "dev@example.com", "Climbing gym"],
    ["Elena Rossi", "6135550124", false, "elena.rossi@example.com", ""],
    ["Farhan Siddiqui", "9055550186", false, "", "Landlord"],
    ["Grace Liu", "6045550131", true, "grace.liu@example.com", ""],
    ["Hugo Martin", "4505550109", false, "", ""],
    ["Isla MacDonald", "9025550157", false, "isla.mac@example.com", ""],
    ["Jonah Weiss", "4165550175", false, "", ""],
    ["Kaito Sato", "7785550113", false, "kaito@example.com", ""],
    ["Lena Novak", "4035550148", false, "", ""],
    ["Mateo García", "2045550192", false, "", ""],
    ["Mom", "6135550100", true, "", "Family"],
    ["Nadia Haddad", "5145550136", false, "nadia.h@example.com", ""],
    ["Owen Clarke", "7055550120", false, "", ""],
    ["Priya Raman", "4375550181", false, "priya.r@example.com", "Book club"],
    ["Sam Whitehorse", "3065550164", false, "", ""],
  ].map(([name, phone, fav, email, note], i) => ({ id: "c" + (i + 1), name, phone, fav, email, note }));
  const cstore = L.data("contacts");
  let contacts = cstore.get(() => SAMPLE.map((c) => Object.assign({}, c)));
  const save = () => { cstore.set(contacts); L.emit("contacts", contacts); };
  const digits = (n) => String(n || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  L.contacts = {
    all: () => contacts.slice().sort((a, b) => a.name.localeCompare(b.name)),
    get: (id) => contacts.find((c) => c.id === id),
    byNumber: (num) => { const d = digits(num); return d ? contacts.find((c) => digits(c.phone) === d) : null; },
    nameFor: (num) => { const c = L.contacts.byNumber(num); return c ? c.name : L.fmt.phone(num); },
    add(c) { const n = Object.assign({ id: "c" + L.uid(), fav: false, email: "", note: "" }, c); contacts.push(n); save(); return n; },
    update(id, patch) { const c = L.contacts.get(id); if (c) { Object.assign(c, patch); save(); } return c; },
    remove(id) { contacts = contacts.filter((c) => c.id !== id); save(); },
    search(q) { q = q.toLowerCase(); const d = digits(q); return L.contacts.all().filter((c) => c.name.toLowerCase().includes(q) || (d.length > 2 && digits(c.phone).includes(d))); },
    digits,
    reset() { contacts = SAMPLE.map((c) => Object.assign({}, c)); save(); },
  };
})(window.L = window.L || {});
