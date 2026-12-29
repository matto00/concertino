## Context

The owner ruled `mcp-new-names`: keep the MCP tools, update names and shapes. CON-323 is in flight and edits some of the same files, so edits there stay small and local. `stack.sh`, `lib/stack.cjs` and `check-merge-readiness.sh` (core and rendered copies) must not be edited.

## Goals / Non-Goals

**Goals:** the four Done-when points of the ticket (the fourth, reading through a script, is settled as no).

**Non-Goals:** ticket access through a script; a `LINEAR_API_KEY` requirement; other GitHub or local provider changes (their rendered output differs only in the places of decision 9); judging label merges or deletions in the guard.

## Tool shapes (read from the live server's schemas on 2026-12-29)

- `RetrieveEntities`: `{entities:[{type:"Issue", id:"CON-1"}], selectByType:{Issue:{...}}}`. `id` accepts the identifier or UUID; at most 10. Without `selectByType` only a summary (no description) comes back; unknown fields are rejected. Accepted fields: `identifier`, `title`, `description`, `priority`, `status`, `labels`, `comments:{select:{body,author}}`, `parentIssue`, `subIssues` (windowed: `{page, items}`), `relations`. The answer carries the UUID as `id`; `priority` and `status` are name strings; `labels` is `[{id,name}]`.
- `UpdateIssue`: `{issue:{id:UUID}, state:{name}|{type}, labels:[{type:"add"|"remove", labels:[{name}|{id}]} | {type, ids:[UUID]}], priority, parent:{id}|null, issueRelations}`.
- `BulkUpdateIssue`: `{issues:[{id}] (1-100), labels, parent, priority, state, ...}`; same label operations as `UpdateIssue`.
- `CreateIssue`: only `title` required; `team:{key}`, `description`, `labels:[{name}|{id}]`, `priority` (0-4, `{value}` or `{type:"No priority"|"Urgent"|"High"|"Medium"|"Low"}`), `parent:{id}`, `project:{id}`, `relationships:[{isRelatedTo:UUID}]`.
- `PostComment`: `{target:{type:"Issue", id:UUID}, body}`.

## Decisions

1. **`core/scripts/lib/linear-tools.cjs` is the single home of the names.** It is rendered beside the guard (a consuming project has no `lib/`), and `lib/cli` requires it from there, as `follow-up-rules.cjs` already is. It exports the server name, the read and write tool names, a role-to-access table, `toolsForRole`, the filing-tool recogniser and the matcher source. `adapters/claude-code/agents.json` drops its `linear` arrays; `emit.js`, `diff.js` and `eject.js` compose the tool list through one helper. Role files hold no `mcp__` Linear name; they use `{{block:...}}` text produced by `render.js` from the module.
2. **Access.** Orchestrator: `RetrieveEntities`, `UpdateIssue`, `PostComment`, `CreateIssue`. Evaluator, skeptic, auditor: `RetrieveEntities`. Executor: none. `BulkUpdateIssue` and `list_issue_statuses` replacements are granted to nobody (`state:{name}` needs no status list).
3. **Rendered instructions carry the shapes.** A renamed tool with a new shape is useless if the prompt only swaps names. The orchestrator block states the read selection, that writes take the UUID from the read, and the set-status and comment shapes. A new `{{block:ticketRead}}` (empty for GitHub and local, so their evaluator, skeptic and auditor files are byte-identical) gives evaluator, skeptic and auditor the read call. The Setup step that looked at parent/epic siblings selects `parentIssue`, `subIssues`, `relations`.
4. **Start-of-run check is an instruction.** Before the first fetch the orchestrator confirms each tool named in the module is present (loading deferred ones) and that the read succeeds. **When a tool counts as present** depends on the harness, and the one rendered text states both rules: on Claude Code it must be exactly `mcp__linear__<tool>`, because the other roles are given only those exact names, so a same-named tool under a connector prefix does not help them; on Codex and OpenCode, whose roles are not limited to listed names, a tool of that name on the Linear server counts under any prefix (OpenCode names it `linear_<tool>`). The resume check and the sub-agent `BLOCKER` text use the same rule. A missing tool or rejected call is a hard stop that names the tool, before any branch or worktree; a ticket text supplied by the caller does not replace it. **It also runs on every resume** (a run resumed from `workflow-state.md`, a cold respawn, and the address-failure entry point including the branch that rebuilds that file from evidence; the block is worded to cover all of them), before anything else: a resume has no fetch or worktree creation to hang it on. The resume text is its own `{{block:ticketToolCheckResume}}`, rendered for every Linear project whether or not a follow-up policy is set. Sub-agents return `BLOCKER` naming the tool if they need the read and cannot do it. The write tools' input shapes are only exercised when used. No mechanical check without a key exists: nothing outside a model session can list an MCP server's tools.
5. **Guard recognition.** A filing tool is `mcp__<server>__<tool>` where `<server>` contains `linear` (any case) or is a UUID (the claude.ai connector prefix), and `<tool>` is `CreateIssue`, `UpdateIssue`, `BulkUpdateIssue` or the legacy `save_issue`. Other servers' tools of the same name are not matched. A UUID server that is not Linear would be judged, but the rules refuse only calls that carry this project's policy labels or the `origin_kind: followup` line, or that create with or remove labels by id.
6. **Guard rules for the new shapes** (only with a follow-up policy, as today). Create: same rules as `save_issue` create, reading `labels` as `[{name}]`, `parent`, and the three priority forms; any `CreateIssue` with a label given by id (with or without a name beside it), follow-up or not, cannot be judged, because the id may be a policy label, and is refused with the route "send labels by name", as a remove by id is. This also refuses an ordinary ticket that uses label ids, only in a project with a follow-up policy; that is accepted. Follow-up detection reads every label that has a name. Update and bulk update: a `remove` operation naming the parked label (or a near miss) is refused; a `remove` by ids, by label `{id}`, or in a shape that cannot be read is refused with the route "remove by name". A label operation whose `type` is neither `add` nor `remove` is refused too. The legacy `save_issue` rules are unchanged.
7. **Matcher.** The Claude Code docs say a matcher with regex characters is an unanchored JavaScript regex. With filing on, the matcher becomes `^(Bash|Monitor|Read|Grep)$|^<filing regex>$`, built from the module. With filing off it is unchanged.
8. **Checked-in copies** under `scripts/concertino/` are updated by the repo's own rendering rule, only for the scripts this change touches.

9. **GitHub and local renders stop naming Linear tools.** Three unconditional places name them for every provider today, which is the same defect. What each renders afterwards:
   - `orchestrator.md` step 1, labels sentence (`{{block:ticketLabels}}`): linear, "the read above returns `labels`"; github, "`mcp__github__get_issue` already returns these"; local, "the ticket file's frontmatter holds them".
   - `orchestrator.md` Setup sibling-collision bullet (`{{block:siblingScope}}`): linear, the `parentIssue`/`subIssues`/`relations` read; github, the issues the body or its milestone links; local, the tickets the file references. No Linear mention for github or local.
   - `standaloneTicket` without a follow-up policy: linear, `CreateIssue`; github, `gh issue create` (with `--label` when `followUpLabel` is set) and the same provenance lines and `ticket.filed` event; local, unchanged.
   `standalone-triage-render.test.sh` and `follow-up-policy-render.test.sh` change their github assertions to `gh issue create` and no `mcp__linear__`.

The "no literal names" rule covers `core/roles` and `adapters/claude-code/agents.json`; `command.md` line 54 gives `mcp__linear__*` as an example of a provider's tools and names no tool, so it stays.

## Risks / Trade-offs

- The next rename breaks access again; the start-of-run check reports it, the module makes the fix one file, but the call shapes in `render.js` text must be updated too. Accepted by the owner's ruling.
- The check is only as good as the model following it.
- A Linear server registered under a name without `linear` and not a UUID is not seen by the guard, and rendered tool lists assume the server name `linear` (as before).
- Not caught by the guard: `MergeIssueLabels`, `DeleteIssueLabel`, templates, automations. Documented.
