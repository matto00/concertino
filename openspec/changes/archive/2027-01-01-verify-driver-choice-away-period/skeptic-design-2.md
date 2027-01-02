## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md and specs/driver-rulings/spec.md, and the round 1 report through `prior-reports.sh` (`READY count=1`).
- Read `core/scripts/lib/answer-verify.cjs`, `lib/ask/away.js`, `lib/ask/rule.js`, `lib/ask/register.js`, `lib/cli/away.js`, the reader in `lib/ui/store.js`, `test/away.test.js`, the main spec and the "Limits" text of `docs/driver-rulings.md`, at HEAD 6e93363d4f01b37a37d6813eb55ad1c43d2696c2.
- `diff` of the main spec's "A marked internal choice" block against the delta's MODIFIED block: the only text change is the last sentence about `verify` (plus one trailing blank line). All seven scenarios are kept.
- `openspec validate verify-driver-choice-away-period --strict`: valid.
- The four planned ends against `state`'s reasons for not being away (never opened, note, latest opening does not verify, 12 hours, closed, owner answered): each is either "no period" or one of the four ends.
- `gate-verdicts.cjs` accepts only status `owner` (established in round 1; the file is unchanged at the same HEAD), so the stricter driver path passes no gate.
- Each "Done when" line has a task: 2.1 and 2.2 (never away, after a period, unreadable logs, policy rulings), 3.1 (docs).

### Stated selection criterion
"`verify` accepts a marked choice only from inside a real away period; one copy of the away rules." (design.md, Goals)

### Prior change requests
- skeptic-design-1.md #1: RESOLVED — "[behaviour] design.md Decisions 1 and 2, tasks.md 2.2: the planned ends of a period leave out one way the code already ends away. `away.js` `state` is not away when the newest `start-away` line in the away log does not verify [...] Required: add this end to Decision 1 (a later `start-away` answer line of another id in the away log that does not verify as an opening ends the earlier period; a choice made before it is still accepted) and add its case to task 2.2."
  Decision 1 now has a fourth end (the first `start-away` line of another id after the opening's own line, at that line's `t`, not verified), and task 2.2 names its case. The input given (verified opening, later unverifiable line, then a driver line) falls after that end and is refused.
- skeptic-design-1.md #2: RESOLVED — "[contract] specs/driver-rulings/spec.md: the delta only ADDs a requirement. The existing \"A marked internal choice\" still ends \"`concertino verify` SHALL report such a ruling as the driver's (exit 10)\", without condition. [...] Required: add a `## MODIFIED Requirements` entry for \"A marked internal choice\" that makes that sentence subject to the new requirement, keeping its scenarios."
  The delta now has that MODIFIED entry; the diff above shows the sentence is conditional and the scenarios are intact.

### Criterion drift
Unchanged.

### Verdict: CONFIRM

### Fix before merge
- openspec/changes/verify-driver-choice-away-period/proposal.md, "Impact": Decision 4 also changes `lib/ui/store.js`. Replace "`core/scripts/lib/answer-verify.cjs`, `lib/ask/away.js`," with "`core/scripts/lib/answer-verify.cjs`, `lib/ask/away.js`, `lib/ui/store.js`,".

### Non-blocking notes
- Decision 1's "it takes the newest opening and counts any close or owner line, whatever its time" means no upper bound on the time. The lower bounds (`t >= since` for a close, `t > since` for an owner line) stay in `state`.
- `docs/form-answers.md` line 51 describes exit 10 as "a driver ruling the policy delegates". Task 3.1's check of other docs should cover that row.
