## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed commit: `9ff35f2770d576839149c9d0bd3626fb496cf8d5` (includes main after CON-342).

### Phase 1: Spec Review — FAIL

Issues:

- One form that design decision 3 and the spec delta promise to answer `3` is answered `4` (change request 1). That breaks the third "Done when" item for such a list.
- The other items pass. The executor text names the accepted form. The pre-review check is one script call with an exit code. The accepted set of paths is unchanged (the parser is not touched). Nothing expands a brace or glob into a declaration. All tasks are marked done and match the diff. `CONSTRAINTS` is empty. No scope creep.
- Design decision 6 (`REVIEWED_RUN`, not seen by the design gate) holds against the ticket's "Must not". A refused file that differs between the reviewed commit and the index gives `4`. An unreadable or missing reviewed commit gives `4`. The two hand-over refusals give `3` only when every staged file outside the change directory is the reviewed one. The check before the committing squash passes it on both runs. Scenario 23 covers these, including a paired case without `REVIEWED_RUN` that answers `3`, so the assertions can tell the two apart. No finding on decision 6.

### Phase 2: Code Review — FAIL

Gate, run here through `run-gate.sh` (not reused), capped at 3 workers: `npm test` exit 0, 221 of 221 files passed, 0 failed; `squash-branch.test.sh` 204 passed, 0 failed.

The rendered copies under `scripts/concertino/` differ from `core/scripts/` only by the sync header line.

Issues: change request 1.

### Phase 3: UI Review — N/A

No UI review is configured.

### Overall: FAIL

### Change Requests

1. [behaviour] `core/scripts/lib/list-entries.cjs`, `headNames`: `const bold = /^(\*\*|__)/.test(rest)` reads the leading `__` of a file name as bold and cuts it off. A path that starts with `__` and is written without backticks is then "named nowhere".

   How it fails, run through the real guard (`DRY_RUN=1`) on a throwaway repository with one changed file and one list line:

   | changed file | list line | exit | expected |
   | --- | --- | --- | --- |
   | `__tests__/a.test.js` | `- __tests__/a.test.js — test` | 4 | 3 |
   | `__init__.py` | `- __init__.py — marker` | 4 | 3 |
   | `__tests__/a.test.js` | `- __tests__/*.js — tests` | 4 | 3 |
   | `tests/a.test.js` (control) | `- tests/a.test.js — control` | 3 | 3 |

   Design decision 3 says a name stands for a file when it "is the path, with or without backticks", and the spec delta requires `3` when every refused file is named at the head of an entry in another form. At the squash, `4` stops the run at the owner for a fault that is only in the writing.

   Fix: treat `__` as bold only when it has a closing `__` that ends the word. One option is `/^(\*\*|__(?=[^\s,|]*__(?:$|[\s,:|])))/`. Add `case22` lines to `test/scripts/squash-branch.test.sh` for an unbackticked `__tests__/...` path and a root `__init__.py` (both `3`), and keep one for a `__bold__`-wrapped name. Re-render `scripts/concertino/lib/list-entries.cjs` with `concertino sync`.

### Non-blocking Suggestions

- `proposal.md`, "What Changes", does not mention `REVIEWED_RUN`; one line there would match design decision 6.
- Follow-up idea: a markdown link (`- [docs/a.md](docs/a.md)`) or a label before the name is answered `4`. This is outside the forms the design chose and errs toward the owner, so it is not a finding here.
- Follow-up idea (not probed): the staged listing uses `git diff` with its default rename detection, so the old path of a rename may not be listed. This line is older than this change, and CON-352 is changing it.
- Follow-up idea, already noted by the design gate: a squash repeated after a `fold-in` meets the unlisted archive files and stops at the owner, as it does today.
