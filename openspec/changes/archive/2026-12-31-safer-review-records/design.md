## Context

Main at 05b67540 is merged in. It includes CON-330 (Claude Code only) and CON-342: a gate question is raised with `answer_via=form` and only the owner's verified form answer passes a gate, which is what D3 and D4 mean by that answer; `emit-event.sh` now drops control characters from every argument before it judges it, so the `clean`/`dirty` refusal of caller values judges what would be written. CON-342 adds no new reader of `verdict` events and changes no decision here. The decisions were first written against 292b6dd7, where `verdict` events carry `head_sha`, `round`, `findings` and `tree` (CON-328); `lib/gate-verdicts.cjs` is the one place that judges a gate; `lib/next` reads the same module; an owner's verified form answer is the only thing that clears a refused gate (CON-339).

## Goals / Non-Goals

**Goals:** the ticket's "Done when".

**Non-Goals:** any new config key or switch; changing round budgets; judging what a reviewer did between reading the code and emitting; protected-paths, spec-review or merge behaviour.

## D1. What "clean" means

Measured in the **run's worktree**: `worktree` of the ticket's last `run.start`, not the caller's current folder. It is clean when all of these hold:

1. `git status --porcelain -z --untracked-files=all --ignore-submodules=none` (GIT_* stripped, `GIT_OPTIONAL_LOCKS=0`) lists no path that is not exempt. Both names of a rename count.
2. `git ls-files -v -z` shows no non-exempt file marked assume-unchanged (lower-case tag), or skip-worktree (`S`). One exception: an `S` file that is not on disk does not count when `core.sparseCheckout` is on for that worktree **and** git says the path is outside its sparse patterns (`git sparse-checkout check-rules`, git 2.41 or later). If either cannot be read, it counts.
3. Both commands exit 0 and the worktree exists. Otherwise it is **not** clean, with the reason recorded.

For the verdict's record the status of point 1 is read twice, as it stands and with `core.ignoreCase=false`, `core.checkStat=default` and `core.trustctime=true`, and every entry of both counts: a new file that differs only in case from a tracked one, and an edit that a config comparing less stat data would pass over, are listed by the second, and a file an ignore negation of another case brings out is listed by the first. Stat data that differs only makes git read the content again, so an unchanged file is not listed. git compares whole seconds, so an edit of the same size under the old mtime, made in the second the index recorded the file, is not seen.

**Limits:** an executable-bit change is not seen where the repository's config says to ignore it (`core.fileMode=false`), nor is a link replaced by a plain file (`core.symlinks=false`); both settings are left as they are, because a drive that cannot store the bit or a link would otherwise fail every review. A file ignored by any of git's ignore rules (`info/exclude` and `core.excludesFile` included) does not count. A filter attribute or other conversion decides what `status` compares, so an edit it converts away is not seen. A directory git cannot open is passed over by `status`, which only warns, so nothing under it is seen. The worktree listing is read with `-z`, and without it on a git older than 2.36, where a path holding a newline is not accepted. A sparse checkout needs git 2.41 or later to be recorded clean.

The run's worktree has to be what `concertino next` requires of it (one copy, `lib/own-worktree.cjs`): listed by the main checkout's `git worktree list`, its `.git` file pointing into that checkout, `git rev-parse --show-toplevel` run there answering that same folder (`core.worktree` can name another; a failing git is not trusted), and its HEAD on the branch of `run.start` (a `run.start` that names no branch asks nothing about it). Otherwise it is not clean. The measurement's git calls pass `-c core.fsmonitor=false`.

**Exempt**: a file inside the ticket's own change folder. A change folder is only a folder where the project's configuration puts change folders: it matches `specProvider.changeDir` of the main checkout's `concertino.config.json` (the default for the kind when unset, as `merge-settings.cjs` gives it), one path segment per template segment, or is `<fixed part of changeDir>/archive/<name>`; `archive` itself is never a change folder. The fixed part is `gate-records.cjs` `defaultIgnorePaths`, reused. It is the ticket's own when its own `ticket.md` (directly in it, a regular file, not a link) starts with `# <TICKET>`. A `ticket.md` anywhere else exempts nothing. Without a readable config, or with a `changeDir` that gives no fixed folder, nothing is exempt and the recorded reason says so.

Files of any kind inside that folder are exempt, code-like ones too: the yardstick is the stale check, which treats everything under the planning root as not reviewed source except spec deltas and binding specs. At the evaluator, final and merge gates the folder's `specs/` delta files are **not** exempt: they are reviewed source (CON-329). At the design gate the whole folder is exempt (planning files are not committed yet). A stack run has no change folder in its worktree, so nothing is exempt.

Why exactly this: reviewers write their reports and evidence in the change folder, and `workflow-state.md` and other planning files sit there untracked, so a plain `git status` is never empty. The rest of the change folder is what the stale check already ignores as not reviewed source. Ignored files (`.env`, `node_modules`) do not count.

## D2. Who records it

`emit-event.sh` calls `lib/verdict-findings.cjs` for every `verdict` (all roles; auditor included) and writes `clean: true`, or `clean: false` plus `dirty: "<first path or reason>"` (at most 200 characters). `clean=` and `dirty=` arguments from the caller are dropped, like `tree` and `findings`. For a skeptic or evaluator this is part of the fields `verdict-findings.cjs` already adds. A measurement that cannot be made (no node, the helper fails) records `clean: false`, `dirty: "not measured"` for every role; it never by itself refuses the event, so an auditor's teardown lease is not affected. The status logic is `gate-records.cjs`'s `dirtyReason`, generalised to take an "is exempt" test on paths, so there is one implementation; `run-gate.sh`'s behaviour does not change (the present-on-disk rule for `S` files is an option only the verdict measurement uses). When the record is `clean: false` the emitter says so on stderr with the path and that the gate has to be run again with a new report, exit 0 (the event is recorded).

`verdict-repeats.cjs` adds `clean` and `dirty` to the fields ignored for identity, so re-emitting the same verdict within its window after tidying up does not replace the first record.

**Limit, stated:** this is the state at emit time. A reviewer that reads an uncommitted change and then removes it before emitting is not seen.

**The same resolver serves record findings (CON-328).** `onChangeList` walks the same ancestors, so it takes the same change-folder test, in the worktree and in the run's evidence copy of it.

**Beside a running executor:** an evaluator in the same worktree as an executor that is editing records `clean: false`, and its `PASS` does not count. The orchestrator already runs them in turn; the gate is run again after the executor returns.

## D3. What the gate does

`lib/gate-verdicts.cjs`: a passing verdict (`PASS`, `CONFIRM`) counts only with `clean === true`, checked after the report. Otherwise the reason is "the review's worktree was not clean (<path>)" or "the verdict records no worktree state", and it goes down the same path as any other refused gate: a new review, or the owner's verified form answer. This covers delivery, offers, stack members, stacks, PR check and merge readiness, which all ask `judge`. `REFUTE`/`FAIL` are unaffected.

**A new review means a new report.** A passing verdict also does not count when an earlier `verdict` of the same gate anywhere in the ticket's log (a restart writes a new `run.start` and does not revive a report), itself not `clean: true`, used the same report: the same `ref` after resolving it (the written path when it no longer resolves), or a report file with byte-identical content. So emitting the old report again after tidying up does not count, at any later time, with any other findings or `head_sha`. One function answers "why does this passing verdict not count" (report, worktree record, reused report), and `judge`, `lastFinal` and `lib/next` all use it. The search for the earlier use takes the ticket's whole log even where the verdict being judged is picked from a slice of it: the stack readers `late-refusal`, `refusedIn` and `stack.cjs final`, which pick from the current run or delivery, hand the whole log to that search. **Limit, stated:** a copy of the old report that was edited under a new name cannot be told from a new review and is not detected.

The readers that do not go through `judge` follow the same rule. `lastFinal` checks only the report today; a `CONFIRM` with a valid report but no `clean: true` is answered as `CONFIRM_that_does_not_count`, so `stack.sh` writes the member's "own final gate ... (must be answered)" line in `stack.md`, the stack's skeptic is told, and `lateRefusal`'s reliance on that line holds. `refusedIn` (`lib/stack.cjs`) prints this line for the evaluator and the final gate. For a passing verdict (`PASS` or `CONFIRM`) that does not count it prints "<verdict> without a valid report" when that gate's own report is the problem (unchanged, pinned by an existing test) and "<verdict> that does not count" when that report is good but the verdict still does not count. Both messages in `check-gate-verdicts.sh` that say "a CONFIRM without a valid report" (the offer branch and the owner-override branch) become "a CONFIRM that does not count", followed by the reason from `judge`. `docs/ticket-stacks.md` is updated to match. `lastReport` only names a report and needs no change.

`check-stack-readiness.sh` tolerates untracked leftovers of a repeated review in the stack's worktree. That stays as it is; its comment is extended to say that a verdict given over such leftovers records `clean: false` and does not count, so the two do not contradict.

`lib/next`: a passing verdict without `clean: true` is treated like one with no report ("run it again", bounded by the existing tries), and does not count as the second confirming review. `replay.js` adds an inference "the worktree was clean at each review" (old logs cannot show it), and its line is added to `docs/next-replay.md` by hand, since the replayed logs are not in the repository.

A review with a "Fix before merge" list is unaffected: the field is recorded when the verdict is given, and the later record-file edits are judged by `check-since` and the stale check as before.

## D4. Runs already under way

After a project syncs, every earlier `PASS`/`CONFIRM` has no record, and the next delivery, offer, PR or merge check refuses it and names the gate. Ways out, never a hand-written record:

1. **Run the gate again.** A passing review costs no round: budgets count only `FAIL`/`REFUTE`. After archive, the reviewer gets the archived change folder (existing role step); the design review can run then too.
2. **The owner's verified form answer** with that gate's option (CON-339), where a form can be used. Not for an evaluator gate in a stack (existing rule).

Members already offered to a stack: run the gate again in the member's worktree and offer again. A branch that tracks an old rendered `emit-event.sh` records nothing: bring the current scripts onto the branch, then run the gate again. The refusal text names "run the gate again" and that an old `emit-event.sh` does not record it. No migration and no grace period.

The docs say so where the gate check is described: syncing to this version makes every open run repeat its passed reviews, so a project syncs when its open runs have landed.

## D5. A git that fails silently

Rule: where a gate script's decision rests on a `git` command's output, a non-zero exit fails the check. Places:

| Place | Today | Change |
|---|---|---|
| `assert-phase.sh` delivery/stack-offer `status` | empty output passes | check exit |
| `check-stack-readiness.sh` `status` | same | check exit |
| `stack.sh` three `status` reads (offer, stack worktree, run worktree) | same | check exit |
| `cleanup.sh` `status` before the base fast-forward | failure reads as clean | treat as failed fast-forward |
| `squash-branch.sh` staged listing | failure gives an empty list, commit goes on | fail |
| `test-gate-in-isolation.sh` `real_snapshot` (`rev-parse --is-bare-repository`, `rev-parse HEAD`, `worktree list`, compared before and after as the tripwire) | silent failures give the same text twice and the tripwire passes; a brace group returns only the last status | check each of the three, fail the script |
| `test-gate-in-isolation.sh` `fixture_bare` (`rev-parse --is-bare-repository`, decides the verdict) | empty both times passes the bareness check | check exit, fail |
| `stack.sh` `lock_of` (`hash-object`, compared to decide whether to reinstall modules) | a failure reads as `none`, two failures compare equal and stale modules are kept | a failure of `hash-object` on an existing file stops |
| `lib/stack-common.sh` landed-tree vs audited-tree `rev-parse` | two empty values compare equal ("not raced") | require non-empty, else raced |
| `cleanup.sh` `base_checkout` (`worktree list` in `< <(...)`) | failure reads as "not checked out anywhere" and `update-ref` moves a checked-out branch | return non-zero; fast-forward fails, replay returns 1 |
| `stack.sh` build "changes nothing" test (`rev-parse <below>^{tree}` inside `[ ]`) | empty value differs from the tree, check passes | check exit, stop |

The search was redone for process substitutions, `$(git ...)` inside `[ ]`, `for` loops and pipes. Also left: `cleanup.sh`'s other `worktree list` loop (a failure only leaves the branch unnamed, so it is not deleted) and `rev-parse` comparisons against a known value (fail closed); `stack.sh` commit author/trailer reads and stack-number allocation (not checks; a number collision fails at branch creation or push).

Read and left as they are, because a failure already refuses or only changes a message: `assert-cwd.sh`; `assert-phase.sh` head read and stale-base warning; `check-gate-chain-change.sh`; `check-gate-verdicts.sh` (all diff and rev-list loops check the exit); `check-merge-readiness.sh` `BASE0_HEAD`, `LOCAL_HEAD`, `C3_HEAD`, `PP_MB`; `lib/protected-paths.sh`; `lib/pr-reconcile.sh`; `merge-pr.sh` race report; `lib/ci-gate.sh`; `lib/ticket-state.sh`; `resolve-review-base.sh`; `gate-records.cjs`, `spec-review.cjs`, `verdict-findings.cjs`, `lib/next/facts.js` (throw or check status). `triage-followup.sh`, `setup-worktree.sh` and `stack.sh`'s `stack.md` folder list are not checks. The implementer re-verifies each row of both lists and reports any that reads differently.

`lib/next/facts.js` also gets `--ignore-submodules=none` on its `status`, so a submodule that `.gitmodules` says to ignore counts there too. That status only decides what `next` runs: what a verdict records and what the gates count is D1's measurement.

## D6. squash-branch.sh

`git diff --cached --no-renames --ignore-submodules=none --name-only <merge-base>`, exit status checked. The executor's handoff step uses `--no-renames` too, so both names get declared.

## D7. Role text (small; CON-342 edits the same files)

- `executor.md`: `--no-renames` in the changed-files listing.
- `evaluator.md`, `skeptic.md`: two sentences: the verdict records whether the worktree was clean; keep your own files (screenshots too) inside the change folder.
- `orchestrator.md`: in the `fold-in` path, commit the restored and revised plan before the design gate (moving an archived folder back otherwise leaves uncommitted deletions); one clause in step 0a naming "no worktree state" as a reason to run the gate again.

## Measured over the real tree (scratch script, read only)

- 152 run logs, 979 verdict events: none has `clean`; none even has `tree` yet (CON-328 merged tonight). So every open run is in D4's case.
- D1 over 7 ticket worktrees: 4 are clean at both kinds of gate although one holds 7 uncommitted planning files; CON-367 (executor at work) is dirty with a new test file and, at the final gate, an uncommitted spec delta; this ticket's fresh folder is dirty because `ticket.md` was not written yet; no worktree has a hidden flag.
- 188 of 188 archived `ticket.md` first lines name a ticket id in the form D1 needs.

## Risks / Trade-offs

- [A gate tool or dev server writes a non-ignored file into the worktree] -> every verdict there is refused and names the path; ignore or remove the file. Delivery already demands a clean `git status`.
- [A project's `ticket.md` heading differs] -> nothing is exempt and the refusal names the planning file. The role text fixes the form.
