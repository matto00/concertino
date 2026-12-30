## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- `assert-cwd.sh` returned `READY`; HEAD is a1b9eefff8f04db9da371cd28d6e0d9ebbba3ad3; only the change directory is untracked.
- `prior-reports.sh ... skeptic-design` returned `READY count=1`; read `skeptic-design-1.md` in full from that output.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the four spec deltas, `workflow-state.md`, and the ticket format spec.
- `lib/cli/emit.js`: `writeMarked` overwrites; `.concertino/laws` is the precedent for a rendered file under `.concertino/`. `core/scripts/setup-worktree.sh` copies manifest-listed paths into a worktree. `lib/cli/sync.js` exits 1 after the render when `noteProblem` recorded a file.
- Word counts, measured: orchestrator.md 22588; Placement 46; new binding paragraph 48; replaced sentence 16 to 10. Net -4, so decision 7's "does not rise" holds.
- `render.js` standaloneTicket policy text, skill section 17, the canonical `follow-up-policy` requirements and `lib/ui/tickets/local.js` (priority 0-4) against the design's claims.
- helio's `linear-create-ticket.md` (the source of the priority rules), read only.

### Stated selection criterion
design.md Goals: "one definition, rendered per provider and policy; follow-up filing that points to it without losing a rule; a shorter orchestrator." Decision 3: "using it would give a project its own copy of the definition, which is the problem this ticket removes."

### Prior change requests
- skeptic-design-1.md #1, argument "the hand-written case loses every follow-up filing rule": "**Decisions 4 and 5 together lose every follow-up filing rule in the hand-written case.** [...] In that project the newly rendered orchestrator tells the agent to follow a user's file that has no such section: no `origin_kind`/`origin_ticket` lines, no label, no relation, no policy `labels`/`check`." — RESOLVED (decision 1 writes `.concertino/ticket.md`, a path sync owns; decision 5 points the orchestrator there; decision 4 still writes it in the hand-written case; spec scenario "Filing rules survive a hand-written command").
- skeptic-design-1.md #1, argument on section 17: "Section 17 of the skill points at the same file." — RESOLVED (decision 6 closing paragraph: a driver reads `.concertino/ticket.md`).
- skeptic-design-1.md #1, argument on the non-zero exit: "A non-zero sync exit does not stop the next run from using the rendered orchestrator, and \"Risks / Trade-offs\" does not mention this." — RESOLVED (no longer applies: the rendered orchestrator no longer points at the hand-written file, so a later run is unaffected).
- skeptic-design-1.md #1, required action: "decide and write down what the Claude Code orchestrator (and `diff`, which composes the same text, and section 17) says when the destination is not concertino's. [...] Add a spec scenario and a task test asserting that after syncing over a hand-written file, the rendered filing step still carries the origin lines and, with a policy, the `labels` and `check` commands." — RESOLVED (same text in every case, pointing at the sync-owned path; scenario present; task 3.1a).

The round 1 non-blocking notes are also addressed: word count (decision 7), per-render measurement (decision 7), priority and title rules (decision 2), origin lines outside the notes block (decision 2), "The rest of the ticket" wording (decision 7).

### Criterion drift
Unchanged. The Goals line and the decision 3 sentence read as round 1 recorded them.

### Verdict: REFUTE

### Change Requests
1. **The priority rules added this round would stop agent follow-ups from being parked.** Decision 2 states wording rules with no limit on which tickets they cover: "should", "need to", "important" -> High; "improve", "enhance" -> Medium; unclear -> Medium. The spec delta `ticket-definition` ("The definition keeps the filing rules") makes it a SHALL, again for every ticket. The same file holds "Follow-ups from a run", and decision 5 tells the orchestrator to read it before filing. Suggested follow-ups are commonly worded "should ..." or "improve ...", and one with no urgency wording is "unclear". So a filer applying the definition gets Medium or High, and `follow-up-policy.cjs` parks only `parkPriorities` (default `none`, `low`). The parked label would almost never be applied. Today the filing text only says to decide the priority first (`render.js` policy text; skill section 17), and the script states "There is no default". The source command's wording rules were written for a person's free-form description. The driver constraint is that the follow-up rules scripts and the guard rely on are all kept.
   Required: state in decision 2 and in the spec delta how the priority of a follow-up from a run is set. For example: the wording rules and the Medium default apply to a ticket filed from a person's description; for a follow-up from a run the filer judges priority from the effect of the finding, not from the suggestion's wording, with no Medium default, so a minor finding is Low and is parked. If the intent is instead that the rules do apply to follow-ups, say that and say that it changes what gets parked. Add the matching scenario.

### Non-blocking notes
- `.concertino/ticket.md` is the command body, so it carries the input section (`$ARGUMENTS`), the questions and the epic confirmation. Have "Follow-ups from a run" say it needs no input, asks no questions and needs no epic confirmation, so an orchestrator reading the file does not stop to ask.
- Section 17 on a project not re-synced since this change finds no `.concertino/ticket.md`. One clause ("missing: run `concertino sync`") covers it.
- The Codex and OpenCode rendered prompts grow by about 40 words (binding paragraph added, Placement kept). The design discloses it; include it in the before/after report, since the driver constraint is that the prompt does not get longer.
- Local `blockedBy` frontmatter is a new key; `lib/ui/tickets/local.js` does not read it. Harmless, but nothing enforces it yet.
- `proposal.md` and the heading of decision 5 say "point to the command"; the decision body and spec say `.concertino/ticket.md`.
