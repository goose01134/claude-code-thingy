"""This is what runs when you type:  python -m neuroos"""

from neuroos import __version__


def banner() -> str:
    """Return the welcome message NeuroOS shows when it starts."""
    return (
        f"NeuroOS {__version__}\n"
        "Mode: SIMULATED - no real brain signals are being used."
    )


def main() -> None:
    print(banner())


if __name__ == "__main__":
    main()
