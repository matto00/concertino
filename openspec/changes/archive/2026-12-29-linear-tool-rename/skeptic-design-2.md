## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- assert-cwd.sh: READY. prior-reports.sh: READY count=1; skeptic-design-1.md read in full. HEAD 183a72e9eaf5; the only change is the untracked change dir.
- Read ticket.md, proposal.md, design.md, tasks.md, both spec deltas, workflow-state.md.
- `git grep` of Linear tool names outside openspec, .claude and node_modules. In core/roles only orchestrator.md:341 and :385-386 name Linear for every provider. render.js:187 and :284 are the other sources. Decision 9 covers all three places.
- Read render.js ticketProvider / followUpResume / standaloneTicket, orchestrator.md Workflow State and Address-Failure sections, agent-guard.cjs, the render tests named by decision 9, the followup-triage main spec.
- opencode is installed (/usr/bin/opencode). Its bundle has no run-time evidence here of an `mcp__` prefix for MCP tools; I did not run it. The naming claim in change request 1 rests on OpenCode's documented `<server>_<tool>` naming.
- Not verified: the "Tool shapes" section (no Linear tool in this session).

### Stated selection criterion
"The owner ruled `mcp-new-names`: keep the MCP tools, update names and shapes." (design.md, Context)

### Prior change requests
- skeptic-design-1.md #1: "The GitHub byte-identical requirement contradicts the rest of the design. [...]" Arguments:
  - "design.md Non-Goals says GitHub and local rendered output 'stays byte-identical'; task 2.3 repeats it." RESOLVED: Non-Goals now allows the differences of decision 9, and task 2.3 says the same.
  - "GitHub renders carry dead Linear names today [...] orchestrator.md:341 and :385-386 [...] `standaloneTicket`" RESOLVED: decision 9 lists all three places.
  - "Decide and write it down in design.md and tasks.md: what each of the three places renders for linear, github and local" RESOLVED: decision 9 bullets.
  - "what those two tests assert afterwards" RESOLVED: decision 9, last paragraph, and task 2.3 (github asserts `gh issue create` and no `mcp__linear__`).
  - "check that the followup-triage delta ('unchanged from before') still matches the choice" RESOLVED: the delta now says `CreateIssue` on Linear, `gh issue create` on GitHub, and "unchanged from before" is gone.
- skeptic-design-1.md #2: "The start-of-run check does not cover a resumed run. [...] State that the tool check also runs on resume, in text that renders whether or not a follow-up policy is set, and add a spec scenario and a test for it." RESOLVED: decision 4 (`{{block:ticketToolCheckResume}}`, independent of the policy), spec scenario "A run is resumed", task 2.4 with a test.

### Criterion drift
Unchanged, verbatim.

### Verdict: REFUTE

### Change Requests
1. The new hard stop is defined against tool names that not every harness or connector uses. render.js `ticketProvider` renders the same text for Claude Code, Codex and OpenCode. Decision 4 and the delta spec say the orchestrator confirms "each tool named in the module is among its tools" and hard-stops otherwise; the module's names are `mcp__linear__<tool>` (spec scenario "A read-only role gets no write tool"). OpenCode names MCP tools `<server>_<tool>` (`linear_RetrieveEntities`), with no `mcp__` prefix, and a claude.ai connector gives `mcp__claude_ai_Linear__<tool>` or a UUID prefix (design decision 5 already knows this, for the guard). Today the literal prefix is only a hint and a model can use the tool it has. With "a missing tool is a hard stop", a literal reading stops every OpenCode Linear run, and two implementers can write the check two ways. Say in decision 4, the delta spec and tasks how a tool counts as present: for example, the Codex and OpenCode text matches by tool name on the Linear server whatever prefix the harness gives it, while Claude Code, whose sub-agent tool lists are exact, requires `mcp__linear__<tool>`; or one prefix-tolerant rule with the reason why it is safe on Claude Code. State what the resume check and the sub-agent `BLOCKER` text use too, and add a test on the rendered .opencode and .codex text.

### Non-blocking notes
- followup-triage delta says "via that provider's MCP tool (... or `gh issue create` on GitHub)"; `gh` is not an MCP tool. Say "that provider's create action".
- Decision 4 lists the address-failure entry point under resume, but the `followUpResume` position is in "Workflow State", worded for `workflow-state.md`. The address-failure branch that rebuilds the state from evidence reads no existing file; word the block so it covers that branch.
