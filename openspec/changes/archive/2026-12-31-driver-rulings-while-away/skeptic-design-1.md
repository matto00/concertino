## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Spawn cwd and branch: `assert-cwd.sh` printed `READY`. `prior-reports.sh` printed `READY count=0`.
- Read ticket.md, proposal.md, design.md, tasks.md, the spec delta and workflow-state.md.
- Read `lib/ask/rule.js`, `answer-verify.cjs`, `answer-policy.json`, `register.js`, `record.js`, `gate-verdicts.cjs`,
  the current `openspec/specs/driver-rulings/spec.md`, `docs/driver-rulings.md`, and the relevant parts of the
  orchestrator, executor, evaluator and auditor roles and the fleet-driver skill.
- Escalation `CON-365-1798730340769-61be19`: the run log holds its `escalation.raised` line with the three questions
  and, at the time of reading, no matching answer line. Your three values are used provisionally, which I accept:
  each is a small change.
- Not re-run: the "154 recorded escalations" replay (the scratch script is not in the change). My verdict does not
  rest on its counts.

### Stated selection criterion
"Wording can only take a question **away** from the driver (the word list), never give it one: the class is opened by the
mark field alone, and no option text changes a refusal into an acceptance." (design.md, decision 2; the nearest thing to
a criterion. No separate axis for choosing this approach over another is stated.)

### Verdict: REFUTE

### Change Requests
1. [contract] `specs/driver-rulings/spec.md` leaves the current requirement "Everything else is refused" unmodified. It
   says the command SHALL refuse, without writing, "any other option set". The new "A marked internal choice" says
   `rule` SHALL accept one. After archive the spec contradicts itself. Add that requirement under MODIFIED, with the
   marked class as the stated exception (the scenarios "Passing a refused gate" and "Second extra round" stay).
2. [behaviour] A sub-agent's question can never carry the mark. Decision 2 names executor, evaluator and skeptic as
   raisers, but they do not emit the escalation. They return a `Question / Options / Context` block
   (`core/roles/executor.md` 7a, and the same in the evaluator and skeptic roles), and the orchestrator raises it
   with `role=<raiser>`. Neither the block nor the design has a place for `internal` / `undo`, and tasks 3.1 edits
   only the orchestrator role. So an executor's internal question always fails "no `internal=true`" (or the
   orchestrator marks it for the raiser, which the ticket's "the raising agent marked" does not allow). State how the
   mark travels: for example optional `Internal:` / `Undo:` lines in those three roles' blocks, copied verbatim by the
   orchestrator and never added by it. Add the tasks. Or narrow the raiser list and say sub-agent questions stay the
   owner's.
3. [behaviour] The driver is never told it may rule a marked choice. `skills/concertino-fleet-driver/SKILL.md`, section
   "What you may record as your own ruling", says "you rule only these" (triage and one extra round) and "Everything
   else is the owner's". Task 3.2 adds only open, close and list, and proposal.md says the same. A driver following
   its skill while you are away would ask you by form, and the feature would never run. Task 3.2 must also add the
   marked class to that section: only while away, read the question and context first, and rule no marked question
   whose subject is on the owner's list (product-visible, security, data, cost, dependencies, permissions, merge
   rules, scope). Decision 1 relies on that reading as one of the three guards, so the skill has to instruct it.
4. [contract] The halt refusal is lexical, and the spec claims more than that. "Option wording SHALL never turn a
   refusal into an acceptance" is false for the designed rule: `halt|x` is refused, while the same question worded
   `stop|x`, `cancel|x` or `stop-run|x` is accepted when marked. The ticket says a question that halts a run stays the
   owner's, and that wording must not widen what the driver may decide. Do all three:
   (a) add the obvious halting words to the reserved words (at least `stop`, `cancel`);
   (b) say whether `park` halts a run. The design offers `allow-worktree-render|park` as the case this ticket was
   written for, and `park` leaves the lane waiting. If it is allowed, say why it is not a halt;
   (c) replace the absolute sentence in the spec and in decision 2 with what is true: only the listed tokens and words
   are refused, a synonym passes, and matching can only refuse, never accept an unmarked question. Make the scenario
   "Raiser words its way in" name the listed words.
5. [contract] The clock of the 12-hour limit is not pinned. Decision 3 says "12 hours after the answer" and "Times in
   the log: the answer line (opened)". `verify` returns the transcript time (`parts[].since`), and the log line has its
   own `t`. An implementation using the log `t` lets a later appended line extend or restart the period, against "A log
   line alone SHALL never open it". State in the design and spec that the 12 hours run from the form answer's time as
   `verify` reads it from the transcript, and add a test where the log `t` and the transcript time differ.
6. [record] Task 4.2 cannot pass as written: `core/roles` also writes `fold-in,standalone,discard` and the three
   `extend-*` sets, which the exact-set rules accept. Say "every option set in core/roles that matches no policy rule".

### Non-blocking notes
- `verify` accepting a marked ruling without checking away is a stated limit, but it is wider than today's: `emit-event.sh`
  lets any caller state `answer_source=driver`, so one direct emit on any marked question yields exit 10 while you are
  there. Today that works only for the four policy option sets. `docs/driver-rulings.md` should say this in plain words.
- The verdict refusal is an allow-list of refusing values. `BASE-MOVED` is not on it, and an auditor
  `ESCALATION-RAISE` is not skipped, so it would replace an earlier refusing auditor verdict as "latest". Consider
  treating any value other than `PASS` / `CONFIRM` / `MERGE` as refusing, after skipping the two escalation values.
