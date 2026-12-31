## Skeptic Report — final gate (round 2, skeptic-final-2.md)

Reviewed head `b7d3df03cddd575700c3b063541c797f4c6d3ba8`. Previous refusal: `skeptic-final-1.md` (on `9e4e12b5`).

### What I verified (with evidence)

- Read the diff `9e4e12b5..HEAD` of `core/`, `lib/`, `docs/`, `test/`, the spec delta and `design.md`, and read
  `answer-verify.cjs`, `answer-policy.json`, `lib/ask/away.js`, `lib/ask/rule.js` and `docs/driver-rulings.md` in full.
- Gate `test`: `run-gate.sh` answered `REUSED` for this commit; the stored log ends `222 of 222 files passed`,
  `exit status: 0`. The spot check ran it again: `222 of 222 files passed`, `test/away.test.js` passed in it,
  `SPOT-CHECK PASS test`.
- The new tests can fail: in a disposable clone, `test/away.test.js` passes 41 of 41; with `answer-verify.cjs` and
  `lib/ask/away.js` taken back to `9e4e12b5` it passes 38 and fails exactly the three new tests (18, 19, 20).
- The rendered `answer-verify.cjs` and policy differ from `core` only by the generated header line.

### The two change requests of round 1

1. Punctuation around a refused word or token — resolved. My own probe of `internalRefusal`: `halt.`, `` `halt` ``,
   `**halt**`, `"proceed"`, `` `proceed-to-delivery` ``, `human-merge.`, `squash/merge`, `merge:now`, `retry.` and
   `Fold_In the helper` are refused; choosing `` `park` `` is refused while offering it still allows the other option;
   `rename` is accepted.
2. A note on the away answer — resolved. `state` skips a verified answer that carries a note and says why; an earlier
   opening does not survive it (`answers[0]` is then the noted one). The policy description, help, docs, design and spec
   say the same, and test 20 shows that opening again without a note works.

### Acceptance criteria

- A marked choice with a reason, only while away: `rule()` requires a reason; a marked question goes through
  `internalRefusal` and `checkAway`.
- Away on the owner's word, logged, with a limit: `lib/ask/away.js` `state` opens only on a verified `start-away` form
  answer without a note, ends after 12 hours, on close or on a later form answer.
- Refusals: the rows of `design.md` match `internalRefusal`, `checkDelegated` and `checkAway`. Subjects no code can
  judge (data, cost, scope and so on) rest on the raiser's and driver's roles, and the docs say so.
- One command lists the rulings (`concertino away`); fleet pane and reviewers show them as the driver's (traced in round
  1; those files are unchanged).
- Must-nots: no gate check changed in this round; a ruling still verifies as exit 10; the option words only refuse.

No UI review is configured.

### Verdict: CONFIRM

### Non-blocking notes

- A single-word reserved token counts only as a whole option: a marked question offering `retry (recommended)` or
  `approve the change` is accepted. This is the designed rule ("any option is a token"), and the docs say other wording
  is accepted when marked.
- Carried from round 1: a dashboard or `concertino answer` reply does not end away; with two final reviewers a `REFUTE`
  followed by the other's `CONFIRM` reads as passing (predates this change); `checkAway` accepts a `CONFIRM` without a
  valid report.
- The three planning choices (`CON-365-1798730340769-61be19`) have no answer in the run log; the change is built on the
  recommended values. The owner should settle them before merging, which the owner does and no agent does.
- `evaluation-2.md` and `workflow-state.md` are still uncommitted.
