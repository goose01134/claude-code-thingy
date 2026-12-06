# From LUMINOS Web to Android

LUMINOS Web was built so that each piece has an obvious counterpart in an Android system image.
This document records those counterparts. It is a **plan, not a verified result**. Nothing here
has been built for or run on the Galaxy S4 yet.

## The big open question: which Android base?

The Android version LUMINOS will be built on is **not chosen**. The phone shipped with Android
5.0.1 (Samsung TouchWiz). Whether a newer base, such as an AOSP-derived ROM, runs reliably on the
SGH-I337M depends on:

- whether device trees, kernel sources and vendor blobs exist for this exact model;
- how well the camera, modem, Wi-Fi, Bluetooth, GPS and sensors work on them;
- how the bootloader and recovery can be handled safely on this carrier variant.

**None of this has been researched or tested yet.** It is the first task of the paused firmware
milestone. The choice matters here because it decides which Android APIs SystemUI and the
launcher can use, e.g. Material 3 components, predictive back, and the newer notification and
quick-settings APIs. The mapping below names concepts that exist across versions. Where a
feature is version-sensitive, it is marked ⚠.

## Units and resources

| Web | Android |
|-----|---------|
| 1 CSS px inside `.screen` | 1 dp (S4 is xxhdpi, density 3.0; 360 × 640 dp = 1080 × 1920 px) |
| Font-size tokens (`--fs-*`) | `sp` dimensions in `dimens.xml`, used by TextAppearance styles |
| Colour tokens in `tokens.css` (Day / Night) | `values/colors.xml` and `values-night/colors.xml`, plus theme attributes (`?attr/colorSurface` etc.) |
| Accent options (`data-accent`) | Theme overlays (one per accent), switched by the system theme service |
| Spacing and radius tokens | `dimens.xml`; shape appearance styles for corners |
| Motion curves and durations | `res/interpolator/*.xml` (path interpolators with the same control points) and `integer` durations; all scaled by `Settings.Global.ANIMATOR_DURATION_SCALE` |
| Sora and Manrope `.woff2` | `.ttf` variable fonts in `res/font/` or the system font config (`fonts.xml`) |
| Icons (`icons.js`, 24 dp, 1.8 dp stroke) | VectorDrawables (`res/drawable/ic_*.xml`); each icon is already a set of SVG paths |
| Static wallpapers | 1080 × 1920 PNGs exported with `tools/export-wallpapers.mjs`, in the wallpaper picker |
| Horizon live wallpaper | A `WallpaperService` that draws the same scene (same sun model, same colours) on a Canvas, redrawing once a minute |
| Boot animation (`boot.js`) | `bootanimation.zip`: frames rendered from the same keyframes (part 0 intro, part 1 loop) |
| Synthesised sounds | `.ogg` files in `/system/media/audio/` (ringtones, notifications, ui). The final sounds still have to be made. |

## System components

| LUMINOS Web | Android counterpart | Notes |
|-------------|---------------------|-------|
| `device.js`: power states, keys, timeout, brightness, LED | `PowerManagerService`, `PhoneWindowManager` (key handling), `DisplayPowerController`, `LightsService` | Mostly configuration (`config.xml` overlays) rather than new code |
| Key mapping: menu key → Recents, long-press Home → Recents | `PhoneWindowManager` key behaviour and `config_longPressOnHomeBehavior` | ⚠ how the capacitive menu key is remapped depends on the base and the device's key layout file |
| `am.js`: one task per app, live windows, back to caller | `ActivityManagerService` / `ActivityTaskManager` tasks and the back stack | Comes with Android; apps just declare launch modes (`singleTask`) |
| Bloom transition (circular reveal from icon) | Launcher app-open animation (`ActivityOptions.makeClipRevealAnimation` or a remote animation from the launcher) | ⚠ remote animations need a newer base |
| `registry.js` manifest | Each app's `AndroidManifest.xml` (package names already chosen: `os.luminos.*`) | |
| `services.js` › `L.battery` | `BatteryManager` / `BatteryService` | Read-only on a phone; the drain simulation goes away |
| `services.js` › `L.net` | `ConnectivityManager`, `WifiManager`, `TelephonyManager`, `BluetoothAdapter`, tethering | The airplane-mode restore rules are already Android behaviour |
| `services.js` › `L.notify` | `NotificationManager` (channels, actions, heads-up, ongoing) | Per-app switches map to notification channel settings |
| `services.js` › `L.contacts` | `ContactsContract` (Contacts Provider) | Shared by Phone, Messages and Contacts exactly as in the simulator |
| `L.settings` | `Settings.System` / `Settings.Secure` / `Settings.Global` plus LUMINOS-specific keys | Keys such as `theme` (auto/day/night) need a small system service for the sun-based Auto mode |
| Auto theme (follows the sun) | `UiModeManager` night mode switched at computed sunrise and sunset | ⚠ the custom-schedule API exists only in newer bases; otherwise a LUMINOS service toggles night mode |
| `L.data(ns)` | `SharedPreferences`, Room databases, or content providers per app | |
| `L.backStack` + `onBack` | `OnBackPressedDispatcher` / `OnBackInvokedCallback` | ⚠ predictive back needs a newer base |
| `L.gesture` arena | Android's own touch dispatch (`onInterceptTouchEvent`, `GestureDetector`, `VelocityTracker`) | Built in; the web version imitates it |

## SystemUI and launcher

| LUMINOS Web | Android counterpart |
|-------------|---------------------|
| `statusbar.js` | SystemUI status bar (`PhoneStatusBarView`, icon controllers, light/dark status bar flags) |
| `lock.js` | SystemUI Keyguard (`KeyguardViewMediator`, bouncer for the PIN pad) |
| `shade.js` (tiles, brightness, notifications, heads-up) | SystemUI notification panel and Quick Settings (`QSTile` implementations for each of the 12 tiles) |
| Long-press tile → Settings page | Each QS tile's `getLongClickIntent()` |
| `recents.js` (live windows as cards) | Recents in Launcher3 (Quickstep) or SystemUI, depending on the base ⚠ |
| `volume.js` (left edge, ringer modes) | SystemUI `VolumeDialog`, positioned on the left to match the S4's rocker |
| `power.js` (right edge) | SystemUI global actions (`GlobalActionsDialog`) |
| `navbar.js` (optional) | SystemUI navigation bar, enabled with `qemu.hw.mainkeys=0` / `config_showNavigationBar` |
| `fullscreen.js` (call, alarm, timer) | Full-screen intent notifications (`setFullScreenIntent`) launching activities that show over the lock screen (`setShowWhenLocked`, `setTurnScreenOn`) |
| `boot.js` | `bootanimation.zip` |
| `home.js` (glance, grid, widgets page, dock) and `drawer.js` | A launcher app (`os.luminos.launcher`), likely a Launcher3 fork or a lean custom launcher; the glance becomes an `AppWidget`-like built-in view, and widgets are real `AppWidgetProvider`s from Clock, Calendar and Settings |
| Universal search (apps, contacts, settings, web) | Launcher search backed by `PackageManager`, `ContactsContract`, Settings search provider (`SearchIndexablesProvider`) |

## Apps

Each built-in app becomes a normal Android app under `os.luminos.*`. Where a capable AOSP app
exists it may be cheaper to restyle that app than to rewrite it. That is a decision for later,
per app, once the base is chosen.

| App | Android shape | Main APIs |
|-----|---------------|-----------|
| Phone | Default dialer role, `InCallService` for the call screen | `TelecomManager`, `CallLog`, `InCallService` |
| Messages | Default SMS role | `SmsManager`, `Telephony.Sms` / `Threads`, `RemoteInput` for inline reply |
| Contacts | Contacts app | `ContactsContract` |
| Settings | Settings app (likely the AOSP Settings restyled) | Settings providers, system services |
| Calculator | Standalone app; the parser in `calculator.js` ports directly | none |
| Clock | Alarms, timers, world clock | `AlarmManager.setAlarmClock`, foreground service for the timer, full-screen intents |
| Calendar | Calendar app | `CalendarContract`, `AlarmManager` for reminders |
| Gallery | Photo viewer | `MediaStore` |
| Files | File manager | Storage Access Framework or `MediaStore` plus direct storage access as a system app |
| Browser | Browser app | `WebView` (the built-in demo sites go away) |

## Performance assumptions to verify on the device

These assumptions shaped design choices (see [DECISIONS.md](DECISIONS.md)). They come from the
phone's published specifications and general knowledge of hardware of that era. They are **not
measured**:

- The S4 (SGH-I337M) is a Snapdragon 600 phone with an Adreno 320 GPU and 2 GB of RAM. Live
  background blur behind panels is assumed too expensive to run smoothly, so Lumen uses solid
  surfaces and scrims instead.
- The screen is Super AMOLED, so dark night surfaces should save power.
- Two variable fonts (58 KB) and vector assets keep the system image small.

All three should be confirmed on the owner's phone once a test build exists.
