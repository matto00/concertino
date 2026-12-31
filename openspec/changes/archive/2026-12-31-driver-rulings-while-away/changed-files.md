# Changed files

- `core/scripts/lib/answer-policy.json` — `start-away` with fixed words, an `undo` text per driver rule, the `internal` section
- `core/scripts/lib/answer-verify.cjs` — `policyRule` and `internalRefusal`, which reads an option as its words whatever the punctuation; `delegated` accepts a marked ruling
- `scripts/concertino/lib/answer-policy.json` — rendered copy
- `scripts/concertino/lib/answer-verify.cjs` — rendered copy
- `lib/ask/away.js` — open, close, state and rulings since; an answer with a note opens nothing
- `lib/ask/rule.js` — marked class, verdict and away checks, `away_since`, rendered check
- `lib/ask/register.js` — finds the away log; `show` prints the mark; the `--means` refusal gives its true reason
- `lib/ask/record.js` — the hook's note for the away question names no run to resume
- `lib/cli/away.js` — `concertino away`
- `lib/cli/help.js` — help for `away` and `rule`
- `lib/cli/completion.js` — completion for `away`
- `lib/ui/store.js` — `listTickets` leaves `AWAY-0` out
- `bin/concertino` — registers `away`
- `core/roles/orchestrator.md` — when to mark, copying a mark, the exit 10 row
- `core/roles/executor.md` — the optional `Internal` and `Undo` lines
- `core/roles/evaluator.md` — the optional `Internal` and `Undo` lines
- `core/roles/skeptic.md` — the optional `Internal` and `Undo` lines
- `skills/concertino-fleet-driver/SKILL.md` — the marked class and the away steps
- `docs/driver-rulings.md` — the class, away, the list and the limits
- `test/away.test.js` — tests for all of the above

## Why each rendered role prompt grew

- orchestrator: 7 lines, the marking rule for its own questions, copying a sub-agent's mark, and the eight subjects
- executor, evaluator, skeptic: 1 line each, when to add the two optional lines, naming the eight subjects
- auditor: unchanged
