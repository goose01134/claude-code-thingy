"""Input devices: everything that can send commands to NeuroOS."""

from neuroos.devices.base import InputDevice
from neuroos.devices.scripted import ScriptedDevice

__all__ = ["InputDevice", "ScriptedDevice"]
