## Skeptic Report — design gate (round 3, skeptic-design-3.md)

### What I verified (with evidence)
- `assert-cwd.sh` READY; HEAD `96fd1542bc8bc6902b52f4897e2b719270ff8a95`, the change directory the only untracked path. No code exists yet, so no test was run.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the three spec deltas and both earlier reports. `verdict-findings.cjs round` printed `ROUND 3`; `git diff SINCE NOW` shows `design.md`, `proposal.md`, `tasks.md`, all three deltas and `workflow-state.md` changed.
- `openspec validate small-plan-fixes-go-on --type change`: valid. A line diff of each MODIFIED requirement against `openspec/specs/` shows only the intended changes, with no scenario lost.
- Read `gate-verdicts.cjs`, `verdict-findings.cjs`, `verdict-repeats.cjs`, the verdict parts of `emit-event.sh`, `lib/next/{decide,facts,verdicts}.js`, the CON-352 branch diff of `gate-verdicts.cjs`, `emit-event.sh` and `stack.cjs`, the orchestrator's design-gate, fold-in and Phase 4 text, and the `run.end` call in `cleanup.sh`.

### Stated selection criterion
"Goals: the ticket's five `Done when` points, failing closed." (`design.md`, Goals / Non-Goals)

### Prior change requests
- skeptic-design-1.md #1: "[behaviour] **The change-request count can be passed with a request that has no finding.** `design.md` decision 2 counts lines matching `^[0-9]+\. ` only "up to the next line starting `## ` or `### `", and ignores everything else in the section.
   - Fails with: a section holding `1. [behaviour] small thing`, then `### Also` (or a fenced block with a `## ` or `### ` line inside item 1), then `2. This needs an owner's choice`, emitted with one finding that has a fix. One item is counted, one blocking finding exists, so it is carried and request 2 is dropped.
   - The same happens when request 2 is written as `- ...`, `2) ...`, `**2.** ...` or an unnumbered column-0 paragraph.
   - This breaks the first `Must not` and the stated "failing closed".
   - Fix: define the section so that anything unexpected means not carried. The section starts at the exact heading `### Change Requests` and ends only at end of file or at a named template heading (`### Fix before merge`, `### Non-blocking notes`). Every non-blank line in it must be a numbered item at column 0 or an indented continuation of one. Any other column-0 line, including another heading or a fence, means not carried. Add these shapes to the tests in task 4.1 and to the `small-plan-fixes` spec."
  RESOLVED: decision 2 reads the section by the strict grammar (one heading, two named terminators, numbered or indented lines only, numbers 1..n); the spec scenario "A report section with an unexpected line" and task 4.3 cover it.

- skeptic-design-1.md #2: "[contract] **Requiring `fixcheck` on `FAIL` changes how the code review can refuse.** Decision 4 says `PASS` and `FAIL` "must answer every listed fix", and unknown or repeated ids are refused. The ticket's third `Must not` forbids changing how the code review can refuse, and `proposal.md` states "No change to how the evaluator or final review can refuse". That sentence is false under decision 4.
   - Fails with: a carried fix is listed and the evaluator emits `verdict=FAIL finding=behaviour:...` for a broken build without `fixcheck`, or with `fixcheck=F1:yes:<a file that is not tracked>`. The emitter refuses the refusal. Today it is recorded.
   - Fix: a `FAIL` is never refused because of `fixcheck`. A missing or invalid answer on a `FAIL` is recorded as not checked (the role may still be told to answer each one). Only `PASS` is strict. Correct decision 4, the `small-plan-fixes` requirement "Every carried fix is checked by the code review", and add a test that a `FAIL` with no or bad `fixcheck` is recorded."
  RESOLVED: decision 4 makes only PASS strict; a FAIL is never refused for `fixcheck`; spec requirement "Every carried fix is checked by the code review" and task 4.3 agree.

- skeptic-design-1.md #3: "[behaviour] **An owner override with an unchecked fix leaves `concertino next` asking the owner forever.** Decision 5 makes the evaluator gate `fail` even when the owner answered `proceed-past-evaluation`. Decision 6 changes `lib/next/decide.js` only where it detects a re-reviewed plan.
   - `facts.js` gets `ownerCleared` from `ownerAnswer`, which still says cleared, while `gates.evaluator` from `judge` says `fail`. Today the two cannot disagree (the comment on `ownerAnswer` says so).
   - Fails with: the evaluator rounds are spent on a `FAIL` with an unchecked fix, `next` raises the budget question, and the owner answers `proceed-past-evaluation`. In `decide.js`, `overridden('evaluator')` is false (status is not `override`), `staleOverride` is false, and `outOfRounds('evaluator')` raises the same question again. The offered option can never do anything.
   - Fix: design what happens instead. For example, `next` and the orchestrator offer no `proceed-past-evaluation` while a listed fix is unchecked, or `next` says which fixes are unchecked and what is left to do (`extend-...` or `halt`). Add the task and a `next` test for this case."
  RESOLVED: decision 5 puts the rule in `ownerAnswer`, decision 6 offers only `extend-evaluator-gate,halt` and names the ids; task 2.2, task 4.3 and scenario "Budget spent with an unchecked fix". In `lib/next/decide.js` the raise comes from `BUDGET_OPTIONS`, so the one change point exists.

- skeptic-design-1.md #4: "[contract] **The modified spec contradicts itself.** The `gate-verdict-assertion` delta lets a carried design `REFUTE` pass, but keeps the scenario "A later refusal": "WHEN a gate's CONFIRM is followed by a REFUTE of the same gate THEN the script exits 1".
   - Fails with: design `REFUTE` (first), design `CONFIRM`, then a plan re-review whose `REFUTE` is carried. The requirement and decision 5 say exit 0; the scenario says exit 1.
   - Fix: qualify the scenario ("a REFUTE that is not carried") and add a scenario for a carried refusal after a `CONFIRM`."
  RESOLVED: the scenario "A later refusal" is back to the binding text, which is consistent with decision 2 (no carry once the delivery holds a design CONFIRM).

- skeptic-design-2.md #1: "[contract] **Binding specs still say the opposite of the design, and no delta is planned for them.**
   - `openspec/specs/gate-verdict-assertion/spec.md`, requirement "An owner can clear a refused gate, not a skipped one": `proceed-past-evaluation` clears the evaluator gate, with the scenario "Evaluator budget spent, owner proceeds: latest evaluator FAIL, owner chose it, the gate is cleared". The delta does not modify this requirement. Fails with: a carried fix not recorded as checked, an evaluator `FAIL`, then the verified owner answer. The spec says cleared; design decision 5 and `small-plan-fixes` say fail. After archive the two binding specs contradict each other.
   - `openspec/specs/agent-merge/spec.md`, scenario "A missing evaluator PASS or skeptic CONFIRM fails the gates check": a run lacking a design-gate `CONFIRM` fails `check-merge-readiness.sh`. Fails with: a run whose latest design verdict is a carried `REFUTE`, which decision 5 passes.
   - `openspec/specs/followup-triage/spec.md` and `design-ticket-type/spec.md` require a fold-in re-run of the design gate to reach `CONFIRM` before execution, as does the orchestrator text ("only a `CONFIRM` satisfies this step"). Decision 6 says `carried` is checked after a design `REFUTE` "before any other handling", with no exception for that call site.
   - Fix: add a MODIFIED "An owner can clear a refused gate" to the `gate-verdict-assertion` delta (the evaluator answer clears only when every carried fix is recorded as checked, with that scenario); add an `agent-merge` delta for condition (3) and its scenario; and either add deltas for the two fold-in specs or say in decision 6 that a fold-in re-run is not carried. Name them under Modified Capabilities in `proposal.md`."
  Per argument:
  - `gate-verdict-assertion` owner requirement: RESOLVED (the delta modifies it and adds "Owner proceeds with an unchecked plan fix"; `proposal.md` names it).
  - `agent-merge`: RESOLVED (new delta for condition (3) and its scenario; named under Modified Capabilities).
  - Fold-in re-runs (`followup-triage`, `design-ticket-type`, orchestrator "only a `CONFIRM` satisfies this step"): UNRESOLVED. Decision 2 says a fold-in re-review is never carried, which is false at the Phase 4 call site (Change Request 1).

### Criterion drift
Unchanged.

### Verdict: REFUTE

### Change Requests

1. [behaviour] **A fold-in re-review after delivery can be carried, even on its first refusal.** Decision 2 allows carrying when "since the last delivered `run.end`" the log holds no design `CONFIRM` and no executor spawn or return, and then states "So a fold-in re-review ... need a `CONFIRM` as before, and the orchestrator and fold-in rules that demand one stay true". At the Phase 4 `fold-in` call site that is false. `cleanup.sh --phase4` has already written `run.end status=delivered` (orchestrator, sub-procedure step 5: "the `cleanup.sh --phase4` call in step 1 already removed it"), so the window starts empty: no `CONFIRM`, no executor.
   - Fails with, no new `run.start` before the re-review: the delivered run's log has one design `REFUTE`, then a `CONFIRM`, execution, `run.end delivered`; the fold-in plan is refused once with a fix. The "earlier counted design refusal ... since the last `run.start`" is the one of the delivered plan, so the new plan is carried on its first refusal. The ticket says "after a plan has been refused twice".
   - Fails with, after the worktree is re-created (new `run.start`): two refusals of the fold-in plan carry it, while `followup-triage`, `design-ticket-type` and the orchestrator text require `CONFIRM`.
   - Fix: look for the design `CONFIRM` and the executor spawn or return in the whole log, not since the last delivered `run.end` (a ticket that was confirmed or built once is never carried again). Keep the list's window (decision 3) as it is. Change decision 2, the requirement "A second refusal with only small fixes goes on" (it says "since the last delivered run"), and add to task 4.4: no carry after `run.end status=delivered` of a confirmed and built run, with and without a new `run.start`.

### Non-blocking notes
- `design.md` decision 5 still says the verdict "must record every listed fix as `ok`", while decision 4 now stores `checked: [{id, test}]` with no `ok` field. Edit to "must list every listed fix id in `checked`" (record).
- Items tagged `[security]` in the report could also block carrying mechanically: today the bar reads only the emitted class, which can differ from the item's tag.
