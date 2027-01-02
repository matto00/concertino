## Evaluation Report — EVAL_CYCLES=2 (evaluation-3.md)

Reviewed `6b921362...18845f30`, reading the changes since `545d4e79`. Gate `test` (`npm test`): REUSED stored pass
(`gate.reused`, key `v1:f1cba2ab...`, recorded at `18845f30`); the log `gate-logs/test-1798804974778-1113720.log` ends
`228 of 228 files passed, 0 failed, 0 not run`, `exit status: 0`, and holds the new tests.

### The change request of evaluation-2.md

Fixed. `planningPlace` (`lib/next/facts.js`) keeps the whole `openspec/` root only when the change folders are
`openspec/changes`; elsewhere the planning folder is the folder of change folders alone, for the code comparisons,
the `check-gate-verdicts.sh` call and `planningChanges`. The new tests cover `spec/` and `src/` layouts: a test edit
does not satisfy `revise`, a commit there satisfies the executor's `done`, and a later commit there counts as changed
and makes the evaluator pass stale.

The openspec layout compares exactly what it compared before this ticket. For other layouts `next` is now as strict
as `main` or stricter.

### Carried plan fixes (CON-370)

- F1: yes (`test/next-plan.test.js`, passed).
- F2: yes (`test/next-plan.test.js`, passed).

### Phase 1: Spec Review — PASS

Issues: none that block. "Done when" is met except the five helio tickets, which cannot be met before the merge, so
the ticket stays In Progress. One sentence of `design.md` is slightly too wide (below).

### Phase 2: Code Review — PASS

Issues: none.

### Phase 3: UI Review — N/A

### Overall: PASS

### Fix before merge

- `openspec/changes/next-drives-setup-planning/design.md`, decision 4, the bullet "**The planning folder**": replace
  "for every comparison it makes and the one it asks the gate script for," with "for every comparison it makes except
  the uncommitted-changes check (which leaves out only the change folders, and counts their spec deltas), and for the
  one it asks the gate script for,".

### Non-blocking Suggestions

- Those of evaluation-1.md still stand: the "Workflow State" sentence in `core/roles/orchestrator.md`,
  `BRANCH_PR_NOTE` across a restart, the new replay inferences, the comment in `lib/ui/ticket-text.js`, and
  `CHANGE_DIR` for an archived folder.
- For a layout other than openspec's own, `next` no longer reads an explicit `specProvider.changeRoot`, while the
  delivery and merge scripts derive their root from it. `next` is the stricter of the two, so the cost is at most an
  extra review. Worth settling together with the follow-up below.
- Outside this change: the delivery and merge scripts pass the derived root (`spec` for `--spec none`) to
  `check-gate-verdicts.sh`, so a change under `spec/` does not make a review stale there. That deserves its own ticket.
