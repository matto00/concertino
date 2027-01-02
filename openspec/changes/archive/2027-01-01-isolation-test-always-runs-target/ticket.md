# CON-289: The isolation test of a commit check fails when it can tell its target did not run

## Description

`test-gate-in-isolation.sh` runs every script it is given, or fails loudly when one of its listed checks shows that the script could not be started.

**Why:** It has no case for `.cjs` files. One that is not executable is never run, and the transcript comes back empty instead of failing.

**Done when**

* A `.cjs` target that is not executable is run. (fails today)
* A target gives a failure that names it, never a pass or an empty transcript, when it is not executable, when the interpreter on its `#!` line is missing or not executable, when the plain tool name its `#!` line gives to `env` has no executable file on the `PATH`, or when it has the wrong format. (fails today)
* The spec lists the start failures the check catches, and says that any other can still be recorded as a pass. The pull request says so too.
* `.sh`, `.js` and `.mjs` targets behave as before.

**Must not**

* Change what the isolation environment hides from the script under test.

**Accepted limits**

* The check catches only the start failures the spec lists. Any other, rare or not, can still be recorded as a pass. Examples: `#!/usr/bin/env -S -u FOO missing-tool`, a missing name behind a quoted word or a `PATH=` assignment, an interpreter that starts and then fails.
* A target that the helper cannot read is reported as one that could not be run, even when it would run, such as a compiled program with mode 111. The spec names this case.
* The behaviour on macOS is reasoned, not tested.

## Notes (not binding)

- Ticket text changed in Linear on 2027-01-01 (see its newest comments): the limits above are the owner's form answers.
