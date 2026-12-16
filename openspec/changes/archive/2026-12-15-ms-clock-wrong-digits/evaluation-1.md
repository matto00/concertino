## Evaluation Report: Cycle 1 (evaluation-1.md)

Reviewed HEAD c83f665dfd9d86c12479c17741151d1f42575268 against live base 1bf85896579eb0cbd8fa04e7eaf4173f6fd01625.

### Phase 1: Spec Review: FAIL

Issues:

- Design D2 states "the function never fails, because `assert-phase.sh` and `cleanup.sh` run under `set -e`". It does fail when errexit is active inside it. See change request 1.

Checked and correct:

- Red first: `f020823` contains `evidence/red.txt` and the new suite, and changes nothing under `core/`, `scripts/` or `skills/`. The fix is the next commit, `77b25c4`.
- I exported `f020823` and ran its suite: exit 1, 8 passed, 16 failed. The output is identical to the suite section of `red.txt`. The final version of the suite run against the pre-fix scripts also gives `duration_ms` -831 in both end-to-end cases.
- The CI logs of the four main runs named in the design (47035115043, 47287347483, 49677096975, 49706688500) each contain `FAIL duration_ms non-negative`. I did not confirm from the log which suite printed it, nor the attempt 1 log of the PR run.
- All scenarios in both spec deltas have a check. No clamp. The two existing "duration_ms non-negative" assertions are unchanged.
- Render check: `concertino sync --core=<worktree>/core --out=<scratch>` writes `scripts/concertino/lib/now-ms.sh`, and the manifest lists it under both `files` and `rendered`.
- "concertino main CI is green" and the host line from the uutils runner cannot be shown before the PR exists. They stay open for delivery.

### Phase 2: Code Review: FAIL

Gates, run by me in the worktree, one process at a time under `nice -n 19`:

| Gate | Result |
|---|---|
| `now-ms.test.sh` | exit 0, 24 passed, 0 failed |
| `assert-phase`, `start-servers`, `emit-event` | 136, 38, 244 passed, 0 failed |
| `cleanup`, `phase4-teardown-guard` | 162, 58 passed, 0 failed |
| `harness-identity`, `instrumentation-digest`, `rendered-scripts-drift` | 50, 16, 19 passed, 0 failed |
| full `npm test` | exit 0; node: 3973 tests, 3973 pass, 0 fail; every shell suite 0 failed |
| `openspec validate ms-clock-wrong-digits --type change` | valid, exit 0 |

Mutations repeated on an exported copy of HEAD (baseline 24 passed):

| Mutation | Result |
|---|---|
| `%3N` back in the helper | 7 failed, the same checks as in `mutations.txt` |
| 19-digit check removed | 2 failed |
| `%3N` back in `assert-phase.sh` | 2 failed |
| missing-helper fallback removed from `emit-event.sh` | 1 failed |
| step 4 returns a constant (my own) | 1 failed |

Copies: every file under `core/scripts/` matches its `scripts/concertino/` copy byte for byte (`cmp`).

Issues: change requests 1 and 2.

### Phase 3: UI Review: N/A

No UI in this repo.

### Overall: FAIL

The fix for the reported fault is correct and proven. Both requests are small.

### Change Requests

1. **`core/scripts/lib/now-ms.sh` lines 23, 29, 35: `now_ms` exits the caller under `set -e`, so step 4 is not reached.**
   The header (lines 5 and 6) and design D2 say it never fails and is safe under `set -e`. The bare assignments `d="$(date ...)"` and `d="$(node ...)"` take the exit status of the command. Probe: `EPOCHREALTIME` unset, `date` printing a literal `N`, `node` exiting 1, `set -euo pipefail`:

   | Call | Result |
   |---|---|
   | `now_ms` called directly | exit 1, nothing printed |
   | `x=$(now_ms)` with `shopt -s inherit_errexit` | exit 1 |
   | `x="$(now_ms)"` with `POSIXLY_CORRECT=1` in the environment | exit 1 |
   | `x=$(now_ms)`, default bash | correct, whole seconds times 1000 |

   All callers today use the last form, so this does not cause the reported bug. It does break the documented contract of the shared helper in exactly the case step 4 exists for, and the suite does not notice because its `clock` helper runs without `set -e`.
   Change: append `|| true` to the three assignments (checked: the direct call then prints a whole-second value and exits 0). Add a case to `now-ms.test.sh` that calls `now_ms` directly under `set -euo pipefail` with the BSD stub and `STUB_NODE_FAIL=1`, and expects exit 0 and a value near now. Show it red before the change. Refresh `scripts/concertino/lib/now-ms.sh`.

2. **Three rewritten comments are false: the clock is not "the one shared helper".**
   - `core/scripts/check-merge-readiness.sh` lines 254 to 257. The same script sources `lib/auditor-lease.sh`, `lib/pr-reconcile.sh` and `lib/ci-gate.sh` at lines 178 to 182.
   - `core/scripts/persist-evidence.sh`, the comment above `main_checkout()`: "every procedure script in this suite is independent (the one shared helper is the millisecond clock...)".
   - `core/scripts/report-cost.sh`, the comment above `main_checkout()`: "this script suite stays standalone".

   Design D1 says the opposite: the scripts already source files from `lib/`. Task 2.3 was to correct these comments.
   Change: drop the standalone claim and state only what is true, for example "Duplicated from emit-event.sh's main_checkout(); there is no shared lib/ version of it". Refresh the three copies.

### Non-blocking Suggestions

- `core/scripts/assert-phase.sh` lines 46 to 48, "the one shared clock is lib/now-ms.sh", is true but has nothing to do with `utf8_safe_char_prefix`. It can be dropped.
- `.openspec.yaml` is untracked in the change directory. Commit it with the archive if other archived changes carry one.
