## Evaluation Report — EVAL_CYCLES=2 (evaluation-5.md)

Reviewed: `7edd56a69838419ba1f9d830286b064d4b801bc2` against `origin/main` (`292b6dd7`). The only change since
evaluation-4 (`e904fa05`) is `removed-tests.md`.

### Phase 1: Spec Review — PASS

- Evaluation-4's change request is fixed. I ran `node test/run.js` at `292b6dd7` in a scratch clone (220 of 220 files
  passed) and compared its names per file with the head's gate log. My comparison, made with my own script:
  - 12881 case results at the base, 12381 at the head.
  - 642 names printed for a file at the base and not at the head, in 52 files.
  - 625 are listed in the file sections and 17 in the "line number or count" section. None is unlisted, and no listed
    name is still printed at the head.
  - No name present in both is printed fewer times at the head.
- The claims about cases that moved hold in the head log: the `c.*` and `e.*` cases and `has_str` are in
  `setup-worktree-args.test.sh` or its self-tests, `harness_of` runs as `run_field`, and `D.6` / `D.7` are rewritten.
- "Each for a removed feature": I read the feature line of every section and a sample of the lists (config, harness,
  linear, validate, resolve-speed, follow-up-policy, merge-pr, watch-smoke). The speed and dispatch-order cases in that
  sample have rewritten successors at the head. I did not check all 625 names one by one.
- The other acceptance criteria are as in evaluation-4; no code changed. AC4's post-merge parts remain for after the
  merge.

### Phase 2: Code Review — PASS

- Gate `test`: `REUSED` answer, from the run on `e904fa05` (218 of 218 files, exit status 0), whose log I read. The
  one file changed since is a change document.

### Phase 3: UI Review — N/A

No UI review is configured.

### Overall: PASS

### Non-blocking Suggestions

- The PR body still has the old list, base and test count (197 of 197) and gate table; the caller updates it from this
  file next. Base `292b6dd7`, head run 218 of 218 files. `removed-tests.md` is 47653 bytes and GitHub limits a body
  to 65536 characters, so it fits only if the rest of the body stays short enough; check the body after the edit.
- `7edd56a` is not pushed. CI on `e904fa05` passed (all six checks); the pushed head needs its own run.
- `lib/config.js`: the reworded old-shape `models` error lost a space ("by role:models.orchestrator=").
- `config/concertino.schema.json`: two descriptions still say "per harness".
