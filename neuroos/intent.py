"""The Intent: NeuroOS's standard format for one command.

Every input device, simulated or real, turns what it detects into
Intents. Everything else in NeuroOS only ever deals with Intents, so it
never needs to know which device is plugged in.
"""

import time
from dataclasses import dataclass, field
from enum import Enum


class Command(Enum):
    """The five commands NeuroOS understands in v0.1."""

    NEXT = "NEXT"
    PREVIOUS = "PREVIOUS"
    SELECT = "SELECT"
    BACK = "BACK"
    PAUSE = "PAUSE"


class Origin(Enum):
    """Where an Intent's data really came from: our four honesty labels."""

    SIMULATED = "SIMULATED"  # made-up commands
    SYNTHETIC = "SYNTHETIC"  # made-up brain-like signals
    REPLAY = "REPLAY"  # real recorded data, played back
    LIVE = "LIVE"  # a real device, right now

    def describe(self) -> str:
        """A plain-language explanation to show the person using NeuroOS."""
        return _ORIGIN_DESCRIPTIONS[self]


_ORIGIN_DESCRIPTIONS = {
    Origin.SIMULATED: "no real brain signals are being used.",
    Origin.SYNTHETIC: "computer-generated test signals, not real brain signals.",
    Origin.REPLAY: "pre-recorded data, not a live person.",
    Origin.LIVE: "reading from a real device.",
}


@dataclass(frozen=True)
class Intent:
    """One decoded command, plus how sure we are and where it came from.

    frozen=True means an Intent can't be changed after it is created, so
    nothing can quietly raise its confidence or change its origin later.
    """

    command: Command
    confidence: float  # 0.0 = no idea, 1.0 = certain
    source: str  # which device sent it, e.g. "simulated.script"
    origin: Origin  # honesty label: simulated, synthetic, replay or live
    timestamp: float = field(default_factory=time.time)  # when it was created

    def __post_init__(self) -> None:
        # Runs automatically right after an Intent is created: reject bad data early.
        if not isinstance(self.command, Command):
            raise TypeError(f"command must be a Command, got {self.command!r}")
        if not isinstance(self.origin, Origin):
            raise TypeError(f"origin must be an Origin, got {self.origin!r}")
        if not 0.0 <= self.confidence <= 1.0:  # this check also rejects "not a number"
            raise ValueError(f"confidence must be between 0 and 1, got {self.confidence!r}")
        if not self.source:
            raise ValueError("source must name the device that sent this Intent")

    def label(self) -> str:
        """One line for people to read, e.g. '[SIMULATED] SELECT (92%) from simulated.script'."""
        return (
            f"[{self.origin.value}] {self.command.value} "
            f"({self.confidence:.0%}) from {self.source}"
        )
