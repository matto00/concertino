## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed HEAD 23e20497a5dd7215a511b0da0ebe730375b81174 against d036a9b (resolved live by resolve-review-base.sh).

### Phase 1: Spec Review — PASS

Issues: none that block.

- `concertino verify` returns 0 owner, 10 driver, 11 open, 12 mismatch, and 1 for usage (`lib/cli/verify.js`,
  `answer-verify.cjs`).
- The transcript is read on every call. A missing, second or linked transcript, a missing field, a timeout, a
  hook-supplied source, a sidechain or another project is a mismatch.
- The PR, merge and stack paths all go through `check-gate-verdicts.sh`, which takes overrides only from `verify`.
  No answer line or `answer_source` is read for a gate.
- Each gate has its own option. The answer must follow the gate's latest verdict. Evaluator and final overrides are
  compared with both the refused commit and the answered commit.
- A multi-question answer counts for its own question. The rebuilt-stack, driver, hook, timeout, hand-written and
  mismatch cases have tests (`test/answer-gates.test.js`, `test/scripts/stack*.test.sh`).
- The limits of the proof are stated in `docs/form-answers.md`. All tasks are ticked. CONSTRAINTS is empty.
- The rendered `scripts/concertino/` copies of the six changed core files differ from `core/scripts/` only by the
  generated header.

### Phase 2: Code Review — PASS

Gate: `run-gate.sh CON-339 'test'` answered REUSED for commit 23e2049. The log
(`.concertino/runs/CON-339/gate-logs/test-1798664413044-2399535.log`) ends "207 of 207 files passed, 0 failed,
0 not run", exit status 0.

The flagged hole (ccf3349, `check-gate-verdicts.sh:353-357`): correct. A stale override over a reportless CONFIRM now
fails the offer instead of handing `CONFIRM` to the changed-code NOTE branch. `stack.test.sh` V2 is the control and V3
the refusal; by reading the branches, V3 would pass the offer without the fix.

Sibling override paths, read one by one:

- Offer, stale override over REFUTE: handled like the refusal (unchanged code fails, changed code is a NOTE for the
  stack's skeptic). An answered commit that differs while the refused code is unchanged also fails.
- Offer and member lines, evaluator override: refused in both offer modes and in a built stack.
- Merge and PR, evaluator and final override: `covered` compares both commits; an empty or unresolvable commit is STALE.
- Stack member final (`lateRefusal`, `untoldRefusal`): an override counts only when its commit equals the built head.
- Design override: not compared, as the design states and as for a design CONFIRM.
- Earlier-stack notes (`refusedIn`): see suggestion 1. It clears no gate.

No security, dead-code or error-handling finding that blocks.

### Phase 3: UI Review — N/A

No UI review is configured for this project.

### Overall: PASS

### Non-blocking Suggestions

1. `core/scripts/lib/stack.cjs:149-151`: `refusedIn` treats any override as cleared, whatever commit it was about, so a
   new STACK-<n> built with changed content gets no "Refused in an earlier stack" line. The new stack still needs its own
   reviews, and main behaved the same way. Consider dropping the line only when the answer is about that stack's
   refused top.
2. `core/scripts/lib/gate-verdicts.cjs:71-73`: a later raise whose `sub_questions` cannot be parsed counts as not
   offering the option, so an earlier answered question still clears the gate. This needs a corrupt or hand-written
   line. Refusing when a raise after the verdict cannot be read would be stricter.
3. A gate-passing answer with a note ("only after X") still passes, as designed. The table in
   `core/roles/orchestrator.md` ("0, the gate option") could tell the orchestrator to read `notes` and stop when a note
   qualifies the choice.
4. A later free-text answer on the same escalation ("no, wait") does not retract an earlier chosen option, as the spec
   states. Worth one sentence in `docs/form-answers.md`: to take an answer back, raise a new question.
5. `core/roles/skeptic.md:132` still says the final gate runs "after the evaluator PASSes". After
   `proceed-past-evaluation` the cold final skeptic meets a FAIL report with no word on the override. The role or the
   spawn input could say that `concertino verify` shows it.
