## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed head `9e4e12b59eeaad671ce0f85437b8d71ac5cd1b66` against base `05b675401e49ddabe07ea35500fd0f506551cdf9`.

### What I verified (with evidence)

- Read the diff of `lib/`, `bin/`, `core/`, the skill, docs, spec delta and tasks, plus `answer-verify.cjs`,
  `answer-policy.json`, `lib/ask/rule.js`, `lib/ask/away.js`, `lib/cli/away.js`, `gate-verdicts.cjs` and `record.js`.
- Gate `test`: `run-gate.sh` answered `REUSED` for this commit; the stored log ends `222 of 222 files passed`,
  `exit status: 0`, and `test/away.test.js` ran in it. The spot check ran the gate again: `222 of 222 files passed`,
  `SPOT-CHECK PASS test`.
- Own probe (temporary projects, real `concertino` and `emit-event.sh`, verified start-away answer written with the test
  support): the results quoted in the change requests, and these controls. `halt` as a bare option is refused.
- Traced criteria: a marked choice needs a reason and away (`rule.js` `checkAway`); away opens only on a verified form
  answer, ends at 12 hours from the transcript time, on close or on a later form answer (`away.js` `state`); the list
  prints ticket, question, choice, reason and undo (`lib/cli/away.js`); the fleet pane says `driver ruling`
  (`hooks/fleet-pane/render.tsx`). No gate check changed, and a ruling still verifies as exit 10. The refusal criterion
  and "on the owner's word" are not fully met, see below.
- UI review: none is configured.

### Verdict: REFUTE

### Change Requests

1. [behaviour] **Punctuation around a refused word or token makes it the driver's.** `internalRefusal`
   (`core/scripts/lib/answer-verify.cjs`) splits an option only on `-`, `_` and space, and compares tokens after `trim()`
   only. Marked questions, owner away, `concertino rule` records the ruling and `verify` exits 10 for each of these
   chosen options: `halt.`, `` `halt` ``, `"proceed"`, `` `proceed-to-delivery` ``, `human-merge.`, `squash/merge`,
   `merge:now`, `` `park` ``. The bare `halt` is refused. Markdown backticks and a trailing full stop are ordinary in an
   agent's `Options:` line, so no forging is needed. This breaks "a question is refused if it halts a run", the
   must-not on wording the options, design decision 2 ("the driver can never record" park), and the sentence in
   `docs/driver-rulings.md` that any option with the word `halt`, `merge` and so on is refused.
   Fix: before both comparisons, normalise each option: lower-case it and split on every non-alphanumeric run
   (`/[^\p{L}\p{N}]+/u`, dropping empty words). Refuse a token when the normalised words joined with `-` equal it, or
   when a multi-word token appears as a run inside them. Use the same words for `unchosenWords`. Then `concertino sync`,
   and add the cases above to `test/away.test.js`.

2. [behaviour] **A condition the owner writes on the away form is ignored.** `state` (`lib/ask/away.js`) reads
   `checked.options[0]` and never `checked.notes`. Probe: the owner chooses `start-away` with the note
   "not tonight for CON-1, ask me"; `concertino away` prints `away since ...`, and `rule` records a choice on CON-1.
   So away applies beyond the owner's word. The orchestrator role already says of a gate option "a note with a
   condition: do not proceed"; nothing says it for away: not the code, the fleet-driver skill, or the form hook's
   message. Fix (fails closed, one line): in `state`, when the verified answer carries a note on `start-away`, away is
   not open, with a `why` that quotes no more than "the answer carries a note; open away again without one". Say so in the
   policy's `start-away` description and in `docs/driver-rulings.md`, and add the test. If a note should instead be
   allowed, the skill must tell the driver to read it and close away on a condition; that leaves the rule to the driver,
   which is weaker.

### Non-blocking notes

- A dashboard or `concertino answer` reply does not end away (probe: still `away since ...`, and the next ruling is
  recorded). This is what the design states and the owner's open question on `CON-365-1798730340769-61be19` covers
  (ending on an answered form). The owner should know that being at the dashboard does not count.
- With two final reviewers (`slow`), a `REFUTE` followed by the other's `CONFIRM` reads as passing in `checkAway`, so a
  marked question is accepted during a split. `gate-verdicts.cjs` reads the latest verdict the same way, so this predates
  the change.
- `checkAway` accepts a `CONFIRM` that has no valid report, which the gate check does not.
- The extra design round was a driver ruling (`answer_source=driver`), not the owner's. The three planning choices are
  still open with the owner.
