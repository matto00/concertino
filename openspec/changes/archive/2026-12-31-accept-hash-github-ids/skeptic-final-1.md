## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed HEAD 03eccf3a4ccd4040398ecd2d3aea3b4ff6a1e390 against live base 9f18eba62d95b7cc0d0242109ced50ac814ee603 (origin/main).

### What I verified (with evidence)
- Spawn guard: `assert-cwd.sh` printed READY for the branch.
- Ticket read from Linear (no comments) and `ticket.md`. Design, proposal, spec delta, tasks, evaluation-2, changed-files and the diff of `core/` and `lib/` read.
- Gate `test`: `run-gate.sh` answered from the stored pass (`gate.reused`). Its log shows `command: npm test`, `223 of 223 files passed, 0 failed, 0 not run`, `exit status: 0`, commit e0b79649. `git diff --stat e0b79649 HEAD -- . ':!openspec'` is empty.
- Spot check (it chose `test`, so the full suite ran once more under `taskset -c 3-5 nice -n 19`): `223 of 223 files passed ... SPOT-CHECK PASS test`. I did not check for another lane's suite before it started, because the required spot check chose the suite itself.
- `test/ticket-id.test.js` on a scratch copy of HEAD: 16 of 16 pass.
  - Mutant with no fallback to the main checkout's env file: 15 pass, 1 fails (the plain `git worktree add` test).
  - Mutant that never maps an id: 4 pass, 12 fail (the ones left are the render test, the Linear round test and the Linear and local pins).
  - So the tests can fail. The scratch copy is deleted; the worktree was not changed.
- Rendered copies under `scripts/concertino/` that this branch changes differ from `core/scripts/` only by the one header line.
- AC1, `#12` for setup, dispatch and `check`: `setup-worktree.sh` maps then refuses (lines 87-97 of the new block), `lookupTicket` canonicalises before the shape check, `cmdCheck` is unchanged and takes `#12` or `12`. Exercised by the tests "setup takes #12" and "setup, dispatch and check".
- AC2, one documented form: `config/examples/generic.json`, `init.js` and `config-reference.md` name `#12`. Each script under `core/scripts/` whose usage takes a ticket id calls the mapping (or `ticket-id.cjs`, for `fixtures.sh`). The exceptions take no GitHub id or ignore it (`next-ticket-id.sh` and `set-ticket-state.sh` are for local tickets; `check-gate-chain-change.sh` does not use its third argument).
- AC3, `HEL-12` refused: `issueNumber` matches the whole string only; `lookupGithub`, `readGithub` and setup refuse. Test "another tracker's id is refused" asserts no `gh` call and no worktree.
- AC4, existing `GH-12` runs: test "a run set up under GH-12 before the change keeps working" (same worktree, ports and run folder).
- Must not, Linear and local: the shell helper starts `node` only for `#`, digit or `gh-` ids, and with no kind line the id is returned as given. The Linear and local pin tests pass.
- Root cause: design.md records a probed table of what each reader did with each form at 53434824.

### Verdict: CONFIRM

### Non-blocking notes
- `concertino answer` and the dashboard do not take the new forms. The spec, design.md and `config-reference.md` all say so, and CON-345 (open, merge held) removes them. design.md calls this an owner ruling relayed by the driver; I found no record of it in this run's `events.jsonl`. It is worth one line in the PR text. I did not class it as a miss of AC2, which speaks of scripts.
- The spec scenario "Later calls use another form" says "any script or command"; read it within the exception stated in its own requirement.
- `lib/run-facts.cjs` and `lib/gate-verdicts.cjs` take a ticket argument and do not map it. Their callers pass an already mapped id.
- The two small points in the ticket's agent notes (not acceptance criteria): a `git grep` for the "GitHub equivalent" wording and for a split `check` command in `openspec/specs`, `core` and `skills` found nothing to fix.
