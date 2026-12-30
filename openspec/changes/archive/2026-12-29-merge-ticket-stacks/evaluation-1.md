## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed head: `cf261d624275096bc35b434c3740f3c96300adb2`, base `c987db720e17825956dbaf10256d89f12e70d63e`.

The merge scripts are sound: I found no way to merge what the single path would refuse. The three change requests concern the Helio CI text, the dependencies in a built stack, and one missing input for the auditor.

### Phase 1: Spec Review — FAIL

| AC | Result |
| --- | --- |
| AC1 questions answered with sources | met (design.md findings table; matches the gh-shapes files where one exists) |
| AC2 one review and one full test run on the top | **partly**: the run on the top can use the base's dependencies (CR2) |
| AC3 each ticket answered, script refuses a gap | met (ms V2, st P2) |
| AC4 readiness, merge and auditor accept a stack; pinned; compared after | scripts met; auditor text has a gap (CR3) |
| AC5 a ticket can leave | met (st C1-C2, R3-R4) |
| AC6 reserved or protected stops the stack | met (st H1, H3; ms R1, H1; sr P1, P2, V3) |
| AC7 members learn, cleanup works | met (ms S1.7; st L1-L5) |
| AC8 single merging unchanged | met (see C1 below) |
| AC9 what Helio's CI must do, exactly | **not met** (CR1) |
| AC10 proof by stub or probe, first-stack steps | met, but step 1 of the hand-over depends on CR1 |

- Every scenario in both spec deltas has a test. The older-lanes scenario is tested with the new loader only, so I ran main's `ci-rollup.cjs` and `merge-settings.cjs` on a config with both new keys: PASS, `squash`, `true`.
- Tasks are all marked done and match the diff. I found no scope creep. C1-C5 are honoured.

### Phase 2: Code Review — FAIL

**Gates**
- `npm test`: per the owner's instruction, not run again. I read `npm-test-6600e79.log`: node 4906 pass, 0 fail, 0 skipped, 0 todo; all shell suites report 0 failed; the last line is `exit 0`. The suites are joined with `&&`, so exit 0 means all 70 ran. `git diff 6600e79 HEAD -- . ':(exclude)openspec'` is empty.
- Own runs: `merge-stack` 216/0, `stack-review` 229/0, `stack` 129/0. `openspec validate` passes.

**The condition table.** I compared it with `merge-pr.sh`, `check-merge-readiness.sh`, `check-pr-mergeable.sh`, `check-gate-verdicts.sh` and `assert-phase.sh`. It is complete. I removed 18 guards one at a time in a scratch copy; the expected test went red each time:

| Guard removed | Red |
| --- | --- |
| draft check | sr R1 |
| failed base fetch refuses | sr R10 |
| last base check before the request | sr B1 |
| two-parent refusal | sr M1, M2 |
| PR state and reviews, both reads | sr S1 onwards (43 red) |
| PR state and reviews, last read only | sr S11, S12 |
| member's evaluator FAIL | sr V1 |
| unreadable stack record stays strict | sr H1, H2 |
| "merged" needs every PR to show it | sr R11 |
| `stack/STACK-n/` branch shape | sr E3 |
| 5 over 4 | sr X7 |
| HEAD is the built top | sr R8 |
| another pending request not followed | ms M6 |
| heads equal the record | ms A1, A2 |
| human's stack refused | ms H3 |
| permission grant | ms A5, A6 |
| top judged by the full list | ms C2, C3 |
| bad end without a check | ms C9 |

**Security findings.** All seven, and the `jq` one, are fixed in the code. Findings 1, 2, 3, 6 and 7 have guards in the table above; findings 4 and 5 are covered by gv Q1, sr N1 and the 36-case table. I looked for the same two patterns in the rest of the change and found no other case.

**C1.** The moved protected-path code equals the old code, ignoring indentation, except for the `jq` failure handling and the ticket label. The other changes for an ordinary ticket only refuse more: file names that git quotes, renames, a failed diff in `check-gate-chain-change.sh`, and stack runs. In the existing suites only two `cp` lists were changed; no assertion was edited.

**The stub.** It matches the probe where the design claims it. Its guesses are listed under suggestions.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests

1. **`docs/ticket-stacks.md` lines 131-199 and design.md D9: the Helio CI text is wrong for the current `ci.yml`.** The YAML is valid, but HEL-2294 (`ab6773942`) is already on Helio's main and changed the file. Followed as written:
   - **Lower PRs turn red.** The text says `ci-complete` "runs, with every test job skipped, and succeeds", with "steps as today". Today's last step is `node scripts/ci-main-reuse.mjs verdict`, which refuses skipped jobs. I called its `verdict()` with the light-mode results: `ok: false`, eight jobs "is skipped, not success".
   - **Every PR turns red.** The same function answers `unknown job ci-full` even when all jobs succeeded.
   - **Test jobs are skipped on every PR.** The new `if` replaces `!cancelled() && needs.reuse.outputs.reuse != 'true'`. `reuse` is skipped on PRs, and a job that needs a skipped job is skipped unless its `if` has a status function. (From GitHub's documented rule; not run.)
   - **`ci-full` never runs on a PR.** It has no `if`, and a skip passes down the whole `needs` chain. (Same basis.)
   - `ci-complete.needs` leaves out `reuse` and `main-caches`, which `check:ci-complete-needs` and the verdict step refuse. `backend` must also keep `needs.backend-compile.result == 'success'`.
   - Helio's `selftest:ci-main-reuse` pins these conditions (`structure.mjs`, `wiring.mjs`): the gated jobs' `if`, no `if` on `security` and `backend-compile`, and `always()` on `ci-complete`.

   Fix: rewrite the excerpt against the current file. Combine the stack condition with the existing one for each kind of job. Give `ci-full` an `if` that runs despite the skipped `reuse` and requires `success` from each test job. State what the verdict step must accept in light mode and in full mode. Name the selftests that must change. Correct "HEL-2294's job lists and its R9 must learn the new job", which is not enough. State the Helio commit the text was written against. Make D9 agree.

2. **`core/scripts/stack.sh:302` and `:400`: a built stack keeps the base's dependencies.** `setup-worktree.sh` fills `CONCERTINO_LINK_MODULES` while the worktree is at the base. `build` then resets it to the top, and `rebuild` does the same, without refreshing the modules. I reproduced it in the scratch world: a member changes `package-lock.json`, `build` exits 0, the top has lock v2, and `node_modules` comes from lock v1. No note is printed.
   The one full test run (AC2) then tests the wrong versions, and `run-gate.sh` records that result as reusable. Helio links two module directories.
   Fix: after each reset, reinstall any linked module directory whose lockfile differs from the one it was installed from. If that fails, refuse, or say so in a `READY`/`NOTE` line that the role text acts on. Add a test for `build` and one for `rebuild`, with a control where the lockfile did not change.

3. **`core/roles/orchestrator.md` "Stack delivery" step 6 and `core/roles/auditor.md` "Auditing a stack": the auditor is not told where the review directory is.** Step 6 passes only `TICKET_ID` and `STACK`. The auditor's text needs `stack.md` "in the review directory", and its report goes to `WORKTREE_PATH/<change-dir>/auditor-report.md`, which a stack does not have. The evaluator and the skeptic get `CHANGE_DIR` and a sentence about it; the auditor gets neither.
   Fix: pass `WORKTREE_PATH`, `BRANCH` and `CHANGE_DIR=<review directory>` in step 6. Add the `CHANGE_DIR` sentence to the auditor's section, covering its report and `ticket.md` through `stack.md`. Extend the role-text cases in `stack-review.test.sh`.

### Non-blocking Suggestions

- Orchestrator step 3 says to offer the ticket again, but not where the stack's orchestrator finds the title and body. Both are in the member's last `stack.offer` event.
- `docs/ticket-stacks.md`, "Not tested against GitHub": add the shape of the 409 answer for a pending request. No saved answer shows it.
- `stack-gh-stub.js` header: say that it does not push the upper PRs again after a partial merge, as GitHub does, and that its error bodies for a wrong sha and a 409 are guesses. The scripts refuse safely either way.
- design.md table, `merge-pr.sh` row 6: ms R4 shows exit 4 from `stack.sh open`, not from `merge-stack.sh`. The case that shows it is sr X6.
