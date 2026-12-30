## Skeptic Report — final gate (round 6, skeptic-final-6.md)

Reviewed head `f5a441acd9224bc7992d66333bdc1b723392a848`, base `54d4eb280a93c98cc6abc2aa207f09e976fa0c95` (resolved live).

**In short:** I found no defect of medium or higher severity. I could not make an agent path land something unreviewed, untested, reserved or partial, except in the windows and damaged states that the docs name. A person's "no" survived every interruption I tried but two, each needing a kill within about a second plus an action by a person; both are in the docs. The four claims of the second security review are true. I rate each of them low, for the reasons below.

### What I verified (with evidence)

- **Gates.** After 5480764 only `openspec/` changed. I read `npm-test-5480764.log`: node 5022 tests, 5022 pass, 0 fail, 0 skipped; the shell suites are joined with `&&`, none reports a failure, and the last line is `exit 0`. Spot check in the foreground: `stack-rule.test.sh` 115 passed, 0 failed, exit 0.
- **Rendered copies.** Every changed file in `core/scripts` equals its copy in `scripts/concertino`, apart from the header line.
- **Earlier final reports.** All five read. Each change request is fixed in the code: merges during `rebuild`/`close`, a member's own REFUTE (at offer and late), landed means on the base, the clean worktree, the kept reservation, the closed PR after a part merge. The security findings 1-9 are fixed too.
- **Single path.** I read the whole diff of the shared scripts. New behaviour needs a stack id, the sixth argument, `--runs`, or a `stack.offer` or `stack.landed` event. The rest only refuses more (quoted names, renames, a failed `jq`). In the six existing suites of these scripts no assertion was removed or changed; two suites only copy more library files.

**Own probes** (scratch repositories, the repository's stub):

| Attack | Result |
| --- | --- |
| A person closed PR 2; `close` killed with SIGKILL at each of its 11 GitHub calls, then repeated | CON-2 reserved every time, CON-1 never |
| `rebuild` killed at each of its 12 calls, then the person closes PR 2, then `close` | reserved every time, except when the kill falls between the note and the close (one call; known limit) |
| `open` killed at each of its 10 calls, then the person closes the PRs and deletes the branches; `open`, then `close`, as the role says | every created PR's "no" becomes a reservation |
| A ticket reserved at different calls of `merge-stack.sh` | exit 5 and nothing lands, up to the request itself |
| A PR set to draft, or changes requested, at different calls | nothing lands up to that PR's last read; see note 3 |
| Part merged, merged branch deleted automatically: upper PR moved to `main`, or closed by GitHub | records equal `main`; a needless reservation in the second case, as the docs say |
| Merge request still pending, then `close`, then the merge again | nothing lands, no false record |
| Stack refused by its skeptic, closed, ticket in a new stack | merge refused; the next `stack.md` names the refusal |
| `stacks` false, or the text `"true"` | refused |
| Happy path | two commits on `main`, two records, one per ticket |

### The four claims

| # | Reproduced | Severity | Why |
| --- | --- | --- | --- |
| 1. Log lost, attempt record left, stack cleaned up | yes: cleanup exits 0; CON-2 stays refused; after the folder is gone it passes | low | needs a lost log, a cleanup of a stack that is not closed, 30 days, and a held PR that nobody looked at. Until then every path refuses and names the way out |
| 2. `cleanup.sh ... stack-1` | yes: `run.end` is written | low | the role gives the capital id. CON-2 stays refused, and `close` still works afterwards and makes the reservation (probed). Only the prune loses it |
| 3. Log lost and record unreadable | yes: the closed ticket passes at once | low | two separate files must be damaged. No script does that: the record is written to a new file and renamed |
| 4. `open` stopped before the first number was noted, PR closed, branch deleted, `close` first | yes: `close` says free, the ticket then passes on its own | low | see below |

**Claim 4 in detail.** It is narrower than the text says. It happens only for the first PR of an attempt, when nothing else of that attempt is on GitHub. For a second PR, or with the branch kept, or with `open` run first, `close` reserves the ticket (all three probed). In normal use it needs three things together: a stop in the moment between GitHub creating the PR and the script noting it, a person who closes that PR and deletes its branch before the orchestrator goes on, and an orchestrator that does not follow step 4. **The single path is weaker:** there a closed PR is forgotten even when it was properly recorded. I closed a ticket's PR, deleted the branch and opened a second PR: `check-merge-readiness.sh` says `PASS`. So the stack does not ask less here, and I do not count it as a defect that must stop this change.

**The other limits.** I agree with all of them as stated. Two builds at one moment: ruled out of scope, and an earlier round showed that the second stack cannot land the ticket twice. `halt` and `ESCALATE` are read by no script on the single path either. A cleaned-up member's reservation ends: the role says twice to clean up only members that landed. None is medium or higher.

### Acceptance criteria

| AC | Result |
| --- | --- |
| AC1 | met: findings table in design.md, with sources |
| AC2 | met: `build_commits`; one commit per ticket in the probe |
| AC3 | met: `missingSections` in `gate-verdicts.cjs` |
| AC4 | met: every member checked, one request pinned to the top head, trees compared on the fetched base |
| AC5 | met: `close`, new `build`, the table of what is reviewed again |
| AC6 | met: at build, readiness and the last read; a reservation outlives a fix, a restart and the stack |
| AC7 | met: only a commit on the fetched base counts; cleanup needs that proof |
| AC8 | met |
| AC9 | met as a requirement for a later Helio ticket; the text says that none of it has been run |
| AC10 | met; the first real stack stays open for the driver, as stated |

- **Can an orchestrator follow "Stack delivery"?** Yes. I found no dead end that the text does not name with its way out.
- **Is `docs/ticket-stacks.md` honest?** Yes, also about what was not tested against GitHub. Notes 1 to 3 are small gaps.
- **Checklists.** Both tables and D16 match the code where I probed them. `one-rule-matrix.md` says itself that it is older.

### Verdict: CONFIRM

### Non-blocking notes

1. (low) **"At that moment" is too narrow.** The docs say that a script killed between noting and closing a PR takes a person's close "at that moment" for its own. The note stays, so a close days later is misread too, until the command is repeated (probe: `rebuild` killed there, PR 2 still open, closed later by a person, `close` calls CON-2 free). The kill itself still has to hit that one call.
2. (low) **A worktree set up before the sync keeps its old scripts.** If such a ticket is moved into a stack with the main checkout's `stack.sh`, the old `check-merge-readiness.sh` and `merge-pr.sh` in its worktree know nothing of the stack or the reservation. I read this from the code and did not run it. "Lanes already running are safe" is true for the config keys only. Until the old lanes are gone, offer only tickets whose worktree was set up after the sync.
3. (low) **A draft or a review in the last second or two.** After a PR's last read come the reads of the PRs above it and the base fetch. A draft set in that time does not stop the merge (probed). `merge-pr.sh` has a window of the same kind. The docs name it for offers and refusals, not for a PR's own state.
4. (low) **Claim 4 has a cheap end.** `resolve_prs` returns early when nothing is published. It already compares each closed PR with the built commit, so it could look without that test. Worth a small later ticket, together with claims 1 and 2 (`cleanup.sh`: refuse state `none` while an attempt record is there, and make the id capital first).
5. (low) **One ticket left over after a refusal.** A stack reviewer's refusal reaches the next stack through `stack.md`, but a normal delivery only through the role text. The ticket still needs its own final CONFIRM. The known limits could say so.
