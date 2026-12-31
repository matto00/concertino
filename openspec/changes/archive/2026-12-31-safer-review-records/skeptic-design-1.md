## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Spawn guard: `assert-cwd.sh` answered READY on the run's branch. `prior-reports.sh` answered `READY count=0`; `verdict-findings.cjs round` answered `ROUND 1`, `SINCE none`.
- `ticket.md` against the Linear issue CON-352 and its comments: the six "Done when" lines match.
- Read `proposal.md`, `design.md`, `tasks.md` and both spec deltas.
- Read `core/scripts/lib/verdict-findings.cjs`, `lib/gate-verdicts.cjs`, `lib/verdict-repeats.cjs`, `lib/gate-records.cjs` (`dirtyReason`), the relevant parts of `emit-event.sh`, `check-gate-verdicts.sh`, `squash-branch.sh`, `stack.sh`, `lib/stack.cjs`, `cleanup.sh`, `lib/next/verdicts.js` and `lib/next/facts.js`.
- D5 completeness: `git grep` over `core/scripts/*.sh` for `git` calls inside substitutions and pipes. The search finds the D5 rows themselves (positive control), and also the two sites in request 2, which are in neither D5 list.
- Binding specs: `git grep` over `openspec/specs` found the repeat rule in `emit-write-status/spec.md:65`, which names exactly which fields are left out of identity.

### Stated selection criterion
For what "clean" means (D1): "Why exactly this: reviewers write their reports and evidence in the change folder, and `workflow-state.md` and other planning files sit there untracked, so a plain `git status` is never empty. The rest of the change folder is what the stale check already ignores as not reviewed source."

For silent git failures (D5): "Rule: where a gate script's decision rests on a `git` command's output, a non-zero exit fails the check."

### Verdict: REFUTE

### Change Requests
1. [behaviour] D3 says the new rule covers "stack members, stacks" because they all ask `gate-verdicts.cjs`, but two readers in that module's orbit do not go through `judge`. `lastFinal` (`lib/gate-verdicts.cjs`) checks only the report, so it answers `CONFIRM <report>` for a CONFIRM recorded as not clean or with no record. `stack.sh` `write_attempt` then writes no "Its own final gate ... (must be answered)" line for that member. How it fails: a member with a final CONFIRM from before this change (or from a dirty worktree) is offered again with a newer head and built into a stack. `lateRefusal` returns '' (older verdict, different head), and `stack.md` shows nothing, so the refused review is never put to the stack's skeptic. The comment on `lateRefusal` relies on `stack.md` showing exactly this case. With an unchanged head it fails the other way: `stack.sh open` refuses only after the stack's reviews were paid for. `untoldRefusal` also says the stack's skeptic "was not told", and a rebuild still does not tell it. Required: D3 decides what `lastFinal` answers for a CONFIRM that does not count (as it already does with `CONFIRM_without_a_valid_report`), what `refusedIn` in `lib/stack.cjs` prints for it (today "without a valid report"), and tasks get a red-first test for the `stack.md` line.
2. [behaviour] D5's two lists are not complete, so "a git command that fails silently fails the check" is not met. Neither list names:
   - `cleanup.sh` `base_checkout` (used by `attempt_fast_forward` and `replay_ticket_state`). It reads `git worktree list --porcelain` through `done < <(...)`, which drops the exit status. How it fails: that command exits non-zero with no output, `base_worktree` is empty, and the script takes "not checked out anywhere" and runs `update-ref` on a branch that is checked out, leaving that checkout's index and files behind its HEAD.
   - `stack.sh` `[ "$tree" != "$(git -C "$ROOT" rev-parse "${below}^{tree}")" ] || stack_die "... changes nothing ..."`. A failing `rev-parse` gives an empty string, `tree != ""` is true, and the check passes.

   Required: add both to the table with a test each (or state why a failure there already refuses), and redo the search for process substitutions and `$(git ...)` inside `[ ]`.
3. [contract] D2 adds `clean` and `dirty` to the fields `verdict-repeats.cjs` leaves out of identity. `openspec/specs/emit-write-status/spec.md:65` says a repeat requires every field other than `t`, `session`, `round` and `tree` to be identical. No delta for that requirement is planned, so the archived specs will disagree with the code. Required: add a MODIFIED delta for `emit-write-status`, and list it under Modified Capabilities.
4. [contract] The delta `specs/verdict-worktree-state/spec.md` says `emit-event.sh` SHALL record on every `verdict` event whether the worktree was clean. D2 says that for an auditor a failed measurement omits the field. An implementation that follows D2 breaks the spec. Required: state the auditor exception in the requirement, or have the auditor record `clean: false` with a reason without ever refusing the event.
5. [record] D3 says "The one message in `check-gate-verdicts.sh`" that says "a CONFIRM without a valid report" is reworded. There are two (the offer branch near line 175 and the owner-override branch near line 386). Required: reword both, and say so in D3.

### Non-blocking notes
- D1 says `dirtyReason` is generalised to take an "is exempt" test. An absent skip-worktree file needs the `ls-files` tag and a disk check as well as the path, so the test must not be applied to `status` entries the same way.
- D2: a reviewer that reads `clean: false`, tidies up and re-emits within 60 seconds is recorded but ignored as a repeat. The stderr message should say that the gate has to be run again with a new report.
- `check-stack-readiness.sh` tolerates untracked leftovers from a repeated review (its own comment says why). After this change such a review records `clean: false` and is refused. That follows the ticket, but the comment there and D1 should not contradict each other.
- D7 should also cover `docs/ticket-stacks.md`, which describes "CONFIRM without a valid report" refusing an offer.
- Follow-up idea, outside this ticket: `lib/protected-paths.sh` lists changes with `diff --name-only` without `--no-renames` (lines 65 and 206), so a file moved out of a protected path may show only its new name. Read from code, not probed.
