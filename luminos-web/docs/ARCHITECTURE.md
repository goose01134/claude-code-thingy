# LUMINOS Web architecture

How the simulator is put together, in the order a newcomer needs it. For how each piece becomes
Android code, see [ANDROID_MAPPING.md](ANDROID_MAPPING.md).

## Ground rules of the code

- **Plain HTML, CSS and JavaScript. No framework, no build step, no dependencies.** Opening
  `index.html` from disk is enough, and so is double-clicking it on Windows.
- **Classic scripts, one global namespace `L`.** Each file is an immediately invoked function
  that adds to `window.L`. ES modules would need a web server (browsers block them on `file://`),
  so they aren't used.
- **Load order is the dependency order.** `index.html` lists core → system → shell → apps → `main.js`.
  A file may use anything loaded before it.
- **Layers only call downward.** Apps use system services and the shell's public functions;
  the shell uses system services; system code never reaches into a specific app. Apps talk to
  each other only through intents (`ctx.launch`) and the shared providers listed below.

```
┌──────────────────────────────────────────────────────────────────────┐
│ apps/      phone messages contacts settings calculator clock …       │  Applications
├──────────────────────────────────────────────────────────────────────┤
│ shell/     statusbar lock home drawer shade recents volume power      │  SystemUI + Launcher
│            boot navbar fullscreen                                     │
├──────────────────────────────────────────────────────────────────────┤
│ system/    am (activity manager)  device  services  registry  ui  art │  Framework services
├──────────────────────────────────────────────────────────────────────┤
│ core/      lum (helpers, events, settings, storage)  gestures  icons  │  Libraries
└──────────────────────────────────────────────────────────────────────┘
```

## Start-up

`main.js` runs once the page has loaded:

1. `L.device.init()`: builds the screen layers, wires hardware keys, scaling and theme.
2. Every shell module's `init()`: status bar, nav bar, lock, home, drawer, shade, recents, volume, power.
3. Every app's `service()`, if it has one. Services are the background parts of apps: alarm
   scheduler, timer, calendar reminders, message auto-replies, the missed-call notification.
   They run even if the app is never opened.
4. Home widgets and the status bar render; the simulator panel is wired.
5. `L.device.powerOn()`: boot animation (about 3 s, skippable in Developer options), then the lock screen.

Each step is wrapped in `try/catch`, so one broken module logs an error instead of stopping the phone.

## Screen layers

Everything lives inside `#screen` (360 × 640 dp). Layers, bottom to top:

| z  | Layer        | What it is |
|----|--------------|------------|
| 2  | `#home`      | Wallpaper, glance, app grid, widgets, dock |
| 3  | `#drawer`    | App drawer |
| 4–6| `#windows`   | One `.window` per running app (with the Recents background below and the cards above) |
| 8  | `#lock`      | Lock screen |
| 21 | `#navbar`    | Optional on-screen navigation bar |
| 24 | `#headsup`   | Heads-up notification banner |
| 30 | `#shade`     | Notification shade and quick settings |
| 40 | `#fullscreen`| Incoming call, ringing alarm, timer done (above the lock screen) |
| 45 | `#statusbar` | Status bar |
| 50 | `#volume`    | Volume panel (left edge) |
| 55 | `#power-menu`| Power menu (right edge) |
| 60 | `#overlays`  | System dialogs, menus, sheets, toasts |
| 95 | `#boot`      | Boot animation |
| 99 | `#off`       | Black "screen off" layer |

Apps put their own dialogs and sheets inside their window (`ctx.dialog` etc.), so they move with
the app into Recents and close when it is killed.

## Core (`js/core/`)

**`lum.js`**: the small standard library.

- `L.h(tag, attrs, ...children)` creates elements. `"div.card#main"` sets class and id; `on*` attributes
  become listeners; `null` and `false` children are skipped. Use `L.append(el, children)` instead of
  the native `el.append()` whenever a child may be `null`, because the native call writes the text "null".
- `L.on(name, fn)` returns an unsubscribe function; `L.emit(name, payload)` broadcasts. See the event list below.
- `L.settings`: system settings with defaults (`get`, `set`, `toggle`, `patch`, `watch`). Each change
  emits `set:<key>` and `settings`.
- `L.data(namespace)`: per-app persistent storage (`get(default)`, `set`, `clear`).
- `L.fmt`: time, date, duration, phone numbers, bytes (decimal units: 1 GB = 10⁹ bytes).
- `L.animate(el, keyframes, opts)` wraps the Web Animations API and respects the animation scale.
  `L.dur(ms)` scales a duration, and is 0 when animations are off.
- `L.sound`, `L.vibrate` (shakes the device frame), `L.alert(kind)`: sound, vibration and LED
  together, respecting the ringer mode and Do not disturb.

**`gestures.js`**: one recogniser for mouse, touch and pen. `L.gesture(el, spec)` registers a
spec `{ axis: "x" | "y" | "both", accept(info), down, start, move, end, long }`. On pointer-down,
candidate specs are collected from the touched element outward. The first whose axis and
`accept()` match the movement claims the pointer, the way Android parents intercept touches
from children. Elements with the class `.scroll-y` or `.scroll-x` become kinetic scrollers
automatically, so lists can be dragged with a mouse. A click is suppressed only after a gesture
has claimed the pointer, so ordinary taps keep working inside swipeable areas.

**`icons.js`**: `L.icon(name, size, opts)` returns an inline SVG from the ~110-icon set;
`L.logo()` is the LUMINOS mark.

## System (`js/system/`)

**`device.js`** (`L.device`): the phone itself.

- Power states: `off → booting → on ⇄ sleep → off`.
- The hardware keys on the frame and their keyboard shortcuts (see the README).
- Screen timeout and dimming, brightness, notification LED.
- Theme: `theme` = auto | day | night; Auto asks `L.autoTheme()` (sun altitude) every minute.
- Scaling: fits the device to the window. Below 560 px of width it switches to frameless mode.
- **Back** (`pressBack`) is resolved in this order, and the first that applies wins:
  power menu → volume panel → system dialog/sheet/menu → shade → full-screen surface → lock
  screen (closes the PIN pad) → Recents → drawer (clears its search first) → the app's own
  dialogs → the app's `onBack()` → return to the app that launched it → Home.

**`am.js`** (`L.am`): the activity manager.

- **One task per app.** `launch(id, {intent, from})` creates the app the first time (calling
  `create(ctx)`) and reuses its live window afterwards. Nothing is re-rendered when you return, so
  scroll positions, half-typed text and open pages stay exactly as you left them.
- Transitions: *bloom* (circular reveal from the icon that was tapped), *rise* (one app opening
  another), shrink-into-icon on Home.
- `task.caller` remembers which app launched which, so Back returns to the caller (e.g. Contacts
  → Messages → Back → Contacts).
- `kill(id)` (swiping a card away in Recents) calls `onDestroy()` and removes the window. The
  app's saved data stays; its in-memory state is gone, as when Android kills a process.

**`registry.js`** (`L.apps`): the manifest of built-in apps (id, name, icon glyph, tile colours,
package name, live tiles). App files attach behaviour with `L.apps.define(id, {...})`. It also
holds launcher badges (`L.apps.setBadge`).

**`services.js`**: shared system services.

- `L.battery`: level, charging, drain and charge simulation, low-battery warnings, shutdown at 0 %.
- `L.net`: Wi-Fi, mobile data, airplane mode and hotspot rules (e.g. airplane mode remembers and
  restores the radios), plus sample Wi-Fi networks and Bluetooth devices.
- `L.notify`: post, update, cancel, actions, ongoing notifications, heads-up, LED and sound.
  Respects per-app notification settings and Do not disturb.
- `L.contacts`: the contacts provider shared by Phone, Messages and Contacts.

**`ui.js`** (`L.ui`): the component library (rows, switches, sliders, tabs, dialogs, sheets,
menus, toasts, wheels, the page stack). See [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md#components).
`L.backStack` lets any dialog, sheet or menu register itself so the Back key closes it.

**`art.js`**: the sun model (`L.sun(date)` → sunrise, sunset, altitude, phase), the six procedural
wallpapers, and generated photos for the Gallery.

## Shell (`js/shell/`)

Each module is an object on `L.shell` with `init()` and a small public API (`open`, `close`,
`isOpen`, …).

| Module | Responsibility |
|--------|----------------|
| `boot.js` | Boot animation |
| `statusbar.js` | Time, notification icons, connectivity, battery, return-to-call chip; picks light or dark icons for what is underneath |
| `lock.js` | Lock screen, sun arc, notifications preview, PIN pad, Phone and flashlight shortcuts |
| `home.js` | Wallpaper, glance, app grid, widgets page, dock, icon shortcuts, home options |
| `drawer.js` | App drawer and universal search (apps, contacts, settings, web) |
| `shade.js` | Quick settings tiles, brightness, notification list, heads-up banners |
| `recents.js` | Recent apps as live, shrunken windows |
| `volume.js` | Volume panel with ringer mode and per-stream sliders |
| `power.js` | Power menu |
| `navbar.js` | Optional on-screen Back / Home / Recents bar |
| `fullscreen.js` | Stack of full-screen surfaces (call, alarm, timer) that wake the screen and sit above the lock screen |

`L.shell.goHome()` and `L.shell.goRecents()` are the single entry points used by keys, the nav
bar and gestures.

## Apps (`js/apps/`)

### The app contract

```js
L.apps.define("example", {
  // Called once, the first time the app is launched. Build the UI into ctx.root.
  create(ctx) {
    const st = ctx.data.get({ count: 0 });        // persistent per-app data
    const label = L.h("b", String(st.count));
    ctx.root.append(L.h("div.page-body",
      label,
      L.ui.button("Add one", { onClick: () => { st.count++; ctx.data.set(st); label.textContent = st.count; } })));
    return {
      onIntent(intent, fresh) {},   // launched with an intent (from another app, a notification…)
      onResume() {},                // came to the foreground
      onPause() {},                 // left the foreground (still alive)
      onBack() { return false; },   // return true if the app handled Back itself
      onDestroy() {},               // task removed from Recents
    };
  },
  service() {},     // optional: runs at boot, even if the app is never opened
  clearData() {},   // optional: Settings › Apps › (app) › Clear data
});
```

`ctx` gives each app: `id`, `root` (its container), `data` (= `L.data(id)`), `launch(appId, intent)`,
`dialog`, `confirm`, `prompt`, `sheet`, `menu`, `toast`, `notify` (posts with the app's identity),
`setStatusBar("light" | "dark" | "auto")`, `isForeground()` and `finish()`.

Multi-page apps use `new L.ui.Stack()`: `push(page)`, `pop()`, `popToRoot()`. A page is
`{ el, onShow, onDestroy }`. An app's `onBack` usually returns `stack.pop()`.

### Shared providers and engines

Some apps expose an API that other parts of the OS use. These correspond to Android content
providers and system services.

| API | Defined in | Used by |
|-----|-----------|---------|
| `L.call` (dial, answer, end, mute, hold, label) | phone.js | status bar chip, volume panel (call volume), Contacts, Messages |
| `L.messages` (threads, send, receive, mark read, delete) | messages.js | Phone (decline a call with a message), notification actions |
| `L.alarms`, `L.timer`, `L.stopwatch`, `L.worldClocks` | clock.js | lock screen, home glance and widgets, status bar |
| `L.calendar` (events, upcoming, add, update, remove) | calendar.js | home glance and agenda widget |
| `L.fs` (virtual file system), `L.storageInfo()` | files.js | Gallery, Settings › Storage, home storage widget |
| `L.settingsIndex` | settings.js | drawer search |

### Intents

Intents are plain objects passed to `ctx.launch(appId, intent)` or `L.am.launch(appId, { intent })`
and delivered to `onIntent(intent, fresh)`. Examples:

| Target | Intent |
|--------|--------|
| phone | `{ action: "dial", number }` (fills the keypad), `{ action: "call", number }`, `{ action: "show-call" }`, `{ tab: "keypad" \| "recents" \| "contacts" }` |
| messages | `{ action: "open", number }`, `{ action: "compose", number, text }`, `{ action: "new" }` |
| contacts | `{ action: "view", id }`, `{ action: "new", name, number }`, `{ action: "edit", id }` |
| settings | `{ page: "wifi" }`, `{ page: "app", app: "messages" }` |
| clock | `{ tab: "alarm" \| "world" \| "stopwatch" \| "timer" }` |
| calendar | `{ action: "today" }`, `{ action: "show", date, id }`, `{ action: "new", date }` |
| gallery | `{ action: "view", path }`, `{ action: "pick-wallpaper" }` |
| files | `{ path }`, `{ action: "open", file }` |
| browser | `{ url }` (opens in a new tab) |

## Events

| Event | Payload | Emitted when |
|-------|---------|--------------|
| `tick` | n/a | Every second |
| `minute` | n/a | At each new minute (clocks, sun position, Auto theme) |
| `settings`, `set:<key>` | `{key, value}`, value | A setting changes |
| `shell` | n/a | Anything that affects the shell's look changes (app switched, panel opened…); the status bar re-renders |
| `theme` | `"day"` or `"night"` | The effective theme changes |
| `battery` | battery state | Level or charging changes |
| `notifications` | list | A notification is posted, updated or removed |
| `headsup` | notification | A heads-up banner should show |
| `tasks` | task list | An app is started or killed |
| `badge` | n/a | A launcher badge changes |
| `call` | call state | Call starts, changes or ends |
| `messages`, `contacts`, `calllog`, `alarms`, `calendar`, `files`, `gallery`, `worldclocks`, `clockstate` | data | That provider's data changed |
| `wallpaper`, `nav`, `power`, `booted` | various | Device-level changes |
| `sim:call`, `sim:message` | n/a | Simulator panel buttons |

Always keep the unsubscribe function returned by `L.on` when a listener belongs to something that
can be destroyed. Settings pages, for example, clean up their listeners when popped.

## Persistence

All state is in `localStorage`, under keys starting with `luminos.`:

- `luminos.settings.v1`: system settings (defaults in `lum.js`).
- `luminos.data.<app id>`: each app's own state through `ctx.data` (e.g. `browser` holds tabs,
  bookmarks and history; `calculator` holds the expression and history).
- `luminos.data.<service>`: shared data: `contacts`, `calllog`, `messages`, `alarms`, `clock`
  (timer and stopwatch), `worldclocks`, `calendar`, `fs` (the virtual file system that Files and
  Gallery share), `gallery` (favourites), `battery`, `batteryhist`, `hotspot`, `mobile`, and
  `simulator` (panel preferences).

Settings › System › Reset options › Erase all data (factory reset), and the panel's **Reset device**, call
`L.factoryReset()`, which removes every `luminos.` key, then restart.

## Adding an app

1. Add a manifest entry in `js/system/registry.js` (id, name, glyph, two tile colours, package name).
   If the glyph is new, draw it in `js/core/icons.js` (24 dp grid, 1.8 dp stroke).
2. Create `js/apps/<id>.js` with `L.apps.define("<id>", { create(ctx) { … } })`.
3. Add `<script src="js/apps/<id>.js">` to `index.html` before `main.js`.
4. Add a `/* ==== <App> ==== */` section to `css/apps.css`, scoped under `.window[data-app=<id>]`
   or a root class unique to the app.
5. Add an "opens" check to `tools/smoke-test.mjs` (the every-app loop picks it up automatically)
   and any flows worth guarding.

## Pitfalls we have hit

- **`el.append(null)` writes "null".** Use `L.h` or `L.append`, which skip `null`.
- **Never set `style.visibility = "visible"` inline.** Inline styles beat the stylesheet, so the
  element stays visible even when its hidden window is in the background. Reset with `""`.
- **Don't stop `keydown` propagation in text fields.** The device handler already ignores typing
  keys. It needs to see `Escape` to close the keyboard and go back.
- **A class name can collide with the frame.** `.phone` is the device frame, so the Phone app's
  root is `.dialer`.
- **Build-time measurement of hidden elements is 0.** Components measured while their window is
  hidden (e.g. scroll wheels) re-measure with a `ResizeObserver` when shown.
- **Rebuilding an element under the pointer loses the tap.** The status-bar call chip is kept
  and updated in place, rather than recreated every second.
