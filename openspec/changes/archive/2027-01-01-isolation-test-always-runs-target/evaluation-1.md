## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed `b8300fc16f62bd377df3f66f58c4ed3a41b35471` against `521e732f15e44e5200ffb49bac525b6774e406b5`.

### Phase 1: Spec Review — FAIL
Issues:
- The ticket's second "Done when" bullet ("A target that could not be run gives a failure that names it, never a pass or an empty transcript") is met only for the listed cases. Targets that are never run still record PASS and the helper exits 0 (finding 1). Proposal, design and spec say so openly, and the design reviewer accepted it, but no owner ruling narrows the criterion (the run log holds no escalation).
- A `.cjs` whose first line is a bare `#!` still goes to bash, and its JavaScript never runs (finding 2). This case is not in the stated limit.
- Otherwise: the `.cjs` criterion is met; `.sh`, `.js` and `.mjs` run as before; the isolation environment (`GIT_DIR`, `GIT_INDEX_FILE`, unset `GIT_WORK_TREE`, cwd) is unchanged; tasks are done and match the diff; no scope creep.

Plan fixes (CON-370):
- F1: yes. Task 3.1 done; the case "executable .cjs without #!" in `test/scripts/test-gate-in-isolation.test.sh` passed.
- F2: yes. Task 3.2 done; the case "env -S with a quoted name" in the same file passed.

### Phase 2: Code Review — FAIL
Gate: `npm test` through `run-gate.sh`, reused. The log (`test-1798805850304-13816.log`) shows this commit, 228 of 228 files passed, exit status 0, and 55/55 for `test-gate-in-isolation.test.sh`.

Mutation check: with the core script's change reversed by `git apply -R`, the new test file reports 29 passed, 26 failed. The script was then restored; the worktree shows only the untracked `workflow-state.md`.

The rendered copy differs from the core script by its banner line only. No hook skip is known.

Issues: findings 1 and 2.

Probes (throwaway repo, real helper):

| Target | Helper | Exit in transcript | Bold PASS lines |
| --- | --- | --- | --- |
| executable file with an ELF magic and garbage | `PASS` | 126, "Exec format error" | 1 |
| `#!/usr/bin/env -S FOO=1 con289-missing` | `PASS` | 127 | 1 |
| `#!/usr/bin/env -S -i con289-missing` | `PASS` | 127 | 1 |
| executable `.cjs`, first line bare `#!` | `PASS` | 2, bash syntax error | 1 |
| unreadable `.cjs` | `FAIL ... not readable` | not run | 0 |

### Phase 3: UI Review — N/A
Issues: none (no UI review configured).

### Overall: FAIL

### Change Requests
1. [behaviour] `core/scripts/test-gate-in-isolation.sh`, `start_failure`: the three first rows above are targets that never ran and still pass, against the ticket's "never a pass".
   - `env -S`: do not stop at the first `NAME=value` word or `-i`. Skip assignments and value-less options and check the next word (leave the check off when `PATH` is assigned, or when an option is not one you parse). Add cases for both probes.
   - Failed exec (wrong-format binary): the direct arm can detect it without reading the exit status and without a second shell. In the subshell that already runs the target, `shopt -s execfail; exec "$TARGET_ABS"` returns to the script when the exec fails (confirmed with the ELF probe, rc=126), so it can record "not started" in a side file. A script that itself exits 126 never returns there. Check that the existing shebang, env and exit-code cases behave the same, and add the binary case.
   - Update decision 2, the Risks paragraph, the proposal bullet and the spec text to match. A wrapper interpreter that starts and then fails may stay a stated limit, since a program did run.
   - If the intent is instead to keep the narrower rule, that narrows an acceptance criterion and needs the owner's ruling; the orchestrator should raise it rather than the executor deciding.
2. [behaviour] `core/scripts/test-gate-in-isolation.sh`, `target_arm`: a `.cjs` that is executable with a bare `#!` first line (nothing after it) is run by bash as shell and passes. Keep a `.cjs` on the direct arm only when `#!` is followed by a non-blank character (node itself skips the `#!` line), and add a case. Update the rendered copy.

### Non-blocking Suggestions
- The "not readable" and "`node`/`bash` not on PATH" branches are in the spec but have no test. The readability branch works (probe above); a case for it is cheap, skipped when run as root.
