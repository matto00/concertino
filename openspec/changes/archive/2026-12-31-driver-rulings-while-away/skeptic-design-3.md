## Skeptic Report — design gate (round 3, skeptic-design-3.md)

### What I verified (with evidence)
- Spawn cwd and branch: `assert-cwd.sh` printed `READY`. `prior-reports.sh` printed `READY count=2`; I read both reports.
  `verdict-findings.cjs round` printed `ROUND 3`; `git diff <SINCE> <NOW>` shows design.md, proposal.md, tasks.md and
  spec.md changed since round 2.
- Read ticket.md, proposal.md, design.md, tasks.md and the spec delta.
- Read `lib/ask/rule.js`, `lib/ask/register.js`, `lib/ask/record.js` (recording part), `answer-verify.cjs`,
  `answer-policy.json`, the current `driver-rulings` spec, `docs/driver-rulings.md`, the relevant parts of the
  orchestrator role, the fleet-driver skill and the form-answer-record spec.
- The new design claim about `lib/next` holds: every option set `decide.js` raises (budget, split, problem,
  retry-executor, retry-review) offers `halt`.
- `core/roles/evaluator.md` and `core/roles/skeptic.md` say an escalation is emitted as `verdict=ESCALATION`.
- Escalation `CON-365-1798730340769-61be19` (three planning choices): the run log holds its `escalation.raised` line and
  no answer line. The artifacts use the recommended values and say they are pending. No change request depends on it.
- Not run: the test suite and the replay counts over recorded escalations. My verdict does not rest on them.

### Stated selection criterion
"The mark field alone opens the class. Matching on option text can only refuse, never accept: it is a backstop, not the
test." (design.md, decision 2. No separate axis for choosing this approach over another is stated.)

### Prior change requests
- skeptic-design-1.md #1: "`specs/driver-rulings/spec.md` leaves the current requirement "Everything else is refused"
  unmodified. [...] Add that requirement under MODIFIED, with the marked class as the stated exception" — RESOLVED (spec
  delta, MODIFIED "Everything else is refused").
- skeptic-design-1.md #2: "A sub-agent's question can never carry the mark. [...] State how the mark travels [...] Add the
  tasks." — RESOLVED (design decision 1, spec "A sub-agent SHALL state the mark", tasks 3.1 and 3.1a).
- skeptic-design-1.md #3: "The driver is never told it may rule a marked choice. [...] Task 3.2 must also add the marked
  class to that section" — RESOLVED (task 3.2, design reader table).
- skeptic-design-1.md #4 (a): "add the obvious halting words to the reserved words (at least `stop`, `cancel`)" —
  RESOLVED (design decision 2 table, spec).
- skeptic-design-1.md #4 (b): "say whether `park` halts a run" — RESOLVED (design decision 2; spec "Parking is not a
  ruling").
- skeptic-design-1.md #4 (c): "replace the absolute sentence in the spec and in decision 2 with what is true" — RESOLVED
  (decision 2 says other words are accepted; spec says matching only refuses).
- skeptic-design-1.md #5: "The clock of the 12-hour limit is not pinned." — RESOLVED (decision 3, spec, task 4.1a).
- skeptic-design-1.md #6: "Task 4.2 cannot pass as written" — RESOLVED (task 4.2 "that matches no policy rule").
- skeptic-design-2.md #1 (a): "add to "A marked internal choice": a raiser SHALL NOT mark, and the driver SHALL NOT rule,
  a question that touches anything on that list; [...] Add a scenario for it." — RESOLVED (spec paragraph naming all eight
  subjects and scenario "A marked question on the owner's subjects").
- skeptic-design-2.md #1 (b): "require the role text to name the list (all eight subjects), and task 4.x, a test that the
  four role files and the skill name it." — RESOLVED (task 4.2a).

### Criterion drift
Unchanged from round 2.

### Verdict: REFUTE

### Change Requests
1. [contract] The spec delta and design.md disagree on the verdict test, on the main path of this feature.
   - spec.md, "A marked internal choice": `rule` accepts only when "every reviewer's latest verdict at every gate since
     the last delivery is a passing one".
   - design.md, decision 2 table: refused when the latest verdict is anything but `PASS`, `CONFIRM` or `MERGE`, but
     "`ESCALATION` and `ESCALATION-RAISE` verdicts are skipped".
   An evaluator or skeptic that asks a question emits `verdict=ESCALATION` for that same question (both roles say so), and
   `ESCALATION` is not a passing verdict. How it fails: emit `verdict role=skeptic gate=design verdict=ESCALATION`, raise
   the skeptic's marked question, rule it while away. By the spec `rule` refuses, so an evaluator's or skeptic's own
   question can never be ruled, although the spec lists both as raisers. By design.md it accepts. After archive the
   binding spec contradicts the code, and a test written from either text fails the other.
   Fix: (a) spec.md, replace that clause with "every reviewer's latest verdict at every gate since the last delivery,
   not counting `ESCALATION` and `ESCALATION-RAISE` verdicts, is `PASS`, `CONFIRM` or `MERGE`", and add a scenario: a
   skeptic's or evaluator's own marked question, raised with its `ESCALATION` verdict and no refusing verdict, is
   accepted while away. (b) tasks.md 4.1, name that case among the tests.

### Non-blocking notes
- The verdict test refuses more than "after the owner passes a refused gate" (design.md, decision 2, "Its cost"). Any
  marked question raised while a gate's latest verdict does not pass is refused too, for example an executor's question
  in the second cycle after an evaluator `FAIL`. That errs toward the owner, but the docs (task 3.3) should say it.
- The spec does not require `start-away` to show the policy's fixed description; design decision 3 and task 1.1 do. The
  form-answer-record requirement covers only gate-passing options, which `start-away` is not. One sentence in "Away is
  opened on the owner's word" would keep the driver's wording out of what the owner agrees to.
