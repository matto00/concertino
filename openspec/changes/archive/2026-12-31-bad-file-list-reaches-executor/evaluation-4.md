## Evaluation Report — EVAL_CYCLES=2 (evaluation-4.md)

Reviewed commit: `c8ffd3be5c778b270cc9c7dff5d52cf67c934996`.

This is the report of the third evaluation. It replaces a draft, `evaluation-3.md`, that no verdict was recorded on and that overstated two points.

### Prior change requests

- evaluation-2.md #1 (names without a `/`, extension or glob): RESOLVED.
- evaluation-2.md #2 (unmarked flush line with text after the name): RESOLVED.
- evaluation-2.md #3 (annotation followed by a colon): RESOLVED.

### Phase 1: Spec Review — FAIL

Issues: forms that design decision 3 lists as naming a file are still answered `4`, so the run stops at the owner for a fault that is only in the writing (third "Done when" item). Change requests 1 to 4.

Most rows of requests 1 to 3 are regressions from this cycle's rewrite: run through the helper as it was at `6c61de85`, they answered `3`. The exceptions are `**docs/a.md.**` and `**a.md, b.md**`, which answered `4` there too. Request 4 was in the code from the first evaluation and I missed it.

The "Must not" items hold. The accepted set of paths is unchanged.

### Phase 2: Code Review — FAIL

Gate, run here through `run-gate.sh` (not reused), capped at 3 workers: `npm test` exit 0, 222 of 222 files passed, 0 failed; `squash-branch.test.sh` 215 passed, 0 failed; `test/list-entries.test.js` passed.

Real lists: on the 32 archived lists that name files in backticks, the brace, numbered and bold-table rewrites name every file (32 of 32 each) with the new helper.

The matrix in `test/list-entries.test.js` puts `**`/`__` around the path only, and has no `--`. That is why requests 1 to 3 pass it.

### Phase 3: UI Review — N/A

No UI review is configured.

### Overall: FAIL

### Change Requests

All are in `core/scripts/lib/list-entries.cjs`. "Real guard" below means `squash-branch.sh` with `DRY_RUN=1` on a throwaway repository with one changed file; "helper" means the helper run directly, with every file the line names refused.

1. [behaviour] A bold closer after a stripped `:` or `.` is read wrongly. In `readName`, `word.replace(/[.:]+$/, '')` shortens `word`, but `rest` is then cut at `word.length + bold.length`, so a stray `*` or `_` is left and the line is refused.

   | list line | checked with | exit |
   | --- | --- | --- |
   | `- **docs/a.md:** x` | real guard | 4 |
   | `- **docs/a.md.** x` | helper | 4 |
   | `- __docs/a.md:__ x` | helper | 4 |
   | `- **docs/a.md**: x` (control) | real guard | 3 |

   Fix: cut `rest` by the length of the text consumed up to and including the closer, taken before the punctuation is stripped.

2. [behaviour] Bold that closes anywhere but directly after the first name is refused: `readName` only tries to remove the closer there.

   | list line | checked with | exit |
   | --- | --- | --- |
   | `- **docs/a.md (new)** — x` | real guard | 4 |
   | ``- **`docs/a.md` (new)** — x`` | real guard | 4 |
   | ``- **`a.md`, `b.md`** — x`` | helper (real guard with only `a.md` changed: also 4) | 4 |
   | `- **a.md, b.md** — x` | helper | 4 |

   Fix: once a bold opener was consumed, also accept its closer after the last chained name and after the bracketed notes.

3. [behaviour] Two of the listed enders are not recognised.

   | list line | checked with | exit |
   | --- | --- | --- |
   | `- docs/a.md -- x` (ASCII dash) | real guard | 4 |
   | `- docs/a.md [new]` (square-bracket note) | real guard | 4 |
   | ``- `docs/a.md`(new)`` (note with no space) | helper | 4 |

   Design decision 3 names "a dash" and "a bracketed note". Fix: add `--`/`---` to `ENDS`, and let `NOTE` take `[...]` and an optional space. If square brackets are not meant to count, say "a note in parentheses" in design decision 3.

4. [behaviour] A brace range is never matched: ``- `docs/part{1..3}.md` — x`` with `docs/part1.md` changed answers `4` (real guard). `pattern` requires a comma, while design decision 3 says "a brace form", and `squash-branch.sh` itself calls `{1..3}` a brace form. Fix: match `{n..m}` in `pattern` (for naming only; nothing is added to what the list covers).

Add a case to `test/list-entries.test.js` for each row, including the wrappers around `path:` and `path (note)`, and re-render `scripts/concertino/lib/list-entries.cjs`.

### Critical Path

This `FAIL` uses the last execution cycle (`EVAL_CYCLES` 2 of `EXECUTION_CYCLES` 3).

- Most important: requests 1 and 2, then `--` in request 3. These are ordinary ways to write a markdown list. Request 4 and the no-space note are rare.
- A smaller route for 1 and 2 than more cases in `readName`: remove emphasis markers from the line before reading any name (each `**` that does not touch a `/`, and paired `__` as `BOLD` already decides), so that `readName` handles no bold at all.
- Recommendation for the human: grant one more round (`extend-evaluator-gate`) and do not pass over these. The fixes are local to one helper, which only chooses between `3` and `4`; the guard's accepted paths are not touched. The cost of shipping as is would be an unnecessary stop at the owner, not a wrong squash.

### Non-blocking Suggestions

- For the owner to know, not a finding: under the new rule, plain words directly after a name make the line a sentence, also on a list item. ``- `docs/*.md` updated wording`` answers `4` (real guard); the helper answered `3` before this cycle. Design decision 3 states this, and it errs toward the owner; the documented form (`path` — rationale) is not affected. It cannot be told apart from ``- `docs/*.md` was left alone``.
- Follow-up idea: `->`, `=`, a label before the name (`**New:**`), a path inside a code fence, and `_italic_` around a path are outside the listed forms and answer `4`.
