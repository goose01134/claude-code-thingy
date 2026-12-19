"""Tests for the runner that connects devices to handlers."""

from neuroos.devices import ScriptedDevice
from neuroos.intent import Command
from neuroos.runner import run


def test_run_passes_every_intent_to_the_handler_in_order():
    received = []
    device = ScriptedDevice([Command.NEXT, Command.SELECT, Command.PAUSE])
    count = run(device, received.append)
    assert [intent.command for intent in received] == [
        Command.NEXT,
        Command.SELECT,
        Command.PAUSE,
    ]
    assert count == 3


def test_run_with_an_empty_script_handles_nothing():
    received = []
    assert run(ScriptedDevice([]), received.append) == 0
    assert received == []
