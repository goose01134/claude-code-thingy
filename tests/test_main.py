"""Tests for what you see when you run:  python -m neuroos"""

from neuroos.__main__ import banner, main
from neuroos.intent import Origin


def test_banner_names_the_product():
    assert "NeuroOS" in banner(Origin.SIMULATED)


def test_banner_says_input_is_simulated():
    # Honesty rule #1: simulated input must always be labelled as simulated.
    assert "Mode: SIMULATED - no real brain signals" in banner(Origin.SIMULATED)


def test_banner_always_states_where_input_comes_from():
    for origin in Origin:
        assert f"Mode: {origin.value}" in banner(origin)


def test_demo_prints_every_command_labelled_simulated(capsys):
    main()
    output = capsys.readouterr().out
    command_lines = [line.strip() for line in output.splitlines() if "] " in line]
    assert len(command_lines) == 5
    assert all(line.startswith("[SIMULATED]") for line in command_lines)
    assert "Done: 5 commands received." in output
