## Skeptic Report — design gate (round 4, skeptic-design-4.md)

### What I verified (with evidence)
- Spawn cwd and branch: `assert-cwd.sh` printed `READY`. `prior-reports.sh` printed `READY count=3`; I read all three.
- `verdict-findings.cjs round` printed `ROUND 4`. `git diff <SINCE> <NOW>` shows only spec.md, tasks.md and
  workflow-state.md changed since round 3. design.md, proposal.md and ticket.md are unchanged.
- Read ticket.md, proposal.md, design.md, tasks.md, the spec delta and the current `openspec/specs/driver-rulings/spec.md`.
  The three MODIFIED headings match existing requirement names and keep their scenarios.
- Read `lib/ask/rule.js`, `lib/ask/register.js`, `lib/ask/record.js`, `answer-verify.cjs`, `answer-policy.json`,
  `cleanup.sh` `other_runs_live` (it needs a `run.start`, so `AWAY-0` is not counted), the other readers of the runs
  folder, the fleet-driver skill section and the option sets written in `core/roles`.
- `openspec validate driver-rulings-while-away --strict` printed "Change 'driver-rulings-while-away' is valid".
- Run log: the extra design round was granted by a driver ruling (`CON-365-1798730866178-ac0e88`,
  `answer_source=driver`, `extend-design-gate`), not by the owner. It settles no change request, and none below relies on
  it. The planning question `CON-365-1798730340769-61be19` has its `escalation.raised` line and no answer line. The
  artifacts use the recommended values and say they are pending.
- Not run: the test suite (design gate) and the replay counts over recorded escalations. My verdict does not rest on them.

### Stated selection criterion
"The mark field alone opens the class. Matching on option text can only refuse, never accept: it is a backstop, not the
test." (design.md, decision 2. No separate axis for choosing this approach over another is stated.)

### Prior change requests
- skeptic-design-1.md #1: "`specs/driver-rulings/spec.md` leaves the current requirement "Everything else is refused"
  unmodified. It says the command SHALL refuse, without writing, "any other option set". The new "A marked internal
  choice" says `rule` SHALL accept one. After archive the spec contradicts itself. Add that requirement under MODIFIED,
  with the marked class as the stated exception (the scenarios "Passing a refused gate" and "Second extra round" stay)."
  — RESOLVED (spec delta, MODIFIED "Everything else is refused", with both scenarios).
- skeptic-design-1.md #2: "A sub-agent's question can never carry the mark. [...] State how the mark travels: for example
  optional `Internal:` / `Undo:` lines in those three roles' blocks, copied verbatim by the orchestrator and never added
  by it. Add the tasks. Or narrow the raiser list and say sub-agent questions stay the owner's." — RESOLVED (design
  decision 1 "How the mark travels", spec "A sub-agent SHALL state the mark", tasks 3.1 and 3.1a).
- skeptic-design-1.md #3: "The driver is never told it may rule a marked choice. [...] Task 3.2 must also add the marked
  class to that section: only while away, read the question and context first, and rule no marked question whose subject
  is on the owner's list [...]" — RESOLVED (task 3.2, design reader table).
- skeptic-design-1.md #4 (a): "add the obvious halting words to the reserved words (at least `stop`, `cancel`)" —
  RESOLVED (design decision 2 table; the spec lists `stop`, `cancel`, `abort`).
- skeptic-design-1.md #4 (b): "say whether `park` halts a run. The design offers `allow-worktree-render|park` as the case
  this ticket was written for, and `park` leaves the lane waiting. If it is allowed, say why it is not a halt" —
  RESOLVED (the driver can never record `park` or `wait`: design decision 2, spec "Parking is not a ruling").
- skeptic-design-1.md #4 (c): "replace the absolute sentence in the spec and in decision 2 with what is true: only the
  listed tokens and words are refused, a synonym passes, and matching can only refuse, never accept an unmarked question.
  Make the scenario "Raiser words its way in" name the listed words." — RESOLVED (decision 2; the spec says matching
  SHALL only refuse, and the requirement above the scenario lists the words).
- skeptic-design-1.md #5: "The clock of the 12-hour limit is not pinned. [...] State in the design and spec that the 12
  hours run from the form answer's time as `verify` reads it from the transcript, and add a test where the log `t` and the
  transcript time differ." — RESOLVED (decision 3 `parts[0].since`, spec "as read from the transcript", task 4.1a).
- skeptic-design-1.md #6: "Task 4.2 cannot pass as written [...] Say "every option set in core/roles that matches no
  policy rule"." — RESOLVED (task 4.2).
- skeptic-design-2.md #1 (a): "spec.md, add to "A marked internal choice": a raiser SHALL NOT mark, and the driver SHALL
  NOT rule, a question that touches anything on that list; `rule` cannot check this, and the requirement binds the roles
  and the fleet-driver skill. Add a scenario for it." — RESOLVED (spec paragraph naming all eight subjects; scenario "A
  marked question on the owner's subjects").
- skeptic-design-2.md #1 (b): "tasks.md 3.1 and 3.1a, require the role text to name the list (all eight subjects), and
  task 4.x, a test that the four role files and the skill name it." — RESOLVED (task 4.2a).
- skeptic-design-3.md #1 (a): "spec.md, replace that clause with "every reviewer's latest verdict at every gate since the
  last delivery, not counting `ESCALATION` and `ESCALATION-RAISE` verdicts, is `PASS`, `CONFIRM` or `MERGE`", and add a
  scenario: a skeptic's or evaluator's own marked question, raised with its `ESCALATION` verdict and no refusing verdict,
  is accepted while away." — RESOLVED (spec "A marked internal choice" carries that clause word for word and the scenario
  "A reviewer's own question"; it now agrees with design.md decision 2).
- skeptic-design-3.md #1 (b): "tasks.md 4.1, name that case among the tests." — RESOLVED (task 4.1).

The two non-blocking notes of round 3 were also taken: task 3.3 says a marked question is refused while a gate's latest
verdict does not pass, and the spec says `start-away` shows the policy file's fixed description, which agrees with design
decision 3 and task 1.1.

### Criterion drift
Unchanged from rounds 2 and 3.

### Verdict: CONFIRM

The one blocking request of round 3 is fixed, the new spec and task text agrees with design.md, and I found no security or
behaviour defect in the unchanged text.

### Non-blocking notes
- The three planning choices (`CON-365-1798730340769-61be19`) are still the owner's. If an answer differs from the
  recommended values, spec, design and tasks need the matching edit before delivery.
