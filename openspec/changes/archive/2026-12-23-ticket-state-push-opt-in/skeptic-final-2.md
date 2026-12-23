## Skeptic Report — final gate (round 1, skeptic-final-2.md)

Reviewed HEAD: 882892f2629e009de446703dc8ff095bbb5d9b8a
Diff base (resolved live): c3e896833529181bfd54bcb80e102be16f77e169

### What I verified (with evidence)

Read: the diffs of `cleanup.sh`, `render.js`, `config.js`, the schema and
`docs/config-reference.md`; the full `set-ticket-state.sh` and
`lib/ticket-state.sh`; the daccd70..882892f fix diff.

**The CI failure.** I read the failed log (`test (16)`, run 51348652120, image
ubuntu-26.04): `one commit each: expected [6] got [5]`, `tree clean: expected []
got [ M CON-13.md]`, 122 passed, 3 failed. So one of three writers did not
commit. The same log shows the runner's coreutils are uutils 0.10.0.

**The fix.**
- `strace` of the same redirect on this machine:
  `openat(..., "lockprobe", O_WRONLY|O_CREAT|O_EXCL, 0666)` after a stat that
  returned ENOENT. Creation is atomic here (bash 5.3.20).
- The new test can fail: in a scratch copy with the lock helper from daccd70,
  "exclusive even when mkdir succeeds" reports `expected [second refused] got
  [two holders]`, 130 passed, 1 failed.
- Timeout, release, linked-worktree, leftover-lock and "cannot create" paths
  keep their behaviour. Docs and both READMEs now describe a file.

**Acceptance criteria.**
- No push by default, config opt-in: `push_base` runs only when
  `CONCERTINO_TICKET_STATE_PUSH` is exactly `true`; `render.js` writes `true`
  only for boolean `true`; `validate` rejects a non-boolean.
- Commit only on a clean base branch: the gate is judged before the rewrite and
  checks detached HEAD, branch, tracked file and `ts_is_clean`.
- Serialised: one lock in the git common dir, held across check, write, commit
  and push; `cleanup.sh` takes the same lock and re-reads the tip under it.
- Tests and docs: updated (counts below).
- CON-90: `reconcile_ticket_state` reports a base ahead only by ticket-state
  commits as current, or replays them; other commits still give `diverged`. The
  skipped-write residual is stated in the docs.

**Gates run by me** (nice -n 19; 1-min load 3.8 to 6.0, at least 45 GB available):
- Shell suites, all rc=0: set-ticket-state 131/0, cleanup 315/0,
  ticket-pattern 18/0, ticket-state-vocabulary 6/0, rendered-scripts-drift 42/0,
  rendered-copy 37/0, tmp-leak-guard 4/0.
- `node --test --test-concurrency=2`: 4842 pass, 0 fail.
- `openspec validate --specs --strict`: 129 passed, 0 failed.
- I did not re-run the other shell suites; for those I rely on evaluation-2.

UI review: N/A.

### Not verified
- That uutils `mkdir` 0.10.0 is what let two writers in. No uutils `mkdir` is
  installed here, and the failed log does not show the writers' stderr. The
  account fits the symptom and the runner's uutils version, but it is an
  inference. The new lock does not use `mkdir`.
- CI has not run on 882892f (PR #182's head is still daccd70). CI green on the
  pushed head is the remaining confirmation.

### Verdict: CONFIRM

### Non-blocking notes
- `design.md` (the added "Superseded after CI" line) is modified but
  uncommitted, and `evaluation-2.md` is untracked. Commit them with this report
  before delivery; that moves HEAD past the reviewed SHA by docs only.
- Decision 3's added note, and the code comment, state the `mkdir` cause as
  fact; see "Not verified".
- `core/scripts/watchdog.sh:387` still locks with `mkdir`. It predates this
  ticket; worth a follow-up.
- State the default change (no push) in the PR body.
- From reading the code: a signal arriving between the lock file's creation and
  the `TS_LOCK_FILE` assignment would leave a lock behind, to be removed by
  hand. The window is tiny and the old `mkdir` code had the same one.
