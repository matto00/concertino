## Context

The format is set by `docs/superpowers/specs/2026-12-28-ticket-format-design.md` (approved in outline). It is the source for the parts and the four rules. Today the follow-up filing rules are written twice: `lib/cli/render.js` (`standaloneTicket` block) and section 17 of the fleet-driver skill. `sync` renders commands only from `adapters/claude-code/`, and `writeMarked` overwrites whatever is at the destination.

## Goals / Non-Goals

**Goals:** one definition, rendered per provider and policy; follow-up filing that points to it without losing a rule; a shorter orchestrator.

**Non-Goals:** `concertino ticket check` (CON-336); Codex or OpenCode renders of the command (CON-330); the reviewer roles' wording; the dashboard's ticket-draft screen; rewriting tickets.

## Decisions

### 1. Source and name

Source `core/commands/ticket.md`. When `claude-code` is a harness, one rendered body is written twice: to `.claude/commands/concertino-ticket.md` (with command frontmatter; `/concertino-ticket <free-form description>`) and to `.concertino/ticket.md`. The second path is sync's own directory (like `.concertino/laws/`, and copied into worktrees through the render manifest), so it is always current. Agents and the skill point there, never at the command, which a project may have written by hand (decision 4). Provider and policy text is built in a new `lib/cli/ticket-command.js` (keeps `render.js` edits small; CON-330 is in that file), which substitutes its own placeholders and then calls `renderBody`. `emit.js` writes it, `diff.js` compares it, `doctor.js` lists it with the deliver command.

### 2. What the command says

Order: input; the format (part table, fixed part names, `none` as a value); the four rules; three invented examples (feature, bug, mechanical); filing steps (scope, duplicate check, questions, origin, epic confirmation, priority, create, read back); "Follow-ups from a run"; the project's own ticket rules. Keep it short: under 1300 words in every variant.

There are two priority rules, and the definition says which applies where.

A follow-up filed from a run (by the orchestrator or a driver): the filer judges the priority from the EFFECT of the finding if nobody does it, never from the wording of the suggestion, and there is NO Medium default. Urgent or High: data loss, a security hole, or use is broken or blocked. Medium: a real defect or risk that someone will hit. Low or none: polish, cleanup, a nice-to-have, a minor finding. With a follow-up policy, Low and none are therefore parked as they are today (`parkPriorities`), and a bug is still never parked (`neverParkLabels`).

A ticket filed from a person's description (original work, scope addition, or a follow-up the person describes), kept from the source: "broken", "can't use", "critical", "blocking", "urgent" -> Urgent; "should", "need to", "important" -> High; "would be nice", "improve", "enhance" -> Medium; "someday", "low priority", "minor" -> Low; unclear -> Medium. Linear takes the number; a local file takes frontmatter `priority: 1-4`; GitHub has no priority field, so state it in the summary (and pass it to the policy script when there is one) and invent no label. The title is at most 80 characters and names the outcome; it is separate from the body's first line.

On Linear and GitHub the `origin_kind` and `origin_ticket` lines go in the body after the parts and BEFORE the Agent notes block, never inside it: reports read them, and the block is non-binding and may be stale.

Fixed part forms, so a script can check them: an unheaded first line; `**Why:**`; `**Done when**` + list; `**Must not**` + list (optional); `**Decide:** none` or the question and who settles it; `**Surfaces:** none` or names; `**Check:**` (mechanical work only); the notes block titled `Agent notes (as of <sha>, may be stale)`. The notes block is `>>> ...` `>>>` on Linear, `<details><summary>...</summary>` on GitHub, and a last `## ...` section in a local file.

Surfaces names: auth and permissions, untrusted input, secrets, migrations, data deletion, breaking or externally used contracts, CI and merge rules (from the scaled-delivery design), or `none`.

Blockers and origins are relations and labels, not prose. Linear: `relationships`. GitHub has none here: a `Blocked by: #<n>` line. Local: frontmatter `blockedBy: [<ID>]`.

"Follow-ups from a run" also says that this path takes no input argument, asks no questions and needs no epic confirmation (the owner's `standalone` answer or the driver's own decision is the confirmation), so an agent reading the file does not stop to ask.

### 3. Project rules: `canonicalDocs`, not a role override

`.concertino/roles/<role>.md` REPLACES a role body, so using it would give a project its own copy of the definition, which is the problem this ticket removes. `canonicalDocs` is the existing ADDITIVE way to give a prompt a project's rules. So `ticket` becomes an accepted `bindTo` value (`config.js`, schema), rendered at `{{block:docsTicket}}` in the command. `validate` warns when a doc is bound to `ticket` and `claude-code` is not a harness (nothing would render). Helio's placement rules move there under HEL-2325.

### 4. A hand-written command is not overwritten

If `.claude/commands/concertino-ticket.md` exists without a `concertino:sync` marker, `sync` leaves it, warns through the existing `noteProblem` channel (CON-261; the render completes and exits non-zero, the precedent for a hand-written file at a path sync owns), and does not list it in the render manifest (nor carry it over from an earlier manifest). `diff` says sync would leave it. `.concertino/ticket.md` is still written, so the orchestrator's and the skill's pointer still reach every filing rule. Only the new command gets this: it has no older unmarked renders. Helio's `linear-create-ticket.md` has another name and is not touched.

### 5. Orchestrator filing points to the definition

For the `claude-code` render, `standaloneTicket` becomes: file with the provider's create action (named: `mcp__linear__CreateIssue`, or `gh issue create`, or a new local file) as `.concertino/ticket.md` says; read that file first; its "Follow-ups from a run" section, origin `$TICKET_ID`; then the existing `ticket.filed` emit, unchanged. The Codex and OpenCode renders keep today's text: they get no command, and CON-330 removes them.

The **Placement** paragraph moves out of `core/roles/orchestrator.md` into the command (and stays appended to the Codex/OpenCode block text).

### 6. Where each follow-up filing rule lives afterwards

| Rule (orchestrator block and skill section 17) | Afterwards |
| --- | --- |
| `origin_kind: followup` and `origin_ticket: <ID>` in the description (frontmatter for local) | command |
| Legal `origin_kind` values are those `emit-event.sh` enforces; invent none | command |
| Label, link and parent on the same create call, not afterwards | command |
| Linear link: `relationships: [{"isRelatedTo": "<origin UUID>"}]`; team key; labels by name | command (linear) |
| Follow-up label is `ticketProvider.followUpLabel`; unset: invent none, say so in the summary | command |
| Policy: fix priority first, run `follow-up-policy.cjs labels priority=... labels='[...]'`, file exactly those | command (policy) |
| Priority number 0 none, 1 urgent, 2 high, 3 medium, 4 low; no parent; placement ladder, say which rung; no documented ladder: leave the project unset | command |
| Read back with `follow-up-policy.cjs check` (GitHub: `check "#<n>" priority=<word>`, number only, quoted); on FAIL correct and rerun; never remove the parked label, report it | command (policy) |
| Low or no priority is parked, bug or Medium and above is not; the guard knows only Claude Code tool names, so `check` is yours | command (policy) |
| GitHub: `gh issue create`, `--body-file`, single-quoted title, CSV quotes for a comma in a label, link origin as `#<n>`, no parent, no relation, no priority field | command (github) |
| Local: `next-ticket-id.sh tickets/ "<prefix>"`, frontmatter `title`, `state: backlog`, `labels: [...]` | command (local) |
| Follow-up versus scope addition: the AC test; scope addition gets the epic parent, `blocks`, the scope-addition label | command |
| Read every filed ticket back; a missing label may be silently dropped | command |
| Note the new id in the summary; no re-planning; `ticket.filed` emit with `suggested_by`, `ORIGIN_REPO`, `triage` | stays in the orchestrator block |
| Dispatch check before every dispatch (skill, its own section) | unchanged |

Section 17 keeps its reason for existing (short) and says a driver files follow-ups by reading `.concertino/ticket.md` (the text of `/concertino-ticket`; if it is missing, run `concertino sync`) first. "command" in the table means that rendered definition, at both its paths.

### 7. What planning treats as binding, and older tickets

One short paragraph in Phase 1 step 2 of `core/roles/orchestrator.md`, with this text:

> Only `Done when` (the acceptance criteria) and `Must not` bind the plan. Older tickets: acceptance criteria read as `Done when` (none: the stated outcome), out-of-scope and must-not lines as `Must not`. The rest of the ticket, `Agent notes` included, is not binding. An open `Decide` is an `ESCALATION`.

It is about 49 words; the Placement paragraph that leaves is 46. The difference is paid in the same step: "Acceptance criteria and any other content go in their own subsequent `##` sections, after the description." becomes "Anything else goes in its own `##` sections after it." No other orchestrator text changes. `core/roles/orchestrator.md` (22588 words at a1b9eef) must not rise. The rendered prompts are measured and reported per render: the Claude Code one shrinks; the Codex and OpenCode ones keep the inline filing text and Placement and so grow by about the paragraph, until CON-330 removes them.

### 8. Search tool name

The duplicate check on Linear needs a search tool. Add `SEARCH_TOOL = 'SearchEntities'` to `core/scripts/lib/linear-tools.cjs`, outside `TOOLS`/`ROLE_ACCESS`, so no agent's tool list changes. A run's orchestrator has no search tool: the command says to check duplicates where a search tool exists, and otherwise to say in the summary that none was run.

## Risks / Trade-offs

- [The definition is rendered to two files] -> one rendered string written twice; a test compares the bodies.
- [The orchestrator skips reading the command] -> the pointer orders the read before filing; with a policy, the agent guard still refuses wrong labels or a parent on Linear.
- [A hand-written `concertino-ticket.md` makes every sync exit non-zero] -> the message says how to clear it: rename the file.
- [Live lanes edit the same files] -> small, separate hunks; new logic in new files.

## Migration Plan

Additive. A project gets the command on its next `sync`. Rollback is a revert.
