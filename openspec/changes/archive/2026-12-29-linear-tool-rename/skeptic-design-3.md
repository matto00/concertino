## Skeptic Report — design gate (round 3, skeptic-design-3.md)

### What I verified (with evidence)
- assert-cwd.sh: READY. prior-reports.sh: READY count=2, both read in full. HEAD 183a72e9eaf5da07370bf50ff699971992eaa6d7; `git status` shows only the untracked change dir.
- Read ticket.md, proposal.md, design.md, tasks.md, both spec deltas, workflow-state.md.
- `git grep` for Linear tool names outside openspec and .claude: the role-text and adapter sources are agents.json, orchestrator.md:341 and :385, render.js:187/249/280/284, agent-guard.cjs:35 and lib/cli/agent-guard.js:27. All are covered by tasks 1.2, 2.1, 2.2, 3.1, 3.2.
- lib/cli/emit.js `opencodePermission` only denies `edit`, and adapters/codex/agent.toml.tmpl lists no tools. This supports decision 4's claim that Codex and OpenCode roles are not limited to listed tool names. Claude Code sub-agents do get exact lists (adapters/claude-code/agents.json, emit.js:36-39).
- Read orchestrator.md Workflow State and Address-Failure sections and render.js `followUpResume`.
- Not verified: the "Tool shapes" section (no Linear tool in this session). OpenCode's `<server>_<tool>` naming was not observed at run time.
- No tests run; nothing is implemented yet.

### Stated selection criterion
"The owner ruled `mcp-new-names`: keep the MCP tools, update names and shapes." (design.md, Context)

### Prior change requests
- skeptic-design-1.md #1 and #2, verbatim:

> 1. The GitHub byte-identical requirement contradicts the rest of the design.
>    - design.md Non-Goals says GitHub and local rendered output "stays byte-identical"; task 2.3 repeats it.
>    - GitHub renders carry dead Linear names today. core/roles/orchestrator.md:341 and :385-386 are unconditional text, rendered for every provider. lib/cli/render.js `standaloneTicket` gives `github` (without a follow-up policy) the same `linearGithubWording` as linear, which names `mcp__linear__save_issue`.
>    - Task 2.2 removes the literal names in orchestrator.md, and the delta spec says no core role file names a Linear MCP tool and that rendered role text takes names from the module. Changing those lines changes GitHub and local output, and renaming the standalone wording changes GitHub output.
>    - test/scripts/standalone-triage-render.test.sh:87 asserts the GitHub bullet names `mcp__linear__save_issue`; test/scripts/follow-up-policy-render.test.sh:154 does the same for the non-policy case.
>    An implementer must pick: keep a dead literal in render.js for GitHub (against Decision 1 and the spec), or change GitHub output (against the Non-Goal). Decide and write it down in design.md and tasks.md: what each of the three places renders for linear, github and local, and what those two tests assert afterwards. If GitHub keeps legacy text on purpose, say so and carve it out of the spec requirement. If it changes, narrow the Non-Goal and task 2.3 to name the lines that are allowed to differ. Also check that the followup-triage delta ("unchanged from before") still matches the choice.
> 2. The start-of-run check does not cover a resumed run. Decision 4 and the delta spec place it "before the first ticket fetch and before any branch or worktree exists". A run resumed from workflow-state.md has neither moment (render.js `followUpResume` notes that a resume skips the Setup scripts), so after a rename it would be found late again, which the ticket's second criterion rules out. State that the tool check also runs on resume, in text that renders whether or not a follow-up policy is set, and add a spec scenario and a test for it.

  #1, argument by argument:
  - Non-Goals and task 2.3 say GitHub/local output stays byte-identical: RESOLVED (Non-Goals now allows the differences of decision 9; task 2.3 says the same).
  - GitHub renders carry dead Linear names at orchestrator.md:341, :385-386 and `standaloneTicket`: RESOLVED (decision 9 covers all three).
  - Decide what each place renders for linear, github and local: RESOLVED (decision 9 bullets).
  - What the two tests assert afterwards: RESOLVED (decision 9 last paragraph; task 2.3).
  - The followup-triage delta must match: RESOLVED (delta says `CreateIssue` on Linear, `gh issue create` on GitHub; "unchanged from before" is gone).

  #2: RESOLVED (decision 4 `{{block:ticketToolCheckResume}}`, independent of the policy; spec scenario "A run is resumed"; task 2.4 with a test).

- skeptic-design-2.md #1, verbatim:

> 1. The new hard stop is defined against tool names that not every harness or connector uses. render.js `ticketProvider` renders the same text for Claude Code, Codex and OpenCode. Decision 4 and the delta spec say the orchestrator confirms "each tool named in the module is among its tools" and hard-stops otherwise; the module's names are `mcp__linear__<tool>` (spec scenario "A read-only role gets no write tool"). OpenCode names MCP tools `<server>_<tool>` (`linear_RetrieveEntities`), with no `mcp__` prefix, and a claude.ai connector gives `mcp__claude_ai_Linear__<tool>` or a UUID prefix (design decision 5 already knows this, for the guard). Today the literal prefix is only a hint and a model can use the tool it has. With "a missing tool is a hard stop", a literal reading stops every OpenCode Linear run, and two implementers can write the check two ways. Say in decision 4, the delta spec and tasks how a tool counts as present: for example, the Codex and OpenCode text matches by tool name on the Linear server whatever prefix the harness gives it, while Claude Code, whose sub-agent tool lists are exact, requires `mcp__linear__<tool>`; or one prefix-tolerant rule with the reason why it is safe on Claude Code. State what the resume check and the sub-agent `BLOCKER` text use too, and add a test on the rendered .opencode and .codex text.

  Argument by argument:
  - The literal `mcp__linear__` rule would stop OpenCode and connector-prefixed runs, and two implementers could write it two ways: RESOLVED (decision 4 "When a tool counts as present": exact name on Claude Code with the reason, any prefix on the Linear server on Codex and OpenCode).
  - State it in decision 4, the delta spec and tasks: RESOLVED (decision 4; spec requirement "A missing or renamed tool..." and scenario "OpenCode names the tool without the mcp prefix"; task 2.5).
  - State what the resume check and sub-agent `BLOCKER` text use: RESOLVED (decision 4 and spec: the same rule).
  - Add a test on the rendered .opencode and .codex text: RESOLVED (task 2.5).

### Criterion drift
Unchanged, verbatim from rounds 1 and 2.

### Verdict: CONFIRM

### Non-blocking notes
- followup-triage delta still says "via that provider's MCP tool (... or `gh issue create` on GitHub)"; `gh` is not an MCP tool. Say "that provider's create action".
- The spec sentence "A render for another provider SHALL name no Linear MCP tool" should be read as covering role, agent and command text. The rendered scripts (linear-tools.cjs, agent-guard.cjs, README) carry the names for every provider. Scope the sentence and its test accordingly.
- adapters/claude-code/command.md:54 mentions `mcp__linear__*` as an example for every provider. It names no tool, but the "no literal names" test should decide on it deliberately.
- Task 2.4: word the resume block so it also covers the Address-Failure branch that rebuilds workflow-state.md, as decision 4 says. Its position in "Workflow State" alone is worded for a file read.
