## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md, specs/driver-rulings/spec.md. `prior-reports.sh` printed `READY count=0`.
- Read `core/scripts/lib/answer-verify.cjs`, `lib/ask/away.js`, `lib/ask/rule.js`, `lib/cli/away.js`, `test/away.test.js`, the main spec `openspec/specs/driver-rulings/spec.md` and `docs/driver-rulings.md`.
- The defect is real: `withoutRecord` -> `delegated` -> `internalRefusal` reads no away state.
- `core/scripts/lib/gate-verdicts.cjs:155-156` accepts only status `owner`, so a stricter driver path cannot pass a gate.
- `rule`'s `state` check (any close with `t >= since`, any owner line with `t > since`) is at least as strict as the planned end rules, so apart from the stated race an honestly recorded ruling stays accepted.
- The planned internal option for the inner `verify` of an opening does break the recursion, and an opening is accepted only on status `owner`.

### Stated selection criterion
"`verify` accepts a marked choice only from inside a real away period; one copy of the away rules." (design.md, Goals)

### Verdict: REFUTE

### Change Requests
1. [behaviour] design.md Decisions 1 and 2, tasks.md 2.2: the planned ends of a period leave out one way the code already ends away. `away.js` `state` is not away when the newest `start-away` line in the away log does not verify (`lib/ask/away.js`, "the latest opening does not verify as the owner's form answer"; `test/away.test.js`, "a hand-written opening opens nothing, and a later one only ends away"). Decision 2 drops the newest-only rule and covers only "A later opening the owner really answered". Input: a verified opening at T0; at T0+1h a `start-away` answer line of another id that does not verify and has no `answer_source` of `owner` or `form-hook`; at T0+2h a driver line on a marked question. `concertino away` says not away and `rule` refuses, but the planned `verify` exits 10. That breaks Done-when 1, and the delta spec's own "the ends SHALL be those of 'Away is opened on the owner's word and ends by itself', under one implementation" (that requirement counts only the newest answer, and only while it verifies). Required: add this end to Decision 1 (a later `start-away` answer line of another id in the away log that does not verify as an opening ends the earlier period; a choice made before it is still accepted) and add its case to task 2.2.
2. [contract] specs/driver-rulings/spec.md: the delta only ADDs a requirement. The existing "A marked internal choice" still ends "`concertino verify` SHALL report such a ruling as the driver's (exit 10)", without condition. The plan makes that false for a ruling `rule` accepted when the transcript is gone (Decision 6), a run log cannot be read (Decision 4), or the owner answers between check and write (Risks). The ADDED requirement says mismatch for the same cases, so the archived spec would contradict itself. Required: add a `## MODIFIED Requirements` entry for "A marked internal choice" that makes that sentence subject to the new requirement, keeping its scenarios.

### Non-blocking notes
- `AWAY_TICKET` lives in `lib/ui/store.js`, which the rendered script cannot require. Define it once under `core/scripts/lib/` or export it from `answer-verify.cjs` and have `store.js` use it, rather than typing `'AWAY-0'` twice.
- Pass the caller's `configDir` to the inner `verify` of an opening (`lib/cli/ask-doctor.js` calls `verify` with one).
- A later change to the fixed `start-away` description in the policy would make every older opening fail `checkOptions`, and so every older marked ruling read as a mismatch. It fails closed; worth a phrase in the docs' Limits.
