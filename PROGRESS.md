# NeuroOS — Progress Tracker

> Updated at the end of every working session.

## Where we are

**Phase:** Milestone 1 ✅ complete → next: Milestone 2 (safety filter + more simulators)
**Current version being built:** v0.1 "Foundation"

## Milestone 1 — "Hello, Intent"

- [x] 1.1 Project skeleton + "hello" program runs (2 tests passing)
- [x] 1.2 Intent defined + tests
- [x] 1.3 Device contract + scripted simulator + tests
- [x] 1.4 Runner prints labelled Intents end-to-end (27 tests passing)

## v0.1 feature checklist

- [x] Intent format
- [x] Command vocabulary (NEXT, PREVIOUS, SELECT, BACK, PAUSE)
- [x] Scripted simulator
- [ ] Keyboard simulator
- [ ] Noisy simulator
- [ ] Safety filter (confidence threshold, PAUSE)
- [ ] Interaction engine
- [ ] Communication Board demo
- [ ] Logbook
- [ ] Text interface
- [ ] Tests for every component

## Decision log

Each decision records *what* and *why*, so we can revisit it honestly.

| # | Date | Decision | Why | Status |
|---|------|----------|-----|--------|
| D1 | 2026-12-19 | Python for the core | Beginner-friendly; BCI ecosystem is Python; cross-platform (ARM64 + x86-64) | Accepted |
| D2 | 2026-12-19 | v0.1 uses only Python's built-in tools to run | Runs anywhere, including iPhone (a-Shell) | Proposed |
| D3 | 2026-12-19 | "Intent" is the standard format between layers | Keeps devices and apps independent | Proposed |
| D4 | 2026-12-19 | Every Intent carries `origin` + `source` (changed from a yes/no `simulated` flag) | Honesty rule #1. A yes/no flag couldn't tell made-up signals or replayed recordings apart from a live device; the four labels can | Accepted |
| D5 | 2026-12-19 | Text interface first; desktop UI tech decided at v0.2/v0.5 | Interface is most likely to change; core must not depend on it | Proposed |
| D6 | 2026-12-19 | 5-command vocabulary | Matches what real BCIs can reliably provide | Proposed |
| D7 | 2026-12-19 | This repository is NeuroOS's home; unrelated APK removed | A dedicated `neuroos` repository wasn't created; we can still move later with full history | Accepted |
| D8 | 2026-12-19 | "Flat" layout: the program in `neuroos/`, tests in `tests/` | Simplest layout: runs with `python -m neuroos` with no install step (also on iPhone via a-Shell) | Accepted |
| D9 | 2026-12-19 | Version number written in one place only (`neuroos/__init__.py`) | Two copies would eventually disagree | Accepted |
| D11 | 2026-12-19 | Devices hand over Intents one at a time (`intents()`) | Works the same for a short script and an endless live headset | Accepted |
| D12 | 2026-12-19 | Devices create Intents only through `make_intent()`, which stamps name + origin | No device can forget, or fake, its honesty label | Accepted |
| D13 | 2026-12-19 | Intents can't be changed once created | Nothing can quietly raise a confidence or change an origin later | Accepted |
| D10 | 2026-12-19 | Open-source licence | Must be chosen before the repository is made public; affects the business model | Open question |

## Session log

### Session 1 — 2026-12-19
- Wrote the master plan ([docs/PLAN.md](docs/PLAN.md)) and glossary
  ([docs/GLOSSARY.md](docs/GLOSSARY.md)).
- No code yet, on purpose: architecture first.
- **Waiting on you:** approve the plan; choose where the code should live.

### Session 2 — 2026-12-19
- Removed the unrelated APK; moved docs to the repository root (D7).
- **Task 1.1 done:** project skeleton, `python -m neuroos` prints a
  welcome banner that says input is SIMULATED.
- 2 tests passing. Proved the honesty test works by breaking a copy on
  purpose: it failed as it should.
- Next: Task 1.2 — define the Intent.

### Session 3 — 2026-12-19
- **Milestone 1 complete** (Tasks 1.2–1.4): the Intent, the device
  contract, the scripted simulator, and a runner. `python -m neuroos` now
  plays a 5-command demo, every line labelled `[SIMULATED]`.
- 27 tests passing. Two deliberate breaks in a copy (a device pretending
  to be LIVE; the confidence check removed) were both caught.
- Next: Milestone 2 — safety filter (ignore unsure commands, PAUSE always
  works), noisy simulator, keyboard simulator.
