# NeuroOS Glossary

Plain-language meanings of every technical word we use. New words get
added as they come up.

## Brain & BCI words

- **BCI (brain-computer interface):** a device that reads brain activity
  and turns it into information a computer can use.
- **EEG:** measuring the brain's electrical activity with sensors on the
  scalp (no surgery). Noisy but safe and affordable.
- **Invasive / non-invasive:** invasive BCIs are implanted by surgery;
  non-invasive ones are worn, like a headset.
- **Signal:** the stream of measurements coming from a device, like a
  constantly updating wiggly line.
- **Decoder:** the part that looks at signals and guesses which command the
  person intended.
- **Confidence:** how sure the decoder is about its guess, from 0 (no idea)
  to 1 (certain).
- **False positive:** the system thinks you gave a command when you didn't.
  The most dangerous kind of mistake for a BCI.
- **SSVEP / P300:** two common techniques that let headset BCIs detect
  choices: looking at a flickering target, or the brain's "that one!"
  reaction when the item you want is highlighted.
- **Switch access:** an accessibility method where a person controls a
  device with one or a few buttons ("switches"), while the screen
  highlights options one by one.
- **Simulated / synthetic / replay / live:** our four honesty labels — see
  PLAN.md, section 2.

## Software words

- **Program / code:** written instructions a computer follows.
- **Python:** the programming language we're using. Known for being
  readable.
- **Terminal (command line):** a text window where you type commands to the
  computer and it replies in text.
- **Run:** tell the computer to carry out a program.
- **Test (automated test):** a small program that checks another part of
  the program works, e.g. "after SELECT on 'Water', the board should say
  'I need water'". Tests let us change things without fear.
- **Bug:** a mistake in code.
- **Library / package:** code someone else wrote that we can reuse. Our
  own `neuroos/` folder is also a package: a folder of Python files that
  belong together.
- **Function:** a named, reusable set of instructions, like `banner()`.
  It can give back a result ("return" it). Written with `def`.
- **`python -m neuroos`:** "Python, run the `neuroos` package". Python then
  runs the file `neuroos/__main__.py`.
- **`__init__.py`:** the file that marks a folder as a Python package.
- **pytest:** the tool we use to run automated tests. It finds files whose
  names start with `test_` and runs every function inside whose name
  starts with `test_`.
- **assert:** "this must be true". If it's false, the test fails.
- **Class:** a blueprint for a kind of thing, e.g. `Intent` or
  `ScriptedDevice`. Each thing made from it has the same details and
  abilities.
- **Enum:** a fixed list of allowed choices, e.g. the five commands, or
  the four honesty labels. Anything else is rejected.
- **Error (exception):** how Python says "this is wrong, stop". We
  deliberately raise errors for bad data, e.g. a confidence of 150%.
- **Handler:** the code that reacts when something arrives, e.g. printing
  each Intent.
- **Version number (0.1.0.dev0):** major.minor.patch. `dev0` = still in
  development.
- **SDK (software development kit):** a package from a device maker that
  lets programmers talk to their device.
- **API:** the set of "buttons and dials" a piece of software offers to
  other software.
- **Interface (contract):** a promise like "every device must be able to
  answer: what's your next command?". Anything that keeps the promise can
  be plugged in.
- **Adapter:** a small piece of code that makes one specific device keep
  that promise — like a travel plug adapter.
- **Data model:** the agreed shape of a piece of information (e.g. what an
  Intent contains).
- **Event:** "something happened" message, e.g. "an Intent just arrived".
- **Layer:** a group of code with one job, stacked on others (devices at
  the bottom, interface at the top).
- **Modular:** built from separate, replaceable pieces.
- **UI (user interface):** what the person sees and interacts with.
- **Cross-platform:** works on different operating systems (Windows,
  macOS, Linux) and processor types.
- **ARM64 / x86-64:** the two main families of computer processors. ARM64:
  iPhones, newer Macs, Raspberry Pi. x86-64: most Windows PCs and older
  Macs.
- **Open source:** software whose code is public and free to use under a
  licence.

## Git & GitHub words

- **Repository (repo):** a project folder whose full history is tracked.
- **Commit:** a saved snapshot of the project, with a note describing the
  change.
- **Branch:** a separate line of work, so changes can be tried without
  disturbing the main version.
- **Push:** upload commits to GitHub.
- **GitHub:** a website that stores repositories online.
