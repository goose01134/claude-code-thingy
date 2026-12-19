# NeuroOS

**An open, device-agnostic interaction layer for brain-computer interfaces
and other low-bandwidth assistive inputs.**

NeuroOS turns a few decoded commands — from a BCI, an assistive switch, or
a simulator — into useful, safe computer interactions.

> **Status:** early development (v0.1). All input in early versions is
> **simulated** and always labelled as such. NeuroOS does not read brain
> signals itself and makes no medical claims.

## Try it

Needs Python 3.10 or newer. From this folder:

```
python -m neuroos        # run NeuroOS
python -m pytest         # run the automated tests (needs pytest)
```

## What's where

```
neuroos/       the NeuroOS program itself
tests/         automated tests that check the program works
docs/          plan and glossary
PROGRESS.md    what's done, what's next, decision log
pyproject.toml settings for Python tools
.gitignore     files Git should not save
```

## Documents

- [docs/PLAN.md](docs/PLAN.md) — vision, v0.1 scope, architecture, roadmap,
  tools, hardware path, company track
- [PROGRESS.md](PROGRESS.md) — what's done, what's next, decision log
- [docs/GLOSSARY.md](docs/GLOSSARY.md) — plain-language meaning of every
  technical term
