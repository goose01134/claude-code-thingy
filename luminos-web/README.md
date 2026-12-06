# LUMINOS Web

An interactive simulator of **LUMINOS**, the custom operating system being designed for the
Samsung Galaxy S4 (SGH-I337M, Canadian model). It runs in a web browser and behaves like the
phone: you unlock it with a swipe, open apps from the home screen, pull down the notification
shade, take calls, set alarms and change settings. All of it is kept between visits.

It is the reference for the real OS. Every screen, colour, size and animation here is what the
Android build is meant to reproduce. See [docs/ANDROID_MAPPING.md](docs/ANDROID_MAPPING.md).

![LUMINOS Web screens: lock, home, app drawer, quick settings, Messages, Contacts, call; Settings, Calculator, Clock, Calendar, Gallery, Files, Browser](docs/screens.jpg)

> **What this is not.** LUMINOS Web is not firmware and does not touch a phone. Nothing in this
> folder is flashed, installed or run on the Galaxy S4. The firmware milestone is paused (see the
> [project README](../README.md)).

## Run it

**Easiest:** double-click `index.html`. It works straight from the file, with no install and no server.

**Or serve the folder** (useful on a phone over Wi-Fi):

```
cd luminos-web
py -m http.server 8000          # Windows
python3 -m http.server 8000     # macOS / Linux
```

Then open <http://localhost:8000>.

**Browser:** use a current Chrome or Edge. It was developed and tested in Chromium.
Firefox and Safari have **not been tested yet**. The page uses CSS features from 2023–2024
(`color-mix()`, `light-dark()`), so older browsers will show wrong colours.

On a narrow window (under 560 px wide, e.g. a real phone) the device frame is hidden and the
screen fills the window, with an on-screen navigation bar in place of the S4's hardware keys.

## How to use it

The mouse is your finger.

| On the phone        | With a mouse                         |
|---------------------|--------------------------------------|
| Tap                 | Click                                |
| Swipe / drag        | Press, move, release                 |
| Long-press          | Hold the button for about half a second |
| Scroll a list       | Drag it (the wheel works too)        |

| Hardware key            | On the frame                  | Keyboard (when no text field is focused) |
|-------------------------|-------------------------------|------------------------------------------|
| Back (capacitive, right)| Right of the home key         | `Esc` or `Backspace`                     |
| Home (physical)         | The oval key                  | `H` (hold `H`: recent apps)              |
| Menu (capacitive, left) | Left of the home key          | `R` or `M` → recent apps                 |
| Power (right side)      | Right edge of the frame       | `P` (hold: power menu)                   |
| Volume rocker (left)    | Left edge of the frame        | `+` / `-`                                |

In a text field, `Esc` closes the keyboard and goes back, as the Back key does on Android.

### Gestures

| Where             | Gesture                                   | Result                                  |
|-------------------|-------------------------------------------|-----------------------------------------|
| Lock screen       | Swipe up                                  | Unlock (PIN pad first if a PIN is set)  |
| Home              | Swipe up                                  | App drawer                              |
| Home              | Swipe sideways                            | Page 2: widgets                         |
| Anywhere          | Swipe down from the top edge              | Notification shade                      |
| Shade             | Pull down again                           | All twelve quick-settings tiles         |
| Quick tile        | Long-press                                | That tile's Settings page               |
| Notification      | Swipe sideways                            | Dismiss                                 |
| Heads-up banner   | Swipe up                                  | Hide it (it stays in the shade)         |
| Recent apps       | Swipe a card up                           | Close that app                          |
| App icon          | Long-press                                | Shortcuts (App info, etc.)              |
| Home, empty space | Long-press                                | Wallpaper and theme options             |
| Gallery photo     | Swipe sideways / down, double-tap         | Next photo / close / zoom               |
| Calendar month    | Swipe sideways                            | Previous / next month                   |
| Incoming call, alarm | Drag the centre button left or right   | Decline / answer, snooze / dismiss      |

Swipes have button alternatives: the shade has a close handle, notifications have "Clear all",
Recents has "Clear all", and Back closes any panel.

### Simulator panel

The panel on the left is not part of the phone. It lets you:

- switch between **Fit** (scales to your window) and **1:1 pixels** (one S4 pixel per screen pixel);
- pick the frame colour (Black Mist or White Frost, the S4's launch colours);
- **simulate** an incoming call, a new text message, plugging in the charger, or a low battery;
- **Reset device**: erases everything you changed and starts fresh (asks twice).

## What's inside

**System:** boot animation, lock screen (swipe or PIN), home screen with live glance and
widgets, app drawer with search, notification shade with quick settings and heads-up
notifications, volume panel, power menu (power off, restart, lock, airplane mode, sound mode),
recent apps, status bar, notification LED, screen timeout and sleep.

**Apps:**

| App        | What works |
|------------|------------|
| Phone      | Keypad with contact matching, call log, favourites, outgoing and incoming calls (mute, keypad, speaker, hold), missed-call notifications, return-to-call chip in the status bar |
| Messages   | Conversations, new message, search, read/unread, delete, retry; contacts reply after a few seconds; notifications with Reply and Mark as read |
| Contacts   | A–Z list with index, favourites, search, add/edit with validation, delete with undo, recent calls per contact |
| Settings   | Pages for network, Wi-Fi, mobile data, hotspot, Bluetooth, display, wallpaper, sound, notifications, battery, storage, apps, lock screen (PIN), location, navigation, accessibility, date & time, system, reset, about, developer options (tap the build number 7 times), plus an info page per app |
| Calculator | Live result, history, scientific functions (sin, cos, tan, ln, log, √, ^, !, π, e), degrees/radians, keyboard input |
| Clock      | Alarms (repeat, label, snooze, ring screen), world clocks, stopwatch with laps, timer with full-screen alert |
| Calendar   | Month view, agenda, create/edit/delete events, all-day events, reminders, Canadian fixed-date holidays |
| Gallery    | Photos by month, albums, favourites, viewer (swipe, zoom), trash with restore, set as wallpaper |
| Files      | Browse, list/grid, sort, new folder, new text file, rename, copy, move, delete, text editor, storage breakdown, search |
| Browser    | Tabs, address bar with suggestions, bookmarks, history, three built-in demo sites, offline page |

Each app keeps its state while it is in Recent apps (open conversation, typed text, scroll
position, calculator expression). Its data (messages, alarms, files…) is saved permanently.

## What is simulated

Being honest about what is real and what is pretend:

- **No real phone network, SMS, Wi-Fi or Bluetooth.** Calls connect to nobody; contacts send
  scripted replies; Wi-Fi networks and Bluetooth devices are a fixed sample list.
- **The browser does not load real websites.** It shows three demo sites built into the
  simulator. A link to a real site offers to open it in your own browser instead. (Most sites
  refuse to be embedded, and the simulator should keep working offline.)
- **Photos are generated pictures**, not camera images. There is no Camera app.
- **Storage figures are estimates.** The phone is modelled as the 16 GB version; the 3.2 GB
  "System" size is a placeholder, not measured from a real LUMINOS build.
- **Battery** drains at a made-up rate (about 1 % per 4 minutes with the screen on) and charges
  when you "plug in" from the panel. At 0 % the phone shuts down.
- **Sun times** (Horizon wallpaper, Auto theme, sunrise/sunset) come from a simple model fixed at
  latitude 45° N (roughly Ottawa and Montréal), not from GPS.
- **Sounds** are synthesised in the browser and are placeholders for the final sound set.
- **Portrait only.** The rotation setting is saved but the screen does not rotate.
- **Language:** English (Canada) only.

All data lives in your browser's local storage (keys starting with `luminos.`). Nothing is sent anywhere.

## Testing

```
node tools/smoke-test.mjs [--shots=DIR]
```

This drives the simulator in headless Chromium the way a person would and checks 41 things:
unlock; every app opens; an app keeps its state; sending a message; Recents; the drawer;
holding Home for Recents; switching theme; the shade and quick tiles; placing, minimising, resuming and ending a call;
alarm and timer alerts; an incoming call; opening a notification; the power menu, sleep and
wake. It also fails if the page logs any error. It needs Node.js and Playwright
(`npm i -D playwright && npx playwright install chromium`).

**Last run (2026-12-06): 41 passed, 0 failed, 0 page errors.**

Also checked by hand with screenshots: every app in day and night themes, a phone-sized window
(frameless mode) and a 1366 × 768 laptop window.

**Not tested yet:** Firefox, Safari, a real touchscreen, screen readers, and long sessions
(hours) for memory growth.

## Exporting wallpapers

```
node tools/export-wallpapers.mjs [outDir]
```

This writes every wallpaper as a 1080 × 1920 PNG, the S4's native resolution. The live Horizon
wallpaper is exported at five times of day. Default folder: `./export` (git-ignored).

## Folder layout

```
luminos-web/
├── index.html            the simulator page (load order of every script is here)
├── design-system.html    living style guide: colours, type, icons, components, wallpapers
├── assets/fonts/         Sora + Manrope variable fonts (SIL Open Font License, texts included)
├── css/
│   ├── tokens.css        design tokens: colours, type scale, spacing, radii, motion
│   ├── base.css          page, simulator panel, device frame, screen basics
│   ├── components.css    buttons, rows, switches, sliders, dialogs, sheets, menus, toasts…
│   ├── shell.css         status bar, lock, home, drawer, shade, recents, volume, power, boot
│   └── apps.css          one section per app
├── js/
│   ├── core/             lum.js (helpers, events, settings, storage, format, sound),
│   │                     gestures.js (touch/mouse gesture arena), icons.js (icon set + logo)
│   ├── system/           ui.js (components), art.js (sun model, wallpapers, photos),
│   │                     registry.js (app manifest), services.js (battery, network,
│   │                     notifications, contacts), device.js (hardware, power, keys, theme),
│   │                     am.js (activity manager: tasks, windows, back, transitions)
│   ├── shell/            boot, statusbar, lock, home, drawer, shade, recents, volume,
│   │                     power, navbar, fullscreen (call / alarm / timer surfaces)
│   ├── apps/             one file per app
│   └── main.js           start-up order
├── tools/                smoke-test.mjs, export-wallpapers.mjs
└── docs/                 design system, architecture, Android mapping, decision log
```

## Documentation

- [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md): the Lumen design language, with tokens and rules
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the simulator is built and how to add an app
- [docs/ANDROID_MAPPING.md](docs/ANDROID_MAPPING.md): which web module becomes which Android component
- [docs/DECISIONS.md](docs/DECISIONS.md): every major decision, with the reason for it

## Licences

LUMINOS Web code, icons, wallpapers and generated images are original to this project.
Fonts: [Sora](https://github.com/sora-xor/sora-font) and [Manrope](https://github.com/sharanda/manrope),
both under the SIL Open Font License 1.1 (full texts in `assets/fonts/`).
