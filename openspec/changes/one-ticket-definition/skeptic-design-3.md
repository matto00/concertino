## Skeptic Report — design gate (round 3, skeptic-design-3.md)

### What I verified (with evidence)
- `assert-cwd.sh` returned `READY`; HEAD is a1b9eefff8f04db9da371cd28d6e0d9ebbba3ad3; `git status --short` shows only the change directory.
- `prior-reports.sh ... skeptic-design` returned `READY count=2`; both reports read in full from that output.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the four spec deltas, `workflow-state.md`, and the ticket format spec.
- `lib/cli/render.js` `standaloneTicket` (all providers, with and without policy) and skill section 17, rule by rule against the decision 6 table: each filing rule has a stated destination.
- `follow-up-rules.cjs` (`labelsFor`, default `parkPriorities` none and low) and `follow-up-policy.cjs` `check`: the follow-up priority scale in decision 2 parks what the scripts park today.
- Canonical `follow-up-policy`, `followup-triage` and `ticket-provenance` requirements against the deltas: no conflict found.
- helio's `linear-create-ticket.md` (read only): duplicate check, question limit, origin classes, epic confirmation, priority words, title rule and read-back are carried.
- `wc -w core/roles/orchestrator.md` = 22588, matching decision 7.

No tests were run; this is a design gate.

### Stated selection criterion
design.md Goals: "one definition, rendered per provider and policy; follow-up filing that points to it without losing a rule; a shorter orchestrator." Decision 3: "using it would give a project its own copy of the definition, which is the problem this ticket removes."

### Prior change requests
- skeptic-design-1.md #1, "the hand-written case loses every follow-up filing rule": "**Decisions 4 and 5 together lose every follow-up filing rule in the hand-written case.** [...] In that project the newly rendered orchestrator tells the agent to follow a user's file that has no such section: no `origin_kind`/`origin_ticket` lines, no label, no relation, no policy `labels`/`check`." — RESOLVED (decisions 1, 4 and 5: the pointer is the sync-owned `.concertino/ticket.md`, still written over a hand-written command).
- skeptic-design-1.md #1, section 17: "Section 17 of the skill points at the same file." — RESOLVED (decision 6: section 17 reads `.concertino/ticket.md`).
- skeptic-design-1.md #1, non-zero exit: "A non-zero sync exit does not stop the next run from using the rendered orchestrator, and \"Risks / Trade-offs\" does not mention this." — RESOLVED (no longer applies: the rendered orchestrator does not point at the hand-written file).
- skeptic-design-1.md #1, required action: "decide and write down what the Claude Code orchestrator (and `diff`, which composes the same text, and section 17) says when the destination is not concertino's. [...] Add a spec scenario and a task test" — RESOLVED (same pointer in every case; spec scenario "Filing rules survive a hand-written command"; task 3.1a).
- skeptic-design-2.md #1: "**The priority rules added this round would stop agent follow-ups from being parked.** [...] Required: state in decision 2 and in the spec delta how the priority of a follow-up from a run is set. [...] Add the matching scenario." — RESOLVED (decision 2: a follow-up from a run is judged by effect, with no Medium default, minor being Low or none; the wording rules are limited to a ticket filed from a person's description; the `ticket-definition` requirement says the same; scenario "A minor follow-up is not raised by its wording").

The round 2 non-blocking notes are addressed: the follow-up path asks nothing (decision 2 and the spec), section 17 covers a missing file (decision 6), the prompt growth is reported per render (decision 7), and the proposal and decision 5 name `.concertino/ticket.md`.

### Criterion drift
Unchanged. The Goals line and the decision 3 sentence read as rounds 1 and 2 recorded them.

### Verdict: CONFIRM

### Non-blocking notes
- A scope addition filed by an agent or driver from a run is grouped under "filed from a person's description", so its priority would come from wording with a Medium default. The policy does not apply to it, so parking is unaffected. Consider saying "judge by effect" for anything filed from a run.
- The scope-addition label has no config key (helio's is its own name). The core text should say "the project's scope-addition label, if it has one; invent none".
- The `under 1300 words` limit covers format, three examples, filing steps and the policy text. Measure the Linear-with-policy variant, which is the largest.
- Local `blockedBy` frontmatter is still read by nothing (noted in round 2).
