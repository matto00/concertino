# CON-224: A test runs the openspec validation command that concertino ships

## Description

A test runs the openspec validation command that concertino ships in its example configs, and fails when openspec rejects it. The tests today only look for the text of the command and never run it.

## Done when

* A test takes the command from each example config that has one, runs it against a real change, and fails when openspec rejects the command.
* Where openspec is not installed, the test says that it did not run the command and does not count that as a pass of this check.
* The config reference warns, where the command is documented, that `--changes` is a different option: it validates every change, not the named one.

## Must not

* Download or install openspec during the test.
* Change the configured command.
