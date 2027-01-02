## Skeptic Report — final gate (round 1 of this delivery, skeptic-final-2.md)

Reviewed head `372719622952ff2dbee364b8ff421386bcb61841` against base `343614a37a75c606a3645f5db61875c8f035eb55`
(`origin/main`, resolved live). `skeptic-final-1.md` reviewed the tree before main was merged in.

### What I verified (with evidence)

Gates
- `run-gate.sh CON-345 test` answered `REUSED` (commit `a098e031`). `git diff --stat a098e031 HEAD` touches only the
  change folder.
- Spot check ran `npm test` fresh with `TEST_JOBS=2` on cores 9-11, after waiting for the full-run slot:
  `171 of 171 files passed, 0 failed, 0 not run, in 955.1s`, `SPOT-CHECK PASS test`.
- `claude plugin test` on an export of HEAD: 284 pass, 0 fail, 6 files.

The merge (`a098e031`)
- Read with `git show --remerge-diff` (role, doc, spec, lib and test conflicts). Each resolution keeps main's text and
  applies the removal. The main-added lines that went are about removed things (reap scrollback path, ignored
  `dashboard.*` schema cases, settings-screen schema helpers, `tui-attached.sh` in test fixture lists).
- `concertino next` (new in main) reads a `run.end` only after the last `run.start`, so a failed run that
  address-failure restarts is not read as finished (`lib/next/decide.js`).

Ticket criteria
- `watch` and `answer` exit 1 with a next step; bare `concertino` prints the fleet snapshot; cleanup warns, records
  `gate.warning` and asks nothing; the pane shows question and options as text with no button or input (diffs read).
- `/concertino-address-failure` command, role entry point and spec name no dashboard. Not run end to end.
- helio, read-only with `--out`, from this worktree: `fleet`, `fleet --json`, bare, `validate`, `prune --dry-run`,
  `report rounds`, `report tokens`, `queue --json` exit 0.
- What helio sees after a merge: `/usr/bin/concertino` resolves to the main checkout. helio's rendered roles and
  commands call `ask`, `verify`, `rule`, `next`, `done`, `ticket`, `sync`, `doctor`, which all stay, and name
  `watch` once in prose. No `answer`, `--await` or `--wait-only` in them. Its older copied scripts call no
  `concertino` subcommand for those paths, and it has no `watch.lock`, so its cleanup warns and does not ask.
- Removed tests: `removed-tests-summary.md` has 89 rows summing to 2557; every deleted test file has a section (the
  one deleted file without one, `test/scripts/lib/wait-bounded.sh`, is a helper). Of 1998 literal test names removed
  in the diff, the 15 not found verbatim are placeholder substitutions (`${surface}`, milliseconds, ticket number,
  escaped `#`). This is a static check, not a second run of both trees.

### Verdict: REFUTE

### Change Requests
1. [contract] `docs/config-reference.md:981-983` says: "Event logs are pruned after `dashboard.retentionDays` (30), so
   the figures cover that window." After this change that is false. At the base, `lib/ui/watch.js:210` called
   `retention.prune` at dashboard startup; at the head the only caller is `lib/cli/prune.js:21`
   (`git grep -nE 'retention\.prune|\bprune\(' HEAD -- lib bin core hooks adapters skills`). How it fails: nobody runs
   `concertino prune`, logs older than 30 days stay, and `report tokens` covers all of them while the reference says it
   covers 30 days. The same file at line 39 already says only `concertino prune` applies the window. `design.md`
   (risks) accepted that nothing prunes on its own, but the shipped reference was not brought in line. Exact edit:
   replace the bullet with "Event logs are removed only when `concertino prune` runs (it keeps a finished run's log for
   `dashboard.retentionDays`, default 30), so the figures cover every log still on disk. Save `report tokens --json` to
   compare before and after a change." `skeptic-final-1.md` listed this as a non-blocking note; I class it as blocking
   because it is a false statement in a shipped reference that this change made false, and it cannot be a `record`
   finding.

Nothing else blocks.

### Non-blocking notes
- The PR (222) still holds head `ab2c1d46` and reads CONFLICTING. Its body is stale for the head to be pushed: it says
  2561 removed names (now 2557), 71 for `test/launchplan.test.js` (now 72), 67 for `test/scripts/cleanup.test.sh` (now
  62), "160 of 160 files" and "CON-365 merged in" (now 171 of 171 with `343614a3`). Update it when pushing, since the
  ticket's last criterion rests on that list.
- The PR body's "unsynced project's roles still call `concertino answer`" does not hold for helio's roles as rendered
  now. The hold may still matter for graft, which I did not look at.
- `evaluation-6.md` is untracked in the change folder.
