## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- `assert-cwd.sh` READY; HEAD `96fd1542bc8bc6902b52f4897e2b719270ff8a95`, the change directory the only untracked path. No code exists, so no test was run.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, both spec deltas and round 1 in full. `verdict-findings.cjs round` printed `ROUND 2`; `git diff SINCE NOW` shows `design.md`, both spec deltas, `tasks.md` and `workflow-state.md` changed, `proposal.md` unchanged.
- Read `gate-verdicts.cjs`, `verdict-findings.cjs`, `verdict-repeats.cjs`, `check-gate-verdicts.sh`, the verdict parts of `emit-event.sh`, `lib/next/{facts,decide}.js`, the orchestrator's gate text, and the CON-352 branch diff for the gate libraries and `lib/next`.
- Read the binding specs `gate-verdict-assertion`, `command-free-text` and the design-gate passages of `agent-merge`, `followup-triage` and `design-ticket-type`.
- Checked that `run.end status=delivered`, which resets the fix list, is emitted by `cleanup.sh` only.

### Stated selection criterion
"Goals: the ticket's five `Done when` points, failing closed." (`design.md`, Goals / Non-Goals)

### Prior change requests
- skeptic-design-1.md #1: "[behaviour] **The change-request count can be passed with a request that has no finding.** `design.md` decision 2 counts lines matching `^[0-9]+\. ` only "up to the next line starting `## ` or `### `", and ignores everything else in the section.
   - Fails with: a section holding `1. [behaviour] small thing`, then `### Also` (or a fenced block with a `## ` or `### ` line inside item 1), then `2. This needs an owner's choice`, emitted with one finding that has a fix. One item is counted, one blocking finding exists, so it is carried and request 2 is dropped.
   - The same happens when request 2 is written as `- ...`, `2) ...`, `**2.** ...` or an unnumbered column-0 paragraph.
   - This breaks the first `Must not` and the stated "failing closed".
   - Fix: define the section so that anything unexpected means not carried. The section starts at the exact heading `### Change Requests` and ends only at end of file or at a named template heading (`### Fix before merge`, `### Non-blocking notes`). Every non-blank line in it must be a numbered item at column 0 or an indented continuation of one. Any other column-0 line, including another heading or a fence, means not carried. Add these shapes to the tests in task 4.1 and to the `small-plan-fixes` spec." 
  RESOLVED: decision 2 now reads the section by a strict grammar (one heading, ends only at end of file or the two named template headings, numbered or indented lines only, numbers 1..n); the spec has the unexpected-line scenario and task 4.3 tests it.

- skeptic-design-1.md #2: "[contract] **Requiring `fixcheck` on `FAIL` changes how the code review can refuse.** Decision 4 says `PASS` and `FAIL` "must answer every listed fix", and unknown or repeated ids are refused. The ticket's third `Must not` forbids changing how the code review can refuse, and `proposal.md` states "No change to how the evaluator or final review can refuse". That sentence is false under decision 4.
   - Fails with: a carried fix is listed and the evaluator emits `verdict=FAIL finding=behaviour:...` for a broken build without `fixcheck`, or with `fixcheck=F1:yes:<a file that is not tracked>`. The emitter refuses the refusal. Today it is recorded.
   - Fix: a `FAIL` is never refused because of `fixcheck`. A missing or invalid answer on a `FAIL` is recorded as not checked (the role may still be told to answer each one). Only `PASS` is strict. Correct decision 4, the `small-plan-fixes` requirement "Every carried fix is checked by the code review", and add a test that a `FAIL` with no or bad `fixcheck` is recorded." 
  RESOLVED: decision 4 makes only PASS strict and records a bad or missing answer on a FAIL as not checked; the spec requirement and its "A FAIL with no answers" scenario and task 4.3 agree.

- skeptic-design-1.md #3: "[behaviour] **An owner override with an unchecked fix leaves `concertino next` asking the owner forever.** Decision 5 makes the evaluator gate `fail` even when the owner answered `proceed-past-evaluation`. Decision 6 changes `lib/next/decide.js` only where it detects a re-reviewed plan.
   - `facts.js` gets `ownerCleared` from `ownerAnswer`, which still says cleared, while `gates.evaluator` from `judge` says `fail`. Today the two cannot disagree (the comment on `ownerAnswer` says so).
   - Fails with: the evaluator rounds are spent on a `FAIL` with an unchecked fix, `next` raises the budget question, and the owner answers `proceed-past-evaluation`. In `decide.js`, `overridden('evaluator')` is false (status is not `override`), `staleOverride` is false, and `outOfRounds('evaluator')` raises the same question again. The offered option can never do anything.
   - Fix: design what happens instead. For example, `next` and the orchestrator offer no `proceed-past-evaluation` while a listed fix is unchecked, or `next` says which fixes are unchecked and what is left to do (`extend-...` or `halt`). Add the task and a `next` test for this case." 
  RESOLVED: decision 6 offers only `extend-evaluator-gate,halt` while a fix is unchecked and names the ids; decision 5 puts the rule in `ownerAnswer` too; task 2.2, task 4.3 and the scenario "Budget spent with an unchecked fix".

- skeptic-design-1.md #4: "[contract] **The modified spec contradicts itself.** The `gate-verdict-assertion` delta lets a carried design `REFUTE` pass, but keeps the scenario "A later refusal": "WHEN a gate's CONFIRM is followed by a REFUTE of the same gate THEN the script exits 1".
   - Fails with: design `REFUTE` (first), design `CONFIRM`, then a plan re-review whose `REFUTE` is carried. The requirement and decision 5 say exit 0; the scenario says exit 1.
   - Fix: qualify the scenario ("a REFUTE that is not carried") and add a scenario for a carried refusal after a `CONFIRM`." 
  RESOLVED: the delta now says "a REFUTE of the same gate that is not carried" and adds "A carried refusal after a CONFIRM". A contradiction of the same kind remains elsewhere; see Change Request 1.

### Criterion drift
Unchanged.

### Verdict: REFUTE

### Change Requests

1. [contract] **Binding specs still say the opposite of the design, and no delta is planned for them.**
   - `openspec/specs/gate-verdict-assertion/spec.md`, requirement "An owner can clear a refused gate, not a skipped one": `proceed-past-evaluation` clears the evaluator gate, with the scenario "Evaluator budget spent, owner proceeds: latest evaluator FAIL, owner chose it, the gate is cleared". The delta does not modify this requirement. Fails with: a carried fix not recorded as checked, an evaluator `FAIL`, then the verified owner answer. The spec says cleared; design decision 5 and `small-plan-fixes` say fail. After archive the two binding specs contradict each other.
   - `openspec/specs/agent-merge/spec.md`, scenario "A missing evaluator PASS or skeptic CONFIRM fails the gates check": a run lacking a design-gate `CONFIRM` fails `check-merge-readiness.sh`. Fails with: a run whose latest design verdict is a carried `REFUTE`, which decision 5 passes.
   - `openspec/specs/followup-triage/spec.md` and `design-ticket-type/spec.md` require a fold-in re-run of the design gate to reach `CONFIRM` before execution, as does the orchestrator text ("only a `CONFIRM` satisfies this step"). Decision 6 says `carried` is checked after a design `REFUTE` "before any other handling", with no exception for that call site.
   - Fix: add a MODIFIED "An owner can clear a refused gate" to the `gate-verdict-assertion` delta (the evaluator answer clears only when every carried fix is recorded as checked, with that scenario); add an `agent-merge` delta for condition (3) and its scenario; and either add deltas for the two fold-in specs or say in decision 6 that a fold-in re-run is not carried. Name them under Modified Capabilities in `proposal.md`.

### Non-blocking notes
- `fix=<text>` is reviewer wording on a command line and will often hold backticks. Say in decision 1 or 6 that the skeptic role passes it as `fix="$(cat "<fix-file>")"` (`command-free-text`; its test refuses a quoted wording placeholder).
- Say that `plan-fixes.cjs carried` exits 0 only when the latest design verdict since `run.start` (repeats left out) is a carried refusal that `judge` counts as `ok`, so a later uncarried `REFUTE` or a verdict recorded as not clean (CON-352) does not send the run on.
- Every evaluator `PASS` and `FAIL` line now carries one `checked` entry per fix under the 4000-byte cap. With some dozens of fixes a `PASS` with test paths could not be recorded at all. Consider a compact form for unchecked entries, or state the limit under Risks.
- "Second refusal since `run.start`" also counts a refusal that a later `CONFIRM` settled, so the first refusal of a fold-in plan could be carried. The ticket says "after a plan has been refused twice"; if that means this plan, count from the last design `CONFIRM`.
- The emitter now refuses a final-gate `REFUTE` or evaluator `FAIL` that carries `fix=`, where today the key is recorded and ignored. The evaluator and final skeptic role texts should say not to give it.
- The auditor role is listed under task 3.1, but decision 6 does not say what changes in it (its description of the gates condition).
