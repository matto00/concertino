## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed head: bc084f34148ded01582a804aebc7f28e4115e294. Diff base (resolved live): c3e896833529181bfd54bcb80e102be16f77e169.

### What I verified (with evidence)

- `assert-cwd.sh`: `READY ... branch=bug/delivery-commit-wait-asserts-head/CON-225`.
- Read the diff: `core/scripts/await-commit.sh`, the `core/roles/orchestrator.md` Phase 3 hunk, both README rows, `test/await-commit.test.js`. The rendered script differs from core only by the sync header; both are executable.
- `node --test --test-concurrency=2 test/await-commit.test.js`: 11 tests, 11 pass, 0 fail.
- `rendered-scripts-drift.test.sh` 42 passed 0 failed; `rendered-copy.test.sh` 37 passed 0 failed; `await-sentinel.test.sh` 16 passed 0 failed; each exit 0.
- I did not re-run the full `npm test`. I rely on the evaluator's reported counts (4850 node tests, 64 shell suites) for that.
- Mutants on scratch copies of `core/scripts` (real script, one dependency replaced), 9 behaviour tests selected:
  - every HEAD read differs: "status 0 with HEAD unmoved" goes red (8 pass, 1 fail);
  - any status rewritten to 0: "a failing hook" and "non-zero status with HEAD moved" go red (7 pass, 2 fail).
- My own exercise through the real Bash tool: scratch repo, the real `squash-branch.sh`, a `pre-commit` sleeping 12 s, launch call with a 5000 ms timeout. Both launch calls were moved to the background.
  - Failing hook: `wait` returned `FAIL the commit command exited with status 1`, exit 1; HEAD restored to 48bac16. The completion notification for that same launch said "exit code 0" (the `echo`), so the notification alone would have read as success.
  - Passing hook: `wait ... 2` returned `PENDING`, exit 3, while HEAD was at the merge-base 2273dd4 (moved, nothing committed yet); the next `wait ... 540` returned `READY HEAD moved 48bac16... -> 0531027...`, exit 0.
- Re-run rule: the Delivery subsection overrides the "Long commands" re-run bullet (`lib/cli/render.js` `longCommandRule`), and the render test asserts it for all three harnesses.

### Acceptance criteria

1. "A run against a repo whose pre-commit exceeds the tool timeout completes Delivery without a driver nudge." PARTLY DEMONSTRATED. The wait works across a real backgrounded call (above and `ac1-demonstration.md`), and the role text tells the orchestrator to use it. A full orchestrator Delivery in a consumer repo has not been run, and nothing enforces that an orchestrator follows the text. This is not met end to end. I CONFIRM because the artifacts say so openly (design Risks, `ac1-demonstration.md`, design-gate round 2) and the remaining part needs a consumer run of the synced role, which this branch cannot produce by a further code change. The PR body must state it, and whether the ticket may be closed with it open is the owner's call.
2. Failing hook surfaces, bounded: met (failing-hook test, total-bound tests, live exercise, status mutant).
3. Red when HEAD has not moved, sentinel presence not enough: met ("status 0 with HEAD unmoved" with `COMMIT_EDITMSG` present, HEAD mutant).

### Verdict: CONFIRM

### Non-blocking notes

- `squash-branch.sh` line 710 sends `git commit` output to `/dev/null`, so on the squash step `<STATE_DIR>/log` carries no hook output: in my failing run the log said only `git commit failed after guard passed`, not the hook's message. Pre-existing and out of scope; a follow-up would help whoever handles the BLOCKER.
- The Delivery text fixes `wait <STATE_DIR> 540` for every harness, while "Long commands" tells codex and opencode to use a wait that fits inside one call. Unverified there; `wait` is read-only, so calling it again is safe.
- The launch redirect writes under `TMPDIR`, outside the repo. A consumer with a strict permission mode could be prompted; not checked.
- `<STATE_DIR>` is unquoted in the launch line, and state directories are never removed.
- The PR body should say AC1 is demonstrated for the wait mechanics only.
