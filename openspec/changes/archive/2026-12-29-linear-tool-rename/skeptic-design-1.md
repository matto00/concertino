## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- assert-cwd.sh: READY. prior-reports.sh: READY count=0. HEAD 183a72e; the only change is the untracked change dir.
- Read ticket.md, proposal.md, design.md, tasks.md, both spec deltas, core/scripts/agent-guard.cjs, lib/cli/agent-guard.js, follow-up-rules.cjs, adapters/claude-code/agents.json, the relevant parts of render.js, orchestrator.md and the render tests.
- Rendered the GitHub example (config/examples/generic.json, "kind": "github") into the scratchpad, exit 0. Its orchestrator names Linear tools at lines 383 (`get_issue`/`mcp__linear__get_issue`), 426-427 (Linear relation, `get_issue` call) and 1286 (`mcp__linear__save_issue`).
- Not verified: the "Tool shapes" section. I have no Linear tool in this session, so the live schemas were not re-read.

### Stated selection criterion
"The owner ruled `mcp-new-names`: keep the MCP tools, update names and shapes." (design.md, Context)

### Verdict: REFUTE

### Change Requests
1. The GitHub byte-identical requirement contradicts the rest of the design.
   - design.md Non-Goals says GitHub and local rendered output "stays byte-identical"; task 2.3 repeats it.
   - GitHub renders carry dead Linear names today. core/roles/orchestrator.md:341 and :385-386 are unconditional text, rendered for every provider. lib/cli/render.js `standaloneTicket` gives `github` (without a follow-up policy) the same `linearGithubWording` as linear, which names `mcp__linear__save_issue`.
   - Task 2.2 removes the literal names in orchestrator.md, and the delta spec says no core role file names a Linear MCP tool and that rendered role text takes names from the module. Changing those lines changes GitHub and local output, and renaming the standalone wording changes GitHub output.
   - test/scripts/standalone-triage-render.test.sh:87 asserts the GitHub bullet names `mcp__linear__save_issue`; test/scripts/follow-up-policy-render.test.sh:154 does the same for the non-policy case.
   An implementer must pick: keep a dead literal in render.js for GitHub (against Decision 1 and the spec), or change GitHub output (against the Non-Goal). Decide and write it down in design.md and tasks.md: what each of the three places renders for linear, github and local, and what those two tests assert afterwards. If GitHub keeps legacy text on purpose, say so and carve it out of the spec requirement. If it changes, narrow the Non-Goal and task 2.3 to name the lines that are allowed to differ. Also check that the followup-triage delta ("unchanged from before") still matches the choice.
2. The start-of-run check does not cover a resumed run. Decision 4 and the delta spec place it "before the first ticket fetch and before any branch or worktree exists". A run resumed from workflow-state.md has neither moment (render.js `followUpResume` notes that a resume skips the Setup scripts), so after a rename it would be found late again, which the ticket's second criterion rules out. State that the tool check also runs on resume, in text that renders whether or not a follow-up policy is set, and add a spec scenario and a test for it.

### Non-blocking notes
- Decision 6: also refuse a label operation whose `type` is neither `add` nor `remove` (for example a future replace operation that would drop the parked label). "A shape that cannot be read" is only said about `remove`.
- Task 1.1: `checkGuardWiring` in lib/cli/agent-guard.js:320 has a hard-coded list of guard libs. linear-tools.cjs must be added there, and to the test fixtures that copy libs (test/support/follow-up-policy.js:43), because a missing require makes the hook exit 1, which does not refuse.
- Task 3.2: doctor's `lacking` check needs concrete sample tool names (server `linear`, the claude.ai name and a UUID) once the matcher is a regex.
