## 1. Fix

- [x] 1.1 In `run_target` of `core/scripts/test-gate-in-isolation.sh`, keep a `.cjs` target on the direct arm only when it is executable and its first line starts with `#!`; otherwise run it with `node`
- [x] 1.2 Add the pre-check of design decision 2; a not-started target is not run and gets a FAIL transcript and a FAIL message naming it (decision 3)
- [x] 1.3 Write the tripwire line without bold (decision 4); update the script header comment that lists how targets are invoked
- [x] 1.4 Refresh the rendered copy `scripts/concertino/test-gate-in-isolation.sh` (same content under its banner line)

## 2. Tests

- [x] 2.1 In `test/scripts/test-gate-in-isolation.test.sh`: a non-executable `.cjs` target runs (its output is in the transcript)
- [x] 2.2 Non-executable unknown type, missing shebang interpreter, CR shebang, `env` with a missing name, `env bash -e` (Linux) and `env -S` with a missing name: non-zero exit, message names the target, transcript has no `**PASS**`
- [x] 2.3 A script that runs and exits 126 or 127 still passes; non-executable `.sh`, `.js` and `.mjs` still run; an executable `.cjs` still gets its shebang flags

## 3. Plan fixes from design review round 2

- [x] 3.1 (F1) Keep a `.cjs` on the direct arm only when it is executable and its first line starts with `#!`, else run it with `node`; update decision 1, task 1.1, the proposal bullet and the spec sentence. Test: an executable `.cjs` without a `#!` line runs with `node` (its output is in the transcript)
- [x] 3.2 (F2) For `env -S`, also leave unchecked a word containing a quote, a backslash or `$`; add this to decision 2 and the spec text. Test: `#!/usr/bin/env -S "bash" -e` is run and passes

## 4. Evaluation 1 change requests

- [x] 4.1 After `env -S`, look past `-i` and `NAME=value` words to the name; leave the check off at a `PATH=` assignment or a quoted word. Tests for both directions
- [x] 4.2 Keep a `.cjs` on the direct arm only when `#!` is followed by a non-blank character; test a bare `#!`
- [x] 4.3 Test an unreadable target (skipped as root)

The wrong-format binary, left open here, is done in 5.1.

## 5. Evaluation 2 change requests

- [x] 5.1 Recognise a failed exec after the run (exit 126 or 127 and the shell's message under the helper's own path) and record it as not run. Tests: a wrong-format binary fails; started targets with and without `#!` that exit 126 or 127, or fail to start something themselves, still pass
- [x] 5.2 After `env -S -i`, look the name up on the system default `PATH`
