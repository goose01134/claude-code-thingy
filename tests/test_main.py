"""Tests for the NeuroOS welcome message."""

from neuroos.__main__ import banner


def test_banner_names_the_product():
    assert "NeuroOS" in banner()


def test_banner_says_input_is_simulated():
    # Honesty rule #1: simulated input must always be labelled as simulated.
    assert "SIMULATED" in banner()
