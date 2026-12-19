"""A simulated device that plays a pre-written list of commands."""

from collections.abc import Iterator, Sequence

from neuroos.devices.base import InputDevice
from neuroos.intent import Command, Intent, Origin

# One step of a script: a command on its own (100% confident),
# or a command with a confidence, e.g. (Command.SELECT, 0.4).
Step = Command | tuple[Command, float]


class ScriptedDevice(InputDevice):
    """Plays the same commands, in the same order, every time.

    Ideal for automated tests and demos: no person or hardware needed.
    """

    name = "simulated.script"
    origin = Origin.SIMULATED

    def __init__(self, steps: Sequence[Step]) -> None:
        self.steps = list(steps)

    def intents(self) -> Iterator[Intent]:
        for step in self.steps:
            if isinstance(step, Command):
                yield self.make_intent(step)
            else:
                command, confidence = step
                yield self.make_intent(command, confidence)
