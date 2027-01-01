## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed commit b243dcd129b188fe7508506252eb39679843e933 against base 05b675401e49ddabe07ea35500fd0f506551cdf9.

### What was checked

- Gate `test`: `run-gate.sh` answered `REUSED`. The log it names was read: command `npm test`, commit b243dcd1,
  `220 of 220 files passed, 0 failed, 0 not run`, `exit status: 0`.
- Replay, base (`git archive` of 05b67540) and HEAD on the same two log folders, counts only:
  this repository 812 steps, agreed 432 to 433, unexplained 3 and 3; the second project's logs 3149 steps, 2580 and
  2580 agreed, unexplained 1 and 1. Totals do not get worse.
- `concertino verify CON-341-1798741861022-f0f354`: exit 0, status `owner`, "Build it (Recommended)".
- `openspec validate next-drives-execution-review`: valid. `verdict-findings.cjs` core and rendered copy differ only by
  the sync header.
- Added lines and the commit message hold no local path, user name or new ticket number of another project (one ticket id
  that was already there is in a sentence that moved; it is in the base).
- R4.1, R4.2, R4.3 and C2 are built, with tests.
- The reported departures (the `retry-executor,halt` question for repeated lists, the replan built before the list step,
  the archived-folder check, "returned" meaning returned with a result) are acceptable on their merits.

One note on method: a hook refused one of my own calls (`sed -i`, rule `in-place-edit`, on a probe script in the
scratchpad). Nothing of that call ran. I wrote the probe with the Write tool, the route the refusal names.

### Phase 1: Spec Review — FAIL
Issues: change requests 2, 3, 4 and 5. Task 3.1 is still unchecked.

### Phase 2: Code Review — FAIL
Issues: change request 1.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests

1. [behaviour] `lib/next/decide.js` (the `complete` returns, lines 282-286 and 444): an executor's question that was
   answered is never taken back to the executor when both reviews cover the code. `next` answers `finished` ("building
   and review are done"), because `complete` comes before `replied('executor')` (line 447 on). The list step makes this
   reachable inside the loop that is now driven: the executor is resumed with `FIX_BEFORE_MERGE`, returns `ESCALATION`
   without doing the edits, the question is raised and answered, and the run goes to delivery. The list is not applied
   (the return counts as "applied") and the owner's answer reaches nobody. This also contradicts the file's own header
   ("A question a sub-agent raised goes back to that sub-agent") and the prompt's "A sub-agent's question" section ("Once
   it is settled, resume the executor or evaluator warm"), while "Building and review" says that doing something other
   than the answer is an escalation.

   Probe (`decide` with the helpers of `test/next-decide.test.js`):
   `[PASSED, ran('skeptic'), confirm('r', {findings: RECORD}), ran('executor'), raised('q1','a,b','executor'),
   answered('q1','a')]` gives `finished`, with `inputs.answers=[q1]`.

   Fix: when the last step is an executor run and there is an unconsumed `replied('executor')`, do not answer `finished`;
   fall through to the existing `resumeExecutor(..., withAnswer(reply))` path. Keep `halt`, the open question and the
   unreturned agent first. Add that sequence as a test that fails first, then assert that after the resumed executor
   returns the run is `finished`.

2. [proof] `test/next-run.test.js`, "stopped at every kind of action, a fresh session gets the same one and continues
   the run": it does not stop at every kind. The walk sees `spawn, spawn, raise, wait, resume, spawn, resume, finished`.
   It never reaches `run` (the `budget.grant` step), and its only `wait` is for an answer, never for an agent (`ran()`
   writes spawn and return together, so no fresh session is ever asked between them, which is the usual way an
   orchestrator is stopped). The acceptance criterion "Stopping a run at each kind of action and starting a fresh
   orchestrator continues it correctly" rests on this test, and task 1.5 and design D9 say "per action type". Neither
   `test/next-run.test.js` nor `test/next-owner.test.js` carries out a `run` action from disk.

   Fix: add to the walk (or to a second one) a stop between `agent.spawn` and `agent.return` (expect `wait` with
   `inputs.for=agent`, carry out `if_it_returned_unrecorded`, check `done`) and a spent budget with an extension answer
   (expect `run`, execute `inputs.argv` or record the grant it names, check `done`), each asked twice.

3. [contract] `openspec/changes/next-drives-execution-review/specs/next-action/spec.md:20-21`: "both reviews cover the
   code by their passing verdicts" disagrees with the code. `decide.js` applies the list when the evaluator's refusal was
   passed by the owner (`reviewed` accepts `override`, line 199), and requires an own passing verdict only of the final
   gate (line 257), which is what design D1 says. Replace "both reviews cover the code by their passing verdicts" with
   "both reviews cover the code, the final one by its own passing verdict (the evaluator's may be passed by the owner)".

4. [record] `openspec/changes/next-drives-execution-review/design.md`, D4, second paragraph: "A raise with the same
   options as an earlier one in this run replaces it ..." is the rule R4.3 removed. Replace the paragraph with: "A raise
   that says `replaces=<id>` replaces that earlier one: it is not waited for and its answer chooses nothing. Two
   questions that only share their options both keep their answers." In D1 add: "When the lists of three confirmations
   of a delivery have each led to another final review, `next` raises (`retry-executor`, `halt`) instead of applying the
   next one."

5. [record] `openspec/changes/next-drives-execution-review/tasks.md`, 3.1: change `- [ ] 3.1` to `- [x] 3.1` once the
   gate and the replay have been run on the final commit (the numbers above hold for b243dcd1).

### Non-blocking Suggestions

- `core/roles/orchestrator.md`, "The stack": the deleted section held "A stack review applies none." The `blocking-rule`
  spec still says it; one sentence in the stack section would keep it in the prompt.
- "A split between two final reviews" no longer says to present both reports; the `raise` of `next` names none in its
  inputs.
