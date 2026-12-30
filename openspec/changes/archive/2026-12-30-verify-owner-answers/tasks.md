## 1. Library and command

- [x] 1.1 Move `lib/ask/policy.json` to `core/scripts/lib/answer-policy.json`, add `proceed-past-evaluation`, update the driver's evaluator rule
- [x] 1.2 `core/scripts/lib/answer-verify.cjs`: `questionCode`, `verify` (design D1 to D4)
- [x] 1.3 `ask`: code per D2, `index` and `headSha` per registered part, shared option parsing, refusal over a `mismatch` id
- [x] 1.4 `concertino verify` (`lib/cli/verify.js`, `bin/concertino`, help, completion)

## 2. Gates

- [x] 2.1 `gate-verdicts.cjs`: overrides from `verify` only (D5); `stack.cjs` passes `root` (D6)
- [x] 2.2 `check-gate-verdicts.sh`: evaluator override, comparison of both commits, offer modes, header text

## 3. Around them

- [x] 3.1 Doctor sample check and version warning (D8)
- [x] 3.2 Roles: orchestrator, skeptic, auditor, only the answer and gate parts, without reflowing other text (D9)
- [x] 3.3 Docs: what verification proves and does not; the switch; a project without the hook; states in which no answer can clear a gate and the way out. `docs/form-answers.md`, `docs/driver-rulings.md`, `core/scripts/README.md`
- [x] 3.4 `record.js`: a dangling link at the record's name is not "already recorded" (noted on the ticket by CON-335), with a test
- [x] 3.5 Render `scripts/concertino/` from this worktree and commit it
- [x] 3.6 Reword the Purpose of `openspec/specs/form-answer-record/spec.md` (a verified record can count), before the reviews

## 4. Tests

- [x] 4.1 Test support that builds a verified answer (registration, record, transcript with invented text)
- [x] 4.2 `verify`: each exit status; missing, ambiguous and linked transcript; changed format; timeout; hook source; dismissed; repeated blocks; mismatched question; edited registration or record; wrong source; conflicting records; two tickets in one form
- [x] 4.3 Gates, red first: driver ruling, hook-supplied, timed-out, hand-written line, mismatched question each fail to clear; each of the three gates clears by its own option only; another sub-question; answer before the verdict; code added after the answer and between refusal and answer; rebuilt stack; a ticket with an evaluator override is refused at offer and as a member; the retried-verdict case with a verified answer
- [x] 4.4 Update the existing tests that clear a gate by a log line
- [x] 4.5 Full suite green
