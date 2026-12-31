## Evaluation Report — EVAL_CYCLES=0 (evaluation-3.md)

Reviewed commit 2ee0380e08efaef2b53afae884b2ae515bb29dbc (merge of origin/main c880dc0 plus the two new finding rules and the `lib/next/verdicts.js` change). Previous PASS: a9fd5ac.

### Phase 1: Spec Review — FAIL

- **The blocking-rule spec delta contradicts itself.** "Two rounds, and late findings on unchanged text" says that from round two the skeptic SHALL NOT refuse on a new finding about unchanged text unless its class is `security` or `behaviour`. The new requirement "False evidence and unconfirmed defects block" says a false sentence is `proof` and blocks at every round, and its scenario refuses one that is new in round two on unchanged text. Design D6 and the role text record the exception; the older requirement does not. Once archived, both would be binding.
- Both new rules are in the shared finding rules, the skeptic's late-finding sentence names the exception, and the executor has the settling step. They match design D6.
- Merge: `core/roles/orchestrator.md` against c880dc0 differs only by this change's own edits, so nothing of main's side is lost there. Main changed no other role file.
- AC6 (the replays) is NOT verified here; it is the orchestrator's step.
- CONSTRAINTS: empty.

### Phase 2: Code Review — FAIL

- Gate `test`: `REUSED`, passed on commit 2ee0380; I read the stored log: 214 of 214 files passed, 0 failed, 0 not run, exit status 0.
- Rendered role prompts (four example configs, 84 comparisons against both 415cda0 and c880dc0): none is longer in words or characters.
- `refusedRounds`: the logic is sound. A restarted run's round 1 on other code spends a round, and `decide` sends the executor again, not another review, when no code changed since a refusal, so grouping by commit does not loop.
- **One half of the `refusedRounds` change has no test that can fail.** Only `test/next-decide.test.js` (the new test) passes a stated `round`. Its two cases use different commits or no commit at all, so putting the `round` branch back ahead of the `sha` branch changes none of its results. Established by reading the tests; I did not run the mutation (see below).
- Removed skeptic sentence "Only a reproduced failure is a REFUTE": it had to go, since a suspected `security` or `behaviour` defect now blocks. "A single anomalous reading is not a verdict" and "re-run it before concluding" remain.
- Parked: the agent guard refused my mutation command (rule `in-place-edit`, matched `sed -i`, on a scratch copy of the commit). The task brief says a refused call parks its step, so I did not apply the mutation another way.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests

1. `openspec/changes/only-real-defects-block/specs/blocking-rule/spec.md`, requirement "Two rounds, and late findings on unchanged text": add the exception, for example "... unless its class is `security` or `behaviour`, or it is a false sentence in the argument or evidence for an acceptance criterion".
2. `test/next-decide.test.js`: add a case that fails if the two branches of `refusedRounds` are swapped, for example two final refusals of one commit, each stating round 1, with a `run.start` between them, counting as 1.

### Non-blocking Suggestions

- The executor is told to "report the proof" when a suspected defect does not hold and no code changes. The next skeptic is cold and, on the same commit, gets no earlier report, so it can raise the same suspicion again. Writing the proof into `changed-files.md` would put it where the skeptic reads.
- `docs/superpowers/specs/2026-12-28-blocking-rule-design.md` still says a wrong line number does not block; under the new false-sentence rule a wrong citation offered as evidence would. A line there pointing to design D6 would avoid two readings.
