## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed HEAD 23e20497a5dd7215a511b0da0ebe730375b81174 against d036a9b92928ce18d5bc3925b3e8f5c667b87add (resolve-review-base.sh, live).

### What I verified (with evidence)

- `assert-cwd.sh` printed `READY`. The uncommitted paths are `workflow-state.md` and `evaluation-1.md` only.
- Gate: `run-gate.sh CON-339 test` answered `REUSED`; its log ends `207 of 207 files passed, 0 failed, 0 not run`, exit status 0.
- Spot check, rerun for real on cores 6-8: `207 of 207 files passed ... in 698.2s`, `SPOT-CHECK PASS test`.
- Read in full: `answer-verify.cjs`, `gate-verdicts.cjs`, `check-gate-verdicts.sh`, `verdict-repeats.cjs`, `cli/verify.js`, the `lib/` and role diffs, `docs/form-answers.md`, `design.md`, the evaluator report, and main's `lib/ask/record.js`.
- The rendered `scripts/concertino/` copies of the six core files differ from `core/scripts/` by the generated header only.
- Live-check rehearsal, in a throwaway repo built from `d036a9b` (main's scripts and main's hook), branch `ask`/`verify`, temporary `CLAUDE_CONFIG_DIR`:
  - step 1 raised the question; step 2 `verify` said `open`, exit 11;
  - step 3 `ask` printed the form input, exit 0 (main's rendered scripts are accepted);
  - main's `hooks/ask-record/hook.cjs`, fed a synthetic PostToolUse payload, answered `recorded proceed-to-delivery`;
  - step 5 `verify` said `owner`, `["proceed-to-delivery"]`, exit 0, with a synthetic transcript;
  - `head_sha` is `unknown` for ZZ-1 (no `run.start`), which the steps do not depend on.
- Not verified: the real transcript format (I opened nothing under `~/.claude/projects`), a real form, and step 7. The owner's live check covers the first two.
- Probe (ZZ-2): a final REFUTE, then a commit, then a verified `proceed-to-delivery` about the new commit gives `NOTE ... cleared by owner override` and then `STALE skeptic reviewed=<refused> head=<new>`, exit 4. See note 1.

### Acceptance criteria

| Criterion | Evidence |
| --- | --- |
| `verify` returns the answer and four statuses | `lib/cli/verify.js`, `EXIT` in `answer-verify.cjs`; rehearsal showed 11 and 0; tests cover 10 and 12 |
| Compares with the transcript every time; anything missing is no match | `ownerForm`, `findTranscript`, `formLines`; `verify` catches every error as `mismatch`; no result is stored |
| Merge and PR checks use the same code, ignore `answer_source` | all callers go through `check-gate-verdicts.sh` (`git grep`); `ownerAnswer` reads only raise lines and calls `verify` |
| Each gate its own option, its own gate only, its own commit | `GATES`; the raise must follow the latest verdict; `covered()` compares both commits; design is not compared, as its CONFIRM is not |
| Multi-question answer counts for its own question | `parts.filter(p => p.offered.includes(g.answer))` |
| Driver, hook-supplied, timed-out, hand-written, mismatched each fail | `test/answer-gates.test.js:68`, `answer-verify.test.js` mismatch cases; in the suite run |
| Rebuilt stack with changed content needs a new final review | `test/scripts/stack.test.sh` O1-O3 |
| Unclear case does not pass; limits documented | no passing path found for a missing or odd field; docs "What this proves, and what it does not" |
| CON-255, CON-284, CON-310 | evaluator override with ordering; per-sub-question parts, log read from the main checkout; refusal text and the docs switch section |

### Verdict: CONFIRM

I found no way for a missing, malformed, hook-supplied, timed-out or driver-given answer to clear a gate, no way for an answer to cover code it was not about at the evaluator or final gate, and no refused gate without a way out. The findings below do not block. Note 1 is a wrong sentence that I recommend fixing before the merge.

### Non-blocking notes

1. `docs/form-answers.md`, table row "Code changed after the answer or the refusal": the way out "or raise the question again" never works when the code changed after the **refusal**. `covered()` compares the refused commit with HEAD too, so every new answer is `STALE` (probe above). Only a new verdict clears it. The `FAIL` text in `gate-verdicts.cjs` ("raise the question with the option ... or run the gate again") invites the same useless question in that state, and the `STALE` line names no remedy. Suggested row split: after the answer only, run the gate or raise again; after the refusal, run the gate again (extend it if the budget is spent).
2. A later free-text answer on the same escalation does not take back an earlier chosen option: `verify` still exits 0 with `options: [proceed-...]`, while `answers` holds the later text. This is the specified rule. One sentence in the docs would say how to take an answer back (raise a new question, which becomes the latest).
3. A note on a gate answer ("only after X") changes nothing. The orchestrator's table in `core/roles/orchestrator.md` does not tell it to read `notes` before proceeding.
4. `core/scripts/lib/stack.cjs` `refusedIn` drops the earlier-stack refusal line for any override, whatever commit it was about. It clears no gate (also in evaluation-1.md).
