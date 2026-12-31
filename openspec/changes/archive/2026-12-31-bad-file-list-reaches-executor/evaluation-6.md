## Evaluation Report — EVAL_CYCLES=4 (evaluation-6.md)

Reviewed commit: `bef2346f6a3090354a62d90772e7eea96fc40858`.

The fifth round was granted by the owner by form (`answer_source: owner` in the run log), with a simpler rule, recorded as "Owner's decision" in `ticket.md`.

### Prior change requests

- evaluation-5.md #1 (red lint test): RESOLVED. The helper is removed and the gate is green.
- evaluation-5.md #2 (dash after a bare name): no longer applies; the helper that read spellings is gone.

### Phase 1: Spec Review — FAIL

Issues: the line rule treats some lines as "in the documented form" that are not (change request 1).

The rest holds:

- The guard accepts exactly what it accepted before. `classify_refusal` only reads lines and sets the exit code, so nothing is expanded ("Must not" 1).
- At the squash, `REVIEWED_RUN` still answers `4` for a file changed after the last review, however the list is written, and for the hand-over faults (owner's rule 3). Scenario 23 is unchanged and passes.
- The role text sends a pre-review refusal back once, and at the squash tells the executor to rewrite only what the list already says.
- `list-entries.cjs` has no remaining reference outside the change's own documents. The rendered script differs from the source only by the sync header.

### Phase 2: Code Review — FAIL

Gate, run here through `run-gate.sh` (not reused), capped at 3 workers: `npm test` exit 0, 221 of 221 files passed, 0 failed; `squash-branch.test.sh` 192 passed, 0 failed. This is the full run that task 2.7 was waiting for.

Issues: change request 1.

### Phase 3: UI Review — N/A

No UI review is configured.

### Overall: FAIL

### Change Requests

1. [behaviour] `core/scripts/squash-branch.sh`, `classify_refusal`: the pattern ``form='^- `([^`]+)`([[:space:]].*)?$'`` accepts anything after a space as the rationale. A line that goes on to name a second path, in braces or a glob, therefore counts as "in the documented form", the refusal is `4`, and at the squash the list goes to the owner.

   Real guard, `DRY_RUN=1`, with `docs/a.md` and `docs/b.md` changed:

   | list line | exit |
   | --- | --- |
   | ``- `docs/a.md` and `docs/{b}.md` — docs`` | 4 |
   | ``- `docs/a.md` and `docs/*.md` — docs`` | 4 |
   | ``- `docs/a.md` + `{b}.md` — docs`` | 4 |
   | ``- `docs/a.md` (and `docs/*.md`)`` | 4 |
   | ``- `docs/a.md`, `docs/{b}.md` — docs`` (control) | 3 |

   None of the first four is the documented line: `executor.md` step 4 says one line per changed file, no braces or globs, each exactly ``- `full/path` — rationale``, and "Done when" 1 says one full path per line. The owner's rule 1 sends a list with any such line back to the executor.

   This does not ask for any further spelling to be supported. It asks the rule to be as strict as the line the executor is told to write. Fix: require the documented separator, ``form='^- `([^`]+)`( — .*)?$'``, and change the matching words in design decision 3, the spec delta and the script header ("followed by nothing or by ` — ` and a rationale"). Add one `case22` with ``- `docs/a.md` and `docs/*.md` `` expecting `3`.

   Narrowness, for whoever decides: no archived list in this repository has a line with two paths joined by `and`, `+` or `&`. Comma-joined lines, the common shape, already answer `3`. It only matters when the list is refused at the squash.

### Critical Path

This `FAIL` uses the last execution cycle (`EVAL_CYCLES` 4 of `EXECUTION_CYCLES` 5).

- One finding, a one-line pattern change with a test and three matching sentences.
- Recommendation for the human: either grant one short round for it, or pass over it knowingly. Passing over it costs, at worst, one unneeded stop at the owner on a rare list shape; it cannot let an undeclared file into a commit, and the gate is green.

### Non-blocking Suggestions

- Test gap, worth closing in the same edit: nothing fails if blank lines stop being ignored. With the line `[[ "$line" =~ ^[[:space:]]*$ ]] && continue` removed from a scratch copy, `squash-branch.test.sh` still gives 192 passed, 0 failed. The blank lines in the `undeclared` case are trailing ones, which command substitution strips before the rule sees them. Add a case with a blank line between two entries and a third, undeclared file, expecting `4`. The code itself behaves correctly.
- `proposal.md` says step 4 "names the only accepted form"; the guard accepts more forms than the documented one, so "names the documented form" is accurate.
- `tasks.md`: task 2.7 can be ticked. Tasks 1.1 and 1.3 describe the removed helper; section 2c says it replaces them.
- The PR body still has to say that design decisions 3 to 5 are newer than the design review (owner's decision).
