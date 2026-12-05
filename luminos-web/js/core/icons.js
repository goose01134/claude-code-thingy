/* ==========================================================================
   LUMINOS icon set
   24 x 24 dp grid, 1.8 dp stroke, round caps and joins, optical padding 2 dp.
   Every icon is original and exportable 1:1 as an Android VectorDrawable.
   ========================================================================== */
(function (L) {
  "use strict";
  const D = (s) => s; // marker for readability

  const ICONS = {
    "arrow-left": D('<path d="M19 12H5M11 6l-6 6 6 6"/>'),
    "arrow-right": D('<path d="M5 12h14M13 6l6 6-6 6"/>'),
    "arrow-up": D('<path d="M12 19V5M6 11l6-6 6 6"/>'),
    "arrow-down": D('<path d="M12 5v14M6 13l6 6 6-6"/>'),
    "chevron-left": D('<path d="M14.5 5.5L8 12l6.5 6.5"/>'),
    "chevron-right": D('<path d="M9.5 5.5L16 12l-6.5 6.5"/>'),
    "chevron-down": D('<path d="M5.5 9.5L12 16l6.5-6.5"/>'),
    "chevron-up": D('<path d="M5.5 14.5L12 8l6.5 6.5"/>'),
    close: D('<path d="M6 6l12 12M18 6L6 18"/>'),
    plus: D('<path d="M12 5v14M5 12h14"/>'),
    minus: D('<path d="M5 12h14"/>'),
    check: D('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    "check-circle": D('<circle cx="12" cy="12" r="8.5"/><path d="M8 12.3l2.8 2.7L16 9.5"/>'),
    more: D('<circle cx="12" cy="5.5" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="18.5" r="1.6" fill="currentColor" stroke="none"/>'),
    search: D('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'),

    /* navigation: home is the LUMINOS mark (sun over horizon) */
    "nav-back": D('<path d="M15.5 5.5L9 12l6.5 6.5"/>'),
    "nav-home": D('<path d="M5.5 16a6.5 6.5 0 0 1 13 0"/><path d="M3.5 19.5h17"/>'),
    "nav-recents": D('<rect x="5" y="7" width="10" height="12.5" rx="2.5"/><path d="M9 4h7.5A2.5 2.5 0 0 1 19 6.5V16"/>'),
    "hw-menu": D('<rect x="4.5" y="5.5" width="15" height="13" rx="2"/><path d="M8 9.5h8M8 12h8M8 14.5h8"/>'),
    "hw-back": D('<path d="M9 6L5 10l4 4"/><path d="M5 10h9.5a4.5 4.5 0 0 1 0 9H11"/>'),

    /* connectivity & quick settings */
    wifi: D('<path d="M2.5 9a14 14 0 0 1 19 0"/><path d="M5.5 12.3a9.5 9.5 0 0 1 13 0"/><path d="M8.6 15.5a5 5 0 0 1 6.8 0"/><circle cx="12" cy="18.8" r="1.3" fill="currentColor" stroke="none"/>'),
    "wifi-off": D('<path d="M2.5 9a14 14 0 0 1 5-3M11 4.6a14 14 0 0 1 10.5 4.4"/><path d="M5.5 12.3a9.5 9.5 0 0 1 3.3-2M15 10.5a9.5 9.5 0 0 1 3.5 1.8"/><path d="M8.6 15.5a5 5 0 0 1 6.8 0"/><path d="M3.5 3.5l17 17"/>'),
    bluetooth: D('<path d="M7 7.5l10 9-5 4.5V3l5 4.5-10 9"/>'),
    airplane: D('<path d="M10.5 4c0-1 .7-1.8 1.5-1.8s1.5.8 1.5 1.8V9l7.5 4.5v2L13.5 13v4.6l2.5 2V21L12 20l-4 1v-1.4l2.5-2V13L3 15.5v-2L10.5 9z"/>'),
    data: D('<path d="M8 19V5M4.5 8.5L8 5l3.5 3.5"/><path d="M16 5v14M12.5 15.5L16 19l3.5-3.5"/>'),
    torch: D('<path d="M8 3h8v4l-2 4v10h-4V11L8 7z"/><path d="M8 7h8M12 14v2"/>'),
    dnd: D('<circle cx="12" cy="12" r="8.5"/><path d="M8 12h8"/>'),
    moon: D('<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>'),
    sun: D('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>'),
    theme: D('<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor"/>'),
    leaf: D('<path d="M5 19c0-8 5-13 14-14 0 9-5 14-13 14z"/><path d="M5 19l7-7"/>'),
    rotate: D('<path d="M4.5 12a7.5 7.5 0 0 1 13-5.1L19.5 9"/><path d="M19.5 4v5h-5"/><path d="M19.5 12a7.5 7.5 0 0 1-13 5.1L4.5 15"/><path d="M4.5 20v-5h5"/>'),
    "rotate-lock": D('<rect x="7" y="3.5" width="10" height="17" rx="2.5"/><path d="M10 11.5h4v3.5h-4zM10.7 11.5v-1a1.3 1.3 0 0 1 2.6 0v1"/>'),
    location: D('<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>'),
    hotspot: D('<circle cx="12" cy="12" r="1.8"/><path d="M8.3 15.7a5.2 5.2 0 0 1 0-7.4M15.7 8.3a5.2 5.2 0 0 1 0 7.4M5.5 18.5a9.2 9.2 0 0 1 0-13M18.5 5.5a9.2 9.2 0 0 1 0 13"/>'),
    bell: D('<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>'),
    "bell-off": D('<path d="M6 16.5V11a6 6 0 0 1 .7-2.8M9 5.8A6 6 0 0 1 18 11v4"/><path d="M4.5 18.5h11M10 20.5a2 2 0 0 0 4 0"/><path d="M3.5 3.5l17 17"/>'),
    vibrate: D('<rect x="8" y="4" width="8" height="16" rx="2"/><path d="M4.5 8v8M2 10v4M19.5 8v8M22 10v4"/>'),
    volume: D('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>'),
    "volume-off": D('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
    music: D('<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>'),
    charging: D('<path d="M13 2.5L5.5 13.5H11l-1 8 7.5-11H12z"/>'),

    /* system */
    sliders: D('<path d="M4 7h9M18 7h2M4 17h2M11 17h9"/><circle cx="15.5" cy="7" r="2.4"/><circle cx="8.5" cy="17" r="2.4"/>'),
    power: D('<path d="M12 3.5v8"/><path d="M7 6.5a7.5 7.5 0 1 0 10 0"/>'),
    restart: D('<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4v4.5H15"/>'),
    lock: D('<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>'),
    unlock: D('<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 7.6-1.7"/>'),
    info: D('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8h.01"/>'),
    shield: D('<path d="M12 3l7.5 3v5.5c0 4.5-3 8-7.5 9.5-4.5-1.5-7.5-5-7.5-9.5V6z"/>'),
    palette: D('<path d="M12 3.5a8.5 8.5 0 0 0 0 17c1.4 0 2-1 1.6-2.1-.5-1.3.3-2.4 1.6-2.4h1.8a3.5 3.5 0 0 0 3.5-3.5c0-5-3.8-9-8.5-9z"/><circle cx="7.8" cy="11" r="1.1" fill="currentColor" stroke="none"/><circle cx="10.5" cy="7.3" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="7.8" r="1.1" fill="currentColor" stroke="none"/>'),
    "text-size": D('<path d="M3.5 18L8 6l4.5 12M5.1 14h5.8"/><path d="M14.5 18l3-8 3 8M15.4 15.5h4.2"/>'),
    display: D('<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>'),
    storage: D('<path d="M4 7c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z"/><path d="M4 7v10c0 1.7 3.6 3 8 3s8-1.3 8-3V7M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>'),
    battery: D('<rect x="7" y="4.5" width="10" height="16.5" rx="2.5"/><path d="M10 2.5h4M12.5 9L10 13.5h4L11.5 18"/>'),
    gesture: D('<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10 18h4M9.5 10L12 7.5l2.5 2.5"/>'),
    code: D('<path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5M13.5 4.5l-3 15"/>'),
    accessibility: D('<circle cx="12" cy="4.8" r="1.8"/><path d="M5 8.5l7 1.5 7-1.5M12 10v4.5l-3 6M12 14.5l3 6"/>'),
    sim: D('<path d="M6.5 3.5h7.5l4 4v13h-11.5z"/><rect x="9" y="11" width="6" height="6.5" rx="1"/>'),
    emergency: D('<path d="M12 3.5l9 16H3z"/><path d="M12 10v4.5M12 17.5h.01"/>'),
    apps: D('<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>'),
    history: D('<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9"/><path d="M4.5 4.5V9H9"/><path d="M12 8v4.5l3 1.8"/>'),

    /* communication */
    phone: D('<path d="M6.5 3.5h3l1.5 4.5-2 1.5a11 11 0 0 0 5.5 5.5l1.5-2 4.5 1.5v3a2 2 0 0 1-2 2A16.5 16.5 0 0 1 4.5 5.5a2 2 0 0 1 2-2z"/>'),
    "phone-end": D('<g transform="rotate(135 12 12)"><path d="M6.5 3.5h3l1.5 4.5-2 1.5a11 11 0 0 0 5.5 5.5l1.5-2 4.5 1.5v3a2 2 0 0 1-2 2A16.5 16.5 0 0 1 4.5 5.5a2 2 0 0 1 2-2z"/></g>'),
    "phone-in": D('<path d="M6.5 3.5h3l1.5 4.5-2 1.5a11 11 0 0 0 5.5 5.5l1.5-2 4.5 1.5v3a2 2 0 0 1-2 2A16.5 16.5 0 0 1 4.5 5.5a2 2 0 0 1 2-2z"/><path d="M20 4l-5 5M15 5v4h4"/>'),
    "phone-out": D('<path d="M6.5 3.5h3l1.5 4.5-2 1.5a11 11 0 0 0 5.5 5.5l1.5-2 4.5 1.5v3a2 2 0 0 1-2 2A16.5 16.5 0 0 1 4.5 5.5a2 2 0 0 1 2-2z"/><path d="M15 9l5-5M16 4h4v4"/>'),
    "phone-missed": D('<path d="M6.5 3.5h3l1.5 4.5-2 1.5a11 11 0 0 0 5.5 5.5l1.5-2 4.5 1.5v3a2 2 0 0 1-2 2A16.5 16.5 0 0 1 4.5 5.5a2 2 0 0 1 2-2z"/><path d="M15 4l5 5M20 4l-5 5"/>'),
    message: D('<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 3.5V17A2.5 2.5 0 0 1 4 14.5z"/>'),
    send: D('<path d="M4 12L20 4.5 16.5 20l-4-6.5z"/><path d="M12.5 13.5L20 4.5"/>'),
    user: D('<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>'),
    "user-plus": D('<circle cx="10" cy="8.5" r="3.8"/><path d="M3 20a7 7 0 0 1 14 0"/><path d="M19 7v6M16 10h6"/>'),
    contacts: D('<rect x="5" y="3.5" width="14" height="17" rx="2.5"/><circle cx="12" cy="10" r="2.6"/><path d="M8 16.5a4 4 0 0 1 8 0"/>'),
    mic: D('<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>'),
    "mic-off": D('<path d="M15 10.5V6.5a3 3 0 0 0-5.6-1.5M9 9v2.5a3 3 0 0 0 4.6 2.5"/><path d="M5.5 11.5a6.5 6.5 0 0 0 10.4 5.2M18.5 11.5a6.5 6.5 0 0 1-.6 2.7M12 18v3M3.5 3.5l17 17"/>'),
    keypad: D('<path d="M7 5h.01M12 5h.01M17 5h.01M7 10h.01M12 10h.01M17 10h.01M7 15h.01M12 15h.01M17 15h.01M12 20h.01" stroke-width="2.8"/>'),
    backspace: D('<path d="M9 5.5h10.5a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5H9L3 12z"/><path d="M11.5 9.5l5 5M16.5 9.5l-5 5"/>'),
    video: D('<rect x="3" y="6.5" width="12.5" height="11" rx="2.5"/><path d="M15.5 10.5l5.5-3v9l-5.5-3"/>'),

    /* apps & content */
    calculator: D('<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8 7h8"/><path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01M8.5 15h.01M12 15h.01M15.5 15h.01M8.5 18h.01M12 18h.01M15.5 18h.01" stroke-width="2.4"/>'),
    clock: D('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>'),
    alarm: D('<circle cx="12" cy="13" r="7"/><path d="M12 9.5V13l2.5 1.5"/><path d="M4 6l3-2.5M20 6l-3-2.5"/>'),
    timer: D('<circle cx="12" cy="13.5" r="7"/><path d="M12 13.5V10M9.5 2.5h5M12 2.5v4"/>'),
    stopwatch: D('<circle cx="12" cy="13.5" r="7"/><path d="M12 13.5l3-3M10 2.5h4M18.5 6.5l1.5-1.5"/>'),
    globe: D('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M12 3.5c2.5 2.5 3.5 5.5 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.5-3.5-8.5s1-6 3.5-8.5z"/>'),
    calendar: D('<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 9.5h16M8.5 3v4M15.5 3v4"/>'),
    image: D('<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4.5 3.5 3 3-2.5L20 17"/>'),
    folder: D('<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>'),
    "folder-plus": D('<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><path d="M12 10.5v6M9 13.5h6"/>'),
    file: D('<path d="M6.5 3.5h7l4.5 4.5v12.5h-11.5z"/><path d="M13.5 3.5V8H18"/>'),
    "file-text": D('<path d="M6.5 3.5h7l4.5 4.5v12.5h-11.5z"/><path d="M13.5 3.5V8H18M9 12.5h6M9 16h6"/>'),
    "file-plus": D('<path d="M6.5 3.5h7l4.5 4.5v12.5h-11.5z"/><path d="M13.5 3.5V8H18M12 11v6M9 14h6"/>'),
    star: D('<path d="M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.6L12 16.7l-5.1 2.7 1-5.6-4.1-4 5.7-.8z"/>'),
    heart: D('<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z"/>'),
    trash: D('<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/><path d="M10 11v5.5M14 11v5.5"/>'),
    edit: D('<path d="M4.5 19.5l1-4L15.5 5.5a2.1 2.1 0 0 1 3 3L8.5 18.5z"/><path d="M13.5 7.5l3 3"/>'),
    share: D('<circle cx="6.5" cy="12" r="2.5"/><circle cx="17.5" cy="6" r="2.5"/><circle cx="17.5" cy="18" r="2.5"/><path d="M8.7 10.8l6.6-3.6M8.7 13.2l6.6 3.6"/>'),
    copy: D('<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.5"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/>'),
    download: D('<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>'),
    sort: D('<path d="M7 4v16M3.5 16.5L7 20l3.5-3.5M14 6h7M14 11h5M14 16h3"/>'),
    grid: D('<rect x="4" y="4" width="7" height="7" rx="1.8"/><rect x="13" y="4" width="7" height="7" rx="1.8"/><rect x="4" y="13" width="7" height="7" rx="1.8"/><rect x="13" y="13" width="7" height="7" rx="1.8"/>'),
    list: D('<path d="M9 6.5h11M9 12h11M9 17.5h11"/><path d="M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" stroke-width="2.6"/>'),
    tabs: D('<rect x="4" y="7.5" width="12.5" height="12.5" rx="2.5"/><path d="M8 4.5h9.5A2.5 2.5 0 0 1 20 7v9.5"/>'),
    bookmark: D('<path d="M6.5 4.5h11v16L12 16.5l-5.5 4z"/>'),
    link: D('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
    external: D('<path d="M14 4.5h5.5V10M19.5 4.5L11 13M17 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 4 18.5v-10A1.5 1.5 0 0 1 5.5 7H10"/>'),
    play: D('<path d="M7.5 5l11 7-11 7z"/>'),
    pause: D('<path d="M8.5 5v14M15.5 5v14"/>'),
    stop: D('<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>'),
    flag: D('<path d="M5.5 21V4M5.5 4.5h11l-2 4 2 4h-11"/>'),
    snooze: D('<path d="M5 6h5l-5 6h5M13 10h6l-6 8h6"/>'),
    refresh: D('<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4v4.5H15"/>'),
    home: D('<path d="M4.5 11L12 4.5l7.5 6.5V19a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 19z"/><path d="M10 20.5v-5.5h4v5.5"/>'),
  };

  const NS = "http://www.w3.org/2000/svg";

  /** Create an icon element. size in dp; stroke defaults to 1.8. */
  L.icon = function (name, size = 24, opts = {}) {
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", size);
    svg.setAttribute("height", size);
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", opts.stroke || 1.8);
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("ic");
    svg.innerHTML = ICONS[name] || ICONS.info;
    return svg;
  };
  L.icon.names = Object.keys(ICONS);

  /* ---- Status-bar glyphs with levels (filled, 16 dp tall) ---------------- */
  L.statusGlyph = {
    signal(level, off) {
      const bars = [0, 1, 2, 3].map((i) => {
        const h = 4 + i * 3, x = 1 + i * 4.2, y = 15 - h;
        const on = !off && i < level;
        return `<rect x="${x}" y="${y}" width="3" height="${h}" rx="1" fill="currentColor" opacity="${on ? 1 : 0.28}"/>`;
      }).join("");
      const slash = off ? '<path d="M1 2l16 13" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' : "";
      return `<svg viewBox="0 0 18 16" width="17" height="15" aria-hidden="true">${bars}${slash}</svg>`;
    },
    wifi(level) {
      const arcs = [
        "M2 6.2a10.5 10.5 0 0 1 14 0",
        "M4.4 8.8a7 7 0 0 1 9.2 0",
        "M6.8 11.4a3.5 3.5 0 0 1 4.4 0",
      ];
      const out = arcs.map((d, i) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" opacity="${3 - i <= level ? 1 : 0.28}"/>`).join("");
      return `<svg viewBox="0 0 18 16" width="17" height="15" aria-hidden="true">${out}<circle cx="9" cy="13.6" r="1.4" fill="currentColor"/></svg>`;
    },
    battery(level, charging, saver) {
      const w = Math.max(1.5, Math.round(16 * level * 10) / 10);
      const fill = saver ? "var(--sun)" : level <= 0.15 && !charging ? "#FF4B3E" : "currentColor";
      const bolt = charging ? '<path d="M11.4 2.6L8 8.4h2.6l-.9 4.4 3.6-6h-2.6z" fill="currentColor" stroke="var(--sb-bolt, #000)" stroke-width=".6"/>' : "";
      return `<svg viewBox="0 0 24 16" width="24" height="15" aria-hidden="true">
        <rect x="1" y="2.5" width="19" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="1.4" opacity=".55"/>
        <rect x="21" y="6" width="1.8" height="4" rx=".9" fill="currentColor" opacity=".55"/>
        <rect x="2.5" y="4" width="${w}" height="8" rx="1.6" fill="${fill}"/>${bolt}</svg>`;
    },
  };

  /* ---- LUMINOS mark: a sun at the top of its arc, over the horizon ------- */
  L.logo = function (size = 48, { dot = "var(--flare)", ink = "currentColor" } = {}) {
    const wrap = document.createElement("span");
    wrap.className = "lum-logo";
    wrap.innerHTML = `<svg viewBox="0 0 48 48" width="${size}" height="${size}" aria-label="LUMINOS">
      <path d="M10 33a14 14 0 0 1 28 0" fill="none" stroke="${ink}" stroke-width="3.4" stroke-linecap="round"/>
      <path d="M5 38.5h38" fill="none" stroke="${ink}" stroke-width="3.4" stroke-linecap="round"/>
      <circle cx="24" cy="12.5" r="4.6" fill="${dot}"/></svg>`;
    return wrap.firstElementChild;
  };
})(window.L = window.L || {});
