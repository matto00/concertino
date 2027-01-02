## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed `6b921362...18845f30`.

### What I verified (with evidence)

- Gate `test` (`npm test`): `run-gate.sh` answered `REUSED` for `18845f30`; log
  `gate-logs/test-1798804974778-1113720.log` ends `228 of 228 files passed, 0 failed, 0 not run`, `exit status: 0`.
- Spot check (`run-gate.sh --spot-check`): fresh run, `228 of 228 files passed`, `SPOT-CHECK PASS test`
  (`gate-logs/test-1798806164864-447087.log`).
- Read the ticket (Linear and `ticket.md`), the plan documents, the three evaluations, the diffs of `lib/next/*`,
  `core/roles/orchestrator.md`, the seven procedures and the CLI changes.
- Procedure sizes (`wc -w`): 62 to 187 words, all 200 or fewer.
- The design gate's extra round, `CON-343-1798795158899-e5bed1` (`extend-design-gate`), is a **driver ruling**, not
  the owner's answer (`concertino verify` exit 10). It granted a round only and settles no finding here.
- Probe (scratch repository, real `emit-event.sh` and `concertino next`):

  ```
  A1 raise    | the premise record says material-drift          (control)
  A2 finished | a recorded answer says halt | halted
  A3 finished | a recorded answer says halt | halted            (premise re-recorded as no-drift)
  C  finished | the run ended with status delivered            (second delivery of a delivered ticket)
  C2 finished | the run ended with status delivered            (with a fresh premise record)
  ```

### Acceptance criteria

- Setup, premise, design loop and design tickets run through `next`/`done`: met for a first delivery, **not** for a
  later delivery of the same ticket (change requests 1 and 2).
- Procedure text of 200 words or fewer: met.
- Prompt sections deleted in the same PR: met.
- Stop and fresh orchestrator continues: met for the cases the tests cover.
- Five helio tickets: cannot be met before the merge; the ticket stays In Progress.
- Must not change what a plan contains: met on reading the procedures against the deleted text.

### Verdict: REFUTE

### Change Requests

1. [behaviour] **A ticket whose run was halted can never be delivered again.** `next` now decides setup, so a later
   `/concertino-deliver` asks it first. A `halt` answer gives `finished halted`, and nothing clears it: in setup,
   `lib/next/plan.js` (`part`, `heldAt`/`lasting`) keeps every `halt` since `from`, which is -1 because no `run.start`
   or `run.end` exists; the prompt forbids emitting `run.end` for a halt. Probe A2/A3 above: answer the drift question
   `halt`, fix the ticket, record a new `no-drift` premise, and `next` still says halted. The usual case is exactly
   that: halt, rewrite the ticket, run it again. A halt during building has the same shape (`run.start` present, no
   `run.end`, so no new `setup-worktree.sh` is ever named): on `main` the prompt's Setup ran first and wrote a new
   `run.start`, which cleared it. Only deleting the log gets out. Fix: give a deliberate new delivery a recorded way
   to start over after a halt (for example a record at the start of a delivery that makes `next` treat an earlier
   answered `halt` as a closed run and name setup again), while a plain restart of the same delivery still answers
   halted. Add a test for a halt in setup and one in building, each followed by a new delivery.

2. [behaviour] **A second delivery of a delivered ticket goes straight to Delivery.** `lib/next/decide.js`: with a
   `run.end status=delivered` after the last `run.start`, `next` answers `finished` with no `status`. The prompt's
   `finished` row says "Otherwise go on to Delivery", with no worktree, no premise check and no plan. Probe C/C2. On
   `main` the prompt ran Setup itself, which wrote a new `run.start`, and other code still supports a second delivery
   (`plan-fixes.cjs`, `lib/ask/rule.js`, `stack.cjs` count from the last delivered `run.end`; `plan.js` counts design
   refusals the same way). `design.md` "Not covered" names this case, but the answer given is not "not covered": it
   tells the orchestrator to deliver. Fix: set such a ticket up again through the same new-delivery mechanism as
   change request 1. At the least, answer something the orchestrator must raise, never a plain `finished`, and test it.

3. [behaviour] **The premise record is again written to a fixed file in the shared checkout, across two calls.**
   `lib/next/procedures/premise.md` step 3 writes `premise-validation.md` at the main checkout's root with the Write
   tool, and step 4 persists and removes it in a later call. The deleted Setup step 2 wrote to a new file and did the
   copy, persist and removal in one shell call, because concurrent orchestrators share that checkout. How it fails:
   run A writes, run B writes, A persists: A's evidence now holds B's premise and B's file is removed, so B's persist
   fails. The `/<TICKET>` branch check stops A from using B's branch, but A has to redo the step, and B too. Fix:
   step 3 writes to a new file in a `mktemp -d` folder; step 4 copies it to the fixed name, persists and removes it in
   one shell call (within 200 words), and the procedure test asserts it.

4. [record] `openspec/changes/next-drives-setup-planning/design.md`, decision 4, "**The planning folder**": the
   evaluator's "Fix before merge" edit (evaluation-3.md) is not applied. Replace "for every comparison it makes and
   the one it asks the gate script for," with "for every comparison it makes except the uncommitted-changes check
   (which leaves out only the change folders, and counts their spec deltas), and for the one it asks the gate script
   for,".

### Non-blocking notes

- `openspec/changes/next-drives-setup-planning/evaluation-3.md` is untracked; commit it before the next final review.
- The `budget.grant` that `plan.js` names carries `reason=owner-extension` also when a driver ruling granted the
  round (`decide.js` does the same on `main`). The record then says more than happened.
