## Evaluation Report — EVAL_CYCLES=1 (evaluation-2.md)

Reviewed `d88aae75dabd731720ee1f0d1dd4191a700e8379` against `521e732f15e44e5200ffb49bac525b6774e406b5`.

### Phase 1: Spec Review — FAIL
Issues:
- "A target that could not be run ... never a pass" is still unmet for a wrong-format binary (finding 1), and a simple rule closes it.
- `env -S -i <name>` checks the wrong `PATH` (finding 2).
- The bare-`#!` change request from evaluation-1 is resolved. The `env -S` assignment and `-i` probes from evaluation-1 now fail as they should when the name is nowhere on `PATH`. The unreadable-target test is added.
- Plan fixes (CON-370): F1 yes, F2 yes. Their cases ("executable .cjs without #!", "env -S with a quoted name") are in `test/scripts/test-gate-in-isolation.test.sh` and passed.

### Phase 2: Code Review — FAIL
Gate: `npm test` through `run-gate.sh`, reused for this commit. Log `test-1798806881646-2317014.log`: 228 of 228 files passed, exit status 0, `test-gate-in-isolation.sh` 75 passed, 0 failed.

Mutation check: with this commit's core-script change reversed (`git apply -R`), the test file reports 66 passed, 9 failed (bare `#!`, assignment, `-i`). Restored; only `workflow-state.md` is untracked. The rendered copy differs by its banner only.

A correction to evaluation-1: the `execfail` route I suggested does not work. The executor is right that a subshell exits on a failed `exec` (probed). My earlier probe ran at top level, not in a subshell.

Issues: findings 1 and 2.

### Phase 3: UI Review — N/A
Issues: none.

### Overall: FAIL

### Change Requests
1. [behaviour] `core/scripts/test-gate-in-isolation.sh`, after the run: a wrong-format binary is recorded PASS although it never ran. The premise that no small way exists does not hold. When the shell cannot start a file, its error is prefixed with the helper's own path and names the target. Nothing changes in how the target is launched or what it sees:

   ```bash
   case "$RUN_OUTPUT" in
     "${BASH_SOURCE[0]}: "*"${TARGET_ABS}: "*) NOT_STARTED="$RUN_OUTPUT" ;;
   esac
   ```

   Optionally require `RUN_EXIT` 126 or 127 as well. Probed with a stand-in script of the same shape (bash 5.3): an ELF-magic garbage file matches; a script with no `#!` that runs and exits 126 does not (its errors carry its own path); a script that runs and then fails to start a binary itself does not. Record it through the existing not-run path (`RUN_EXIT` "not run", verdict FAIL, the reason in the note, the "could not be run" message). The note and verdict block already key on `NOT_STARTED`, so the check only has to sit before them. Add the binary case and update decision 2, the Risks paragraph, the proposal bullet, the spec text and the "Not done" note in `tasks.md`. If a probe shows this rule does not hold, report that input; the limit then goes to the owner.
2. [behaviour] Same file, `start_failure`, the `env -S` loop: after `-i`, `env` has no `PATH` and searches the system default, but the helper searches the ambient `PATH`. Probe: `#!/usr/bin/env -S -i con289-tool`, with the tool in a directory on the ambient `PATH`, gives `env: 'con289-tool': No such file or directory`, rc=127, and the helper's check passes it, so it is recorded PASS. Fix: remember that `-i` was seen and then look the name up with `PATH="$(command -p getconf PATH)" type -P "$name"`. Add that case and say so in decision 2 and the spec. Update the rendered copy.

### The remaining limit
No owner ruling is needed for the binary case, because it can be fixed. What is then left (other `env` options, a name behind a quoted word or a `PATH=` assignment, a wrapper interpreter that itself fails) are cases where the target's `#!` program did start and then failed. In my judgment a stated limit is acceptable there: from outside, it cannot be told apart by any simple rule from "ran and failed". The delivery brief's "simplest rule, and say its limit" is a driver instruction, not an owner ruling, and I do not rest the verdict on it.

### Non-blocking Suggestions
- none
