## Evaluation Report — EVAL_CYCLES=1 (evaluation-2.md)

Reviewed commit 4f42ac7edc488cae15ae6377b7b42796d273a336 (diff since b243dcd1; base 05b67540).

### What was checked

- Gate `test`: `run-gate.sh` answered `REUSED`. Log read: commit 4f42ac7e, `220 of 220 files passed, 0 failed,
  0 not run`, `exit status: 0`.
- `openspec validate next-drives-execution-review`: valid.
- Replay, b243dcd1 and 4f42ac7e back to back on the same two log folders: identical output for both. So the claim about
  `docs/next-replay.md` holds: regenerating it from today's second-project logs differs only in counts that newer runs
  added (3145 to 3152 steps), and this commit changes nothing in the replay.
- Previous change requests: 2 (the walk from disk now stops while an agent is out and carries out a `run`), 3, 4 and 5
  are resolved, and both suggestions are taken. Request 1 is resolved only for a resumed executor that returns with a
  result; see below.
- Added lines and the commit message hold no local path or user name.

### Phase 1: Spec Review — FAIL
Issues: change request 1 (design D1 and the new `next-action` requirement).

### Phase 2: Code Review — FAIL
Issues: change request 1.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests

1. [behaviour] `lib/next/decide.js` (the new `complete = false` condition and `listOwed`): when the executor that is
   resumed with the answer returns `error` or `empty`, `next` answers `finished`. The owner's answer is never taken and
   the list is never applied. The errored run becomes the latest building step, the question was raised before it so
   `replied('executor')` finds nothing, and `applied` is already true from the run that only asked.

   Probe (`decide` with the helpers of `test/next-decide.test.js`, `asks` = `ran('executor')`,
   `raised('q1','a,b','executor')`, `answered('q1','a')`):

   | events after the confirmation | answer |
   |---|---|
   | list, `asks`, `ran('executor','error')` | `finished` |
   | list, `asks`, `ran('executor','empty')` | `finished` |
   | no list, `asks`, `ran('executor','error')` | `finished` |
   | list, `pr`, `asks`, `ran('executor','error')` | not covered, delivery |
   | control: list, `ran('executor','error')` (no question) | `resume executor` with the list |

   This breaks design D1 ("An executor that returns nothing or an error leaves it due, bounded by the existing three
   tries") and the orchestrator's own instruction, which records `outcome=empty` after 27 minutes and says `next`'s
   three tries bound the reruns. Here there is no rerun.

   Fix: an answered executor question stays owed until an executor run that was started after the answer returns with a
   result (or a review follows). While it is owed, resume with the answer, and the list where `listOwed`, through
   `retryExecutor` so that three failed runs raise. Count only runs with a result in `listOwed`, or an errored run makes
   `asked >= runs` false and drops the list. Add the first three rows of the table as tests that fail first, then the
   three-tries raise, then `finished` after a run with a result. Say in the new `next-action` requirement that a run
   that returns nothing or an error does not take the answer.

### Non-blocking Suggestions

- `evaluation-1.md`, "What was checked", quotes a ticket id of the second project that is already in the base of this
  public repository. The words "one ticket id that was already there" would serve.
