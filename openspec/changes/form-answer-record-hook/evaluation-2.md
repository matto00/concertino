## Evaluation Report — EVAL_CYCLES=0 (evaluation-2.md)

Re-evaluation after the security fix. Reviewed commit `730d77d20db42f7ff364b9a20468f4447381cd2b` (code change in
`d55504d`) against base `ca96e61cb2712f535452b5f33be8de5ba5c6bcb3`.

### Phase 1: Spec Review — PASS
Issues: none blocking.

- The "Done when" bullets still hold; must-nots hold.
- Behaviour changes, both accepted: an escalation already resolved by a current path gets no record; a symlinked
  `.concertino` gets none. `design.md` decision 3 and `docs/form-answers.md` state the checks.
- The three suggestions from evaluation-1 are in (`disableAllHooks`, note pruning, completion spacing).

### Phase 2: Code Review — PASS
Issues: none blocking.

Full suite, run once, `--test-concurrency=2`, `nice -n 19`: node tests 5005 pass, 0 fail; shell chain all pass
(`squash-branch.test.sh` run with the normal environment, the rest with temp HOME and `CLAUDE_CONFIG_DIR`).

Same probes against the old code (`4e5b7e1`) and the new, temp directories only:

| Case | Old | New |
| --- | --- | --- |
| Model-named checkout holding only a registration | wrote | nothing |
| Run folder is a link | wrote | nothing |
| Event log is a link | wrote | nothing |
| Dangling link at `form-answers` | nothing | nothing |
| FIFO registration beside a good one | hung until killed (25 s) | good one recorded |
| Non-JSON or 2.5 GB sparse registration beside a good one | recorded | recorded |
| 700 MB event log | recorded | nothing, says why |
| Free text, repeat firing, re-ask after a record, second form | 2 events | 2 events |
| Two tickets in one form; desktop payload shape | recorded | recorded |

- Writes: the hook writes only after finding the escalation open in a plain `events.jsonl` in the named main checkout.
  On the `escalation.answered` path `emit-event.sh` only creates the run folder and appends to that log, both checked.
- The form is never blocked: the hook exits 0 in every probe and returns only `additionalContext`.
- `docs/form-answers.md` does not overstate: it says a same-user agent can forge a record or prepare a checkout that
  passes, and that a link swapped in between check and write can still redirect it.

Mutations of the new guards (scratchpad copy, `git apply`): open-escalation check, `openRaise` call, directory check,
plain-file check, `!raise.open`, policy description check, exclusive note creation and `disableAllHooks` each failed a
test. Removing the upper-case ticket check failed none (see below).

Procedure note: with the plain-file guard removed, the FIFO test left one `emit-event.sh` process of mine blocked on the
pipe. I killed it by its process id and confirmed none remained.

### Phase 3: UI Review — N/A
Issues: none.

### Overall: PASS

### Non-blocking Suggestions
- `lib/ask/common.js:19`: the `v === v.toUpperCase()` guard has no test of its own, because the existing cases are also
  rejected by the escalation-id prefix check. It matters when ticket and id are both lower case (`emit-event.sh` would
  write to the upper-case folder, which was not checked). Add that case.
- `docs/form-answers.md`: a linked `runs` folder also gets no records, and `ask` does not refuse it; only the
  `.concertino` case is spelled out.
- `specs/form-answer-record/spec.md`: add a scenario for "already resolved or not in a plain run log, so no record".
- `test/ask-record-paths.test.js` FIFO test: if the guard regresses, the blocked `bash` child outlives the test.
  Spawn the hook in its own process group and kill the group.
- The hook still has only synthetic payloads behind it; check one real terminal and one real desktop form after the
  plugin update.
