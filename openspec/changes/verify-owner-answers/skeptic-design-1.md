## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- `prior-reports.sh` printed `READY count=0`.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the three spec deltas, and the Linear ticket with both comments. HEAD is a1b9eef, and the only untracked path is the change directory.
- Read `check-gate-verdicts.sh`, `lib/gate-verdicts.cjs`, `lib/ask/{register,record,rule}.js`, `policy.json`, `lib/ui/escalations.js`, parts of `stack.cjs` and `stack.sh`, the answer paths, the sync copy code, the parent design doc and the CON-327 findings.
- Sync copies every file under `core/scripts`, and `markRendered` handles `.json`, so moving the policy file there works.
- The transcript shape in design.md is an unverified claim. I opened nothing under `~/.claude/projects` for transcript content.

### Stated selection criterion
"one function decides \"the owner said this\"; gates clear on it and on nothing else; every unclear case does not pass." (design.md, Goals)

### Verdict: REFUTE

### Change Requests

1. **A binding spec contradicts the design and has no delta.** `openspec/specs/verdict-sha-binding/spec.md:124-134` requires "An owner override of a budget-exhausted final gate SHALL waive the skeptic content check only", with the scenario "the skeptic content check is skipped and reported as not performed". D5 and the new requirement "An override covers only the code it was about" do the opposite. Add a MODIFIED (or REMOVED) delta. Two other binding specs are also changed without a delta:
   - `form-answer-record`: its scenario "Gate-passing choice recorded by the hook ... the gate verdict check still fails" is no longer true once a transcript verifies that record, and its Purpose says "without clearing any gate".
   - `ticket-stack-merge`, "A late refusal stops the stack": D6's rule (an override counts only when the answer's commit is exactly the built head) is in no spec and has no scenario.

2. **D4 and the spec compare against a value that nothing writes, and leave the real one undefined.** D4 and the scenario "A claim without a record" key on `answer_source=owner`. `git grep` finds no writer of it. The writers are `human` (`lib/cli/answer.js:198`, `emit-event.sh` around line 1243), `driver` (`rule`) and `form-hook` (the hook). So for a `human` line with no record, which is also what D9's own bookkeeping writes, one implementer returns 12 ("claiming to be the owner's") and another returns 11 (not `owner`, so "open"). Name the exact `answer_source` values in each row of D4, include `human`, a missing value and `agent-default`, and fix the scenario.

3. **The way out after an answer that cannot clear is not wired in, and the natural retry is a trap.** D3 makes one bad or conflicting record poison the whole id ("the way out is a new escalation"). The documented flow for free text is to ask the same escalation again with an option (`2026-12-28-verified-answers-design.md`, "Record": "the driver asks again with the reading it took as an option"). `concertino ask` accepts that re-ask because the escalation is still open. The first record has option `null` and the second has a token, so they disagree and the id is `mismatch` for good. The same happens after a hook-supplied answer, which the hook records and `verify` rejects. D9 says only "proceeds only on exit 0 with that option" and nothing about the other outcomes. Choose one and write it into D3/D9 and a scenario: (a) `ask` refuses an id that already has a record and says to raise again; (b) a free-text record does not count as a disagreement; or (c) the role must raise a new escalation on any result other than 0 with the gate option, and never re-ask the same id. State which case covers free text.

4. **Where no form exists, the gate cannot be cleared and no role text says what to do.** The proposal says "Claude Code only", but `core/roles/orchestrator.md` is rendered for Codex and OpenCode too, and D9 says "the root asks it with `concertino ask` and the form". There the gate option would be offered, the owner would choose it, the gate would still refuse, and nothing in the design stops the run from asking again. The same applies on Claude Code when `ask` refuses (more than 4 sub-questions: "use the current answer paths", which now clear nothing) or the hook is absent. Say in D9 what the role does in each case: whether it offers the proceed option at all, what it tells the owner, and how the work is delivered. The Risks line "a human can merge by hand" assumes a PR exists. `assert-phase.sh delivery` runs the same gate check before the PR, so a design, evaluator or final refusal leaves no PR to merge. State that the owner then opens and merges it outside the scripts, or whatever the intended route is. Task 3.3 asks for "the way out" in the docs, but the design never says what it is.

### Non-blocking notes
- D2/D3: `verify` in `core/scripts/lib` needs the raise's options and sub-questions, which `ask` and the hook parse with `lib/ui/reducer` and `lib/ui/escalations`. Projects do not receive `lib/`. Say that the parsing moves into `core/scripts/lib` and is shared, so two copies cannot drift into permanent mismatches.
- `answer-policy.json` descriptions are compared by `verify` (rendered copy) against text written by `ask` (package copy). A version skew between them is a `mismatch` for every gate question. `checkRendered` still tests only for the `form-hook` marker. A marker for this change would name the cause (`concertino sync`).
- Spec "A line in the log" says the check "says how the owner can answer", and Risks relies on that message. No decision says what `gate-verdicts.cjs` prints, or that `verify`'s `reason` reaches the FAIL line. CON-310 asks for the why and what to do.
- D1 says no plugin update is needed, but tasks 1.1 and 3.4 change `record.js`, which is plugin code. A copy install gets those changes only with an update.
