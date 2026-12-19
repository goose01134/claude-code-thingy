"""Tests for the device contract and the scripted simulator."""

import pytest

from neuroos.devices import InputDevice, ScriptedDevice
from neuroos.intent import Command, Origin


def commands(device):
    """Just the command names a device sends, in order."""
    return [intent.command for intent in device.intents()]


def test_scripted_device_plays_commands_in_order():
    device = ScriptedDevice([Command.NEXT, Command.PREVIOUS, Command.SELECT])
    assert commands(device) == [Command.NEXT, Command.PREVIOUS, Command.SELECT]


def test_scripted_intents_are_always_labelled_simulated():
    device = ScriptedDevice([Command.NEXT, (Command.SELECT, 0.5)])
    for intent in device.intents():
        assert intent.origin is Origin.SIMULATED
        assert intent.source == "simulated.script"


def test_a_command_on_its_own_is_fully_confident():
    [intent] = ScriptedDevice([Command.BACK]).intents()
    assert intent.confidence == 1.0


def test_a_scripted_confidence_is_kept():
    [intent] = ScriptedDevice([(Command.SELECT, 0.4)]).intents()
    assert intent.confidence == 0.4


def test_an_empty_script_sends_nothing():
    assert commands(ScriptedDevice([])) == []


def test_a_script_can_be_played_again():
    device = ScriptedDevice([Command.NEXT, Command.SELECT])
    assert commands(device) == commands(device)


def test_a_bad_confidence_in_a_script_is_rejected():
    with pytest.raises(ValueError):
        list(ScriptedDevice([(Command.SELECT, 2.0)]).intents())


def test_a_device_that_skips_part_of_the_contract_cannot_be_used():
    class Incomplete(InputDevice):
        name = "test.incomplete"
        origin = Origin.SIMULATED
        # intents() is missing

    with pytest.raises(TypeError):
        Incomplete()
