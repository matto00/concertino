## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Spawn cwd: `assert-cwd.sh` returned `READY`; HEAD is a1b9eef; only the change directory is untracked.
- `prior-reports.sh ... skeptic-design` returned `READY count=0`.
- Read `ticket.md` against the live Linear CON-332 description: same Why, Done when, Must not, Decide, Surfaces and notes. The "Driver constraints" section is in `ticket.md` only.
- Read `proposal.md`, `design.md`, `tasks.md`, all four spec deltas, `docs/superpowers/specs/2026-12-28-ticket-format-design.md`, and helio's `linear-create-ticket.md` (the source).
- `lib/cli/render.js` `standaloneTicket`, skill section 17, `core/roles/orchestrator.md` (triage sub-procedure, Phase 1), `lib/cli/emit.js`, `agent-guard.js` `noteProblem`, `sync.js` exit path, `linear-tools.cjs`, `config.js` `bindTo` validation: the design's claims about today's behavior hold.
- `wc -w core/roles/orchestrator.md` = 22588, as stated. The Placement paragraph is 46 words; the binding paragraph as worded in design decision 7 is 58.
- Canonical specs for `follow-up-policy`, `followup-triage`, `ticket-provenance`: the deltas are compatible with the requirements that stay.

### Stated selection criterion
design.md Goals: "one definition, rendered per provider and policy; follow-up filing that points to it without losing a rule; a shorter orchestrator." Decision 3, for the project-rules mechanism: "using it would give a project its own copy of the definition, which is the problem this ticket removes."

### Verdict: REFUTE

### Change Requests
1. **Decisions 4 and 5 together lose every follow-up filing rule in the hand-written case.** Decision 4 leaves a hand-written `.claude/commands/concertino-ticket.md` in place and lets the rest of the render complete. Decision 5 makes the Claude Code `standaloneTicket` text a pointer to that same path ("read that file first; its 'Follow-ups from a run' section"), with the inline rules removed. In that project the newly rendered orchestrator tells the agent to follow a user's file that has no such section: no `origin_kind`/`origin_ticket` lines, no label, no relation, no policy `labels`/`check`. The ticket says `origin_kind` and `origin_ticket` must not be dropped, and the design's own goal is "without losing a rule". Section 17 of the skill points at the same file. A non-zero sync exit does not stop the next run from using the rendered orchestrator, and "Risks / Trade-offs" does not mention this.
   Required: decide and write down what the Claude Code orchestrator (and `diff`, which composes the same text, and section 17) says when the destination is not concertino's. For example, render the inline filing rules there, as for Codex/OpenCode, or render the definition somewhere sync owns. Add a spec scenario and a task test asserting that after syncing over a hand-written file, the rendered filing step still carries the origin lines and, with a policy, the `labels` and `check` commands.

### Non-blocking notes
- Word count: the binding paragraph as worded (58 words) is longer than the Placement paragraph it replaces (46), while decision 7 says no other orchestrator text changes and the count does not rise. It can be met only by writing the paragraph in about 46 words; plan for that, or allow a named trim elsewhere.
- The driver constraint is that the orchestrator prompt does not get longer. The Codex and OpenCode renders keep the block text and Placement and gain the binding paragraph, so they grow. Say so in the before/after word-count report, or measure per render.
- "Priority rules" (a ticket AC) is only named in decision 2. Say what they are: the source's inference from the description and its Medium default, and what applies on GitHub and local with no policy, which have no priority field. The source's title rule (action-oriented, at most 80 characters) is not mentioned either; keep it or say it is replaced by the first line.
- The fixed part forms do not say where the `origin_kind`/`origin_ticket` lines go on Linear and GitHub. Put them outside the Agent notes block, since reports read them and the block is described as non-binding and possibly stale.
- "Everything else, Agent notes included, may be departed from" should read "everything else in the ticket", so it is not taken to cover project standards.
