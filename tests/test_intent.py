"""Tests for the Intent, NeuroOS's standard command format."""

import dataclasses
import math
import time

import pytest

from neuroos.intent import Command, Intent, Origin


def make(**changes):
    """A valid Intent, with whichever details a test wants to change."""
    details = dict(
        command=Command.SELECT,
        confidence=0.9,
        source="test.device",
        origin=Origin.SIMULATED,
    )
    details.update(changes)
    return Intent(**details)


def test_a_valid_intent_keeps_its_details():
    intent = make()
    assert intent.command is Command.SELECT
    assert intent.confidence == 0.9
    assert intent.source == "test.device"
    assert intent.origin is Origin.SIMULATED


def test_intent_records_when_it_was_created():
    before = time.time()
    intent = make()
    after = time.time()
    assert before <= intent.timestamp <= after


@pytest.mark.parametrize("bad", [-0.1, 1.5, math.nan])
def test_confidence_must_be_between_0_and_1(bad):
    with pytest.raises(ValueError):
        make(confidence=bad)


@pytest.mark.parametrize("edge", [0.0, 1.0])
def test_confidence_of_exactly_0_or_1_is_allowed(edge):
    assert make(confidence=edge).confidence == edge


def test_source_must_not_be_empty():
    with pytest.raises(ValueError):
        make(source="")


def test_command_must_be_a_real_command_not_text():
    with pytest.raises(TypeError):
        make(command="SELECT")


def test_origin_must_be_one_of_the_four_honesty_labels():
    with pytest.raises(TypeError):
        make(origin=True)


def test_intent_cannot_be_changed_after_creation():
    intent = make(confidence=0.3)
    with pytest.raises(dataclasses.FrozenInstanceError):
        intent.confidence = 1.0


def test_label_shows_origin_command_confidence_and_source():
    assert make().label() == "[SIMULATED] SELECT (90%) from test.device"


def test_every_origin_has_a_plain_language_description():
    for origin in Origin:
        assert origin.describe()
