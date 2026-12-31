## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- Spawn cwd and branch: `assert-cwd.sh` printed `READY`. `prior-reports.sh` printed `READY count=1`; I read that report.
  `verdict-findings.cjs round` printed `ROUND 2`; design.md, spec.md and tasks.md changed since round 1
  (`git diff <SINCE> <NOW> --stat`).
- Read ticket.md, proposal.md, design.md, tasks.md, the spec delta and workflow-state.md.
- Read `lib/ask/rule.js`, `register.js`, `record.js`, `answer-verify.cjs`, `answer-policy.json`, `ui/escalations.js`,
  `ui/retention.js`, the relevant parts of `lib/next`, `cleanup.sh`, the current `driver-rulings` spec,
  `docs/driver-rulings.md`, the fleet-driver skill and the roles' escalation blocks.
- Escalation `CON-365-1798730340769-61be19` (three planning choices): the run log holds only its `escalation.raised`
  line, no answer. The artifacts use the recommended values and say they are pending. No change request from round 1
  depended on it, and it does not block this gate.
- Not re-run: the replay counts over recorded escalations. My verdict does not rest on them.

### Stated selection criterion
"The mark field alone opens the class. Matching on option text can only refuse, never accept: it is a backstop, not the
test." (design.md, decision 2. No separate axis for choosing this approach over another is stated.)

### Prior change requests
- skeptic-design-1.md #1: "`specs/driver-rulings/spec.md` leaves the current requirement "Everything else is refused"
  unmodified. [...] Add that requirement under MODIFIED, with the marked class as the stated exception (the scenarios
  "Passing a refused gate" and "Second extra round" stay)." — RESOLVED (spec delta, MODIFIED "Everything else is
  refused", "unless the question qualifies under "A marked internal choice""; both scenarios kept).
- #2: "A sub-agent's question can never carry the mark. [...] State how the mark travels [...] Add the tasks. Or narrow
  the raiser list and say sub-agent questions stay the owner's." — RESOLVED (design decision 1 "How the mark travels",
  spec "A sub-agent SHALL state the mark ...", tasks 3.1 and 3.1a).
- #3: "The driver is never told it may rule a marked choice. [...] Task 3.2 must also add the marked class to that
  section: only while away, read the question and context first, and rule no marked question whose subject is on the
  owner's list [...]" — RESOLVED (task 3.2 and the fleet-driver row of the design's reader table).
- #4 (a): "add the obvious halting words to the reserved words (at least `stop`, `cancel`)" — RESOLVED (design decision 2
  table and the spec list `stop`, `cancel`, `abort`).
- #4 (b): "say whether `park` halts a run. [...] If it is allowed, say why it is not a halt" — RESOLVED (the driver can
  never record `park` or `wait`: design decision 2, spec scenario "Parking is not a ruling").
- #4 (c): "replace the absolute sentence in the spec and in decision 2 with what is true [...] Make the scenario "Raiser
  words its way in" name the listed words." — RESOLVED (decision 2 says a synonym passes; the spec sentence is now
  "Matching on option text SHALL only refuse, never accept"; the requirement above the scenario lists the words).
- #5: "The clock of the 12-hour limit is not pinned. [...]" — RESOLVED (decision 3 `parts[0].since`, spec "as read from
  the transcript, never from a log line", task 4.1a).
- #6: "Task 4.2 cannot pass as written [...]" — RESOLVED (task 4.2 now says "that matches no policy rule").

### Criterion drift
Round 1 recorded "Wording can only take a question away from the driver (the word list), never give it one: the class is
opened by the mark field alone, and no option text changes a refusal into an acceptance." The new text says the same in
narrower words. Refinement.

### Verdict: REFUTE

### Change Requests
1. [contract] The spec delta never states the subject limit of the ticket's third acceptance criterion: a question that
   touches something the user of the product sees, security, data, cost, dependencies, permissions, merge rules or scope
   "is refused, and stays the owner's". "A marked internal choice" lists every condition under which `rule` SHALL accept
   and none concerns the subject, so after archive the binding spec says the driver may rule a marked security question.
   No code can judge this (design decision 1 says so), so the requirement has to be on the two parties that can, and
   only task 3.2 (the driver) requires it. Tasks 3.1 and 3.1a ask the raisers for "when to mark" and a "one-line rule"
   without saying what the rule is. How it fails: a role line reading "mark it when the choice is internal and easy to
   reverse" satisfies every task and the spec, a raiser marks a dependency or permission choice with options such as
   `add-it|skip`, and `rule` accepts it.
   Fix, two edits:
   (a) spec.md, add to "A marked internal choice": a raiser SHALL NOT mark, and the driver SHALL NOT rule, a question
   that touches anything on that list; `rule` cannot check this, and the requirement binds the roles and the fleet-driver
   skill. Add a scenario for it.
   (b) tasks.md 3.1 and 3.1a, require the role text to name the list (all eight subjects), and task 4.x, a test that the
   four role files and the skill name it.

### Non-blocking notes
- [record] design.md, decision 5, `lib/next` row: "it reads driver answers only for gate and budget options" is not what
  the code does. `lib/next/answers.js` accepts `driver` for every question, and `decide.js` hands such an answer back to
  the executor or the raising sub-agent. No change to `lib/next` is needed (every option set it raises with a control
  token also offers `halt`), so say instead: "none: a marked ruling is handed back to the work like any answer, and the
  option sets `next` raises all offer `halt`, so the class refuses them".
- [record] proposal.md, "What Changes": the last bullet leaves out that the fleet-driver skill also says when the driver
  may rule a marked choice.
