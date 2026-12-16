## Skeptic Report — design gate (round 1, skeptic-design-1.md)

Reviewed at c9736a68ab507d23d6bf2b8c45602d949cee06fa plus the uncommitted change directory.

### What I verified (with evidence)

- Context table: every row is true. `check-merge-readiness.sh` condition 3 takes the last `role=skeptic` verdict of any gate over the whole log and never reads `ref`. `assert-phase.sh delivery` and `check-pr-mergeable.sh` read no verdict. `stale_check` exists only in readiness.
- Ticket text: `ticket.md` matches CON-185 and CON-281 on Linear. A3 cannot be met as written, and D6 says so plainly.
- D4 claim "at least ten delivered runs": holds. In the recorded logs: CON-21, 85, 131, 174, 192 and HEL-1743, 1783, 1864, 1963, 2029 went on to execution after a design REFUTE and an owner answer.
- D5: `speeds` and `budgets` change rounds and models only, and no setting turns a gate off. A fold-in after the merge runs setup again and all three gates. The second `slow` skeptic follows a CONFIRM. All true.
- Dry run of the D2 value and report rules (not staleness) over both repos' logs: helio 349 of 366 one-start runs pass. The rest are the five design overrides, two final overrides, three missing reports and runs without a PR. No mass lock-out on current logs. Old concertino runs fail only for the missing `gate` field, which D8 already groups apart.
- `openspec validate gate-verdict-assertion --type change`: valid.

### Verdict: REFUTE

### Change Requests

1. **The role text tells the orchestrator to skip the review that the new check demands, and the design does not change it.**
   `core/roles/orchestrator.md:889-893` says that after a final-gate REFUTE the executor fixes, the skeptic runs again, and "no evaluator re-check needed". Under D1 and D3 that run always has a stale evaluator PASS when the fix touched a source file, so `assert-phase.sh delivery` refuses it. This is a normal path: of the 68 recorded helio runs with a final REFUTE, 58 had no evaluator verdict between the last REFUTE and the next final verdict, and 49 of those needed an evaluator run afterwards. Until now that cost came only from the auditor; now it also hits the human-merge path.
   The refusal also comes at the worst moment. Delivery step 4 runs after the squash and the archive (steps 2 and 3). "Run the named gate again, then repeat the call" (D7) then fails twice as the roles are written:
   - the change directory has moved, so `next-report-number.sh <change-dir> evaluation` prints `FAIL change directory missing` (I ran it on a missing directory: exit 1), and `evaluator.md:418` turns that into a BLOCKER;
   - if the report is written in the worktree, it is an uncommitted file, and `assert-phase.sh delivery` fails with "worktree has uncommitted changes".

   Required in D7 and task 3.1:
   - (a) replace the "no evaluator re-check needed" instruction, so the evaluator reviews the fix again before Delivery starts, and say in which order relative to the skeptic;
   - (b) say how a gate is run again once the change is archived: which directory the reviewer is given, and that the report is committed and pushed before the call is repeated.

   Also add a D8 case for (b): stale, new verdict, report committed under the archive, the second call passes.

2. **`check-pr-mergeable.sh` can skip the gate check for a branch that does have a run.**
   D1 needs the `run.start` to name "this branch and this worktree", and otherwise prints a NOTE and goes on. The spec says the skip applies only "when no run is recorded for the branch". These differ when the branch matches and the worktree does not: a trailing slash, a relative path, a symlinked path, a moved worktree. The path comparison is not specified. In that case a run with no verdicts passes, with a NOTE that is false, at the only check after the PR on the human-merge path.
   Required: match on the branch. If any run's last `run.start` names the branch, the gates are checked, never skipped. Use the worktree, compared as a resolved path, at most to choose between several matches. In the recorded logs no branch belongs to more than one run. Add a test with a worktree path written differently, and one with a different worktree path.

### Non-blocking notes

- Override of a verdict with no report: spec requirement 2 says such a verdict "SHALL count as none", and requirement 4 says an answer clears nothing when the run has no verdict of that gate. It is unclear whether a REFUTE whose persist failed can be overridden. One sentence settles it.
- D2 item 3 and the case of the id: `emit-event.sh` upper-cases the ticket id, `persist-evidence.sh` does not. With a lower-case `TICKET_ID` the log is under `CON-79` and the report under `con-79`, so every report would be "outside the run's record". Compare that folder name without regard to case, or use one spelling in both scripts.
- D1 gives the planning prefix source for `assert-phase.sh` only. Say the same for `check-pr-mergeable.sh`, and what happens when the main checkout has no readable config.
- Readiness today still names wrong verdicts when CI or mergeability already failed and there is no verified head. Say what `HEAD` is passed then, so this report is not lost and condition 4 still runs only when it did before.
- The split between two `slow` final skeptics (CONFIRM, then REFUTE) goes to a human who may approve. Only the exact answer `proceed-to-delivery` clears it. The role text for that split names no options; give it the same three.
- `ref` may name any file in the run's record, for example `design.md`. List that limit next to the others in the README.
- Use separate fixtures for a design override followed by a later design REFUTE, and for a BLOCKER or ESCALATION as the latest verdict.
