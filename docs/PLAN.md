# NeuroOS — Master Plan

> Living document. Last updated: 2026-12-19 (Planning phase).
> Words in *italics* the first time they appear are explained in [GLOSSARY.md](GLOSSARY.md).

---

## 1. What NeuroOS is (in plain language)

A *brain-computer interface* (BCI) is a device that reads signals from the
brain and turns them into information a computer can use. Today, the
best ones can reliably tell apart only **a small number of "commands"**
(think: "next", "select"), and they make mistakes.

That creates a gap: even when a BCI correctly detects "the user wants to
select", *something* has to decide **what "select" means right now** —
open an app? pick a letter? say a phrase out loud? That "something" is
NeuroOS.

**NeuroOS is the translator between "what the person intends" and "what the
computer does".** It does not read brains itself. It receives decoded
commands from any input device, checks them for safety, and turns them
into useful actions on screen.

Analogy: a TV remote has a few buttons, but the TV's menu system makes
those few buttons control everything. BCIs are the remote. NeuroOS is the
menu system — designed for remotes that have very few buttons and
sometimes press the wrong one.

### Why this is a real product, not just a concept

Because NeuroOS only needs "a few reliable commands", it is useful
**today**, before BCIs are mainstream: the same few commands can come from
a keyboard, a big assistive button (a "switch"), or an eye-blink sensor.
People with ALS, spinal-cord injuries, or cerebral palsy already use
"switch access" this way. NeuroOS can serve them now and upgrade to BCIs as
the hardware matures.

Industry evidence for this design: in May 2025 Apple announced a BCI Human
Interface Device protocol that lets BCIs act as inputs for its *Switch
Control* accessibility feature, and Synchron demonstrated a person with ALS
using an iPad with its implant. The direction of the industry is
"BCI = a few reliable switch-like commands + smart software on top."

## 2. Honesty rules (non-negotiable)

1. **Every command carries an `origin` (one of the four labels below) and
   a `source`.** Simulated input is always labelled as simulated — in the
   data, in the logs, and on screen. Devices can't skip this: the code
   stamps the label on automatically.
2. **We never call simulated, synthetic, or recorded data "live brain
   signals".** We use exactly four labels: *simulated* (made-up commands),
   *synthetic* (made-up signals), *replay* (real recorded data, played
   back), *live* (a real device, right now).
3. **Muscle signals are not brain signals.** Eye blinks and jaw clenches
   picked up by EEG headsets are muscle activity. They can be useful
   inputs, but we label them honestly.
4. **No medical claims.** Until we have proper advice, NeuroOS is described
   as accessibility input software, not a medical or emergency device.
5. **We publish real accuracy numbers**, including the bad ones.

## 3. Version 0.1 — the first realistic version

**Goal of v0.1:** prove the core idea in software — *the same application
can be controlled by different input devices without changing the
application.*

### In v0.1

| # | Feature | Why it matters |
|---|---------|----------------|
| 1 | **The Intent format** — one standard way to describe a command (name, confidence, source, time, origin label) | Everything else is built on this "common language" |
| 2 | **A small command vocabulary:** `NEXT`, `PREVIOUS`, `SELECT`, `BACK`, `PAUSE` | Real BCIs only produce a few reliable commands; designing for 5 now keeps us realistic |
| 3 | **Scripted simulator** — plays a pre-written list of commands | Lets us run and test everything automatically, from the cloud |
| 4 | **Keyboard simulator** — you type `n`, `p`, `s`, `b` to send commands | Lets a human try it (e.g. on your iPhone via a-Shell, or on any computer) |
| 5 | **Noisy simulator** — sometimes sends wrong or low-confidence commands, on purpose | Real decoders make mistakes; we must test that NeuroOS handles them |
| 6 | **Safety filter** — ignores low-confidence commands; `PAUSE` always works | Prevents accidental actions; the user stays in control |
| 7 | **Interaction engine** — turns a command + "where you are in the menu" into an action | The heart of NeuroOS |
| 8 | **Demo app: Communication Board** — menus like *Needs → Water* that produce a phrase | A genuinely useful accessibility tool, small enough to build |
| 9 | **Logbook** — records every command and action to a file | Debugging now; research evidence later |
| 10 | **Text-based interface** (runs in a *terminal*) | Simplest interface that works everywhere, including in the cloud |
| 11 | **Automated tests** for every component | So we know each piece works, and keeps working |

### Not in v0.1 (on purpose)

Real hardware · signal processing · machine learning · controlling the
whole computer (mouse/keyboard) · graphical desktop app · accounts · cloud
services. Each comes later, on top of a foundation we trust.

### "Done" means

- The Communication Board can be fully used with only the 5 commands.
- It works with **at least two different simulated devices** with **zero
  changes** to the engine — proving the input abstraction works.
- Low-confidence commands are ignored; `PAUSE` always works.
- All automated tests pass, and you have seen them run.

## 4. Architecture

```
[ Input Device ]        simulated now, real later
       ↓  raw signal or ready-made command
[ Decoder ]             signal → Intent (does nothing in v0.1)
       ↓  Intent
[ Input Layer ]         one standard format + safety filter
       ↓  trusted Intent
[ Interaction Engine ]  Intent + context → Action
       ↓  Action
[ Interface ]           what the person sees/hears

[ Logbook ]  records everything, alongside all layers
```

### The layers, explained

1. **Input devices (adapters).** Each device — simulated or real — gets a
   small "adapter" that follows the same *contract*: "give me your next
   command". Adding a new device = writing one new adapter. Nothing else
   changes. *(Requirement 1, 2, 3.)*
2. **Decoders.** Real BCIs produce raw wave-like signals that must be
   turned into commands. That's the decoder's job. Simulated devices
   already produce commands, so in v0.1 this layer just passes them
   through — but the slot exists so we don't have to redesign later.
3. **Input layer (the abstraction).** Converts everything into the
   standard **Intent** and applies safety rules (confidence threshold,
   pause, later: "confirm before important actions"). *(Requirement 1, 5.)*
4. **Interaction engine.** Knows the current context ("you're in the Needs
   menu, item 2 is highlighted") and decides what an Intent does. *(Req. 4.)*
5. **Interface.** Shows the result. Text now; a modern desktop app later.
   The engine never depends on the interface, so we can swap it. *(Req. 6.)*

### An Intent, concretely

```
Intent
  name:       SELECT
  confidence: 0.92                 (how sure the decoder is, 0–1)
  source:     simulated.keyboard   (who sent it)
  origin:     SIMULATED            (honesty label)
  time:       12:04:31.205
```

### Key technical decisions (and why)

| Decision | Why |
|----------|-----|
| **Python** for the core | Beginner-friendly; the real BCI world (BrainFlow, Lab Streaming Layer, MNE, MOABB) is mostly Python; free, open source; runs on ARM64 and x86-64 |
| **v0.1 uses only Python's built-in tools** (no extra packages to run it) | Runs anywhere — cloud, iPhone (a-Shell), Raspberry Pi, any laptop. Fewer things to break |
| **pytest** for tests (development only) | Tests read like plain sentences (`assert board.selected == "Water"`) |
| **Intent is the one "currency"** passed between layers | Keeps layers independent: devices don't know about apps, apps don't know about devices |
| **Text interface first; desktop technology decided later** (likely candidates: Tauri, a local web app, or Qt) | The interface is the part most likely to change; deciding later costs nothing because the core doesn't depend on it |
| **Open-source tools only** | Free, inspectable, no vendor lock-in |

## 5. Roadmap

Each version is usable on its own. No dates — we move at a learning pace.

| Version | Name | What it adds |
|---------|------|--------------|
| **v0.1** | Foundation | Everything in section 3 |
| **v0.2** | See it & hear it | Visual interface, text-to-speech, settings (speed, thresholds), **single-switch scanning mode** (the highlight moves by itself; one `SELECT` command controls everything — huge accessibility win) |
| **v0.3** | Signals in the pipe | BrainFlow adapter using its **synthetic board** (made-up brain-like signals), so the decoder layer comes alive; real assistive-switch support (most USB switches act like keyboards) |
| **v0.4** | Real data, offline | **Replay device** using public, real EEG recordings; first real decoder; honest accuracy report; Lab Streaming Layer adapter |
| **v0.5** | Control the computer | Mouse/keyboard/app control through operating-system accessibility features; desktop packaging for Windows, macOS, Linux on x86-64 and ARM64; automatic builds/tests on GitHub |
| **v1.0** | First hardware pilot | Live test with a low-cost EEG device, published results, feedback from accessibility users, privacy and safety review |

## 6. Tools

### Now — $0 beyond your existing Claude Pro

| Tool | What it does for us | Runs on iPhone? |
|------|---------------------|-----------------|
| **Claude app → Claude Code** | Your "development computer" in the cloud: writes, runs and tests code | Yes (it runs in the cloud; you control it from the app) |
| **GitHub** (free) | Stores our code and its full history. Cloud sessions are temporary, so we save to GitHub at the end of every session | Yes (website + free GitHub app) |
| **GitHub mobile app** (free) | Browse files and changes comfortably on your phone | Yes |
| **a-Shell** (free, open source, optional) | Runs Python directly on your iPhone so you can *use* NeuroOS yourself with the keyboard simulator | Yes |
| **GitHub Codespaces** (free monthly allowance, optional) | A full code editor in the browser | Works, but cramped on iPhone; much better on iPad |

### Later — when you have any computer (even a used laptop or a Raspberry Pi 5)

Python 3, VS Code, Git — all free. A Raspberry Pi is ARM64, which makes it
a cheap way to test our ARM64 support.

### Later still — open-source BCI building blocks (all free)

- **BrainFlow** — one programming interface for many EEG devices (OpenBCI,
  Muse, Neurosity, BrainBit, and more). Includes a **synthetic board**
  (fake signals for testing) and **file playback**. Ready-made for Windows,
  macOS and Linux PCs; on ARM boards like a Raspberry Pi it may need to be
  built from source — we'll check when we get there.
- **Lab Streaming Layer (LSL)** — the research standard for streaming
  signals between programs.
- **MNE-Python** — EEG analysis.
- **MOABB** — easy access to public BCI datasets and fair benchmarks.

### Hardware — do NOT buy yet

Not needed before v1.0. Candidates: OpenBCI (open-source hardware), Muse
(consumer headband), Neurosity Crown. Prices range from a few hundred to
over a thousand dollars. Try to **borrow first** (NeuroTechX community,
university labs, hackathons).

## 7. Milestone 1 — "Hello, Intent"

**Outcome:** a tiny program that plays a script of simulated commands and
prints them clearly labelled `[SIMULATED]`, plus tests proving it works.

| Task | What happens | What you learn |
|------|--------------|----------------|
| 1.1 | Create the project skeleton (folders + a "hello" program) and run it | What a project's folders are for; what "running a program" means |
| 1.2 | Define the **Intent** and write its first tests | What data and tests are |
| 1.3 | Define the **device contract** and build the **scripted simulator** | What an "interface/contract" is, and why it enables real hardware later |
| 1.4 | Connect them: a runner that prints each Intent as it arrives | How pieces of a program talk to each other |

Each task: I explain → I write a small amount of code → we run it → we run
the tests → I explain the output → we save to GitHub → we update
[PROGRESS.md](../PROGRESS.md).

## 8. Path to real BCI hardware — the "honesty staircase"

Each step only adds a new **adapter** at the bottom of the architecture.
Everything above it stays the same — that's the payoff of this design.

| Step | Data | Label | Tests | When |
|------|------|-------|-------|------|
| 1 | Made-up commands | *simulated* | Our software logic | v0.1 |
| 2 | Made-up brain-like signals from BrainFlow's synthetic board | *synthetic* | That signal data flows through the pipeline at realistic speeds | v0.3 |
| 3 | Real recorded brain data from public research datasets (e.g. the PhysioNet EEG Motor Movement/Imagery dataset, 109 volunteers) | *replay* | Whether a decoder can actually find commands in real EEG — measured honestly, offline | v0.4 |
| 4 | A real headset, on you | *live* | Real-world accuracy, speed, false alarms | v1.0 |
| 5 | Partners and real users | *live* | Whether it helps people — only with informed consent and an ethics review, usually through a university partner | After v1.0 |

**Realistic expectations for non-invasive (headset) BCIs:** they are slow
and noisy. Dependable control usually means a handful of commands, using
techniques like SSVEP (looking at flickering targets) or P300 (reacting to
a highlighted item). That's exactly why NeuroOS is built around few
commands, confidence scores and safety filters.

**Implanted BCIs** (Neuralink, Synchron, others) are not available to us.
We don't depend on them. If any offers a public developer kit in future,
it becomes one more adapter. Standards like Apple's BCI HID protocol are
worth tracking as a possible future integration point.

## 9. Company track (runs alongside the code)

- **First users (hypothesis):** people who use switch access or
  communication aids today, plus their caregivers and therapists; and BCI
  researchers who need an application layer.
- **What makes us different:** device-agnostic; designed for few, noisy
  commands; honest about what's simulated; open-source core (builds
  trust — neural data is sensitive).
- **Risks to manage:**
  - *Regulation:* how a product is described ("intended use") can make it
    a regulated medical device. Avoid medical claims until advised.
  - *Privacy:* several US states (including Colorado and California) treat
    neural data as sensitive personal data. Design for local-only data by
    default.
  - *Market timing:* consumer BCI hardware is still immature — which is why
    NeuroOS must be useful with today's switches too.
- **Possible business models (decide later):** open-core (free core,
  paid extras/support), paid device integrations, research licences;
  non-dilutive grants (e.g. US SBIR/STTR programmes) once there's a
  working prototype.
- **Free, high-value early actions:** talk to people who use assistive
  technology; join the NeuroTechX community; learn how switch scanning
  works in practice.
