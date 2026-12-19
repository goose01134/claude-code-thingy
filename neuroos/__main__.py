"""This is what runs when you type:  python -m neuroos"""

from neuroos import __version__
from neuroos.devices import ScriptedDevice
from neuroos.intent import Command, Intent, Origin
from neuroos.runner import run

# A short demo: move down twice, select (92% sure), go back, then pause.
DEMO_SCRIPT = [
    Command.NEXT,
    Command.NEXT,
    (Command.SELECT, 0.92),
    Command.BACK,
    Command.PAUSE,
]


def banner(origin: Origin) -> str:
    """The welcome message, including an honest note on where input comes from."""
    return f"NeuroOS {__version__}\nMode: {origin.value} - {origin.describe()}"


def show(intent: Intent) -> None:
    print("  " + intent.label())


def main() -> None:
    device = ScriptedDevice(DEMO_SCRIPT)
    print(banner(device.origin))
    print(f"\nPlaying demo script from {device.name}:")
    count = run(device, show)
    print(f"\nDone: {count} commands received.")


if __name__ == "__main__":
    main()
