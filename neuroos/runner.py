"""Connects an input device to whatever should react to its Intents."""

from collections.abc import Callable

from neuroos.devices.base import InputDevice
from neuroos.intent import Intent


def run(device: InputDevice, handle: Callable[[Intent], None]) -> int:
    """Pass every Intent from `device` to `handle`, in order.

    Returns how many Intents were handled. Later versions will put the
    safety filter and the interaction engine between the two.
    """
    count = 0
    for intent in device.intents():
        handle(intent)
        count += 1
    return count
