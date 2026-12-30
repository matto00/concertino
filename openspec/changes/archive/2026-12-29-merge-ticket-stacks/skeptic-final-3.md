## Skeptic Report — final gate (round 3, skeptic-final-3.md)

Reviewed head `8d7c2f32acf282a6ae06236c952f5ea80bfaa2bf`, base `c987db720e17825956dbaf10256d89f12e70d63e` (resolved live).

**In short:** Both requests of skeptic-final-2.md are fixed, and the merge itself held against every interruption and late change I tried. One guard of the single path is missing for stacks: nobody checks that the stack's own worktree is clean. Because of that, code that the evaluator had refused landed on `main` in my probe, through the scripts and with exit 0. The fix is two checks, written out below and tried against the suites.

### What I verified (with evidence)

- **Gates.** `git diff --stat 2992f69 HEAD` touches only `openspec/`. The node log ends with 4906 pass, 0 fail, exit 0. The shell part holds the same 70 suites as `package.json`. It failed in three suites, only in SIGINT cases, and their foreground logs pass (326, 31, 182). The explanation is right: bash cannot trap a signal that was already ignored when it started, which is the case for a `&` child of a non-interactive shell. Spot check in the foreground: `stack-review.test.sh` 494 passed, 0 failed, exit 0.
- **Rendered copies.** Every file under `core/scripts` equals its copy in `scripts/concertino`, apart from the header line.
- **skeptic-final-2.md.** CR1 (landed without being on the base) and CR2 (a late REFUTE is ignored) are fixed in 3571107. Both held in the probes below. The spec delta now has the rules.
- **Security findings 1-9.** Each fix is in the code.

**Own probes.** I ran one event at every single GitHub call of a command, then the command again, `landed` and `close`. After each I compared `main` with the landing records.

| Command | Event, at each call | Result |
| --- | --- | --- |
| `merge-stack.sh` (18 calls) | SIGKILL | the repeat lands and records both |
| | base moves; ticket reserved, refused or offered again | no request, up to the request itself. After that point: merged, and `RACED` if the base moved. This is the documented window |
| | a human merges all, the lowest, or the upper into the lower branch | never a false `MERGED`; records equal `main` |
| `rebuild`, `close` (12 calls) | SIGKILL; the three human merges | no landing lost |
| `rebuild` | base moves, REFUTE, reserved | refused, or stopped by the next command |
| `open` (10 calls) | SIGKILL, base moves, REFUTE, reserved, new offer, lowest merged | a repeat works or refuses; records equal `main` |

Two apparent mismatches came from the stub, which closes a PR that is already merged. With a stub that refuses this, as GitHub does, they were gone.

- **Odd answers when reading what landed** (11 forms of `mergeCommit`, `baseRefName`, `headRefOid`, `state`): nothing wrong is recorded, see the notes for one curiosity.
- **Single path.** I read the whole diff of the shared scripts. New behaviour needs a stack id, the sixth argument, `--runs` or a `stack.landed` event. The rest only refuses more. `protected-paths.sh` is the old code plus checks for a failed `jq`.

### Acceptance criteria

| AC | Result |
| --- | --- |
| AC1 | met: findings table with sources |
| AC2 | **not met in one case**: the review round and the full test run may have seen other files than the commits that land (CR1) |
| AC3 | met |
| AC4 | met: one request, top head pinned, every member checked, result compared on the fetched base |
| AC5 | met |
| AC6 | met |
| AC7 | met, see the note on a failed record |
| AC8 | met |
| AC9 | met as a requirement for a later Helio ticket |
| AC10 | met; the first real stack stays open for the driver |

- **Checklists.** "What is asked when" matches my probes, but has no row for the stack's worktree. In the other table, the row "Worktree clean: the same, at the offer" is not true for that worktree (CR1). The other weaker rows have a good reason.
- **Can an orchestrator follow "Stack delivery"?** Yes; I found no dead end.
- **Is `docs/ticket-stacks.md` honest?** Yes, also about what was not tested against GitHub. The gap of two builds at once is described correctly.

### Verdict: REFUTE

### Change Requests

1. **`core/scripts/stack.sh` (`cmd_open`) and `core/scripts/check-stack-readiness.sh`: uncommitted changes in the stack's worktree are never noticed.** (medium)
   On the single path, `assert-phase.sh delivery` refuses with "worktree has uncommitted changes" after the reviews and before the PR. For a stack, only each member's worktree is checked, at the offer. The reviews and the one full test run happen in the stack's worktree, and there `stack_require_worktree` looks at the branch and HEAD only. Only `rebuild` looks for local changes.

   The likely mistake: a fault is fixed directly in the stack's worktree. The role text says to fix it in the member's worktree, and also that nothing is committed on the stack, so such a fix stays uncommitted. HEAD does not move, so the new verdicts name the right commit and nothing is stale.

   Reproduced: build; the evaluator says FAIL at the top; `one.txt` is fixed in the stack's worktree without a commit; evaluator PASS and final CONFIRM at the same top. Then `open` exits 0, readiness says `PASS`, and `merge-stack.sh` says `MERGED`. `main` holds `faulty`; the reviewed file says `fixed`. Control: on the single path a dirty worktree gives `FAIL worktree has uncommitted changes`, exit 1.

   CI on the top commit can catch it when a test covers the fault. A fault found by review alone is not caught.

   Exact change, tried in a scratch copy: the probe above is refused at `open`, at readiness and at the merge, and `stack.test.sh` (145), `merge-stack.test.sh` (216) and `stack-review.test.sh` (494) pass with 0 failures.

   **`core/scripts/stack.sh`, in `cmd_open`.** Old:
   ```bash
     stack_require_worktree "$RUN_WORKTREE"
     # The reviews come first: no PR and no CI is spent on a stack that they stop.
   ```
   New:
   ```bash
     stack_require_worktree "$RUN_WORKTREE"
     # As assert-phase.sh delivery asks of a single ticket: the reviews and the one
     # full test run read these files, and only what is committed is merged.
     [ -z "$(git -C "$RUN_WORKTREE" status --porcelain 2>&1)" ] \
       || stack_die "the stack's worktree has uncommitted changes: ${RUN_WORKTREE}. A fix belongs in the ticket's own worktree (offer it again, then stack.sh rebuild ${STACK_ID}); remove the changes here, and review again if a review or test run saw them"
     # The reviews come first: no PR and no CI is spent on a stack that they stop.
   ```

   **`core/scripts/check-stack-readiness.sh`.** Old:
   ```bash
   stack_require_worktree "$WT"
   for ((i = 0; i < M_N; i++)); do
   ```
   New:
   ```bash
   stack_require_worktree "$WT"
   # A review may have been repeated since `open`: tracked files only, so that what
   # a test run or a spot check leaves behind does not stop the merge.
   [ -z "$(git -C "$WT" status --porcelain --untracked-files=no 2>&1)" ] \
     || stack_die "the stack's worktree has uncommitted changes, so what was reviewed there is not what would be merged: ${WT}"
   for ((i = 0; i < M_N; i++)); do
   ```
   Then the same in the rendered copies. Tests: a changed tracked file and an untracked file before `open`, a changed tracked file between `open` and readiness, and a clean control. Correct the row "Worktree clean" in design.md, add a row to "What is asked when", and name the check in the docs.

### Non-blocking notes

- (low) **A human merges the upper PR into the lower branch first, and then squashes the lower PR into `main`.** Both changes are on `main`, but `landed` and `close` say that the upper ticket "has not landed", and `close` calls it free. Every command except `close` ends non-zero, nothing false is recorded, and a new `build` stops with "changes nothing". The docs describe only the other order. One sentence next to "A stack merged in two steps" would do.
- (low) **A landing that cannot be written to one member's log** gives a `NOTE` and exit 0. The stack still counts as landed, and `close` does not mention it. `stack.sh landed` repairs it, also after `close`. `close` could check the members' records.
- (low) **`stack_landed_on_base` accepts any name git can resolve as the merge commit.** An answer of `HEAD` or `main` was recorded as `commit=HEAD`. GitHub does not send this. A test for 40 hex digits would match "every answer is checked field by field".
- (low) **The dead end with a deleted branch** (bottom PR pointed at another branch, merged there, branch deleted) and its way out stand only in design.md. The person who meets it reads the docs.
