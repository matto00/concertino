# Config reference — `concertino.config.json`

Every field that parameterizes the orchestra. The JSON Schema at
[`config/concertino.schema.json`](../config/concertino.schema.json) is the
machine-readable source of truth — point your editor's `$schema` at it for
inline completion. This page is the human (and agent) explainer.

After any edit, run `concertino sync` to re-render.

> **Filling this in as an agent?** The required spine is
> `project` → `ticketProvider` → `specProvider` → `worktree.ports` → `gates`.
> Everything else has a working default. Start from `--example=helio` or
> `--example=generic` and change what differs.

---

## Top level

| Field | Type | Default | Purpose |
| ----- | ---- | ------- | ------- |
| `harnesses` | `string[]` | `["claude-code","codex"]` | Which adapters `sync` renders — `"claude-code"`, `"codex"`, and/or `"opencode"`. Also drives the static `CONCERTINO_HARNESS` default in `.concertino.env` — see below. |
| `project` | object | — (required) | Identity + base branch. |
| `ticketProvider` | object | — (required) | Where tickets come from and how status is set. |
| `specProvider` | object | — (required) | How planning artifacts are scaffolded/archived. |
| `worktree` | object | — (required) | Worktree base, port derivation, env files, hooks. |
| `devServers` | object | omit | Backend/frontend run commands for UI review. |
| `gates` | array | — (required) | The verification commands executor runs / reviewers re-run. |
| `canonicalDocs` | array | `[]` | Your standards, bound to specific agents. **Highest-leverage field.** |
| `ui` | object | `{enabled:false}` | Browser-review config (Playwright). |
| `budgets` | object | see below | Circuit-breaker bounds. |
| `providers` | object | `{}` | Provider-aware model configuration (currently just `ollama`) — see below. |
| `ci` | object | `{requiredChecks:[],hasChecks:true}` | Which CI checks the merge gates require — see [`ci`](#ci). |
| `yieldGuard` | object | `{enabled:false}` | Stops an orchestrator ending its turn with a child running — see [`yieldGuard`](#yieldguard). |
| `devData` | object | none | How to remove the dev-datastore rows a run creates — see [`devData`](#devdata). |
| `commitTrailer` | string | `""` | Trailer appended to commits. |

`harnesses` also drives the `CONCERTINO_HARNESS` value `sync` writes into
`scripts/concertino/.concertino.env`: when exactly one harness is configured,
that harness is written as the static default (it can never be wrong — there's
nothing else it could be). When more than one is configured, `sync` cannot know
at render time which one a given run will use, so it writes an empty string
rather than guessing. `setup-worktree.sh` then overrides that static default at
runtime with a harness-set environment variable when one is present
(`CLAUDECODE` → `claude-code`, `CODEX_SANDBOX`/`CODEX_SANDBOX_NETWORK_DISABLED`
→ `codex`, `OPENCODE` → `opencode`, checked in that order), falling back to the
static default and then to the literal `unknown` if none resolves.
`concertino validate` reports which mode (static vs. runtime-detected) a
project's configured `harnesses` will use.

### Per-ticket harness override (`harness:<value>` label)

A single ticket can override the harness used for its own run, independent
of the project's `harnesses` config above. Add a label matching
`harness:<value>` (e.g. `harness:codex`) to the ticket — the orchestrator
reads it alongside the ticket's other fields at Setup (the fetch already
returns `labels`, so no extra API call is needed).

**This is a different, higher-priority precedence than the runtime-detection
chain described just above:** a ticket-declared override wins over BOTH the
static `CONCERTINO_HARNESS` default AND runtime env-based detection
(`CLAUDECODE`/`CODEX_SANDBOX*`) — not merely over the static default. Do not
assume it slots into the same order as an ordinary runtime signal; it is
checked first, ahead of everything else.

The value must be one of the currently implemented harnesses — see
[`docs/harness-capabilities.md`](harness-capabilities.md) for the current
list. A ticket labeled with an unimplemented harness (e.g. `harness:local-llm`)
fails loudly, before any worktree is created — it never silently falls back
to the project default. A ticket carrying more than one `harness:` label is
treated the same way (ambiguous override), never silently picking one.

**When the run is launched from the dashboard** (`concertino watch` — the
queue, quick start, the `n` prompt, or a restart), the label also picks the
CLI that actually runs: the dashboard resolves it at spawn time
(`lib/ui/harness.js`) and starts that harness's own binary for just that
ticket, while the rest of the batch keeps the batch's command. Two
conditions apply, both falling back to the batch command when unmet: the
labeled harness must be in this project's own `harnesses` config (its
adapters must actually be rendered), and a custom `dashboard.launchCommand`
override pins the command for every ticket (there is no per-harness variant
of an operator-supplied command to safely swap to).

Inside the run itself, the override affects the run's **identity/telemetry**
— which harness `run.start` and `READY harness=` report. It does **not**
change which per-role model ids get resolved: those always reflect the
harness actually executing the process (`resolve-speed.sh`'s
`MODEL_TIER_HARNESS`), regardless of what any ticket declares — a
contradicting override (e.g. a ticket labeled `harness:codex` started by
hand inside a live Claude Code session) still gets valid Claude Code model
ids, never Codex ones fed into a Claude Code `Agent(...)` call. When the
dashboard did the launching, the two agree by construction — the labeled
harness IS the one executing.

Check a specific ticket's declared override (if any) ahead of a run with:

```bash
concertino validate --ticket <ID>
```

This live-fetches the named ticket (`ticketProvider.kind: "linear"` only
today) and reports, in the Integrations section: no override present, a
valid override (and that it will take precedence), or an unsupported/
ambiguous override as a validation error (non-zero exit). Omitting `--ticket`
leaves `concertino validate`'s output unchanged from today.

---

## `project`

```json
"project": { "name": "helio", "baseBranch": "main", "baseRemote": "origin" }
```

| Field | Type | Default | Purpose |
| ----- | ---- | ------- | ------- |
| `name` | string | — (required) | Human label used throughout agent prose. |
| `baseBranch` | string | `"main"` | Branch PRs target and diffs compare against. |
| `baseRemote` | string | `"origin"` | Remote PRs target and diffs/fast-forward compare against. |
| `branchNaming` | string or array of strings | unset | The project's own branch naming rule (see below). |

### `branchNaming`: your own branch names

Without it the orchestrator names branches
`[feature|task|bug]/[3-5-word-description]/[ticket-id]`. Set it, and the rule
replaces that format in the orchestrator's instructions. Write the rule in plain
words, including how to choose between its forms; an array is one line per item.
Run `concertino sync` afterwards. Helio's rule, where the branch name decides
which tests CI runs:

```json
"project": {
  "name": "helio",
  "branchNaming": [
    "Use one of these forms (HEL-N is the ticket id):",
    "- [feature|task|bug]/<suite>/<description>/HEL-N, where <suite> is frontend, backend or full-test: changes that need one suite, or all of them",
    "- [feature|task|bug]/<description>/HEL-N: changes to both frontend and backend",
    "- docs/<description>/HEL-N: documentation only (CI fails it if other files change)",
    "- rc/<version>/HEL-N: release tickets",
    "When you pick full-test, give a one-line reason in the PR."
  ]
}
```

With a rule set, the orchestrator is also told to keep the ticket id as the last
part, build the other parts from lowercase letters, digits and `-` (a version may
hold single dots), pick the narrowest option from the files the ticket is
expected to change, keep the branch of a resumed run, never rename a branch, and
put whatever the rule asks for into the PR body. No script checks a name against
the rule; CI that reads branch names is the check. The dashboard shows the part
before the ticket id as the change name. A stack's pull request head is named by
concertino (`stack/STACK-<n>/a<k>/<ticket>`), not by your rule.

## `ticketProvider`

```json
"ticketProvider": { "kind": "linear", "idExample": "HEL-26" }
```

| Field | Type | Purpose |
| ----- | ---- | ------- |
| `kind` | `"linear"` \| `"github"` \| `"local"` | Selects how the orchestrator fetches the ticket and sets status, and which tools the agents are granted. `linear` → Linear MCP tools; `github` → `gh` CLI; `local` → tracked markdown files under `tickets/`, status set via `scripts/concertino/set-ticket-state.sh`. The former `"manual"` is deprecated and reads as `"local"`; a project with no `tickets/` directory behaves exactly as `manual` did. |
| `idExample` | string | Sample id shown in rendered examples (e.g. `HEL-26`, `#123`). |
| `followUpLabel` | string | Label the orchestrator applies to a ticket it files as a standalone follow-up. The label must already exist in the tracker. Unset: no label instruction is rendered. |
| `followUpPolicy` | object | Optional. Holds the follow-up rules in code. For `linear` and `github` only: with `local` (tickets in local files, also its old name `manual`) it is not supported yet and `validate` and `sync` fail. See [Follow-up policy](#follow-up-policy) below. Unset: nothing changes. |

### Local tickets

With `ticketProvider.kind: "local"`, tickets are plain markdown files tracked
in your repo — no Linear or GitHub account needed. Each ticket lives at
`tickets/<ID>.md`, e.g. `tickets/CON-12.md`:

```markdown
---
id: CON-12
title: Launch pad refuses non-linear providers
state: unstarted
priority: 2
epic: local-tickets
labels: [harness:codex]
---

## Description

...

## Acceptance criteria

- ...
```

**The filename is authoritative** — `tickets/CON-12.md` is ticket `CON-12`
regardless of what (if anything) its frontmatter `id` says, and it's the id
`/concertino-deliver` and `set-ticket-state.sh` both take. If a frontmatter
`id` is present, it must match the filename stem exactly; a mismatch makes
the whole file malformed (it's skipped, not silently resolved one way).

**`tickets/` is tracked in git on purpose**, unlike `.concertino/cache/`
(which is gitignored). For a local project there is no remote board to
re-fetch from, so the markdown files under `tickets/` *are* the backlog —
gitignoring them would mean the backlog disappears on a fresh clone and is
invisible to PR review and CI. Don't add `tickets/` to `.gitignore`.

Frontmatter fields:

| Field | Purpose | Notes |
| ----- | ------- | ----- |
| `id` | Cross-check against the filename | Optional. If present, must equal the filename stem or the file is treated as malformed. |
| `title` | Ticket title | Required; a missing or empty title makes the file malformed. |
| `state` | Ticket state | Required — one of `backlog`, `unstarted`, `started`, `completed`, `canceled` (Linear's own vocabulary, shared so `launchPad.backlog: false` and the rest of the dashboard work identically for both providers). Any other value is malformed. |
| `priority` | Ticket priority | Optional, `0`–`4`. `0` is a real "None", not the same as omitting the field — an omitted `priority` reports as `null`, not `0`. A `priority:` line with nothing after the colon counts as absent, exactly as omitting the line does. Any *other* value outside `0`–`4` (`5`, `high`, `2.0`) makes the file malformed. |
| `epic` | Groups tickets in the launch pad | Optional slug. Omit to leave the ticket in the unassigned bucket. |
| `labels` | Per-ticket overrides (e.g. `harness:codex`) | Optional. See the exact grammar below. |
| Everything after the closing `---` | Description | Copied verbatim into the ticket's description — write it as regular markdown, e.g. `## Description` / `## Acceptance criteria` sections. |

There is no `url` or `comments` field — local tickets have neither; the
dashboard shows `url: null` and an empty comment thread for every local
ticket.

**Frontmatter grammar.** This is deliberately not a YAML parser — Concertino
ships zero runtime dependencies, so the accepted grammar is intentionally
narrow: each frontmatter line is `key: value`, where `value` is either a bare
scalar (`title: Fix the thing`, quotes optional) or the one inline-array form
`labels: [a, b]` (square brackets, comma-separated, each item optionally
quoted). This means:

- `labels: [harness:codex]` → `["harness:codex"]`, a real one-element array.
- `labels: [a, b]` → `["a", "b"]`.
- **`labels: solo` (no brackets) silently parses as the *string* `"solo"`, not
  a one-element array** — and a local ticket's `labels` field only ever keeps
  array values, so an unbracketed `labels:` line silently yields an empty
  list, not an error. Always use the bracketed form for `labels`, even for a
  single value.

**The filename must be a valid ticket id.** `tickets/CON-12.md`,
`tickets/#123.md` and `tickets/a_b_c-9.md` are all fine; `tickets/notes.md`
and `tickets/fix-login.md` are not. The shape is the project-wide one — it
starts with a letter or `#`, contains only letters, digits, `_` and `-`, and
ends in a digit. No dots: a ticket id becomes a tmux window name, and tmux
reads `.` as the window/pane separator. A file whose *name* doesn't conform is
treated as malformed, the same as one with bad frontmatter, rather than
listing a ticket the dashboard would refuse to launch.

A file whose frontmatter can't be parsed at all (no closing `---`, or a line
that isn't `key: value`), or one that fails any of the per-field or filename
checks above, is skipped rather than crashing the whole launch pad. The
dashboard reports the count above the list — `N ticket file(s) unreadable —
check frontmatter (title, state, matching id)` — and keeps showing the rest.

### Status write-back: local commits, push only if you ask

`tickets/` is tracked in git (above), and status write-back edits those files
in place. At the start of a run, setup calls
`set-ticket-state.sh tickets "$TICKET_ID" started` **against the main
checkout**, not the worktree; cleanup makes the matching `completed` call
after the worktree has already been removed.

| Field | Type | Default | Purpose |
| ----- | ---- | ------- | ------- |
| `ticketProvider.pushStateChanges` | boolean | `false` | Push the base branch after a ticket-state commit. `concertino sync` renders it as `CONCERTINO_TICKET_STATE_PUSH`; the script pushes only when that is exactly `true`, so a project that has not re-synced does not push. `validate` rejects a non-boolean. |

**When it commits.** After rewriting the `state:` line, the script commits
**only that file**, and only when the checkout holding it was, before the
write:

- on the base branch (`project.baseBranch`, default `main`; a detached `HEAD`
  is not it);
- clean: no uncommitted change in any tracked file, ignoring pending state
  writes (a ticket file whose only change is its `state:` line). Untracked
  files never count;
- tracking the ticket file. A new, untracked ticket file is **not** added by a
  state write.

Otherwise the file is still rewritten, nothing is committed or pushed, the
script exits 0, and a note on stderr gives the reason and the command that
commits the write.

**Residual: a skipped write stays uncommitted** until that ticket is written
again on a clean base branch, or you commit it. While it does, and the remote
base has moved, Phase 4 cleanup's plain fast-forward can raise a `dirty`
escalation for it (that path ignores nothing). Commit the file with the command
from the note (or discard it with `git restore -- tickets/<ID>.md`), then
answer `retry`. This only follows a checkout that was already dirty or off the
base branch.

**One writer at a time.** The check, write, commit and push run under a lock
shared by every worktree of the repository
(`<git common dir>/concertino-ticket-state.lock`). A writer waits up to 120
seconds, then changes nothing and exits 1, naming the lock. A lock left behind
by a killed process is never stolen: remove that file by hand.

**Push.** With `pushStateChanges: true`, one non-forced push of the base branch
to `project.baseRemote` (default `origin`) follows each commit. It is never
retried, rebased or forced; a failure is a note on stderr. It pushes the base
branch, so it also carries any other unpushed commits on it. A missing remote
is one short note.

**Unpushed state commits and cleanup.** With the push off (the default), state
commits accumulate on your local base branch until you push them.
`cleanup.sh --phase4` does not treat them as a divergence, as long as **every**
local-only commit is a ticket-state commit (subject `tickets: <ID> -> <state>`,
changing only the `state:` line of `tickets/<ID>.md`):

- remote base unmoved: nothing happens, and the base is reported current;
- remote base moved: the commits are replayed on top of it, under the same
  lock, without a merge commit and without pushing.

It escalates `diverged` as before, leaving every ref and file as it was, when
any other local-only commit is present, when the remote changed the same ticket
file, when the checkout of the base branch is not clean (or has an untracked
file the replay would overwrite), or when the lock stays held. A
push-protected base branch is therefore no longer a problem in itself; push the
state commits through whatever route the branch allows.

### Follow-up policy

`ticketProvider.followUpPolicy` turns the rules for follow-ups into code, in the places code can reach. It is optional. With it unset, a project renders and behaves as it did before the key existed. It works with `linear` and `github`. With `ticketProvider.kind` `local` (tickets in local files, also spelled `manual`) it is not supported yet: `concertino validate` and `concertino sync` fail with "ticketProvider.followUpPolicy is not supported yet with ticketProvider.kind \"local\" (tickets in local files). Remove followUpPolicy, or use linear or github.", write nothing, and `concertino report parked` says the same. Local-file tickets get their own ticket.

```json
"ticketProvider": {
  "kind": "linear",
  "followUpLabel": "Follow-up",
  "followUpPolicy": {
    "parkedLabel": "parked",
    "parkPriorities": ["none", "low"],
    "neverParkLabels": ["Bug"]
  }
}
```

| Field | Type | Purpose |
| ----- | ---- | ------- |
| `parkedLabel` | string, required | The label on a follow-up that agents never pick up. It must differ from `followUpLabel`. On Linear it must exist in the tracker, or every dispatch is refused. |
| `parkPriorities` | array, default `["none", "low"]` | Priorities that get the parked label. Words from `none`, `low`, `medium`, `high`, `urgent`, at least one. |
| `neverParkLabels` | array, required, may be `[]` | A ticket with one of these labels (for example `Bug`) is never parked. There is no default on purpose: a guessed name that does not exist in the tracker would park bugs without a sound. |

With the policy set, `followUpLabel` is required. `concertino validate`, and so `concertino sync`, fail on an unknown key, a missing required key, a wrong type, the parked label equal to `followUpLabel`, and `parkedLabel` or `followUpLabel` listed in `neverParkLabels`. Label names are compared exactly, and case matters: `Parked` is not `parked`.

**The rules.** A follow-up gets the follow-up label, plus the parked label when its priority is in `parkPriorities` and none of its labels is in `neverParkLabels`. It never has a parent. The filer follows the project's placement ladder to choose its project, and no code checks that (see the table below). Priorities are the words, or Linear's numbers (the tool uses them): 0 `none`, 1 `urgent`, 2 `high`, 3 `medium`, 4 `low`. On an existing ticket, no priority is `none`.

**What sync writes.** `scripts/concertino/follow-up-policy.json`, only when the policy is set. It goes into the render manifest, so lane worktrees get it. When the policy is unset, sync removes a file there that carries its own `"generatedBy": "concertino sync"` marker and touches nothing else. `concertino diff` shows both. `.concertino.env` gets no new key.

**What the code does.**

| Where | What |
| ----- | ---- |
| `node scripts/concertino/follow-up-policy.cjs labels priority=<word> [labels=<JSON array or one name>]` | Prints the labels for a follow-up as one JSON line, `{"labels":[...],"parked":true,"parent":null}`. A comma in a bare `labels=` value is refused (use a JSON array, which may hold a name with a comma). A missing or unknown priority is a refusal, never `none`. A label that equals a policy label or a never-park label except for case or surrounding white space is refused, with the right spelling. |
| `follow-up-policy.cjs dispatch <ID>` | Asks the tracker for the ticket's labels itself and exits 0 only when the answer is for that ticket, the label list is complete, and the parked label is not in it. Exit 3: the ticket is parked. Exit 1: the labels could not be read. A failed read is never "not parked". There is no argument, flag or setting that supplies labels or skips the lookup. It ignores every `GIT_*` variable, `GH_REPO` and `GH_HOST` in the caller's environment (`gh` finds its repository through `git`, and git exports `GIT_DIR` into hooks). A label that differs from the parked label only in case or in white space around it is exit 1: it cannot be told whether the ticket is parked, and the message quotes the name so a space shows. On GitHub it takes the shared id shape, `GH-12` or `#12`, because `setup-worktree.sh` accepts `GH-12` and refuses `#12`. |
| `setup-worktree.sh` | Runs `dispatch` after the render manifest check and before it writes anything: a refused ticket gets no branch, worktree, port or event. |
| `follow-up-policy.cjs check <NEW_ID> [priority=<word>]` | Reads a filed ticket back and compares its labels and parent with the rules. `FAIL` means correct the ticket. GitHub has no priority field, so there `check` needs `priority=` and says it used the stated one, and it does not read a parent. On GitHub the id must be the issue's number, `#12` or `12` (quote it: an unquoted `#` starts a shell comment); `HEL-12`, `GH-12`, `#0`, `12abc` and a URL are refused before `gh` is called. It runs once, right after filing. It is not part of the delivery gate, because the owner may re-label or re-prioritise a follow-up minutes after it is filed. |
| Agent guard (Claude Code, Linear) | Two rules for the Linear filing tools (`CreateIssue`, `UpdateIssue`, `BulkUpdateIssue`, and the older `save_issue`): `follow-up-filing` refuses a create of a follow-up with the wrong policy labels, a policy label or never-park label in another case or with white space around it, or a parent, and any `CreateIssue` with a label given by id; `parked-label-removal` refuses an update that removes the parked label or a near miss of it, or removes labels by id. See [agent-guard.md](agent-guard.md). |
| Orchestrator text | Rendered only with the policy set: the dispatch check at Setup step 1 (before the ticket is touched), the same check before a resume, the filing steps, and `pr=merged` at the Phase 4 triage call. The filing steps for GitHub are their own text: `gh issue create` through Bash with one `--label "<name>"` for each label, the origin linked as `#<its number>` in the body, and `check "#<number>" priority=<word>`. They name no Linear tool. |
| Fleet-driver skill | The driver runs `dispatch` before every dispatch and resume, and files its own follow-ups with `labels` and `check` (on GitHub with `gh issue create` and `check "#<number>"`). |
| `triage-followup.sh` | With the policy file beside it, `effort=small` is recommended as `fold-in` at any overlap, because work that fits in 1 or 2 rounds is done in the current PR. `pr=merged` keeps the older table, for after the merge. A recommendation, not a gate. |
| `concertino report parked` | The owner's monthly review list. See below. |

**Credentials.** On Linear, `dispatch` and `check` use `LINEAR_API_KEY`, the key the dashboard and `validate --ticket` already use, and send one request to Linear. Without the key every dispatch is refused. On GitHub they use `gh`. The key is never printed, not even in an error. Codex with its network sandbox on cannot reach Linear, so dispatch is refused there.

**Monthly review.** `concertino report parked` lists the open tickets that carry the parked label, oldest first: id, priority, age in days, title and link, with a note on a ticket that breaks the policy. The notes depend on what the tracker gives: on Linear a never-park label, a priority that is not parked, and a parent; on GitHub only the never-park label or a near miss, because the report reads no priority and no parent there. A ticket whose label is a near miss of the parked label (`Parked`, `"parked "`) is listed too, with a note that names the label as written and says `dispatch` refuses the ticket until the spelling is fixed; the total says how many are parked and how many only have a near-miss spelling. On Linear the query asks for label names that contain the parked name in any case and the code keeps exact names and near misses only; on GitHub the report judges what `gh issue list --label` returns (that filter is gh's, so a near miss that differs by white space may not be returned), and an issue whose label list cannot be read is a failed read, never dropped. Linear is read by `teamKey`, every page; GitHub through `gh issue list` (a full page of 1000 is reported as cut off). It never writes. A failed or cut-off read is an error, never "no parked tickets". On Linear it says so when no label with that exact name exists. The review replaces an automatic stale close: Concertino never closes a ticket for age. The owner reads the list, takes the label off a ticket to have it worked, or closes it.

**What code does not enforce.** Each row says what is left and why.

| Part | Why | What there is |
| --- | --- | --- |
| A follow-up filed with no follow-up label and no `origin_kind: followup` line | Nothing in the call says it is a follow-up | Prose |
| Filing a follow-up, or taking the parked label off, from Codex or OpenCode, with another tool name, with label ids instead of names, on GitHub, with the guard turned off, or with the guard's hook in a group whose matcher the project owns | The hook covers Claude Code and those filing tools on a server whose name holds `linear` or is a UUID; `MergeIssueLabels`, `DeleteIssueLabel`, templates and automations are not judged. `concertino doctor` warns about the shared group | `check` after filing, if the agent runs it. For a removal, tracker or git history |
| Whether a bug, or a follow-up at Medium or above, went through the placement ladder into the right project | The ladder is the consuming project's own text, and choosing a rung is a judgment. `labels`, `check` and the guard do not look at the project | Orchestrator and driver text: the orchestrator is told to follow the project's ladder and say which rung applied |
| A lint, scan or length finding, a gate failure, or work that fits in 1 or 2 rounds, filed as a follow-up instead of fixed | Nothing links a filed ticket to a gate result except text the filer writes, so a check would be passed by rewording | Orchestrator text (such findings are never offered as follow-ups), the triage recommendation of `fold-in`, and CI: filing a ticket does not clear a failed check |
| Whether the priority is honest, or whether a bug is labelled as one | A judgment by the filer; code sees only the value | `report parked` shows id, priority, age, title and link to the owner, and names a label only in the never-park and near-miss notes |
| An agent removing the parked label with a full `labels` list that lacks it (the older `save_issue`), or by changing the tracker another way, or an update that adds follow-up labels or sets a parent on an existing follow-up | An update does not show the ticket's current labels | Tracker history |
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

The guard is also active in the owner's own Claude Code sessions in the repository, so asking Claude to "unpark X" is refused. Take the label off in the tracker.

## `specProvider`

```json
"specProvider": {
  "kind": "openspec",
  "changeDir": "openspec/changes/<CHANGE_NAME>",
  "scaffoldCmd": "openspec new change \"<CHANGE_NAME>\"",
  "applyCmd":   "openspec instructions apply --change \"<CHANGE_NAME>\" --json",
  "validateCmd":"openspec validate \"<CHANGE_NAME>\" --type change",
  "archiveCmd": "openspec archive \"<CHANGE_NAME>\" --yes"
}
```

| Field | Type | Purpose |
| ----- | ---- | ------- |
| `kind` | `"openspec"` \| `"none"` | `openspec` renders the full status/instructions build loop, validate, and archive-with-Purpose-fill procedure. `none` renders generic "write proposal/design/tasks" guidance and archives by moving the change dir. |
| `changeDir` | string | Change-directory template; `<CHANGE_NAME>` is filled at runtime. Defaults: `openspec/changes/<CHANGE_NAME>` (openspec) or `spec/changes/<CHANGE_NAME>` (none). |
| `scaffoldCmd` | string | (openspec) command to create an empty change. |
| `applyCmd` | string | (openspec) command returning apply instructions + `contextFiles`. |
| `validateCmd` | string | (openspec) validation command run before handoff. |
| `archiveCmd` | string | (openspec) archive command run at delivery. |

`concertino init` scaffolds this provider: `openspec` → optional `npm i -D openspec`
+ `openspec init`; `none` → creates `spec/changes/` and `spec/archive/`.

## `worktree`

```json
"worktree": {
  "base": ".concertino/worktrees",
  "ports": { "frontendBase": 5173, "backendBase": 8080 },
  "envFiles": ["backend/.env"],
  "hooks": ["npx husky install"]
}
```

| Field | Type | Default | Purpose |
| ----- | ---- | ------- | ------- |
| `base` | string | `.concertino/worktrees` | Where per-ticket worktrees are created. |
| `ports.frontendBase` | int | — (required) | `DEV_PORT = frontendBase + teamOffset + ticketNumber` (teamOffset: small bounded hash of the ticket's team prefix, 0–259). |
| `ports.backendBase` | int | — (required) | `BACKEND_PORT = backendBase + teamOffset + ticketNumber`. Distinct bases (plus the team offset) let parallel orchestrators never collide, even across teams. |
| `envFiles` | string[] | `[]` | Uncommitted files copied into each fresh worktree (e.g. `backend/.env`). |
| `hooks` | string[] | `[]` | Commands run inside a fresh worktree (e.g. `npm ci`, `npx husky install`). |
| `linkModules` | string[] | `[]` | Package folders each worktree needs of its own (e.g. `node_modules`, `frontend/node_modules`). See below. |

### `linkModules`: a worktree's own packages

A worktree lives inside the main checkout, so a package folder it lacks is
borrowed from there, possibly at other versions. Name every folder the gates and
hooks use, the root `node_modules` included.

A named folder is an npm folder when the folder above it has a `package.json`
and a `package-lock.json` or `npm-shrinkwrap.json`. For each one, setup does
this from the worktree's lock file, which it never changes:

- It hardlink-copies the main checkout's `node_modules` when the lock files are
  equal and the installed versions match the lock file. Otherwise, and for an
  npm workspaces tree, it runs `npm ci`. A folder with another name is copied
  when the lock files are equal.
- `npm ci` runs the install scripts of the project and of its lock file's
  packages, as your own install does. Its output goes to
  `.git/concertino-install-logs/`.
- If the install fails, setup fails, names the folder and the log, and removes
  the partial folder. `assert-phase.sh setup` fails until a later setup has
  installed it, or the folder is no longer named. Removing it from the list
  brings back borrowing.
- A folder that is already there, with no unfinished install, is kept, even when
  the lock file has changed since. Remove it to have it installed again. A
  `node_modules` that holds only dot entries, such as a tool's `.cache`, is not
  there: setup replaces it when the lock file requires a package.

Setup also fails for a named `node_modules` that is absent after the hooks, whose
`package.json` declares dependencies, with no lock file of any package manager
there or above. pnpm, yarn and bun folders are otherwise left as they are. A
folder with a tracked npm lock file that is neither named nor installed gets a
`WARNING` line, never a failure.

When the main checkout has a root `package.json` or `node_modules`, setup writes
`.concertino/scratch/package.json` there, so `npm install` in a scratch folder
does not walk up into the main checkout. It overwrites nothing, and writes it
only where git ignores it.

**Time added**, measured on one Linux machine with two real trees. The first has
590 to 620 packages (175 MB), the second 860 to 960 (415 MB). The ranges are
between lock file entries and packages `npm ci` installed on that platform.

| Step | First tree | Second tree |
| ---- | ---------- | ----------- |
| Version check | under 0.1 s | under 0.1 s |
| Hardlink copy | 0.2 s | 0.3 s |
| `npm ci`, from the local npm cache, install scripts off | 1.6 s | 2.9 s |

Not measured: `npm ci` with install scripts, or with an empty cache. Each setup
prints the time of every folder it installs.

## `devServers`

```json
"devServers": {
  "backend":  { "cwd": "backend",  "start": "PORT=$BACKEND_PORT sbt run", "health": "http://localhost:$BACKEND_PORT/health", "timeoutSec": 300 },
  "frontend": { "cwd": "frontend", "start": "PORT=$DEV_PORT npm run dev",  "health": "http://localhost:$DEV_PORT",          "timeoutSec": 60  }
}
```

Omit a side that doesn't exist (frontend-only and backend-only are both fine).
`start`/`health` may reference `$DEV_PORT` / `$BACKEND_PORT`. Don't add
`nohup`/redirects — the script manages process lifecycle.

| Field | Type | Default | Purpose |
| ----- | ---- | ------- | ------- |
| `cwd` | string | `"."` | Worktree-relative working dir. |
| `start` | string | — (required) | Start command. |
| `health` | string | — (required) | Health URL polled until ready. |
| `timeoutSec` | int | `120` | How long to wait for health before declaring a `BLOCKER`. |

## `gates`

```json
"gates": [
  { "name": "lint",  "when": "frontend/**", "command": "npm run lint" },
  { "name": "test",  "when": "always",      "command": "npm test" }
]
```

The verification gates the executor, evaluator and skeptic call. Each
runs **only when changed files match its `when` glob** (`"always"` for
unconditional). This is the contract for "done."

| Field | Type | Purpose |
| ----- | ---- | ------- |
| `name` | string | Label in reports. |
| `when` | string | Glob matched against changed files, or `"always"`. |
| `command` | string | Shell command; non-zero exit = gate failure. |
| `reuse` | boolean | Optional. `false`: always run this gate (see [`gateReuse`](#gatereuse)). |

The executor, evaluator and skeptic run each gate through
`scripts/concertino/run-gate.sh <TICKET_ID> <gate-id>`, which records one
`gate.result` in the run's event log. `concertino sync` writes the id and
command list it reads to `scripts/concertino/gates.json`. A gate's id is its
`name`; a repeated name gets `-2`, `-3`, and so on, in config order. A change to
`gates` takes effect at the next `concertino sync`. A `.gitignore` block written
by an earlier `concertino init` does not list `gates.json`: ignore or commit it,
or `setup-worktree.sh` fails naming it.

## `gateReuse`

```json
"gateReuse": { "env": ["VITE_*"], "maxAgeHours": 12 }
```

A gate that already passed on the same code in the same run is not run again:
`run-gate.sh` answers `REUSED <id>` with the stored log instead. Only a whole
configured command is ever recorded, and only a pass is reused.

| Field | Default | Purpose |
| ----- | ------- | ------- |
| `enabled` | `true` | `false` runs every gate every time. |
| `ignorePaths` | fixed part of `specProvider.changeDir` | Folders left out of the code key, so committing a review report keeps results. Plain relative folders; `[]` ignores nothing. |
| `env` | `[]` | Environment variables added to the key: exact names or a prefix ending in `*`. |
| `versionCommand` | none | Command whose output (tool versions) is added to the key. If it fails there is no key. |
| `maxAgeHours` | `24` | How long a stored pass can be reused. |

**What the key holds:** every committed file outside `ignorePaths` (its content
and mode, not the commit id), the gate id, command and folder, the platform,
architecture and Node version, `CI`, `NODE_OPTIONS`, every variable whose name
holds `SHARD` (upper case) or matches `env`, and the output of
`versionCommand`. There is no key while anything outside `ignorePaths` is
uncommitted, untracked, or marked skip-worktree or assume-unchanged. A variable
whose name holds TOKEN, SECRET, PASSW, CREDENTIAL or KEY is never read, so
`SHARD_KEY` is not part of the key.

**What it leaves out:** git history (commit messages, other branches such as
`main`, a merge base), git-ignored files (`node_modules`, `.env`, build
output), other tool versions, the database, the network and the clock. A record
counts only in the same worktree, in the same ticket's current run and within
`maxAgeHours`. These limits cover most gates. Give a gate `"reuse": false` when
its result can change within one run without a code change: a shared database,
a remote service, git history or a comparison with the base branch.

**When a pass is not reused:** the gate has failed on the same key at any time
(a flaky gate is therefore always run again; a failure of a run that was told
to stop by TERM or INT does not count), the pass came from a run that was told
to stop (it may not have finished, even with exit status 0; such a spot check
prints no `SPOT-CHECK` line), the stored log is missing, altered, linked or
elsewhere, or the run's speed is `slow`.

**Spot check:** `run-gate.sh --spot-check <TICKET_ID>` runs one recorded gate
again, cheap gates more likely. The final-gate skeptic and the auditor call it.
**Report:** `run-gate.sh --status <TICKET_ID>` lists runs, reuses and time per
gate; the orchestrator puts it in the pull request. A reuse followed by
`--fresh` counts as two calls.

**Limits.** A reviewer now relies on a script's record instead of its own run.
A missing or altered log, or a record from other code, is caught; an agent that
writes a matching log and event by hand is not, because it is the same user
with the same files. The spot check, the reviewer reading the log and CI (which
never uses these records) cover that.

**Before the first `concertino sync`,** check: that no gate reads files under
`ignorePaths` (set `ignorePaths: []` or `"reuse": false` if one does), which
variables change what your gates run (`env`), which gates read git history or
compare with the base branch, and which depend on something outside the
repository (`"reuse": false` for both).

**Shards and long gates.** A shard run typed by hand is never recorded. To
reuse shard results, configure each shard as its own gate. A gate that writes
untracked, unignored files into the repository is never reusable. In a project
with one long gate, the spot checks repeat that gate, so the total may not fall
until it is split; the `--status` table shows this.

## `canonicalDocs`

```json
"canonicalDocs": [
  { "path": "CONTRIBUTING.md", "summary": "code-quality standard", "bindTo": ["executor","evaluator"], "when": "always" },
  { "path": "DESIGN.md", "summary": "design-language standard", "bindTo": ["executor","evaluator","skeptic"], "when": "frontend/**" }
]
```

Your standards, which bound agents must read just-in-time. **Binding a reviewer to
an explicit standard lifts quality more than any prompt tweak** — this is the
highest-leverage field.

| Field | Type | Default | Purpose |
| ----- | ---- | ------- | ------- |
| `path` | string | — (required) | Doc path in your repo. |
| `summary` | string | — | One line describing what it governs (shown to the agent). |
| `bindTo` | array of `orchestrator`/`executor`/`evaluator`/`skeptic`/`auditor`/`ticket` | — (required) | Which agents must read it; `ticket` lists it in the ticket definition (below). |
| `when` | string | `"always"` | `"always"` or a glob — binding applies only when changed files match. |

Tag rules inside the docs: **[mechanical]** (greppable/lint-checkable — the
evaluator enforces with `file:line` citations) vs **[judgment]** (visual/
architectural — the cold skeptic owns these).

### The ticket definition

With `claude-code` among the harnesses, `sync` renders one ticket format and its
filing rules, for the configured ticket provider and follow-up policy, as the
`/concertino-ticket <description>` command (`.claude/commands/concertino-ticket.md`)
and, with the same body, as `.concertino/ticket.md`, which agents read before they
file. A project adds its own ticket rules (placement, scope-addition label, areas)
with a `canonicalDocs` entry bound to `ticket`. A `concertino-ticket.md` you wrote
yourself is left as it is, and `sync` then exits non-zero until you rename it;
`.concertino/ticket.md` is still written. Without `claude-code` neither file is
written.

## `ui`

```json
"ui": { "enabled": true, "tool": "playwright", "triggers": ["frontend/**"], "breakpoints": [1440,1100,768,0] }
```

| Field | Type | Default | Purpose |
| ----- | ---- | ------- | ------- |
| `enabled` | bool | `false` | Turns on Phase-3 browser review and grants the evaluator/skeptic browser tools. |
| `tool` | `"playwright"` \| `"none"` | `"playwright"` | Browser-automation tool. |
| `triggers` | string[] | — | Globs that make a change UI-affecting (otherwise Phase 3 is N/A). |
| `breakpoints` | int[] | — | Viewport widths the skeptic resizes to when judging responsive layout. |

## `budgets`

```json
"budgets": { "executionCycles": 3, "skepticDesignRounds": 2, "skepticFinalRounds": 2, "debugAttempts": 2 }
```

Circuit-breaker bounds — when a counter hits its bound, the loop escalates to the
human instead of thrashing.

| Field | Default | Bounds |
| ----- | ------- | ------ |
| `executionCycles` | `3` | Execution ↔ Evaluation loop. |
| `skepticDesignRounds` | `2` | Design-gate REFUTE rounds. |
| `skepticFinalRounds` | `2` | Final-gate REFUTE rounds. |
| `debugAttempts` | `2` | Executor root-cause attempts per symptom. |

Both skeptic gates have two rounds at every speed (CON-328): no shipped speed
overrides them. A project's config keeps whatever it says, so **a consuming
project that set `budgets.skepticDesignRounds: 5` (or any other number) changes
it to `2` by hand**, and removes `skepticDesignRounds` and `skepticFinalRounds`
from any `speeds.<name>.budgets`, then runs `concertino sync`.

### What a refusal needs (CON-328)

A skeptic or evaluator classes every finding: `behaviour`, `security`,
`contract` or `proof` block; `record` does not. `emit-event.sh` refuses a
`REFUTE` or `FAIL` without a blocking finding, a `CONFIRM` or `PASS` with one,
and a `record` finding on anything but the change's own planning documents,
reports and evidence. Record findings on a confirmation are listed under
`Fix before merge`: they are applied once and no gate runs again. The skeptic
and evaluator prompts and the scripts must match, so run `concertino sync`
after updating.

## `agentMerge`

```json
"agentMerge": {
  "enabled": true,
  "mergeMethod": "squash",
  "protectedPaths": ["record/**", "CHARTER.md", "scripts/check-*.sh"]
}
```

Whether a verified run may merge its own PR via the cold `auditor` role,
instead of stopping for a human "merged" confirmation. This is a **two-part
opt-in**, not one:

1. **This config key** (`agentMerge.enabled: true`) is the project-level
   default. A per-run override (`--agent-merge`/`--no-agent-merge`, the `n`
   prompt, the launch plan) takes precedence over it for that one run.
2. **A matching Claude Code permission grant.** `agentMerge.enabled: true`
   alone is **not sufficient authorization to actually merge under Claude
   Code's auto mode** — the harness's own permission classifier has no
   visibility into `concertino.config.json`, so from its point of view the
   config opt-in is only the agent's own assertion, not evidence a human
   authorized anything. `concertino sync` closes this gap by additively
   merging three allow rules into `.claude/settings.json`'s
   `permissions.allow` array, every time it runs while `agentMerge.enabled`
   is `true`: `Bash(gh pr merge:*)`, `Task(concertino-auditor)` and
   `Bash(scripts/concertino/merge-pr.sh:*)` (CON-236). The last is the one
   command the auditor runs to merge. Setting `agentMerge.enabled` back to
   `false` removes that one rule and no other; the two older rules stay (a
   stale grant is inert), and a rule in `.claude/settings.local.json` is never
   touched. The check script also accepts the merge script rule from
   `.claude/settings.local.json` in the main checkout.

   Files the check reads: `.claude/settings.json` and
   `.claude/settings.local.json` in the main checkout, `~/.claude/settings.json`
   and `$CLAUDE_CONFIG_DIR/settings.json` (a deny or ask rule that covers
   `gh pr merge`, such as `Bash`, `Bash(gh pr merge:*)`, `Bash(gh:*)`, would
   stop the merge). Files and sources it does not see are listed below. A deny or ask rule found
   is a `FAIL` that says which file; it is the owner's decision to remove, and
   sync never edits it.

   The same list of what the check cannot see, in full: managed or
   organization settings, `--disallowedTools` and `--settings` flags given to
   Claude Code, approvals made in a session, hooks, and the free-text
   `autoMode` rules. Claude Code still applies those to the script call
   itself, but the check cannot read them first.

   Per-run use: a repo with `agentMerge.enabled: false` that merges one run
   with `--agent-merge` has no grant for the new script until its owner adds
   `Bash(scripts/concertino/merge-pr.sh:*)` once to
   `.claude/settings.local.json` in the main checkout. Sync never writes that
   file, and the permission check accepts the rule from there. Until it is
   there, the pre-check asks before anything is merged.

   The merge is bounded, not impossible to race. `merge-pr.sh` checks that the
   base is contained in the branch right before `gh pr merge`, and the
   orchestrator may update the branch at most 3 times per run
   (`BASE_UPDATES`, then it asks you). A base commit that lands in the
   moment between that check and the merge still merges; the script then
   prints `RACED` with the commits and the orchestrator follows up on CI. A
   lane that is already running while `concertino sync` runs can end up with
   new role text and no `merge-pr.sh` (or old role text and the new script).
   With new role text and no script, nothing is merged: the missing script stops
   the auditor. With old role text, the auditor still merges the old way,
   without the last check and without the pinned head. Finish
   or restart such lanes after a sync; do not sync while a lane is in its
   Delivery phase.
   `concertino doctor`/`concertino validate` warn, in a dedicated
   "Agent-merge" section, if this config key is `true` but the grant is
   missing or a deny or ask rule is in the way; the message carries the
   script's own fix text. The orchestrator itself also checks for
   the grant immediately before spawning the auditor and asks the human
   *before* attempting the spawn if it's missing, rather than discovering a
   classifier denial only after the PR already exists.

Codex and OpenCode have no comparable auto-mode permission classifier today,
so part 2 is a no-op on those harnesses — part 1 alone is sufficient there.

| Field | Type | Default | Purpose |
| ----- | ---- | ------- | ------- |
| `enabled` | boolean | `false` | Project-level default. `false` preserves today's human-confirms-merge flow for every run that doesn't explicitly override it. |
| `mergeMethod` | `squash` \| `merge` \| `rebase` | `squash` | Passed to `gh pr merge --<mergeMethod>` by `merge-pr.sh` when the auditor merges. |
| `protectedPaths` | array of strings | `[]` | Path globs that force a human merge even when every other check passes (CON-193). See below. |
| `stacks` | boolean | `false` | Let the auditor merge a PR stack with `merge-stack.sh` (CON-323). Needs `enabled` and `mergeMethod: squash`; sync then also adds `Bash(scripts/concertino/merge-stack.sh:*)`. Off: a human merges stacks. See [ticket stacks](ticket-stacks.md). |
| `stackLowerChecks` | array of strings | unset | Checks a lower PR of a stack needs, for a repo whose CI runs in full only for the top PR. `ci.requiredChecks` must then name a check that is not in this list. Unset: lower PRs are judged like any PR. See [ticket stacks](ticket-stacks.md). |

### `agentMerge.protectedPaths`

Names path globs that the auditor may never merge on its own — a change
touching one of these always reaches a human, even when CI is green and
every acceptance criterion is satisfied. This matters most for the files
whose whole purpose is to constrain the agents: without an exclusion, an
ordinary PR that quietly removes the escalation machinery would look
unremarkable in diff review, and the auditor would merge it.

Each pattern is matched against the run's diff (against the review base)
using **git's own `:(glob)` pathspec magic**, not a hand-rolled matcher, so
the semantics are per-segment: `**` spans nested directories, a `*` inside a
segment does not cross `/`, and a pattern with no leading path segment is
anchored at the repository root. Concretely, with the example above:

- `record/**` matches `record/foo.md` and `record/nested/deep/c.md`.
- `CHARTER.md` matches only the root-level file, not `docs/CHARTER.md`.
- `scripts/check-*.sh` matches `scripts/check-foo.sh`, not
  `scripts/nested/check-bar.sh`.

The list is read from the **main checkout's** `concertino.config.json` by
`check-merge-readiness.sh` (never from a script argument, and never from a
worktree-local file — a linked delivery worktree has neither
`concertino.config.json` nor `.concertino.env` present) — see
`core/scripts/check-merge-readiness.sh`'s own header and
`core/roles/auditor.md` for the enforcement contract. A match refuses the
merge with a distinct exit code (5) and
a `PROTECTED <path>` line per matched path; the auditor reports this as
`ESCALATE`, naming the matched paths, and never retries or works around it.
Unset or empty is a byte-for-byte no-op — the check makes no additional git
calls and produces no additional output.

A `protectedPaths` key that is present but not an array (a string such as
`"secrets/**"`, an object, a number, a boolean or `null`) is not treated as
unset. The check refuses with the same exit code (5) and one
`PROTECTED agentMerge.protectedPaths is present but not an array (got: <value>)`
line, which names the config value (cut at 200 characters) rather than a
path. Fix the config, or remove the key if no protection is wanted.

Each configured pattern is schema- and `collectConfigIssues`-validated: it
must be a non-empty string that is also recognizably a **plain relative
glob**, decided by exactly ONE predicate (`isPlainRelativeGlob`,
`lib/config.js`) — never by two independently-written rules that could
disagree. An entry beginning `!` or `:` (git pathspec magic), containing
leading/trailing/embedded whitespace, containing `..`, or ending in `/` is
rejected outright, naming the index and value. `check-merge-readiness.sh`'s
own script-level layer (the backstop for a hand-edited config that never
ran `concertino validate`) calls this SAME predicate directly from this
worktree's own `lib/config.js`, rather than re-deriving an equivalent rule
in shell — an earlier version of this backstop reimplemented the rule
separately using a bash `[[ =~ ]]` character-class test, which turned out
to be **locale-collation-aware**: under a UTF-8 locale it silently accepted
accented Latin letters (e.g. `"récord/**"`) that the ASCII-only JS
predicate correctly rejects, so an entry meant to protect `record/**` could
be accepted by the backstop and then match nothing under the real ASCII
directory. **The JS layer itself was never wrong here** — any project that
ran `concertino sync`/`concertino validate`/`concertino doctor` before a
merge attempt was already protected by `collectConfigIssues`; the exposure
was narrowly the hand-edited-config path the backstop exists for. The one
bash-side check that remains (an unclosed `[` character class, a property
of git's own pathspec parser rather than of what a plain glob is) is pinned
to the `C` locale so it cannot repeat the same class of defect.

**This path is unexercised in this repository today.** `agentMerge.enabled`
is `true` in this project's own config, but the owner has kept
`AGENT_MERGE=false` for every run so far, so no auditor has actually run
here and every merge has been manual. The CI condition now refuses an empty
check list (CON-207, see [`ci`](#ci)), but the surrounding merge path still
has little field evidence behind it. This feature ships with test and
mutation-proof evidence only, not field use — do not describe it as
battle-tested.

## `ci`

```json
"ci": {
  "requiredChecks": ["test (16)", "test (22)"],
  "hasChecks": true
}
```

How `check-pr-mergeable.sh` (every run) and `check-merge-readiness.sh`
(agent-merge) judge the PR's checks. Both read this block from the **main
checkout's** `concertino.config.json`; a worktree's own copy is ignored, so a
run cannot change its own gate. Concertino's own config file is gitignored, so
this block is added by hand in the main checkout.

A pass needs positive evidence: at least one check on the commit being merged
finished `SUCCESS`, and none is failed, cancelled or running. An empty check
list is not green. Right after `gh pr create` it is normal for no check to be
registered yet, so the gate waits (up to `CONCERTINO_CI_REGISTER_TIMEOUT_SEC`,
default 180) and then fails with "no CI checks are registered ... this is not a
check failure". A list that only holds `SKIPPED` or `NEUTRAL` checks counts
as empty. A cancelled check (for example a fail-fast sibling) is reported as
"cancelled before a result", not as a test failure. A running check is shown
with its state (`test (16) (IN_PROGRESS)`) and ends in exit 3 when the overall
wait (`CONCERTINO_CI_WAIT_TIMEOUT_SEC`, default 540) runs out.

The check list and the PR head are read in one response and the list is only
judged when that head equals the worktree's HEAD, so a green list that belongs
to the commit before the gate's own base-merge push never counts.

| Field | Type | Default | Purpose |
| ----- | ---- | ------- | ------- |
| `requiredChecks` | `string[]` | `[]` | Check names exactly as the PR shows them. Each must be present and `SUCCESS` (every entry of that name, if it appears more than once). A name that never appears fails the gate after the register wait. Unset: only the checks that are reported are judged, and a pass says so in a `NOTE`. If your checks chain with `needs:`, list the last job: a job that registers late is otherwise not noticed. |
| `hasChecks` | boolean | `true` | `false` declares that this repo has no CI. An empty list, or one with only `SKIPPED`/`NEUTRAL` checks, then passes with a `NOTE` that no CI was checked. A failed, cancelled or running check is still judged. Invalid together with `requiredChecks`. |

`hasChecks: false` is the owner's decision. An agent must not add it to get a
PR past the gate. The `NOTE` lines go to stderr (stdout stays exactly `PASS`).
An unreadable or malformed `concertino.config.json`, or an invalid `ci` block,
makes the gate fail naming the file; an absent file or block means the
defaults. `concertino validate` checks the block with the same code the gate
uses.

The three wait settings take whole seconds. Anything else (including a poll
interval of 0) falls back to the default with a `NOTE`, so the wait always ends.

## `costTracking`

```json
"costTracking": { "tokens": true, "enabled": false }
```

Those are the defaults: token counts are recorded, dollar figures are not.

| Field | Type | Default | Purpose |
| ----- | ---- | ------- | ------- |
| `tokens` | boolean | `true` | Records token counts. When it is not set and `enabled` is written out, it takes the value of `enabled`, so a config written before this field keeps its behaviour. |
| `enabled` | boolean | `false` | Dollar cost: adds `cost_usd` to each record, from the checked-in pricing table. Records tokens too, whatever `tokens` says. |

A project that already has `"enabled": false` written out stays off until it
sets `"tokens": true`. `concertino migrate` writes the derived `tokens` into
such a config.

### The hooks, and how to switch them off

While either field is true, `concertino sync` adds one hook to each of
`hooks.Stop`, `hooks.SessionEnd` and `hooks.SubagentStop` in
`.claude/settings.json`, running
`"$CLAUDE_PROJECT_DIR"/scripts/concertino/report-cost.sh`. An older
`scripts/concertino/report-cost.sh` entry is updated in place. Your own hooks
stay.

To switch it off, set both fields to `false` (or `"tokens": false` where
`enabled` is not written) and run `concertino sync`. Sync removes only hooks
whose command is exactly one of those two strings.

`concertino doctor`/`concertino validate` warn, in a "Cost tracking" section,
when tracking is on but a hook is missing.

### What is read and written

The hooks fire for every Claude Code session in the project. Each reads the
session's or sub-agent's transcript and writes `run.cost` events to the
ticket's log with the four token counts (fresh input, cache writes, cache
reads, output), model, role and ids. No transcript text is written or printed.
`.usage-seen` beside the log lists the message ids already counted, so a
resumed sub-agent is neither counted twice nor lost.

Usage is assigned to a ticket by, in order: `CONCERTINO_TICKET`; a sub-agent's
`TICKET_ID` in its prompt; for a main session, a `/concertino-deliver` or
`/concertino-address-failure` command or a `setup-worktree.sh` call naming a
ticket with a run directory, up to the next one or the first prompt you type
after that ticket is delivered. A session with none of these records nothing.

A `concertino-<role>` sub-agent with no `TICKET_ID` (and, for an orchestrator,
no `setup-worktree.sh` call) takes the ticket from the `ticket=` of its own
`emit-event.sh` calls and from its worktree or `workflow-state.md` paths, when
they name exactly one ticket with a run directory.

A **helper** is any other sub-agent (`Explore`, `general-purpose` and the
like). One that names no ticket takes the ticket of whatever spawned it, read
from the `.meta.json` Claude Code writes beside its transcript. Its record has
`role=script`, its `agent_type` and `spawned_by`, the nearest role above it
(`orchestrator` for the main session). The figures count it under
`spawned_by`, so moving work into helpers is not a saving, but it never stands
in for that role's own record.

### Seeing the figures

`concertino report tokens [--json]` shows tokens per merged ticket, by role
and by speed preset; the dashboard's METRICS panel shows the same when tall
enough. A merged ticket missing a record for any role it used is **unknown**:
listed, and left out of every average.

A `concertino-<role>` sub-agent whose ticket cannot be found leaves a line in
`.concertino/usage-unattributed.jsonl`: agent id, role, the four counts and
the first and last time, no text. A ticket whose run (first start to last
delivery) overlaps such an agent is also unknown, because the lost usage may
be its own, unless a later firing records that agent. The report states how
many such agents there are and which tickets they made unknown. This errs
towards unknown: a role agent you start by hand, or one lost by a parallel
run, does the same to every ticket running at that time.

### PR stacks

A [stack](ticket-stacks.md) is reviewed once, under its own `STACK-<n>` run.
That run is not a ticket: it is in no ticket count or average, and `report
tokens` shows its usage on its own line. The usage is not shared among the
members, so a ticket that landed through a stack is **unknown**, with the stack
named. A ticket that was offered to a stack and then delivered alone is judged
on its own records once its own final gate has passed after the last offer;
without that it is unknown, because a landing that was never recorded looks
the same.

The stack's orchestrator gets no `TICKET_ID`. With the `STACK` input in its
prompt it takes the first `STACK-<n>` its own calls or paths name, members
named beside it or not, so one that rebuilds under a new number stays on the
first.

### Limits

- Claude Code only. Codex and OpenCode runs have no usage records.
- The transcript format is Claude Code's own and undocumented. If it changes,
  nothing is recorded and tickets show as unknown.
- A sub-agent whose last stop is never reported after a resume is undercounted
  without showing as unknown.
- Older Claude Code versions write placeholder output counts for sub-agents
  (seen in 2.1.293, not in 2.1.341 or later). On such a version `out` reads far
  too low and the ticket still reads as complete.
- A helper whose spawner shows no ticket records nothing, and its ticket does
  **not** show as unknown, because nothing says the helper existed. This
  happens when the main session spawns it outside a delivery (before the first
  command or `setup-worktree.sh` call, or after the segment ends), when the
  `.meta.json` is missing or unreadable, or when the helper stops before its
  ticket has a run directory.
- A delivery started by free text, without the command or `setup-worktree.sh`,
  shows as unknown. A fleet driver's own session, and a command that names
  several tickets, are not counted.
- An inline delivery continued by free text in a new session records nothing
  for that session and leaves no trace, so the ticket can still read as
  complete.
- Lost main-session or helper usage leaves no trace: only a
  `concertino-<role>` sub-agent does.
- A nested helper with no `parentAgentId` in its `.meta.json` cannot be traced
  to its spawner, so without its own `TICKET_ID` it records nothing.
- An inline run that stops undelivered keeps collecting that session's later
  turns.
- Event logs are pruned after `dashboard.retentionDays` (30), so the figures
  cover that window. Save `report tokens --json` to compare before and after a
  change.

### The pricing table

`scripts/concertino/pricing-table.json`, synced from
`core/scripts/pricing-table.json`, is maintained by hand, not fetched. A model
with no entry gets token counts and no `$`, never a guessed price. Change it in
Concertino's `core/scripts/pricing-table.json` and run `concertino sync`; an
edit to the rendered copy is overwritten.

## `agentGuard`

A hook that refuses tool calls that would read or print a secrets file. It is on by default. What it refuses, and what it cannot catch, is in [agent-guard.md](agent-guard.md).

| Field | Type | Default | Purpose |
| ----- | ---- | ------- | ------- |
| `enabled` | boolean | `true` | Wires the guard into `.claude/settings.json`, `.codex/hooks.json` and the OpenCode plugin `.opencode/plugins/concertino-agent-guard.js`. `false` removes Concertino's entries and leaves the rest of each file. |
| `refuseInPlaceEdits` | boolean | `true` | Refuses `sed -i` and similar for the executor and the evaluator on Claude Code. Codex and OpenCode never refuse them. |

## `yieldGuard`

Hooks that stop an orchestrator sub-agent from ending its turn while an agent it started is still running. Off by default, Claude Code only. What it does and where it stops is in [yield-guard.md](yield-guard.md).

| Field | Type | Default | Purpose |
| ----- | ---- | ------- | ------- |
| `enabled` | boolean | `false` | Wires a `PostToolUse` and a `SubagentStop` hook into `.claude/settings.json`. `false` removes Concertino's entries and leaves the rest of the file. |
| `maxWaitMinutes` | integer, 1 or more | `240` | How long the guard keeps blocking for one child, counted from that child's latest launch or resume. |

## `devData`

How a delivery run removes the rows it creates in your dev datastore. Without
it, concertino has no way to reach your data.

```json
"devData": {
  "delete": "./scripts/dev-data.sh delete",
  "exists": "./scripts/dev-data.sh exists",
  "probe":  "./scripts/dev-data.sh probe",
  "exempt": [{ "kind": "audit-log", "reason": "append-only by design" }]
}
```

| Field | Type | Default | Purpose |
| ----- | ---- | ------- | ------- |
| `delete` | string | none | Removes the one item named by `CONCERTINO_FIXTURE_KIND` and `CONCERTINO_FIXTURE_ID`. |
| `exists` | string | none | Exits 0 and prints exactly `present` or `absent` for that item. Anything else is an error. Required with `delete`, and the reverse. |
| `probe` | string | none | Prints one `kind<TAB>id` line per row your project can attribute to `CONCERTINO_TICKET_ID`. Reported, never deleted. |
| `timeoutSec` | integer, 1 or more | `60` | Time limit for each command. |
| `exempt` | list of `{kind, reason}` | `[]` | Kinds left in place. Each item is printed with its reason. |

Each command is one line of shell. It runs from the ticket's worktree (from the
main checkout once the worktree is gone), with closed stdin, and must not depend
on the dev servers. The id arrives only in the environment: quote it, and pass
it to your datastore as a parameter, never spliced into a statement. Database
roles are rows too: record and delete them like any other kind.

**How it works.** The executor, evaluator and skeptic record each item with
`scripts/concertino/fixtures.sh record <TICKET> created|modified <kind> <id>`,
into `.concertino/runs/<TICKET>/fixtures.tsv` in the main checkout.
`fixtures.sh teardown <TICKET>` removes what was recorded as created, newest
first, retrying while anything still comes away (so a foreign key that refuses
a delete is handled by a later pass), and confirms each removal with `exists`.
The orchestrator runs it at Delivery and when a run is halted or parked;
`cleanup.sh --phase4` runs it again and refuses to remove the worktree while it
fails (`--force-teardown` overrides). `fixtures.sh check <TICKET>` reports
without deleting.

Items recorded as `modified` are listed, never reverted. An item another run's
ledger still claims is never deleted: both runs fail until you decide whose it
is and run `fixtures.sh release <TICKET> <kind> <id> <reason>` on the other.

**Limits.**

- A row nobody recorded is found only by `probe`. Without one it stays, and
  nothing reports it.
- A row recorded only as `modified` that `probe` also returns counts as
  unrecorded and fails the teardown, since the run does not claim it. `release`
  refuses it (there is no claim to drop), so only `--force-teardown` gets
  `cleanup.sh` past it. Have `probe` list rows the ticket created, not rows it
  touched.
- An orchestrator that dies without halting runs no teardown. Run
  `scripts/concertino/fixtures.sh teardown <TICKET>` by hand.
- With no `delete` and `exists`, a run that recorded a created item fails its
  teardown unless the item's kind is exempt. It never passes silently.
- `delete` is yours: if it cascades onto shared rows, concertino cannot tell.
- A run directory with an item still claimed (exempt ones included) is never
  pruned: its ledger is the only list of those ids.
- Run `concertino sync` after changing this block.

## Rendered output: track it or gitignore it

`concertino sync` writes rendered files into your project: everything under
`scripts/concertino/`, the `concertino-*` agents and commands for each
configured harness, and `.concertino/laws/`, `.concertino/ticket.md` and
`.concertino/workflow-state.template.md`. It also merges Concertino's part
into a few shared files that keep your own content: `.claude/settings.json`,
`AGENTS.md`, `.codex/config.toml` and `opencode.json`. With the agent guard on, it also writes `.codex/hooks.json` and `.opencode/plugins/concertino-agent-guard.js`.

Never edit a rendered file. The next sync overwrites it; change `core/` in
Concertino, or this config, instead. No rendered script expects to be changed
in your project.

Each file sync owns says so near its top (in a `_generated` key for JSON):

```
concertino:sync v<version> — do not edit by hand. Source: <path> (the next sync overwrites local edits)
```

`<path>` is the source inside Concertino (`core/`, `adapters/` or `lib/cli/`),
or your own `.concertino/roles/<role>.md` when a role is rendered from that
override. These files carry no marker:

- `.claude/settings.json`, `AGENTS.md`, `.codex/config.toml` and
  `opencode.json`, which keep your own content;
- `.codex/hooks.json`, whose schema Codex owns;
- `.concertino/workflow-state.template.md`, which is copied by hand into live
  `workflow-state.md` files, where the line would be false. Do not edit the
  template either.

`concertino eject` prints a role for you to change, so its output has only the
version line. Because the marker names the version, every marked file changes
when Concertino is upgraded: `concertino doctor` reports the copied assets as
differing until you re-run sync. (In the Concertino repository itself, a
version bump needs `scripts/concertino/` re-rendered in the same commit.)

Every lane works in a git worktree, and **a git worktree contains only
tracked files**. Sync records every path it wrote, relative to the project
root, in the `rendered` list of `scripts/concertino/.instrumentation-manifest.json`
(the render manifest, next to its CON-191 script digest). `setup-worktree.sh`
reads that list from the main checkout. For each path git did not check out
into the new worktree, it copies the main checkout's file in with `cp -p`.
A file git did check out (tracked on the lane's branch) is never
overwritten. Two setups are supported.

`concertino init` appends a block, marked `# >>> concertino >>>`, to your
`.gitignore` in either setup. It ignores working state (`/.concertino/*`,
except the hand-written role overrides in `.concertino/roles/`),
`concertino.config.json`, and the files under `scripts/concertino/` that are
generated from that config (`.concertino.env`, `speeds.json`, `gates.json`,
`follow-up-policy.json`, `.instrumentation-manifest.json`). It ignores no
rendered script, agent or command file. It only appends: a pattern your file
already covers, or re-includes by name with `!`, is left out, and once the
marker is there `init` changes nothing, so a line you delete from the block
stays deleted. To track the config, delete its line. `concertino doctor` warns
when git does not ignore `.concertino/cache/`, `runs/` or `worktrees/`.

**(a) Track the rendered output.** Commit everything sync renders and git does
not ignore. The files `init` ignores, `.concertino/laws/` and the
workflow-state template among them, stay untracked: lanes get copies, as in
(b). Lanes get the tracked files from git like any other file.

A fresh clone has no `concertino.config.json`, because `init` ignores it, so
`concertino sync` alone fails there. In this setup it is recommended to track
the config: delete its line from the block and commit the file. A clone then
needs only `concertino sync`, for the files that are still ignored. If you keep
the config ignored, copy it into the clone before you run `concertino sync`.
Do not run `concertino init` on a clone that lacks the config: it writes a new
config and renders it over your tracked files.

Each
re-render shows up as a diff you commit on its own, so set
[`cleanup.skipSync`](#cleanup) to `true`, or `cleanup.sh`'s end-of-run sync
leaves that diff for the next ticket's `git add -A` to sweep up. The render
manifest itself can be tracked or ignored. An ignored manifest is copied in
like any other untracked rendered path.

**(b) Gitignore the rendered output** and let `setup-worktree.sh` copy it in.
The ignore block (keep it exactly to these patterns):

```gitignore
# Concertino rendered output (`concertino sync`); setup-worktree.sh copies it into each worktree.
/.concertino/*
!/.concertino/roles/
/scripts/concertino/
/.claude/agents/concertino-*.md
/.claude/commands/concertino-*.md
/.codex/agents/concertino-*.toml
/.codex/prompts/concertino-*.md
/.codex/roles/concertino-*.md
/.opencode/agents/concertino-*.md
/.opencode/commands/concertino-*.md
```

It covers only files sync owns outright. The agent guard's `.codex/hooks.json` and OpenCode plugin can be tracked or ignored; `.claude/settings.json` stays tracked. Keep tracking the shared files
(`.claude/settings.json`, `AGENTS.md`, `.codex/config.toml`, `opencode.json`)
and your project's own commands and agents: a broader pattern such as
`/.claude/` or `/.claude/commands/` would also hide files sync never writes.
Moving an existing project from (a) to (b): run `concertino sync`, add the
block, then `git rm -r --cached` the paths it covers.

What (b) means in practice:

- **Sync the main checkout before lanes start.** Lanes copy from the main
  checkout, so it must hold a complete render. A missing manifest, a
  manifest from an older sync, or a listed path absent from the main checkout
  fails `setup-worktree.sh` with "run `concertino sync` in the main checkout",
  before any worktree is created.
- **A lane is pinned to the render that existed at its setup.** A sync after
  that does not reach a running lane's worktree. Re-running
  `setup-worktree.sh` for the same branch refreshes its copies.
- **`cleanup.skipSync` does not matter.** There is no tracked diff for an
  end-of-run sync to leave behind, so either value is safe.
- **Rendered-file history lives in Concertino, not your project.** Your repo
  no longer records which render a past lane ran. The CON-191
  `instrumentation_digest` on each `run.start` event still identifies the
  scripts it ran.

`setup-worktree.sh` also refuses a rendered path that is untracked **and not
gitignored** on the lane's branch. A copy there would show as untracked and
the next `git add -A` would commit it into the ticket's PR. The error names
each path: commit it (setup (a)) or ignore it (setup (b)).

`assert-phase.sh setup` checks that every path in the manifest exists in the
worktree, in either setup.

## `cleanup`

```json
"cleanup": { "skipSync": true }
```

Whether `cleanup.sh`'s end-of-run `concertino sync` is skipped. When `true`,
`renderEnv` emits `CONCERTINO_CLEANUP_SKIP_SYNC=1` into `.concertino.env`,
which `cleanup.sh` sources before reading the variable — so the setting
survives every re-render instead of being erased by the next sync.

**Set this when your project tracks its rendered output in git** (setup (a)
under [Rendered output](#rendered-output-track-it-or-gitignore-it)). With the
rendered files tracked *and* auto-sync on, every `cleanup.sh --phase4`
leaves uncommitted render changes in the working tree at the end of a ticket,
and the next ticket's `git add -A` sweeps them into an unrelated PR. That
failure is silent and crosses ticket boundaries — it corrupts a later PR, not
the one that caused it.

The trade is that renders become deliberate: you run `concertino sync` when
you mean to, and its diff is its own reviewable commit rather than a stray
addition to whatever ticket happened to finish last. For a project that
gitignores its rendered output (setup (b)), this setting does not matter:
there is no working-tree diff to leak. Gitignoring rendered output is safe
only because `setup-worktree.sh` copies it into each worktree; a worktree
contains only tracked files.

| Field | Type | Default | Purpose |
| ----- | ---- | ------- | ------- |
| `skipSync` | boolean | `false` | Skips `cleanup.sh`'s automatic end-of-run `concertino sync`. Omitting `cleanup` entirely leaves `.concertino.env` byte-identical to before this key existed. |

## `providers`

```json
"providers": {
  "ollama": {
    "baseUrl": "http://localhost:11434",
    "apiKeyEnv": "OLLAMA_API_KEY",
    "harnesses": ["codex", "opencode"],
    "models": { "executor": "llama3.1:70b", "evaluator": "llama3.1:70b" },
    "gateway": { "baseUrl": "http://localhost:4000", "apiKeyEnv": "LITELLM_API_KEY" }
  }
}
```

Provider-aware model configuration — distinct from `harnesses` (the three tools
that render). Scoped today to a single named provider, `ollama`, which points a
subset of this project's configured `harnesses` at a locally-hosted Ollama
instance. Omit `providers` entirely (the default) to leave every harness on its
existing hosted-model behavior — nothing here is inferred from a model-id
string that merely *looks* like an Ollama tag.

| Field | Type | Default | Purpose |
| ----- | ---- | ------- | ------- |
| `ollama.baseUrl` | string | `http://localhost:11434` | Ollama's own API root (not the OpenAI-compatible `/v1` suffix — each harness's adapter appends what it needs). |
| `ollama.apiKeyEnv` | string | — | Name of the environment variable holding a credential for `baseUrl`, if Ollama is behind auth. Never the credential value itself — mirrors `worktree.envFiles`'s path-not-secret convention. |
| `ollama.harnesses` | `string[]` | — | Subset of this project's configured `harnesses` that should route through Ollama. The load-bearing field: `concertino sync`/`doctor`/`validate` read this directly rather than guessing from a model-id string. |
| `ollama.models` | object | — | Per-role fallback model id (`orchestrator`/`executor`/`evaluator`/`skeptic`/`auditor`), used when a harness in `ollama.harnesses` has no explicit `models.<harness>.<role>` override for that role. An explicit override always wins. `sync` folds these resolved ids into `scripts/concertino/speeds.json` for every Ollama-routed (harness, role) pair, so `resolve-speed.sh` — and through it a run's `READY models=`, `workflow-state.md` `MODELS`, and the orchestrator's call-time model overrides — reports the local model, matching the rendered agent files. |
| `ollama.gateway` | object | — | **Optional.** Anthropic-compatible proxy (e.g. [LiteLLM](https://docs.litellm.ai/)) fronting Ollama. NOT required for `"claude-code"` to appear in `ollama.harnesses` — Ollama serves a native Anthropic-compatible endpoint, so Claude Code can reach it directly. Configure a gateway only to front Ollama with a real proxy (auth, multi-model remapping, request logging); when present, `baseUrl` must be set on it or `concertino validate` fails with an actionable error. |
| `ollama.gateway.baseUrl` | string | — | The gateway's Anthropic-compatible base URL. Rendered into `.concertino.env` as `ANTHROPIC_BASE_URL` when set. |
| `ollama.gateway.apiKeyEnv` | string | — | Name of the environment variable holding the gateway credential. Rendered into `.concertino.env` as `CONCERTINO_OLLAMA_GATEWAY_API_KEY_ENV` (the *name*, never the value) — the operator's own shell/secrets manager sets `ANTHROPIC_AUTH_TOKEN` from it before launching `claude`. |

**Per harness:**

- **Codex** — routed with Codex's own first-class local flags:
  `codex --oss --local-provider ollama -m <ollama.models.orchestrator>`.
  Concertino does **not** write a `[model_providers.ollama]` block, because
  Codex ignores `model_providers` in a *project-local* `config.toml` (it is a
  user-level key) and warns about it on every launch; pairing that with a
  `-c model_provider=ollama` override made runs fail outright with
  `unknown input item type: "additional_tools"`. `sync` writes only a
  documentation block into `.codex/config.toml` (merge-marker guarded, so
  hand-authored content outside it survives a re-sync), and each
  Ollama-routed role's `.codex/agents/concertino-<role>.toml` gets a
  `model_provider = "ollama"` line. A role is Ollama-routed iff its harness is
  in `ollama.harnesses` **and** it has no explicit `models.codex.<role>`
  override — an override always keeps that one role on its hosted provider.

  **Codex's `--oss` path requires a THINKING-capable model.** It refuses
  anything else with `"<model>" does not support thinking`, so a strong coding
  model without a reasoning mode (e.g. `qwen3-coder`, `devstral`,
  `qwen2.5-coder`) cannot drive Codex locally. Check before configuring:

  ```bash
  ollama show <model> | grep -A5 Capabilities   # needs: tools, thinking
  ```
- **OpenCode** — when `"opencode"` is in `ollama.harnesses`, `sync` merges a
  `provider.ollama` entry (OpenAI-compatible, pointed at `ollama.baseUrl` +
  `/v1`) into `opencode.json`, exposing any explicit `ollama.models` ids.
- **Claude Code** — two routes, mutually exclusive per project, chosen purely
  by whether `ollama.gateway` is configured (no separate route key):
  - **direct** (`"claude-code"` in `ollama.harnesses`, no `ollama.gateway`
    configured) — Ollama serves a native Anthropic-compatible `/v1/messages`
    endpoint, so `ANTHROPIC_BASE_URL` points straight at `ollama.baseUrl`, and
    Claude Code's role models resolve through `ollama.models.<role>` exactly
    like every other Ollama-routed harness (real Ollama model ids, e.g.
    `qwen3:8b`, in `.claude/agents/*.md`'s `model:` frontmatter). Ollama's own
    endpoint needs no credential, but the `claude` CLI itself falls back to
    interactive OAuth login without a non-empty `ANTHROPIC_AUTH_TOKEN` —
    `sync` renders a placeholder (`ollama-local`) by default, or, when
    `ollama.apiKeyEnv` names a real credential instead, only that variable's
    *name* (never its value, never the placeholder) — see
    `CONCERTINO_OLLAMA_API_KEY_ENV` below.
  - **gateway** (`ollama.gateway` configured) — unchanged pre-CON-75
    behavior: an Anthropic-compatible gateway remaps the model id, so
    `.claude/agents/*.md`'s `model:` frontmatter stays an ordinary hosted
    alias/string, and `ollama.models`'s per-role fallback tier does not apply
    — only the gateway env vars above are rendered.

  `.concertino.env` accordingly gets, on the direct route,
  `ANTHROPIC_BASE_URL=<ollama.baseUrl>` plus either
  `ANTHROPIC_AUTH_TOKEN='ollama-local'` (no `apiKeyEnv`) or
  `CONCERTINO_OLLAMA_API_KEY_ENV=<ollama.apiKeyEnv>` (name only — the
  operator's own shell/secrets manager is responsible for having that named
  variable, and `ANTHROPIC_AUTH_TOKEN` itself, already set before launching).

`concertino doctor` performs a best-effort, non-fatal reachability check
against `ollama.baseUrl` (and `ollama.gateway.baseUrl`, when Claude Code is
gateway-routed), reports whether `apiKeyEnv`/`gateway.apiKeyEnv` are set —
never their values — and, whenever `"claude-code"` appears in
`ollama.harnesses`, reports which route (`direct` or `gateway`) it resolves
to.

**Per-ticket provider routing (`provider:<value>` ticket label).** With
`providers.ollama` configured, an individual ticket can flip between the
local provider and the subscription default — per run, while other tickets
stay on theirs — by carrying a `provider:<value>` label (mirroring the
`harness:<value>` convention): `provider:ollama` (alias `local`) routes that
run's models through the Ollama map; `provider:default` (aliases
`subscription`, `cloud`) pins a run back to hosted models on a project whose
default routing is Ollama. The dashboard injects the choice into that
ticket's tmux window at spawn time (`CONCERTINO_PROVIDER`, which
`resolve-speed.sh` honors over the project default; plus, for claude-code,
the per-window `ANTHROPIC_BASE_URL` flip — `providers.ollama.baseUrl` on the
direct route, `ollama.gateway.baseUrl` on the gateway route, plus a
placeholder `ANTHROPIC_AUTH_TOKEN` on the direct route — and codex rides a
`--oss --local-provider ollama` CLI override instead). Labels that can't
actually route — no `providers.ollama` at all, or `ollama.gateway`
configured but incomplete (no `baseUrl`), or ambiguous double labels — are
ignored rather than half-applied, exactly like the harness label's own
invalid cases. `provider:ollama` on claude-code works on either route now
(direct or gateway) — it no longer requires a gateway to be configured. The
launch plan annotates re-routed rows with `⇒ ollama` before anything starts.

**Switching providers/models while other tickets are in flight.** A run
resolves its models exactly once, at setup (`setup-worktree.sh` →
`resolve-speed.sh` against the rendered `speeds.json`), and carries them in
`workflow-state.md` for the rest of the run — so editing
`concertino.config.json` and re-running `concertino sync` changes what the
*next* launch resolves, not what live runs snapshotted. Live codex/opencode
processes read `.codex/config.toml`/`opencode.json` at process start, so
provider rewiring lands on the next launch there too. Two caveats: the
rendered agent files (`.claude/agents/*.md`, role bodies) are re-read each
time a live orchestrator spawns its next sub-agent, so a mid-flight sync can
refresh their *contents* under a live run (models stay pinned — the
orchestrator passes its snapshotted per-role model into each call); and
`cleanup.sh` re-runs `concertino sync` at the end of every successful run,
so a pending config edit takes effect at the next cleanup or manual sync,
whichever comes first.

## `commitTrailer`

```json
"commitTrailer": "Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>"
```

Trailer appended to the squashed commit and the archive commit. Leave `""` for none.
