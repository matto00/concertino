## Evaluation Report — EVAL_CYCLES=1 (evaluation-2.md)

Reviewed commit: `6c61de85a1aceba8bca8eb23ef749eb554a2a80e`.

### Prior change request

- evaluation-1.md #1 (a leading `__` read as bold): RESOLVED. The three failing inputs now exit `3` through the real guard, and the new `dunder-*` cases pass.

### Phase 1: Spec Review — FAIL

Issues: forms that design decision 3 lists as naming a file are still answered `4` (change requests 1 to 3). At the squash, `4` stops the run at the owner for a fault that is only in the writing, which the third "Done when" item rules out.

All three were already in the code at the first evaluation. I missed them there; the fix commit did not introduce them. The other Phase 1 items are unchanged from evaluation-1.md, and `proposal.md` now mentions `REVIEWED_RUN`.

### Phase 2: Code Review — FAIL

Gate, run here through `run-gate.sh` (not reused), capped at 3 workers: `npm test` exit 0, 221 of 221 files passed, 0 failed; `squash-branch.test.sh` 208 passed, 0 failed.

Issues: change requests 1 to 3.

### Phase 3: UI Review — N/A

No UI review is configured.

### Overall: FAIL

### Change Requests

All three are in `core/scripts/lib/list-entries.cjs`. Each was run with one changed file (two for request 3) and the list shown, through the real guard with `DRY_RUN=1` (1 and 2) or through the helper (3).

1. [behaviour] A name without backticks that has no `/`, no dotted extension and no `*` is never read as a name (`headNames`, the `!word || !/\/|\.[A-Za-z0-9]|\*/.test(word)` break).

   | changed file | list line | exit | expected |
   | --- | --- | --- | --- |
   | `Dockerfile` | `- Dockerfile — image` | 4 | 3 |
   | `LICENSE` | `- LICENSE` | 4 | 3 |
   | `docker/Dockerfile` | `- Dockerfile — image` | 4 | 3 |
   | `docker/Dockerfile` | the same name in backticks (control) | 3 | 3 |

   Design decision 3: a name stands for a file when it is the path, "with or without backticks", or a tail such as the bare file name. Fix: pass the staged list into `headNames`, and also accept a word that, after `normalise`, is a staged path or the last part of one.

2. [behaviour] A line with no list marker and no backtick that starts with a path and then has text is not a list entry (`listNames` requires `only` for such a line).

   | changed file | list line | exit | expected |
   | --- | --- | --- | --- |
   | `docs/a.md` | `docs/a.md — docs` | 4 | 3 |
   | `docs/a.md` | `docs/a.md: docs` | 4 | 3 |
   | `docs/a.md` | `docs/a.md` (control) | 3 | 3 |

   Design decision 3 puts "the start of a line" first among the heads of an entry. Fix: also treat a flush unmarked line as an entry when the name or name chain at its start is followed by an entry separator (`—`, `–`, ` - `, `(`), or the name ends in `:`. A sentence such as `docs/a.md was left alone` must stay `4`.

3. [behaviour] A line annotation followed by a colon is not stripped: `- docs/a.md:12: x` with `- docs/b.md: y` answers `UNDECLARED docs/a.md`. `normalise` removes either the annotation or one trailing colon, not both. Fix: remove the trailing colon first, then the annotation.

Add a `case22` line in `test/scripts/squash-branch.test.sh` for each row above, including one `4` case for the plain sentence in request 2, and re-render `scripts/concertino/lib/list-entries.cjs` with `concertino sync`.

### Non-blocking Suggestions

- The follow-up ideas in evaluation-1.md still stand.
- Follow-up idea: a path followed by a full stop or semicolon (`- docs/a.md.`) is outside the forms the design lists and is answered by the same word rule; consider it with request 3.
