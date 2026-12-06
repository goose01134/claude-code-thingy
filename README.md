# PROJECT LUMINOS

A custom Android-based operating system for the **Samsung Galaxy S4, model SGH-I337M**
(the Canadian model, which shipped with Android 5.0.1).

## Where things stand

| Milestone | Status |
|-----------|--------|
| **LUMINOS Web**: design system (Lumen) | Done |
| **LUMINOS Web**: OS shell (boot, lock, home, drawer, shade, quick settings, recents, volume, power, status bar, navigation) | Done |
| **LUMINOS Web**: built-in apps (Phone, Messages, Contacts, Settings, Calculator, Clock, Calendar, Gallery, Files, Browser) | Done; automated test passing in Chromium |
| **Firmware**: research, roadmap, Android base selection, device build | **Paused** by the owner before research began. Nothing has been built for, flashed to or tested on the phone. |

## LUMINOS Web

An interactive simulator of the whole OS that runs in a browser. It is the visual and behavioural
reference for the Android build. Open `luminos-web/index.html` to try it.
Details: [luminos-web/README.md](luminos-web/README.md).

![LUMINOS Web](luminos-web/docs/screens.jpg)

## Project rules

These come from the project brief and apply to all work, especially the firmware:

1. Do not pretend something works if it hasn't been tested.
2. Do not fabricate hardware compatibility.
3. Document every major development decision ([decision log](luminos-web/docs/DECISIONS.md)).
4. Build incrementally and test each component.
5. Never overwrite original firmware or backups.
6. Do not flash anything automatically.
7. Ask before performing destructive operations.
8. Keep a recoverable installation path.

## Repository contents

| Path | What it is |
|------|------------|
| `luminos-web/` | The LUMINOS Web simulator, its docs and tools |
| `Margin-1.0-debug.apk` | A file uploaded by the owner. It is not part of LUMINOS and has been left untouched. |

## Next steps (when the firmware milestone resumes)

1. Research which Android bases have working support for the SGH-I337M (kernel, device tree,
   vendor files, modem, camera), and record the evidence, not assumptions.
2. Plan a safe, reversible install path: a full backup of the original firmware first, and a
   tested way back to stock.
3. Choose the base together with the owner, then map LUMINOS Web onto it
   ([Android mapping](luminos-web/docs/ANDROID_MAPPING.md)).
