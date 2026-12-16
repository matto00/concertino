# Design: hold the follow-up policy in code

## Context

Facts checked on a2d8fd8:

- `ticketProvider.followUpLabel` only renders an instruction (`lib/cli/render.js`, block `standaloneTicket`).
- Follow-ups are filed by an agent through `mcp__linear__save_issue`. No script sees that call, but a PreToolUse hook does: the agent guard (CON-261) is already wired into `.claude/settings.json` by sync.
- The owner limited this change to Linear and GitHub (ticket.md, "Owner's scope ruling"). Local-file tickets get their own ticket; the code written for them is in this branch's history up to 73697cd.
- Every run starts with `setup-worktree.sh`. It writes `run.start`, without which `check-gate-verdicts.sh` refuses the PR and the merge. So it is the one place a run cannot go around and still deliver.
- `LINEAR_API_KEY` is an existing, documented key. `lib/ui/linear.js` reads it for the dashboard and for `validate --ticket`. `gh` is an existing login for GitHub.
- `concertino sync` runs `validate` first, and validation errors stop the sync.
- Rendered scripts run in consuming repos that do not have `lib/`, so anything they need lives in `core/scripts/`. `lib/` may require from `core/scripts/lib/` (precedent: `merge-settings.cjs`).

## Acceptance criteria map

| AC | Where |
| --- | --- |
| AC1 label choice | D2, tests in D9 |
| AC2 dispatch refused, accepted, failed lookup | D3, D4, tests in D9 |
| AC3 unset config | D1, D8, tests in D9 |
| AC4 what is not enforced | D7, copied into the PR description |
| AC5 owner merges | this run is `--no-agent-merge` |

### Every clause, and what holds it

"Row" means the row of D7 that says nothing in code holds that part.

| Clause of the ticket | Code | Row in D7 |
| --- | --- | --- |
| Low or no priority gets both labels | `labels`, guard `follow-up-filing`, `check` | no label and no `origin_kind` line; filing the guard does not see; honest priority; updates; wrong label names |
| Standalone, no parent | guard, `check` and `report parked`, all on Linear | parent on GitHub; updates |
| A bug, or Medium and above, gets `Follow-up` only | the same three; `report parked` notes a never-park label, or a priority that is not parked | honest priority or bug label; wrong label names; priority changed later |
| ... and goes through the placement ladder | none | placement ladder |
| Agents never pick up a parked ticket | `setup-worktree.sh` through `dispatch` | resume; work without setup or inside another run; order before *In Progress*; parked while running; not synced; faked environment; edited files |
| The owner takes the label off | guard `parked-label-removal` | removal the guard does not see |
| Lint, scan and length issues are fixed in the PR and not filed | CI checks, through the PR and merge scripts | findings CI does not check; filed instead of fixed |
| Work that fits in 1 or 2 rounds is fixed in the PR and not filed | `triage-followup.sh` recommends `fold-in` | filed instead of fixed; judgments |
| A monthly review replaces the stale close | `concertino report parked`; no Concertino code closes a ticket for age | the review happens, and other documents agree |
| Scope 1: settings, validated, unset is as today | `normalizePolicy` in `validate` and `sync`; it refuses the policy with the local provider | wrong label names; not synced |
| Scope 2: filing works out the labels, never a parent | `labels`, guard, `check` | as for the first two clauses |
| Scope 3: orchestrator and driver refuse and say why, no override | `setup-worktree.sh`; `dispatch` has no flag | as for "never pick up" |
| Scope 4: what a gate can check | CI checks, as above | filed instead of fixed |
| Scope 5: a way to list parked tickets | `concertino report parked` | on GitHub it reads no priority or parent |
| Agent notes: exact names, generic across trackers, no new credential, no second mechanism, driver has the refusal | D1; Linear and GitHub share one rules module; `LINEAR_API_KEY` and `gh` already exist; `followUpLabel` and `triage-followup.sh` are extended | local-file projects |
| Owner's ruling: policy with the local provider fails, and without it nothing changes there | `normalizePolicy`, and `loadPolicy` refuses a policy file of that kind; tests of D9 | local-file projects |
| AC1, AC2, AC3 | tests of D9 | none needed |
| AC4 | D7, the docs and the PR description carry one table | none needed |
| AC5 not merged by an agent | this run has no auditor; nothing in code stops a session that can call `gh` | not part of the policy; the PR description says it |

## Decisions

### D1. One config object, one rendered policy file

```json
"ticketProvider": {
  "followUpLabel": "Follow-up",
  "followUpPolicy": {
    "parkedLabel": "parked",
    "parkPriorities": ["none", "low"],
    "neverParkLabels": ["Bug"]
  }
}
```

- `followUpPolicy` is optional. Absent means the policy is off and everything behaves as today.
- `parkedLabel`: required string.
- `parkPriorities`: optional, default `["none", "low"]`. Words from `none low medium high urgent`, no others, at least one.
- `neverParkLabels`: required array, may be `[]`. It has no default on purpose: a guessed name that does not exist in the tracker would silently park bugs.
- With the policy set, `followUpLabel` is required.
- **Linear and GitHub only.** With `ticketProvider.kind` `local` (or its old name `manual`) a `followUpPolicy` is an error that says it is not supported yet and what to do: remove it, or use Linear or GitHub. So sync writes no policy file and renders no policy text there, and nothing looks enforced. A policy file whose `kind` is not `linear` or `github` is unreadable, and every command refuses.
- Errors in `validate` (and so in `sync`): `followUpPolicy` not an object, an unknown key in it, any of the above broken, `parkedLabel` equal to `followUpLabel`, or `parkedLabel`/`followUpLabel` inside `neverParkLabels`. Surrounding white space in config names is trimmed, as `followUpLabel` is today.
- **Labels match exactly and case matters** (`Parked` is not `parked`). A near miss, a name that differs only in case or in white space around it, is not ignored: `labels`, `check` and the guard report it with the right spelling, and `dispatch` (D3) refuses a label on the ticket that is a near miss of `parkedLabel`, because it cannot be told whether the ticket is parked.

Sync writes the normalised policy to `scripts/concertino/follow-up-policy.json` (`generatedBy`, provider `kind`, `followUpLabel`, `parkedLabel`, `parkPriorities`, `neverParkLabels`) only when the policy is set. When it is not set, sync removes a file there that carries its own `generatedBy` marker and touches nothing else. `diff` shows both. All scripts read this one file. The file goes through the render log, so it is in the render manifest and is copied into lane worktrees. `.concertino.env` gets no new key.

The normaliser and the rules are one module, `core/scripts/lib/follow-up-rules.cjs`, required by `lib/config.js`, the script and the guard.

A missing policy file reads as "off" only if the render manifest beside it is readable and does not list it. Listed but missing, unreadable, not JSON, failing the normaliser, or no readable manifest: every command refuses. (`setup-worktree.sh` already fails without a manifest.)

**Priorities.** Linear and its tool use numbers. The one mapping is in `follow-up-rules.cjs`: 0 `none`, 1 `urgent`, 2 `high`, 3 `medium`, 4 `low`. Words and these numbers (also as strings) are accepted. Anything else is an unknown priority and refuses. On an existing ticket, a tracker answer of null is `none`.

### D2. Label choice

`labelsFor(policy, priority, ticketLabels)`:

1. Start with `followUpLabel`.
2. If no entry of `ticketLabels` is in `neverParkLabels` and `priority` is in `parkPriorities`, add `parkedLabel`.

Never a parent, for either kind. The placement ladder decides the project, not a parent.

`node scripts/concertino/follow-up-policy.cjs labels priority=<word> [labels=<JSON array or one name>]` prints one JSON line, `{"labels":[...],"parked":true|false,"parent":null}`. An unknown or missing `priority` is a refusal, not "none". With the policy off it exits 2 with "no follow-up policy is configured".

### D3. Who looks the labels up

The script does, itself, at the moment of dispatch. An agent passes only a ticket id. The script has no argument, flag or setting of its own that supplies labels or skips the lookup. It runs `gh` and `git` with every `GIT_*` variable, `GH_REPO` and `GH_HOST` removed (one helper, `core/scripts/lib/repo-selectors.cjs`, a prefix strip like `git-child-env.sh`; `concertino report parked` uses it too). `gh` finds its repository through `git`, and an inherited `GIT_DIR` (git exports it into hooks) beats the directory it runs in, exactly as `GH_REPO` does, so none of them may point the lookup at another repository's issue. A caller who controls the whole process environment (`PATH`, `NODE_OPTIONS`) can still fake any program's answer; D7 says so.

- `linear`: one GraphQL query with `LINEAR_API_KEY`: the issue's `identifier`, `priority`, `parent`, labels (`first: 250`, plus `pageInfo.hasNextPage`), and whether any label with exactly the parked name exists.
- `github`: `gh issue view <number> --json number,labels`, number taken from the trailing digits of the id. `dispatch` takes the shared id shape (`GH-12` and `#12`), because `setup-worktree.sh` accepts `GH-12` and refuses `#12`. `check` takes only the issue's number, `#12` or `12`, and refuses anything else (`HEL-12`, `GH-12`, `#0`, `12abc`, a URL) before `gh` is called, so a Linear-shaped id cannot be confirmed by an unrelated issue.
- A ticket label that equals the parked label except for case or white space around it (`Parked` or `"parked "` when the config says `parked`), on any provider, is a refusal with exit 1 that says the spelling differs, so it cannot be told whether the ticket is parked. Exact matching itself is unchanged: `Parked` never counts as parked, exit 3 is only for the exact name.

The id must match the shape `check-gate-verdicts.sh` already demands before any path or query is built from it.

Accepted only when the tracker answered, the answer is for this ticket, the label list is complete and the parked label is not in it. Everything else refuses and says which: no key, HTTP error, timeout (15 s), GraphQL errors, bad JSON, no such ticket, another identifier came back, labels missing from the tracker's answer or cut off, `gh` missing or failing. On Linear, a parked label that does not exist in the tracker at all also refuses, so a typo in the config cannot quietly switch the guard off. GitHub has no such check; a typo there is not detected, and D7 says so.

The key value is never printed, also not in an error text. The request goes to the fixed Linear URL only. The script reads no variable that changes it, because that would be an override. Tests stub `https` with a `NODE_OPTIONS=--require` preload and `gh` through `PATH`.

Exit codes of `dispatch`: 0 `PASS ...`, 3 `REFUSED <ID> carries the label "parked" ...` (says agents do not pick it up, and that the owner removes the label in the tracker), 1 `REFUSED <ID>: could not read its labels: <reason>` (says this is not "not parked"). With the policy off: exit 0, `PASS no follow-up policy is configured`.

### D4. Where the refusal sits

1. **`setup-worktree.sh`**, after the render-manifest check and before any git write, port, hook or event. Any non-zero exit of `dispatch` prints `FAIL ...` and stops setup. It covers the first dispatch, the address-failure path and a recreated worktree, which all call this script. A resume from `workflow-state.md` does not; point 2 covers that by instruction. The main checkout's scripts run here, so a lane cannot bring its own. The call is made when `follow-up-policy.json` exists (a listed-but-missing file already fails the manifest check).
2. **Orchestrator step 1**, right after the fetch and before *In Progress* is set, so a refused ticket is not touched. A second instruction in "Workflow State": a session that resumes a run from `workflow-state.md` runs `dispatch` before it continues, and stops and reports when it is refused, leaving the worktree as it is. Both are rendered only with the policy set. The resume half is an instruction, not code (D7).
3. **Fleet-driver skill**: the driver runs `dispatch` before every dispatch, re-dispatches and resumes included, and queues only tickets that pass. Section 17 (the driver's own filing) says, when the policy is set: run `labels`, pass what it prints, set no parent, then run `check`. Its "scope addition" case, which takes a parent, stays as it is. The skill is a static file, so the text says "when the project sets `followUpPolicy`"; with it unset the command passes.

### D5. Filing

Three layers, strongest first:

1. **Refused before it happens (Claude Code, Linear).** The agent guard gets two more rules, `follow-up-filing` and `parked-label-removal`. When the policy file is present, sync widens the hook matcher with the exact names `mcp__linear__save_issue` and `mcp__claude_ai_Linear__save_issue`. When a project has put our handler in a group with its own handlers, sync leaves that group's matcher alone (existing rule), so the filing rules would not run there: `concertino doctor` then warns that the matcher lacks these names. With the policy off the matcher is unchanged and neither rule applies.
   - A **create** (no `id`) counts as a follow-up when its labels (`labels` or `addLabels`) contain `followUpLabel` or `parkedLabel`, or its description names `origin_kind: followup` as loosely as `ORIGIN_NEEDLE` matches it (defined once in `follow-up-rules.cjs`, used by the guard and by `lib/cli/report.js`). An ordinary ticket whose text quotes that marker is refused too; the docs say so. `null` counts as absent for `removeLabels`, `labels`, `addLabels`, `priority` and `parentId`. A near miss of `followUpLabel` or `parkedLabel` (D1) also counts, and is refused with the right spelling. It is refused when it has a `parentId`, or when the set of policy labels differs from D2 for the call's own priority (missing means none) and labels. Other labels are left alone. The refusal names the exact labels to send as its route, followed by the guard's existing line "Using that route is not a retry." Refusals that name no route (a list that is not a list of strings, an unreadable policy) do not print that line. A list that is not a list of strings refuses.
   - An **update** (with `id`) is refused when `removeLabels` contains `parkedLabel` or a near miss of it: only the owner unparks (no route, park and report).
   - Everything else passes.
2. **Checked after the fact (any harness, any provider).** `follow-up-policy.cjs check <NEW_ID>` reads the ticket back through D3's lookup and compares labels and parent with D2. The rendered filing text tells the filer to run it right after filing, and to correct the ticket when it says `FAIL`. GitHub has no priority field, so there `check` needs `priority=<word>` and says that it used the stated one; it does not read a parent. On GitHub the rendered filing text is its own text, not the Linear wording with words replaced: the filer creates the issue with `gh issue create` through Bash, one `--label "<name>"` for each label, links the origin as `#<its number>` in the body (`$TICKET_ID` may read `GH-12`), and reads it back with `check "#<number>"` (quoted: an unquoted `#` starts a shell comment). `ticket.filed` takes `ticket_id="#<number>"` as it is. `labels=` with a comma in a bare value is refused, since it reads as one name and could park a bug; a JSON array may hold a name with a comma. It is **not** repeated later and is not part of the delivery gate: the owner may re-label or re-prioritise a follow-up minutes after it is filed, and a late gate would push agents to undo that.
3. **Instruction.** The rendered `standaloneTicket` text: run `labels`, pass exactly what it prints, set no parent, then `check`.

Filing through a script of our own (`issueCreate`) was rejected: it would give up the tool's project, template and placement fields, put a tracker write into a script, and an agent could still use the tool directly.

### D6. Fix in the PR

What code can truly check is already checked: `check-pr-mergeable.sh` and `check-merge-readiness.sh` refuse a PR whose CI failed, and filing a ticket does not clear that. So a lint, scan or length rule is held by code exactly when CI runs it. A configured local gate that CI does not run is held only by the evaluator's instructions: no script compares its `PASS` with a gate result.

A new check "this follow-up was filed for a gate failure" is **not** built. Nothing links a filed ticket to a gate result except the description and the `triage` fields, which the same agent writes. It would be passed by rewording.

One thing is wrong today and is fixed: `triage-followup.sh` recommends `standalone` for `effort=small` with little file overlap, the opposite of "1 or 2 rounds goes in the PR" (and `effort=small` is defined as 1 or 2 rounds since #149). With the policy set, `effort=small` gives `fold-in` at any overlap. After the merge there is no current PR to put the work in, so `triage-followup.sh` takes an optional `pr=merged`, which keeps the old table; the Phase 4 call site is told to pass it (policy-only text). This is a recommendation shown to the person who decides, not a gate. With the policy off the table is unchanged.

### D7. What code does not enforce

| Part | Why | What there is |
| --- | --- | --- |
| A follow-up filed with no follow-up label and no `origin_kind: followup` line | Nothing in the call says it is a follow-up | Prose |
| Filing a follow-up, or taking the parked label off, from Codex or OpenCode, with another tool name, with label ids instead of names, on GitHub, with the guard turned off, or with the guard's hook in a group whose matcher the project owns | The hook covers Claude Code and two Linear tool names. `concertino doctor` warns about the shared group | `check` after filing, if the agent runs it. For a removal, tracker or git history |
| Whether a bug, or a follow-up at Medium or above, went through the placement ladder into the right project | The ladder is the consuming project's own text, and choosing a rung is a judgment. `labels`, `check` and the guard do not look at the project | Orchestrator and driver text: the orchestrator is told to follow the project's ladder and say which rung applied |
| A lint, scan or length finding, a gate failure, or work that fits in 1 or 2 rounds, filed as a follow-up instead of fixed | Nothing links a filed ticket to a gate result except text the filer writes, so a check would be passed by rewording | Orchestrator text (such findings are never offered as follow-ups), the triage recommendation of `fold-in`, and CI: filing a ticket does not clear a failed check |
| Whether the priority is honest, or whether a bug is labelled as one | A judgment by the filer; code sees only the value | `report parked` shows id, priority, age, title and link to the owner, and names a label only in the never-park and near-miss notes |
| An agent removing the parked label with a full `labels` list that lacks it, or by changing the tracker another way, or an update that adds follow-up labels or sets a parent on an existing follow-up | An update does not show the ticket's current labels | Tracker history |
| A session that resumes a run of a ticket parked since | A resume does not run setup | Orchestrator and driver text: run `dispatch` first |
| Work on a parked ticket done without `setup-worktree.sh`, or inside the run of another ticket | No hook sees "working on a ticket", and setup checks only the id it is given | The Concertino scripts refuse a PR and a merge for a run with no `run.start`. A `run.start` from an earlier run of the ticket, or one written by hand with `emit-event.sh`, satisfies that check, and a hand-made PR does not meet it |
| A caller who fakes the lookup through its own environment (`PATH`, `NODE_OPTIONS`) | True of every script | None |
| A person or agent who edits the rendered files or the config | They own the machine | Git history, `concertino diff` |
| A wrong parked label name in the config on GitHub, other than a difference in case or in white space around it | That difference on a ticket is refused at dispatch; any other wrong name cannot be told from another label | `report parked` finds nothing, or shows the near miss |
| A wrong `neverParkLabels` or `followUpLabel` name, on any provider, Linear included | Nothing checks that these names exist in the tracker: `dispatch` looks up only the parked label. A wrong never-park name makes `labels` and the guard park a bug, or refuse a correct Low bug | `check` reads the labels back, so a missing follow-up label shows on the filed ticket; for a never-park name there is nothing: `report parked` shows each ticket's id, priority, age, title and link, and no note for such a bug |
| The order "run `dispatch` before *In Progress*" | It is orchestrator and driver text; only `setup-worktree.sh` is code | An agent that skips the order touches a parked ticket before setup refuses; setup still refuses it |
| A parent on a GitHub follow-up, and on GitHub a parked ticket whose priority is not a parked one | The GitHub reads take no parent, and GitHub has no priority field. `check` uses the priority it is told; `report parked` can note only a never-park label or a near miss there | The filing text says no parent |
| A policy set in the config and not yet synced | There is no policy file until `concertino sync` runs, so dispatch is not restricted | Run `concertino sync`; `concertino diff` shows the file as new |
| An update that changes the priority of a filed follow-up | The update does not show the ticket's labels, so its labels may no longer fit the new priority | `check <ID> priority=<word>`, `report parked` |
| A ticket parked while its session is working | The check is at dispatch and at resume | None, on purpose |
| "Fits in 1 or 2 rounds" and "caused by this PR" | Judgments | The triage recommendation |
| Lint, scan and length findings that CI does not check | A local gate's result is compared with nothing; with no gate there is nothing to fail | Evaluator text. CI-run checks are held: `check-pr-mergeable.sh` and `check-merge-readiness.sh` refuse a PR whose CI failed |
| The whole policy in a project whose tickets are local files | Not supported yet: the owner left it to a ticket of its own | `concertino validate` and `concertino sync` fail when `followUpPolicy` is set with the local provider, so it cannot look enforced |
| That the monthly review happens, and that a project's own documents do not still describe a stale close | It is the owner's, and nothing reads those documents | The report. No Concertino code closes a ticket for age |

### D8. Unset config

Role files, commands, `.concertino.env`, `speeds.json`, `.claude/settings.json`, `.codex/` and `.opencode/` are byte for byte as before, and `follow-up-policy.json` is not written. The copied scripts themselves, and the hashes and file list in `.instrumentation-manifest.json`, change in every project, as with every release; their behaviour without the policy file does not. New text enters `orchestrator.md` through blocks that render to the empty string, attached to existing lines so no blank line appears.

### D9. Proof

- **Red first**, raw output committed in `evidence/red.txt` before the fix: on the unchanged code, `setup-worktree.sh` accepts a parked ticket, `validate` accepts a broken `followUpPolicy`, the guard allows a mislabelled create, triage says `standalone` for small work.
- `test/follow-up-rules.test.js`: label choice for low, none, medium, high, urgent, a low bug, a bug with none, case difference; the number mapping, each number by name, and an unknown value; config normaliser errors.
- `test/scripts/follow-up-policy.test.sh`: `dispatch` for each provider and each failure in D3, the key never in output, `GH_REPO`/`GH_HOST` set by the caller and ignored; `setup-worktree.sh` end to end in a scratch repo: parked is refused with no branch, worktree or event left behind, the same ticket with the label gone is accepted, a failed lookup is refused; a listed-but-missing policy file refuses; `check`.
- `test/agent-guard.test.js` and its mutation list: the new rule, with a `guard-mutation:` anchor per deciding line; payloads use Linear's numeric priorities. Doctor warns on the shared-group matcher.
- `test/scripts/follow-up-policy-render.test.sh`: policy set and unset for linear and github, and unset for local. The unset case compares against the same templates with the new blocks removed, so it fails if a block leaks a character.
- **One-time proof for AC3**, in `evidence/unset-render.txt`: render with base a2d8fd8 and with the branch for the same configs (with and without `followUpLabel`, all three providers and harnesses) and compare the trees; only files that are copies of `core/scripts/` and `.instrumentation-manifest.json` may differ.
- Local provider: `validate` and `sync` fail with the policy and name the reason, for `local` and `manual`; without it the render equals base; the scripts refuse a policy file of that kind.
- `evidence/mutations.txt`: for each refusal, the mutated line and the test that went red.
- No test reaches a real tracker: `https` and `gh` are stubs that fail on any unexpected call, and the key in tests is an invented value.

### D10. Monthly review

`concertino report parked` lists open tickets with the parked label, oldest first: id, priority, age in days, title, link, and a note when a ticket breaks the policy. Linear by `teamKey` with all pages read, GitHub through `gh issue list` (a full page at the limit is reported as cut off). On Linear the notes are a never-park label, a priority that is not parked, and a parent. On GitHub the report reads no priority and no parent, so there it can note a never-park label or a near miss only.

A ticket whose label is a near miss of the parked label (D1: `Parked`, `"parked "`) is listed too, with a note that names the label as it is written and says that `dispatch` refuses the ticket until the spelling is fixed. Otherwise the owner would be told that no ticket is parked while `dispatch` refuses one. On Linear the query asks for label names that contain the parked name in any case, and the code keeps exact names and near misses only. On GitHub the report judges what `gh issue list --label` returns.

Read only. A failed read is an error exit, never "no parked tickets". It errors when no policy is set, and with the local provider (D1). On Linear it says so when no label with that exact name exists. `docs/config-reference.md` describes the monthly review and that it replaces an automatic stale close.

## Risks

- A tracker outage stops dispatch in projects that set the policy. That is the rule: a failed lookup is not "not parked".
- Codex with its network sandbox on cannot reach Linear, so dispatch is refused there. Documented.
- The guard is also active in the owner's own Claude sessions in the repo, so "unpark X" said to Claude is refused; the owner does it in the tracker. This follows from "the owner takes the label off" and is called out in the PR.
