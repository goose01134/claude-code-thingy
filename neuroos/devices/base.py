"""The contract every NeuroOS input device must follow."""

from abc import ABC, abstractmethod
from collections.abc import Iterator

from neuroos.intent import Command, Intent, Origin


class InputDevice(ABC):
    """The starting point for every input device, simulated or real.

    To add a new device (a keyboard, a BrainFlow headset, ...) you write a
    small class based on this one that sets `name` and `origin` and fills
    in `intents()`. Nothing else in NeuroOS has to change.
    """

    name: str  # e.g. "simulated.script"
    origin: Origin  # honesty label for everything this device produces

    @abstractmethod
    def intents(self) -> Iterator[Intent]:
        """Give back Intents one at a time, as they happen.

        A device with a fixed list (like a script) simply stops when done.
        """

    def make_intent(self, command: Command, confidence: float = 1.0) -> Intent:
        """Create an Intent already stamped with this device's name and origin.

        Devices always create Intents through here, so no device can
        forget, or fake, its honesty label.
        """
        return Intent(
            command=command,
            confidence=confidence,
            source=self.name,
            origin=self.origin,
        )
