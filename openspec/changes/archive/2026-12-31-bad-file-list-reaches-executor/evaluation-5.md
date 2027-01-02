## Evaluation Report — EVAL_CYCLES=3 (evaluation-5.md)

Reviewed commit: `219ac204c3193bc1177f9cd3e0866a0bdb356d94`.

The fourth round was granted by a driver ruling, not by the owner (`answer_source: driver` in the run log). The same ruling set the standard now written in design decision 3 and the spec delta: the closed list of forms answers `3`, and any other form is not a fault of this change.

### Prior change requests

- evaluation-4.md #1 (bold closer after `:` or `.`): RESOLVED.
- evaluation-4.md #2 (bold around more than the name): RESOLVED.
- evaluation-4.md #3 (`--` and bracketed notes): RESOLVED.
- evaluation-4.md #4 (brace range): RESOLVED.

### Phase 1: Spec Review — FAIL

Issues: one form inside the closed list answers `4` (change request 2). The design, spec delta and test otherwise agree with the helper, and the "Must not" items hold: the accepted set of paths is unchanged.

### Phase 2: Code Review — FAIL

Gate, run here through `run-gate.sh` (not reused), capped at 3 workers: **`npm test` failed**, exit 1. 221 of 222 files passed; `test/rendered-scripts-lint.test.js` failed. `squash-branch.test.sh` 215 passed, 0 failed.

Differential check: 1.5 million random token lines run through this helper and the one at `c8ffd3be`. The shortest forty lines that answered `3` before and `4` now were all malformed token mixtures, and the sentences that newly answer `3` all go through a listed ender or note. I found no real regression.

Grammar check: about 300,000 lines generated from the closed list. Apart from change request 2, every line that failed had a `__` pair around a name that itself holds `__`, together with a note, annotation list or second name, which the `__` rule does not cover.

### Phase 3: UI Review — N/A

No UI review is configured.

### Overall: FAIL

### Change Requests

1. [behaviour] The test gate is red. `core/scripts/lib/list-entries.cjs`, `unbold`, uses `\x01` and `\x02` as placeholders inside regular expressions, and the rendered copy is rejected for `no-control-regex`:

   - `scripts/concertino/lib/list-entries.cjs:40` `/[.:]+\x02(?=[\s|([]|$)/g`
   - `scripts/concertino/lib/list-entries.cjs:41` `/\x02/g`
   - `scripts/concertino/lib/list-entries.cjs:42` `/\x01(\d+)\x01/g`

   How it fails: `npm test` exits 1, and, as `test/rendered-scripts-lint.test.js` states, the same findings fail the pre-commit hook of a repository that runs `concertino sync` and lints what it renders. New in this round; the gate passed at `c8ffd3be`.

   Fix: use placeholders that are not control characters (for example U+E000 and U+E001), re-render with `concertino sync`, and run the whole suite, not only the touched test files.

2. [behaviour] A bare name followed directly by `—` or `–` answers `4`. The bare word pattern in `readName` does not stop at a dash, so `docs/a.md—x` is read as one word.

   | list line (one changed file, `docs/a.md`, real guard, `DRY_RUN=1`) | exit |
   | --- | --- |
   | `- docs/a.md—x` | 4 |
   | `- docs/a.md–x` | 4 |
   | `- **docs/a.md**—x` | 4 |
   | `- __docs/a.md__—x` | 4 |
   | `- docs/a.md:12—x` | 4 |
   | `- docs/a.md —x` (control) | 3 |

   It is inside the closed list: the enders are "`—` or `–`" with no spacing condition (only `-`, `--`, `---` have one), and the `__` wrapper is listed as closing before `—` and `–`. This was in the code from the first evaluation and I missed it.

   Fix: when a bare word is not itself a staged file's path or tail, cut it at the first `—` or `–`. Add the rows above to `test/list-entries.test.js`; its suffix list has `—` only with a space before it.

### Critical Path

This `FAIL` uses the last execution cycle (`EVAL_CYCLES` 3 of `EXECUTION_CYCLES` 4).

- Change request 1 must be fixed: the branch cannot ship with a failing suite.
- Change request 2 is a few lines in the same helper.
- Recommendation for the human: grant one more round. Both fixes are local to the helper that only chooses between `3` and `4`, and neither changes what a list covers. Do not pass over request 1.

### Non-blocking Suggestions

Follow-up ideas, outside the closed list or open to reading either way; none blocks:

- A bold label line such as `**Files:**` does not open an unmarked list (real guard: `4`; `Files:` gives `3`). The list's "a `:` just inside a closing `**` counts as `:`" is written for wrappers of names. If it is meant to hold for this line too, it is a one-pattern change and could go with request 2.
- A note after a name that is not the last one (`a.md (new), b.md (old)`), a checkbox with no marker (`[x] a.md`), and names chained without spaces (`a.md+b.md`) answer `4`.
- A `__` pair around a `__` name with a comma list of lines (`____init__.py:1,3-4__`) answers `4`.
