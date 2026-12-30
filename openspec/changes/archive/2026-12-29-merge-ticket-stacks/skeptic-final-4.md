## Skeptic Report — final gate (round 4, skeptic-final-4.md)

Reviewed head `6c388afb34fea1efba4e9f5197933a35517a661b`, base `c987db720e17825956dbaf10256d89f12e70d63e` (resolved live).

**In short:** skeptic-final-3.md is answered, and I found no way to land unreviewed, untested or partial work. One gap is left on "reserved for the owner". When a reserved ticket gets a fix, it is offered again, and that offer can silently remove the reservation. The role text leads to exactly that call. In my probe an agent then merged the reserved ticket, with exit 0 at every step. The fix is six lines in `stack.sh`, one sentence in the role and two changed test lines. All of the script part was tried.

### What I verified (with evidence)

- **Gates.** `git diff --stat a068a17 HEAD` touches only `openspec/`. The full log `npm-test-a068a17.log` has 4906 node tests, 0 fail, 0 skipped, no failed suite, and ends with `exit 0`; the 70 shell suites are joined with `&&`. Spot check in the foreground: `stack-review.test.sh` 559 passed, 0 failed, exit 0. That is the count in the log.
- **Rendered copies.** The 20 changed scripts I compared differ from `core/scripts` only by the header line.
- **skeptic-final-3.md.** CR1 (uncommitted files in the stack's worktree) is fixed in `open` and in readiness, tested (sr V1-V10), and entered in both tables, the docs and the role.
- **Security findings 1-9.** Each fix is in the code.

**Own probes** (scratch repositories, the repository's stub):

| Attack | Result |
| --- | --- |
| Ticket reserved after the build, then fixed and offered again with `true` | **offered, rebuilt, opened, merged by the agent (CR1)** |
| `--human` stack, reserved ticket fixed and offered with `true`, closed, built without `--human` | **built as a stack an agent may merge (CR1)**; control before the fix: refused |
| Three tickets, a human merges up to the middle, GitHub rewrites the top | `rebuild` and `close` refuse until `landed`; two landings recorded; the third is free and builds again |
| Repeated `landed` after `close` | no second record |
| Upper PR pointed at `main` and squashed alone after an unstack | one landing recorded, see notes |
| Commit made in the stack's worktree between readiness and the request | the audited tree landed, not the new commit |
| Base moves and `rebuild` runs while a merge request is pending | the old request lands nothing; the new attempt needs `open` first |
| Stack evaluator says FAIL after the CONFIRM; old reviews after a fix; CONFIRM without a commit | refused: 1, 4, 4 |
| Protected file renamed away | refused, names the file |
| The three single-ticket scripts on a stack | all refuse |
| Cleanup of a closed stack, a landed ticket, a landed ticket with a later commit | worktrees go; only the landed branch without later work is deleted |

- **Single path.** I read the whole diff of the shared scripts. New behaviour needs a stack id, the sixth argument, `--runs` or a `stack.landed` event. The rest only refuses more. It is as strict as before.

### Acceptance criteria

| AC | Result |
| --- | --- |
| AC1 | met: findings table with sources |
| AC2 | met |
| AC3 | met: `missingSections` |
| AC4 | met: one request, top head pinned, every member checked, result compared |
| AC5 | met: `close`, new `build`, table in the docs |
| AC6 | **not met in one case**: a reservation is lost when the ticket is offered again (CR1) |
| AC7 | met |
| AC8 | met |
| AC9 | met as a requirement for a later Helio ticket |
| AC10 | met; the first real stack stays open for the driver |

- **Checklists.** "What is asked when" is true as far as I probed. In the other table, the row "(the orchestrator's `AGENT_MERGE`)" is weaker than it looks: the single path settles this once per run, a stack asks again at every offer (CR1). The other weaker rows have a good reason.
- **Can an orchestrator follow "Stack delivery"?** Yes, without a dead end. Step 3 leaves one argument open (CR1).
- **Is `docs/ticket-stacks.md` honest?** Yes, also about what was not tested against GitHub. The stated limits are no weaker than the single path, or ruled out of scope (two builds at once).

### Verdict: REFUTE

### Change Requests

1. **`core/scripts/stack.sh` (`cmd_offer`) and `core/roles/orchestrator.md` ("Stack delivery", step 3): a new offer silently removes a reservation.** (medium)
   The latest offer decides whether an agent may merge a ticket. `offer` does not look at the offer before it. Step 3 says to offer a fixed ticket again, and that "title and body file are the `title` and `body` of its last `stack.offer` event". It does not say what to do with the second argument. The only example passes `"$AGENT_MERGE"`, which is `true` in a stack that an agent merges.

   How it happens: the owner reserves CON-1 while its fix is being made. The orchestrator then follows step 3 and passes `true`. Nothing prints a warning, `stack.md` does not mention it, and readiness, the auditor and the merge see a ticket that is free.

   Reproduced: `offer CON-1 false`; the merge refuses with exit 5, `RESERVED CON-1` (control). Then a fix, `offer CON-1 true`, `rebuild`, reviews, `open`, merge: exit 0 each time, and CON-1 is on `main`.

   On the single path `AGENT_MERGE` is resolved once for the whole run and kept in `workflow-state.md`. A fix cannot change it.

   **`core/scripts/stack.sh`, in `cmd_offer`.** Three places. Old:
   ```bash
     local t="$1" agent="$2" title="$3" body="$4" run wt branch head copy stack
   ```
   New:
   ```bash
     local t="$1" agent="$2" title="$3" body="$4" run wt branch head copy stack prev
   ```
   Old:
   ```bash
     case "$agent" in true|false) ;; *) stack_die "say whether an agent may merge it: true or false, not '${agent}'" ;; esac
   ```
   New:
   ```bash
     case "$agent" in true|false|released) ;; *) stack_die "say whether an agent may merge it: true or false, not '${agent}'" ;; esac
   ```
   Old:
   ```bash
     [ -n "$wt" ] && [ -n "$branch" ] || stack_die "no run.start with a worktree and branch for ${t}"
   ```
   New:
   ```bash
     [ -n "$wt" ] && [ -n "$branch" ] || stack_die "no run.start with a worktree and branch for ${t}"
     # A reservation outlives a fix: only `released` lifts it, never a plain `true`.
     prev="$(stack_cjs offer "$ROOT" "$t")" || stack_die "could not read the event log of ${t}"
     if [ "$agent" = true ] && [ -n "$prev" ] && [ "$(printf '%s' "$prev" | jq -r '.agent_merge == true' 2>/dev/null)" != true ]; then
       stack_die "${t} is reserved: its last offer says no agent may merge it. Offer it with false, or with released if the owner lifted the reservation"
     fi
     [ "$agent" != released ] || agent=true
   ```
   In the header comment of the same file, old:
   ```bash
   #       Record a finished ticket. <true|false>: may an agent merge it?
   ```
   New:
   ```bash
   #       Record a finished ticket. <true|false>: may an agent merge it? After a
   #       `false`, only `released` (the owner lifted the reservation) frees it.
   ```
   Then the same in `scripts/concertino/stack.sh`.

   **`core/roles/orchestrator.md`, step 3.** Old:
   ```
   file are the `title` and `body` of its last `stack.offer` event), then
   ```
   New:
   ```
   file are the `title` and `body` of its last `stack.offer` event; the second
   argument is `false` when that event says `agent_merge: false`, and `released`
   only when the owner lifted the reservation), then
   ```

   **Tests.** Two controls lift a reservation with a plain `true` and must say `released`: `merge-stack.test.sh` line 132 and `stack-review.test.sh` line 352, both `offer CON-2 true`. New cases: a reserved ticket with a fix refuses `true` and keeps its reservation; `false` and `released` work; a ticket in a `--human` stack does the same.

   **Tried in a scratch copy.** Both probes are then refused. `stack.test.sh` (145), `merge-stack.test.sh` (216) and `stack-review.test.sh` (559) pass with 0 failures, the last two with the two changed lines. The comment, the role text and the new test cases were not tried.

   Correct the `AGENT_MERGE` row in design.md, and add one sentence each to D5 or D6, the spec delta and the `offer` row in the docs.

### Non-blocking notes

- (low) **Upper PR pointed at the base and squashed alone.** After an unstack, a human can point the upper PR at `main` and merge only that one. Its commit then holds the lower ticket's change too. `landed` records the upper ticket (true) and calls the lower one open; `close` calls it free. The docs describe two similar cases, not this one. The way out is the same: check the base, finish that ticket by hand.
- (low) **The worktree of a closed stack.** Step 3 says `close`, then build again. No step cleans up the closed stack's worktree. `cleanup.sh --phase4` for that run works (probed). One sentence in step 3 would do.
- (low) A `git status` that dies without a message passes both clean-worktree checks (evaluation-5.md, suggestion 2). `assert-phase.sh` has the same gap, so fix them together later.
