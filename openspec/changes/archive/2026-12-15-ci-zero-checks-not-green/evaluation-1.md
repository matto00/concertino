## Evaluation Report — Cycle 1 (evaluation-1.md)

Reviewed: 3459dd06250e8bd750a5fcc48ab7476521eee61a against base cf5eb13cb.

The gate itself is correct: I found no reachable wrong PASS and no endless wait. The FAIL is for two small defects this change brings: a 40x slower test suite, and a sentence in the auditor's role text that is now false.

### Phase 1: Spec Review — FAIL
- AC 1 to 5: met. Owner ruling (`hasChecks: false`) implemented as ruled, with the NOTE on stderr. It cannot hide a failed, cancelled or running check.
- D1 to D5 and D7 match the code. Config comes from the main checkout only.
- Issue: task 3.3 (correct the stale `auditor.md` CI paragraph) is ticked but one false sentence remains. See change request 2.
- Exit codes fit both callers (0/1/3, and 4/5 for the auditor). `could not query ... via gh` is still the BLOCKER wording.
- C1 and C2 honored. Scope is clean: every changed file belongs to the ticket. No existing assertion was weakened; only the two that asserted the bug changed (4.1 inverted, case 1 given a green check). Tracked copies are byte-identical to core.

### Phase 2: Code Review — FAIL
Gates I ran myself:
- Full `npm test`, TMPDIR outside any repo, `nice -n 19`: exit 0 in 418 s. Node 3971 pass, 0 fail; every bash suite 0 failed. The CON-283 fault did not appear.
- `openspec validate ci-zero-checks-not-green --type change`: valid.
- Red replay (new tests against the cf5eb13cb scripts): empty list gives exit 0 and PASS in both scripts (A.1, A.6, C1.1, C1.6). The stale-commit list is accepted on the first read (K.2, C13.2), and a list for another commit passes (K.3, C14.1). This agrees with `evidence/red.txt`.
- Mutations in a scratch copy. Killed: empty passes, head mismatch ignored (both suites), cancelled passes, absent required check ignored, whitespace in a name accepted (by the unit test only). The merge-readiness suite, which the executor had not mutated, kills the ones I tried there. Survived: one, see suggestions.
- Wrong-PASS probes: malformed entries, odd conclusions, `null`, non-list values, names such as `__proto__`, `gh` noise on stderr, missing judge, broken `jq`. None gives a PASS that real `gh` output could reach.
- `concertino validate` rejects the invalid `ci` blocks I gave it, with the gate's own messages.

Suite times, run one at a time on the same machine:

| Suite | main | this branch | with the line from change request 1 |
| --- | --- | --- | --- |
| check-pr-mergeable | 2.6 s | 106.8 s | 14.1 s, 116 passed |
| check-merge-readiness | 9.7 s | 16.0 s | not needed |

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests
1. **`test/scripts/check-pr-mergeable.test.sh`: about 93 s of accidental waiting.** Line 254 (older code) is `CONCERTINO_CI_WAIT_TIMEOUT_SEC=30 ... OUT9="$(...)"`. With no command after them these are plain assignments, so the exported value stays 30 for the rest of the file. The new cases E.1, E.3 and G.6 each wait 30 s because of it (`evidence/red.txt` shows "still running after 30s"). It is about a fifth of the serial `npm test`. Fix: `export CONCERTINO_CI_WAIT_TIMEOUT_SEC=0` at the start of the CON-207 block (before `lacks()`, line 327), as the other suite does, or scope line 254 inside the `$(...)`.
2. **`core/roles/auditor.md:103-104`: false sentence.** "Only a check that actually **failed** produces a `FAIL`." An unregistered list, an absent or skipped required check and a cancelled check now also produce a `FAIL`, as the next bullet says. Reword, for example: "A check that is still running never produces a `FAIL`."

### Non-blocking Suggestions
- LOW: no test covers the reset of the unsettled time when a check is running (D4). Removing `unsettled=0` in `ci-gate.sh` leaves the shell suite green. The effect would be an early refusal, never a pass. One case would cover it: empty, running, empty, then green, with a register limit of 2 s.
- LOW: H.6 passes even without the whitespace rule, because the name is then simply absent. Also assert the message text.
- LOW: `docs/config-reference.md:491` reads "has been manual — The CI condition now refuses"; split the sentence and rewrap line 493.
- LOW: `classify()` reads `conclusion` before `status`, so `IN_PROGRESS` with a leftover `SUCCESS` would pass. I know of no GitHub response like that and the old code did the same. Treating a non-COMPLETED `status` as running would be stricter.
- LOW, older behavior: the 540 s limit counts only sleeps, not the time of the `gh` calls, so a slow network can push an invocation past the callers' 10 minute tool limit.
- Owner step after the merge: add `ci.requiredChecks` to the live, gitignored `concertino.config.json`. Until then a check that registers late is not noticed, and the NOTE says so. Put this in the PR body.
