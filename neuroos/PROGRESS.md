# NeuroOS — Progress Tracker

> Updated at the end of every working session.

## Where we are

**Phase:** Planning ✅ → next: Milestone 1, Task 1.1
**Current version being built:** v0.1 "Foundation"

## Milestone 1 — "Hello, Intent"

- [ ] 1.1 Project skeleton + "hello" program runs
- [ ] 1.2 Intent defined + first tests pass
- [ ] 1.3 Device contract + scripted simulator + tests
- [ ] 1.4 Runner prints labelled Intents end-to-end

## v0.1 feature checklist

- [ ] Intent format
- [ ] Command vocabulary (NEXT, PREVIOUS, SELECT, BACK, PAUSE)
- [ ] Scripted simulator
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
| D1 | 2026-12-19 | Python for the core | Beginner-friendly; BCI ecosystem is Python; cross-platform (ARM64 + x86-64) | Proposed |
| D2 | 2026-12-19 | v0.1 uses only Python's built-in tools to run | Runs anywhere, including iPhone (a-Shell) | Proposed |
| D3 | 2026-12-19 | "Intent" is the standard format between layers | Keeps devices and apps independent | Proposed |
| D4 | 2026-12-19 | Every Intent carries `simulated` + `source` | Honesty rule #1 | Proposed |
| D5 | 2026-12-19 | Text interface first; desktop UI tech decided at v0.2/v0.5 | Interface is most likely to change; core must not depend on it | Proposed |
| D6 | 2026-12-19 | 5-command vocabulary | Matches what real BCIs can reliably provide | Proposed |
| D7 | 2026-12-19 | Planning docs live in `neuroos/` in this repository for now | Keeps them separate from unrelated files; a dedicated repository may come next | Open question |

## Session log

### Session 1 — 2026-12-19
- Wrote the master plan ([docs/PLAN.md](docs/PLAN.md)) and glossary
  ([docs/GLOSSARY.md](docs/GLOSSARY.md)).
- No code yet, on purpose: architecture first.
- **Waiting on you:** approve the plan; choose where the code should live.
