## 1. Policy and verification

- [x] 1.1 `answer-policy.json`: `start-away` under `gatePassing` with fixed words naming the 12 hour limit; an `undo`
      text on each driver rule; an `internal` section (raiser roles, reserved tokens, reserved words)
- [x] 1.2 `answer-verify.cjs`: export `internalRefusal(raise, options, answer)`; `delegated` uses it for a marked raise

## 2. Away and rule

- [x] 2.1 `lib/ask/away.js`: open, close, state (verified answer, limit, closed, owner answered), rulings since
- [x] 2.2 `lib/ask/rule.js`: marked class (refusals of design decision 2), `away_since` on the event, rendered check
- [x] 2.3 `lib/ui/store.js` leaves `AWAY-0` out of `listTickets`; `lib/ask/register.js` finds it and `show` prints the mark
- [x] 2.4 `lib/cli/away.js`, `bin/concertino`, help, completion

## 3. Text

- [x] 3.1 Orchestrator role: when to mark, copy a sub-agent's mark and never add one, the exit 10 row (short)
- [x] 3.1a Executor, evaluator, skeptic roles: optional `Internal: yes` and `Undo:` lines in the `ESCALATION` block, with
      the one-line rule for when to use them (short)
- [x] 3.2 Fleet-driver skill: add the marked class to "What you may record as your own ruling" (only while away, read
      question and context first, never a subject on the owner's list); open away last at bedtime, close on return,
      list in the morning
- [x] 3.3 `docs/driver-rulings.md`: the class, away, the list, what the mark does not prove, and that any marked question
      is refused while some gate's latest verdict does not pass (for example during a fix round)

## 4. Tests and render

- [x] 4.1 `test/away.test.js`: accept while away; every refusal of decision 2; a raiser trying to widen by wording;
      away from a hand-written line, expiry, close, later owner answer; a skeptic's or evaluator's own marked question
      with its `ESCALATION` verdict is accepted; the list; `verify` exit 10; `AWAY-0` hidden
- [x] 4.1a A test where the answer line's `t` and the transcript time differ: the 12 hours follow the transcript
- [x] 4.2 A test that every option set written in `core/roles` that matches no policy rule is refused even when marked
- [x] 4.2a The role text of 3.1 and 3.1a and the skill text of 3.2 each name all eight subjects (what the product's user
      sees, security, data, cost, dependencies, permissions, merge rules, scope) as never to be marked or ruled; a test
      that the four role files and the skill name them
- [x] 4.3 `concertino sync` into this worktree; full test run; `openspec validate`
