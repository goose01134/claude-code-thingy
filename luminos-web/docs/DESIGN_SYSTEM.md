# Lumen: the LUMINOS design language

Lumen is the visual and interaction language of LUMINOS. The source of truth is
[`css/tokens.css`](../css/tokens.css). The living style guide,
[`design-system.html`](../design-system.html), renders every token, icon, component and wallpaper
from the same code the OS uses. This document explains the reasoning behind them.

## The idea

**An interface lit by the day.** The signature image is the sun's arc rising over a horizon.

- The **Horizon** wallpaper is a landscape whose sun (or moon) moves along its real path through
  the day. At dawn and dusk the sky warms; at night the stars come out.
- The **lock screen** draws the same arc as a thin line with sunrise and sunset times. The sun on
  the line sits exactly over the sun in the wallpaper.
- The **Auto theme** (the default) switches between Day and Night surfaces at sunrise and
  sunset, so the phone is bright when the world is bright and dark when it is dark.
- The arc returns as the **boot animation**, the **logo** (a sun rising over a horizon line),
  progress rings, the timer dial and the stopwatch.

The sun model is a simple astronomical approximation fixed at latitude 45° N. It is described
in [ARCHITECTURE.md](ARCHITECTURE.md).

## Principles

1. **Lit by the day.** The wallpaper and theme follow sunrise and sunset. Night is designed as its
   own palette (deep sky blue), not an inverted day.
2. **One light per screen.** Surfaces stay calm and neutral. The accent colour marks the single
   most important thing: the primary button, the active tab, a slider's level, an "on" switch.
3. **Gestures first, buttons always.** Every swipe has a visible alternative: the shade has a
   close handle, notifications have Clear all, Recents has Clear all, and Back closes everything.
4. **Light on the hardware.** Two variable fonts (58 KB in total), vector icons, procedural
   wallpapers, no live blur. Night surfaces keep most AMOLED pixels dark, which saves power on
   the S4's Super AMOLED panel.

## Units

Inside the simulated screen, **1 CSS pixel = 1 Android dp**. The Galaxy S4 is an xxhdpi device
(density 3.0), so the 360 × 640 dp screen is exactly 1080 × 1920 physical pixels. Every size in
this document and in `tokens.css` can be copied unchanged into Android `dimens.xml`.

## Colour

### Spectrum (app identity, the same in Day and Night)

| Token        | Hex       | Used for |
|--------------|-----------|----------|
| `--flare`    | `#F04E23` | **System accent** (sunrise vermilion), Gallery |
| `--sun`      | `#FFB21E` | Sun, warnings in Night, holidays |
| `--cobalt`   | `#2F5BFF` | Messages, accent option |
| `--lagoon`   | `#00A3A3` | Files, accent option |
| `--moss`     | `#3E9A3A` | Phone |
| `--rose`     | `#E8406A` | Contacts, accent option |
| `--orchid`   | `#A646C9` | Browser, Sound settings |
| `--slate`    | `#4B5670` | Settings |
| `--graphite` | `#22283A` | Calculator, Clock |

Each hue has a lighter `-2` partner (e.g. `--flare-2: #FF7A45`) used for gradients on app tiles.

The user can change the accent in Settings › Display: **Flare** (default), **Cobalt**,
**Lagoon** (`#00908F`, darkened for contrast), **Rose** or **Sun**. Sun uses dark text on the
accent; the others use white.

### Surfaces

| Role         | Day       | Night     | Notes |
|--------------|-----------|-----------|-------|
| `--bg`       | `#FFFFFF` | `#0B1020` | Window background ("deep sky" at night) |
| `--surface`  | `#F3F4F8` | `#141A2E` | Grouped rows, cards |
| `--surface-2`| `#E9EBF2` | `#1E2541` | Pressed state, input fields |
| `--raised`   | `#FFFFFF` | `#182036` | Sheets, dialogs, menus |
| `--line`     | `#DFE2EB` | `#262E4A` | Dividers |
| `--ink`      | `#10131C` | `#EEF1FA` | Primary text |
| `--ink-2`    | `#4A5064` | `#A9B0C6` | Secondary text |
| `--ink-3`    | `#8A90A3` | `#697190` | Tertiary text, disabled |
| `--ok`       | `#1E9E57` | `#3FCB7E` | Success |
| `--warn`     | `#D98A00` | `#FFB21E` | Warning |
| `--danger`   | `#D9342B` | `#FF6259` | Destructive actions, errors |
| `--scrim`    | 42 % ink  | 60 % black | Behind dialogs and sheets |

`--accent-soft` is the accent mixed 13 % (Day) or 20 % (Night) into the background. It is used for
selected rows and tonal buttons.

**Status bar colour** follows whatever is underneath: white icons over dark wallpapers, the
Night theme and dark full-screen surfaces; `#10131C` icons over light wallpapers and Day apps. An
app can request either with `ctx.setStatusBar("light" | "dark")`.

## Typography

Two open-source variable fonts, bundled with the OS (SIL Open Font License 1.1):

- **Sora** (display): clocks, numbers, titles. Geometric, slightly wide; its numerals are
  distinctive at large sizes.
- **Manrope** (text): everything you read. Compact and highly legible at small sizes.

| Token          | Size  | Font and weight | Used for |
|----------------|-------|-----------------|----------|
| `--fs-clock`   | 76 dp | Sora 250        | Lock-screen clock |
| `--fs-display` | 44 dp | Sora 300        | Home date, calculator result, alarm times |
| `--fs-title-l` | 30 dp | Sora 600        | Large app titles ("Settings", "Contacts") |
| `--fs-title`   | 20 dp | Sora 600        | App bars, dialog titles |
| `--fs-head`    | 16 dp | Manrope 700     | List item titles |
| `--fs-body`    | 15 dp | Manrope 500     | Body text |
| `--fs-small`   | 13 dp | Manrope 600     | Secondary lines |
| `--fs-label`   | 12 dp | Manrope 700     | Labels, chips, section headings |
| `--fs-micro`   | 11 dp | Manrope 700     | Icon labels on Home |

All sizes multiply by `--ts`, the user's font size from Settings › Display: Small (90 %), Default, Large (112 %) or Largest (125 %).
On Android these become `sp` values, so the system font scale applies too.

## Space and shape

**Spacing** sits on a 4 dp grid: `--s1` 4, `--s2` 8, `--s3` 12, `--s4` 16, `--s5` 20, `--s6` 24, `--s8` 32,
`--s10` 40, `--s12` 48. The screen gutter is 16 dp. Every touch target is at least 48 dp (`--touch`).

**Corner radius** grows with the size of the surface:

| Token     | Radius | Used for |
|-----------|--------|----------|
| `--r-xs`  | 6 dp   | Small badges, tags |
| `--r-s`   | 10 dp  | Inputs, small cards |
| `--r-m`   | 16 dp  | Grouped lists, cards, menus |
| `--r-l`   | 22 dp  | Sheets, dialogs, widgets |
| `--r-xl`  | 28 dp  | Large surfaces |
| `--r-pill`| full   | Buttons, chips, search fields, switches |
| `--r-tile`| 30 %   | App icon tiles |

**System bars:** status bar 24 dp. The on-screen navigation bar (optional, because the S4 has hardware keys) is 48 dp.

## App tiles

Each app icon is a rounded square tile (30 % radius) filled with a diagonal gradient between the
app's two spectrum colours. A white line glyph sits on top, and a soft dome of light glows across
the top edge of the tile, like a sun just over the horizon. Two tiles are live: **Clock** shows the
current time with moving hands, and **Calendar** is a paper tile showing today's weekday and date.
Tile colours are defined in [`js/system/registry.js`](../js/system/registry.js).

## Icons

About 110 icons, drawn for LUMINOS on a 24 dp grid with a 1.8 dp round-capped, round-joined
stroke and no fills, except for small accents such as the battery level. The home key glyph is
the LUMINOS mark. Source: [`js/core/icons.js`](../js/core/icons.js). Every icon is a single SVG
path set, so it converts directly to an Android VectorDrawable.

## Motion

Things enter fast and settle softly; they leave quickly.

| Token           | Curve                           | Used for |
|-----------------|---------------------------------|----------|
| `--ease`        | `cubic-bezier(.2, 0, 0, 1)`     | Standard movement |
| `--ease-out`    | `cubic-bezier(.05, .7, .1, 1)`  | Entering (decelerate) |
| `--ease-in`     | `cubic-bezier(.3, 0, .8, .15)`  | Exiting (accelerate) |
| `--ease-spring` | `cubic-bezier(.34, 1.36, .64, 1)` | Small playful overshoot (toggles, badges) |

| Token       | Duration | Used for |
|-------------|----------|----------|
| `--t-fast`  | 120 ms   | Press feedback, colour changes |
| `--t-med`   | 240 ms   | Panels, menus, toasts |
| `--t-slow`  | 400 ms   | Page transitions |
| `--t-bloom` | 460 ms   | App open |

**Signature transitions**

- **Bloom** (opening an app from Home or the drawer): the app grows out of its icon as an expanding
  circle (circular reveal, 460 ms, `--ease-out`) while Home recedes to 94 % scale and 60 % opacity.
- **Rise** (one app opening another): the new app slides up 7 % and fades in (320 ms).
- **Return** (Home): the app shrinks back into its icon.
- **Panels follow the finger.** The shade, drawer and Recents track the drag 1:1 and then settle
  according to the release velocity.

All durations multiply by `--anim`, the animation scale in Developer options (off, 0.5×, 1×, 1.5×,
2×, or 5× slow motion for checking transitions). **Reduce motion** in Accessibility sets it to 0: things
then appear without animating, and looping animations (pulsing call rings, typing dots, the unlock
hint) stop.

## Components

Defined in [`js/system/ui.js`](../js/system/ui.js) and styled in [`css/components.css`](../css/components.css):

| Component | Notes |
|-----------|-------|
| Button | Variants: filled (accent), tonal (`--accent-soft`), outline, text; pill-shaped, 44 dp high |
| Icon button | 48 dp target, 24 dp icon |
| Row / group | List rows with optional leading icon tile or avatar, two lines, trailing value or chevron; groups sit on `--surface` with a 16 dp radius |
| Switch row | Row with a switch; tapping anywhere on the row toggles it |
| Switch | 46 × 28 dp; accent track when on; the knob moves with a small spring |
| Slider | Thick (44 dp, 16 dp radius) track whose fill is the accent, with the icon inside the track |
| Tabs | Bottom tab bar with icons and labels; the active tab's icon lifts and gets the accent |
| Segmented control | Two to four options in a pill |
| Chip | Filter and choice chips |
| Field | Filled single- or multi-line text field with a small label above |
| Avatar | Initials on a colour picked from the name (stable across apps) |
| Arc ring | Circular progress drawn as a sun arc (timer, storage, battery) |
| Page / Stack | App bar plus scrolling body; the stack handles push and pop with a slide, and Back pops |
| Dialog, confirm, prompt | Centred card on a scrim; destructive actions use `--danger` |
| Sheet | Bottom sheet, draggable down to dismiss |
| Menu | Pop-up menu anchored to the element that opened it |
| Toast | Short message above the bottom edge, optionally with an action (e.g. Undo) |
| Wheel / time picker | Scroll wheels with snap (alarm and timer) |
| Empty state | Large outline icon, title, one line of help |

## Wallpapers

All six are original and procedurally drawn as SVG. They scale to any resolution and can be
exported as 1080 × 1920 PNGs with `tools/export-wallpapers.mjs`.

| Name | Tone | Description |
|------|------|-------------|
| **Horizon** (default, live) | follows the sun | Hills and a lake under a sky that changes through dawn, day, dusk and night |
| Tide | dark | Layered teal waves under a pale moon |
| Strata | dark | Warm sedimentary bands, from wine to sun |
| Lumen | dark | The arc and sun as a glowing line on deep blue |
| Fern | light | Rolling greens under a soft sun |
| Paper | light | Concentric arcs on warm paper with a single Flare sun |

A Gallery photo can also be set as the wallpaper.

## Sound

Placeholder sounds are synthesised in the browser. The names are final; the sounds are not.
Ringtones: **Daybreak** (default), Meridian, Lantern. Notification sounds: **Glint** (default),
Ripple, Pebble. Short system sounds play for unlock, typing (if touch sounds are on), sending a
message, deleting and so on.

## Voice and writing

- Short, plain, warm: "Swipe up to unlock", "Battery low · 15%", "Turn on Battery saver to keep going longer."
- Sentence case everywhere. No exclamation marks in system text.
- Say what will happen on the button: "Delete", "Erase everything", not "OK".
- Canadian English spelling (colour, favourite, centre).
