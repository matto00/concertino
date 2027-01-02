## Evaluation Report — EVAL_CYCLES=3 (evaluation-7.md)

Reviewed head `82a45d7f2771a7034b9701643caca2ceb1a3b72d` against base `343614a37a75c606a3645f5db61875c8f035eb55`
(`origin/main`, resolved now).

### The two corrected sentences — both true

- `docs/config-reference.md`: `concertino prune` is the only command that applies the retention window
  (`lib/cli/prune.js` is the only caller of `retention.prune`), and `report tokens` reads every run on disk.
- `docs/ticket-stacks.md`: `prune` removes only a terminal run whose log is older than the window.
- I searched the other shipped text on pruning and retention and found no other sentence that says it happens by itself.

### Phase 1: Spec Review — FAIL

One binding spec still names a removed command (change request 1). It was there when I passed this change in
evaluation-6, and in the rounds before: I missed it.

### Phase 2: Code Review — PASS

- Gate `npm test`: `run-gate.sh` answered `REUSED` for this commit. The stored log ends `171 of 171 files passed, 0
  failed, 0 not run` and `exit status: 0`:
  `.concertino/runs/CON-345/gate-logs/test-1798884734717-919065.log`.
- Since evaluation-6 only two documents and review records changed, so `claude plugin test` (284 pass then) was not
  re-run.
- No carried plan fixes.

### Phase 3: UI Review — N/A

No UI review is configured.

### Overall: FAIL

### Change Requests

1. [contract] `openspec/specs/cli-config-path-resolution/spec.md:30-36` requires "The `sync`, `diff`, `eject`,
   `update`, `gates`, `doctor`, `watch`, `validate`, `prune`, and `migrate` CLI commands" to resolve `--out` and the
   config path through the shared helpers, and its scenario covers "any of the ten commands". `watch` is removed:
   `concertino watch` exits 1 with the removal message and resolves nothing, so the requirement cannot hold. Exact edit:
   - line 30: `### Requirement: The duplicated call sites use the shared helpers`
   - line 31: delete "`watch`, " from the list.
   - line 34: "any of the ten commands" becomes "any of these commands".
   - The Purpose line's "ten independent hand-written copies" is history and can stay.
   Add the spec to `changed-files.md`.

### Non-blocking Suggestions

- `lib/cli/queue.js:6` and `lib/cli/rule.js:5` are comments that say "like `answer`". "like `ask`" would name a
  command that exists. Worth doing in the same commit.
- The PR body's counts were reported stale by the final review; check them when pushing.

### Critical Path

1. Make the one spec edit above. No code, test or behaviour is involved.

Recommendation for the human: allow one short round for this edit. I found nothing wrong in what the product does, and
the two sentences the final review asked for are right.
