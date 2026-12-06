# Decision log

Every major decision in LUMINOS Web, with the reason for it. Newest decisions go at the bottom.
If a decision is reversed, add a new entry instead of rewriting the old one, so the history
stays readable.

Format: **what was decided**, *why*, and what it means for later.

---

### D-01 · Pause the firmware milestone and build a web simulator first
*2026-12-05 · requested by the project owner*

The firmware work (research, roadmap, building for the SGH-I337M) was paused before any
research documents were written. LUMINOS Web comes first, in this order: design system, then
the OS shell, then the apps.

- **Why:** it lets us agree on how LUMINOS looks and behaves before spending effort on a risky
  device build. A browser prototype can be changed in minutes and can't harm the phone.
- **Consequence:** nothing has been flashed or tested on hardware. The simulator becomes the
  reference the Android build must match.

### D-02 · Plain HTML, CSS and JavaScript, with no framework and no build step
- **Why:** the owner works on a Windows laptop. Double-clicking `index.html` must just work, with
  no Node.js, npm or server. Plain code is also easier to read for someone learning the project,
  and nothing in it is tied to a web framework that would have no Android equivalent.
- **Consequence:** scripts are classic `<script>` files sharing one global, `L`, loaded in
  dependency order. ES modules were rejected because browsers block them on `file://`.
- **Trade-off:** no type checking or bundling. The smoke test (D-17) is the safety net.

### D-03 · 1 CSS pixel = 1 Android dp
The screen is a 360 × 640 box that is scaled as a whole to fit the window.

- **Why:** the S4 is xxhdpi (density 3.0), so 360 × 640 dp is exactly its 1080 × 1920 pixels.
  Every size in the simulator can then be copied straight into Android resources, with no
  conversion and no guesswork.
- **Consequence:** "1:1 pixels" mode shows the screen at true S4 pixel size; "Fit" scales it.

### D-04 · The Lumen design language: an interface lit by the day
The signature is the sun's arc over a horizon. The Horizon wallpaper and the Auto theme follow
real sunrise and sunset.

- **Why:** the brief asked for an identity that is not a copy of stock Android, iOS or One UI.
  A daylight motif is simple, recognisable, and gives the OS a reason to change over the day.
- **Consequence:** the arc recurs in the logo, boot animation, lock screen, rings and dials. The
  default theme is Auto, not Day.

### D-05 · Sora and Manrope as the system fonts, bundled
- **Why:** both are open source (SIL Open Font License), distinctive without being odd, and
  available as variable fonts (58 KB for both). Bundling makes the simulator work offline and
  avoids sending visitors' requests to a font service.
- **Consequence:** the licence texts ship in `assets/fonts/`, and the same files can go into the
  Android image.

### D-06 · All artwork is original and procedural
Wallpapers, Gallery photos, app tiles and icons are drawn in code (SVG).

- **Why:** no licensing questions, a tiny download, any resolution, and the Horizon wallpaper
  can be computed for any time of day.
- **Consequence:** `tools/export-wallpapers.mjs` produces 1080 × 1920 PNGs for Android. The
  Gallery's sample "photos" are generated landscapes, not real pictures.

### D-07 · No live blur; solid surfaces and scrims
- **Why:** blurring what's behind a panel every frame is expensive. On the S4's Adreno 320 GPU
  it is assumed to cause dropped frames. That assumption comes from the published specs, not a
  measurement. Solid surfaces also read better in sunlight.
- **Consequence:** panels use `--raised` / `--shade-bg` colours and a dark scrim. Revisit if
  device testing shows blur is affordable.

### D-08 · Hardware keys by default; the menu key opens Recents
The S4 has a physical Home key with capacitive Menu (left) and Back (right) keys. LUMINOS uses
them as they are: Home = home, long-press Home = Recents, Back = back, **Menu = Recents**. An
on-screen navigation bar is optional in Settings.

- **Why:** the keys exist, so screen space shouldn't be spent on duplicates. LUMINOS has no
  legacy "options menu", so the Menu key is free; Recents is the most useful job for it.
- **Consequence:** the on-screen bar is forced on in frameless mode (narrow windows, real phones
  viewing the simulator), where the frame's keys are hidden. Settings › Navigation can swap Back
  and Recents for left-handed users.

### D-09 · Volume panel on the left, power menu on the right
- **Why:** the S4's volume rocker is on its left edge and the power key is on its right. Panels
  appear next to the button that opened them.

### D-10 · One gesture system for mouse, touch and pen
- **Why:** the simulator must feel like a phone with a mouse, and like a phone on a real touch
  screen. A single arena, modelled on Android's touch interception (the innermost view that
  wants the gesture claims it), stops nested swipes from fighting. Example: swiping a
  notification sideways inside the vertically dragged shade.
- **Consequence:** all lists are drag-scrollable with a mouse. Taps are suppressed only after a
  real drag.

### D-11 · Apps stay alive in memory; Recents shows the live windows
- **Why:** the brief requires apps to "open, close and preserve their own state". Keeping each
  app's window alive (instead of re-rendering on every open) preserves everything for free,
  including half-typed text and scroll position. Recents shrinks the real windows instead of
  showing screenshots, so what you see is always current.
- **Consequence:** swiping a card away in Recents is the "kill" that discards in-memory state.
  Saved data (messages, alarms, files) always persists.

### D-12 · Everything is stored locally in the browser
- **Why:** no accounts, no server, works offline, and nothing personal leaves the computer.
- **Consequence:** data is per browser. **Reset device** and the factory reset in Settings clear
  every `luminos.` key.

### D-13 · The Browser app shows built-in demo sites, not the real web
- **Why:** most real websites refuse to be embedded in another page, so an embedded browser
  would mostly show errors. Built-in sites (`luminos.dev`, `s4.guide`, `pantry.recipes`) let every
  browser feature (tabs, history, bookmarks, address suggestions) be demonstrated reliably and
  offline.
- **Consequence:** links to other sites show an "Open in your browser" page. On Android, the
  Browser uses `WebView` and the demo sites go away.

### D-14 · Storage uses decimal units; system size is an estimate
- **Why:** the phone box advertises "16 GB" in decimal units (10⁹ bytes). Showing binary units
  (14.9 "GB") would look like missing storage. The 3.2 GB "System" figure is a placeholder; the
  real size depends on the Android base (D-01).
- **Consequence:** Settings › Storage lists it as "LUMINOS system image (estimate)". Replace it
  with a measured value once a build exists.

### D-15 · Calendar shows fixed-date holidays only
Canadian holidays with a fixed date (New Year's Day, Canada Day, Remembrance Day, Christmas,
Boxing Day) are built in. Holidays that move (Good Friday, Victoria Day, Thanksgiving…) are left
out.

- **Why:** a wrong date is worse than a missing one. Movable holidays need proper rules, and
  some vary by province. That can come later with a tested calculation.

### D-16 · English (Canada), 12-hour clock by default
- **Why:** the target phone is the Canadian model. Dates, spelling (colour, favourite) and number
  formats follow `en-CA`. A 24-hour option is in Settings › Date & time.
- **Consequence:** translation is not in scope yet. Strings are in the code, not in a resource
  file, so localisation would need a strings pass first.

### D-17 · An automated end-to-end smoke test, run from the files
`tools/smoke-test.mjs` drives the simulator in headless Chromium like a person would and checks
41 outcomes, plus "no page errors".

- **Why:** the owner's rule is "build incrementally and test each component" and "do not
  pretend something works if it hasn't been tested". A repeatable test makes "it works" a
  checked statement. It has already caught real bugs: a call chip that stayed after hanging up,
  and the keyboard Home key not supporting hold-for-Recents.
- **Consequence:** the README states the date and result of the last run, and what has **not**
  been tested (Firefox, Safari, real touch screens, screen readers).

### D-18 · In a text field, Esc closes the keyboard and goes back
- **Why:** on Android the Back key first hides the keyboard, then navigates. With a physical
  keyboard standing in for the Back key, Esc does both in one press: it leaves the field and goes
  back. Other shortcut keys (H, R, P…) are ignored while typing, so they can be typed normally.

### D-19 · Home glance text sits on translucent pills
*2026-12-06*

- **Why:** testing at noon and midnight showed the Horizon sun or moon can sit directly behind
  the glance text (next alarm, next event) and make it hard to read. Moving the sun would break its
  alignment with the lock-screen arc (D-04), so the text gets a soft backing instead: dark over
  dark wallpapers, light over light ones.

### D-20 · Status bar icons use fixed ink, not the theme's ink
*2026-12-06*

- **Why:** dark status-bar icons over a light wallpaper were drawn with the theme's ink colour.
  That colour is near-white in the Night theme, so the icons vanished on light wallpapers at
  night. "Dark" icons now always use `#10131C`.
