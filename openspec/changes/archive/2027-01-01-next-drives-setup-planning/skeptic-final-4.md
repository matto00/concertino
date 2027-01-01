## Skeptic Report — final gate (round 3, skeptic-final-4.md)

Reviewed `6b921362...0da5c6bd`; since the last refused round: trees `eb9a2f90..87b2f16c`. `origin/main` was not merged.

### What I verified (with evidence)

- Gate `test` (`npm test`): `run-gate.sh` answered `REUSED` for `0da5c6bd`; log
  `gate-logs/test-1798837958725-528628.log` ends `228 of 228 files passed, 0 failed, 0 not run`, `exit status: 0`.
- **The gate is unstable on this code.** The spot check (fresh, 2 workers, cores 3-8) gave `SPOT-CHECK FAIL`: 227 of
  228, `test/scripts/check-merge-readiness.test.sh` assertion `J2.3 says so`
  (`gate-logs/test-1798840086390-3899455.log`). A `--fresh` rerun passed 228 of 228
  (`gate-logs/test-1798841259389-1273229.log`). This change touches nothing under `core/scripts` or `test/scripts`.
  This alone does not block.
- The new tests can fail (disposable `git archive` copy, `test/next-plan.test.js`): unchanged 47 of 47 pass; with
  `questions` left off `write` actions, 4 fail; with no sub-agent answer kept, 1 fails.
- Read the diff since the last refused round of `lib/next/*`, the prompt, the procedures, the docs and the synced specs.
- Procedure sizes (`wc -w`): 62 to 197 words.
- Probe of a free-text drift answer (same disposable copy, real `emit-event.sh` and `concertino next`): see change
  request 1.
- `concertino verify`: `CON-343-1798795158899-e5bed1`, `CON-343-1798811618591-0f5bdb` and
  `CON-343-1798815506822-dd09bb` exit 10. They are **driver rulings**, not the owner's answers.
  `CON-343-1798818114905-2e046d` and `CON-343-1798833988897-b3726b` exit 0 (the owner's). All grant rounds only and
  settle no finding.

### Last refused round (skeptic-final-3.md, change request 1)

Resolved: the "changed more" scenario is narrowed to planning files, and "Something outside the planning folder
changed" is added, in the synced spec and the archived delta.

### Acceptance criteria

- Setup, premise, design loop and design tickets run through `next`/`done`: met, except that a free-text answer to the
  drift question is not taken (change request 1).
- Procedure text of 200 words or fewer: met.
- Prompt sections deleted in the same PR: met.
- Stop and fresh orchestrator continues: met (tests; the answer ids reach the writing steps).
- Five helio tickets: cannot be met before the merge; the ticket stays In Progress.
- Must not change what a plan contains: met.

### Verdict: REFUTE

### Change Requests

1. [behaviour] **A drift question the owner answers in their own words is asked again.** The prompt
   (`core/roles/orchestrator.md`, "Without a state file") says `ticket-drift` continues on "free text with the typed
   scope", written into `ticket.md`, and its resume table says free text is acted on. `main` did that. Here
   `lib/next/plan.js` (`setup`, `settled`) counts only an offered option, so `next` answers `raise` again and never
   names the worktree. Probe, same log with only the answer changed:

   ```
   "proceed-with-restated-scope"          -> run worktree
   "only do the CLI half, skip the docs"  -> raise ["proceed-as-written","proceed-with-restated-scope","halt"]
   ```

   The owner's typed scope is not honoured, and repeating it repeats the question. The sentence added to
   `openspec/specs/verified-answer-flow/spec.md` since the last refused round, "it settles the drift question from an
   accepted answer without raising it again" (also in the archived delta), is false for this answer. evaluation-9.md
   noted the behaviour as a suggestion; I class it as blocking.

   Fix: in `settled`, also accept the owner's non-empty free-text answer to the drift question (`answer_source=owner`
   or `human`, not a driver's, and not `halt`), so setup goes on and the id reaches the writing steps through
   `inputs.questions`. Add a test: a free-text owner answer gives `run worktree`, and `write plan` carries its id. Say
   in the next-action "Material drift" scenario and in the sentence above which answers settle the question. If asking
   again is intended instead, that drops behaviour `main` has: the prompt and specs would have to say an option must be
   chosen, and that is the owner's call.

### Non-blocking notes

- `openspec/changes/archive/2027-01-01-next-drives-setup-planning/evaluation-9.md` is untracked; commit it with this
  report.
- `concertino verify` does not print the question. A fresh orchestrator holding `proceed-with-restated-scope` finds the
  restated scope on the id's `escalation.raised` line; `plan.md` step 4 and the "Without a state file" paragraph could
  say so ("never take an answer from the log" does not forbid reading the question).
- `changed-files.md` lists the new spec deltas at their pre-archive paths.
