## Skeptic Report — final gate (round 0, skeptic-final-1.md)

Reviewed HEAD: 2bcda2c9fbbb654f99fbadd2e2e04a66cca2daa2
Diff base (resolved live): c3e896833529181bfd54bcb80e102be16f77e169

### What I verified (with evidence)

Diff read: `core/scripts/set-ticket-state.sh`, `core/scripts/lib/ticket-state.sh`,
`core/scripts/cleanup.sh`, `lib/cli/render.js`, `lib/config.js`, the schema, and
both docs.

Acceptance criteria:

- **No push by default, config opt-in.** `set-ticket-state.sh` calls `push_base`
  only when `CONCERTINO_TICKET_STATE_PUSH` is exactly `true`; `render.js` writes
  `true` only for a boolean `true`; `validate` rejects a non-boolean.
  Scratch end-to-end (real `concertino sync`, local bare remote): default config,
  remote tip `60450d0` unchanged after two writes; re-synced with
  `pushStateChanges: true`, the same remote moved to `74c0584` (equal to local).
- **Commit only when clean and on the base branch.** Gate is evaluated before
  the rewrite. Same scratch run: on branch `other` the file was rewritten, left
  ` M tickets/CON-1.md`, and the note named the reason and recovery command.
- **Lock.** `mkdir` lock in the git common dir, held across check, write, commit
  and push, released by trap, never stolen. Two concurrent writers both
  succeeded with one commit each, and the lock was gone afterwards. Contention
  and timeout cases are in the suites run below.
- **Tests and docs.** Updated; see counts.
- **CON-90, no spurious escalation.** `reconcile_ticket_state` treats a base
  strictly ahead by ticket-state commits as current, and replays them when both
  sides moved; any other local commit falls through to `diverged` as before.
- **CON-90, durability stated.** `docs/config-reference.md`, "Status
  write-back", states the skipped-write residual and how to clear it.

Gates run by me (nice -n 19, load 2.8 to 7.3, at least 42 GB available):

- `node --test --test-concurrency=2 test/*.test.js test/widgets/*.test.js`: 4842 pass, 0 fail.
- Shell suites, all rc=0, 0 failed: set-ticket-state 125, cleanup 315,
  ticket-pattern 18, ticket-state-vocabulary 6, rendered-scripts-drift 42,
  rendered-copy 37, sync-core-resolution 35, local-provider-render 11,
  phase4-teardown-guard 58, doctor-artifacts 17, doctor-base-branch 12,
  watchdog 77, emit-event 326, assert-phase 138.
- `openspec validate ticket-state-push-opt-in --strict`: valid.
- I did not re-run the other shell suites in `npm test`; for those I rely on the
  evaluator's claim.

The new tests can fail: in a disposable extraction of HEAD with
`set-ticket-state.sh` and `cleanup.sh` taken from the diff base,
set-ticket-state ended 94 passed, 31 failed and cleanup 300 passed, 15 failed.

Root cause: the base `set-ticket-state.sh` runs `git add`, `git commit` and
`git push` unconditionally (read with `git show`), which is what the ticket
describes. UI review: N/A. The main checkout's `git status` is clean.

Disclosure: one of my scratch runs used an incomplete extraction (no `lib/`), so
the cleanup suite's answer writer failed and one fixture escalation waited. I
added `lib/` to the scratch copy and answered that fixture escalation with
`store.writeAnswer`; the run then exited on its own. Nothing was killed.

### Verdict: CONFIRM

### Non-blocking notes

- `openspec/specs/local-ticket-state-durability/spec.md` "Purpose" still says
  writes are pushed when possible; update it at archive.
- State the default change (no push) in the PR body.
- `files-modified.md` has no Root cause / Probe / Probe output block.
  `workflow-state.md` classes the ticket as `feature`, and the evidence above
  covers the cause, so I do not block on it.
- From reading the code, not tested: where tracked rendered files differ after
  cleanup's automatic `concertino sync` (a repository that tracks them), the
  following `completed` write would be skipped as dirty and left uncommitted.
  This falls under the documented residual.
- From reading the code, not tested: a commit-msg hook that rewrites the subject
  would stop state commits being recognised, giving the previous `diverged`
  escalation.
- A new, untracked ticket file is no longer added and committed by its first
  state write. This is deliberate and documented.
