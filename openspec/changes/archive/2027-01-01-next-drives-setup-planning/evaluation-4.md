## Evaluation Report — EVAL_CYCLES=2 (evaluation-4.md)

Reviewed `6b921362...2455cc0c`, reading the changes since `18845f30`. Gate `test` (`npm test`): REUSED stored pass
recorded at `2455cc0c`; the log `gate-logs/test-1798807912653-3918731.log` ends `228 of 228 files passed, 0 failed,
0 not run`, `exit status: 0`, and holds the new tests.

### The final review's change requests (skeptic-final-1.md)

1. Halted ticket could never be delivered again: fixed by the `new-delivery` record (design decision 9).
2. Delivered ticket went straight to Delivery: fixed. `finished` now carries `status: delivered`, and a new delivery
   is set up again.
3. Premise record written to a shared fixed file across two calls: fixed (`premise.md`, 197 words, tested).
4. The `design.md` sentence on the planning folder: applied.

### The new delivery, as new behaviour

Probed with the real scripts, in a scratch folder:

- The prompt records `new-delivery` only when the first `next` answers `finished` with a status, so that first answer
  matters. A halt in building, in planning and after the design pass each answer `finished halted` even with the
  worktree removed, not a problem `raise`. A delivered run answers `finished delivered`.
- A halt during the new delivery is honoured; only a further record starts over.
- A delivered ticket with its old change folder archived on the base is set up and reaches `write plan`.

No gate passes by the record: old verdicts stop counting once the new `run.start` is written, and before it `next`
answers setup actions only. A plain restart, `RESUME` and Address-Failure record nothing by the prompt's wording. No
code checks that, which `design.md` "Not covered" states, with the spent budgets and the kept worktree files.

### Carried plan fixes (CON-370)

- F1: yes (`test/next-plan.test.js`, passed).
- F2: yes (`test/next-plan.test.js`, passed).

### Phase 1: Spec Review — PASS

Issues: none that block. "Done when" is met except the five helio tickets, which cannot be met before the merge, so
the ticket stays In Progress. The new behaviour is in `design.md` and the spec delta. `tasks.md` has no item for it,
and the requirement sentence "Setup is a set of next actions" still names only a run with no `run.start` (its new
scenarios state the rest).

### Phase 2: Code Review — PASS

Issues: none.

### Phase 3: UI Review — N/A

### Overall: PASS

### Non-blocking Suggestions

- For a second delivery of a delivered ticket, `write plan` is handed `change_dir` = the old archived change folder,
  and `done` would accept a plan record with nothing new written. `plan.md` step 1 scaffolds first and the design
  review still judges the plan, so no gate is lost. Leaving the archive out of `change_dir` for `write plan` after a
  `new-delivery` would close it.
- `plan.md` and `premise.md` could be told that a kept `workflow-state.md` still names the old speed and models.
- Those of evaluation-1.md still stand (the "Workflow State" sentence, `BRANCH_PR_NOTE`, the replay inferences, the
  comment in `lib/ui/ticket-text.js`, `CHANGE_DIR` for an archived folder), as do the two follow-ups in
  evaluation-3.md (explicit `changeRoot`; `spec/` changes in the delivery and merge scripts).
