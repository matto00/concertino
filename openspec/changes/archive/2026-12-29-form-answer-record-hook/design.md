# Design

Short on purpose. Where a rule is code, a test states it.

## Flow

`concertino ask <id>` -> driver passes the printed input to AskUserQuestion -> PreToolUse notes the source -> owner answers -> PostToolUse records.

## Decisions

### 1. The record closes nothing and satisfies no gate

One rule for every reader of the log: **an `escalation.answered` with `answer_source=form-hook` is a record, not a resolution.** The question stays open until a current answer path resolves it.

The event has `answer_source=form-hook` (not `human`: the hook cannot know who answered; `verify` checks that later), no `answer`, no `sub_answers`, no `resolution_channel`, and carries `form_option`, `form_answer`, `form_notes`, `head_sha`, `form_session`, `tool_use_id`, `record`, `escalation_id`.

Readers that close or clear on `escalation.answered` today, each changed to skip `form-hook`, each with a test:

| Reader | What it would otherwise do |
| --- | --- |
| `core/scripts/lib/gate-verdicts.cjs` | nothing today (no `answer` field); skipped explicitly as a second guard |
| `lib/ui/reducer.js` | clear `run.escalation`: screen and fleet pane stop offering the answer, the run becomes reapable, the queue says the owner is not needed |
| `lib/ui/escalations.js` | make `concertino answer` refuse |
| `lib/ui/screens/fleet/metrics.js` (`buildEscalationHistory`) | mark it resolved with no decision |
| `core/scripts/emit-event.sh` `log_state` | a killed or timed-out `--await` writes no timeout and skips a stored answer |

Timeline views (drilldown, fleet pane labels) may show the event; they change no state. The executor re-checks for any further reader.

Consequence, stated plainly: until CON-339, a run still continues only through the current answer paths; the hook adds the record beside them. The hook writes no `answer.json`, so no waiter wakes on it.

A project whose rendered scripts predate this change would treat the record as closing inside `--await`. So `ask` refuses when the target's `scripts/concertino/emit-event.sh` or `lib/gate-verdicts.cjs` does not mention `form-hook`, and says to run `concertino sync`. `ask` only reads those files.

### 2. `ask`

`concertino ask <escalation-id> --question "<wording>" --option "<label>=<token>" [--means "<text>"] ... [--out=DIR]`

- Finds the raise with that id in the main checkout's run logs. Refuses unknown, ambiguous or already answered ids.
- An escalation with sub-questions takes one `--question` group per sub-question, in order, all in one call. More than 4 is refused (the form holds 4); those use the current paths.
- Each group must map every option of its (sub-)question exactly once, no others. Unique labels; the label is split at the last `=`. 2 to 4 options (tool limit); a question with fewer or more is refused.
- A token listed in `lib/ask/policy.json` (`proceed-to-execution`, `proceed-to-delivery`) gets that file's description; `--means` for it is refused. Other options take `--means`, or a neutral default naming the token.
- The printed question is `<wording> [<TICKET> <code>]`, code derived from the escalation id and sub-question index, so two tickets never share text. `header` is the ticket id cut to 12 characters; `multiSelect` is always false (several choices arrive as one ", " joined string and labels may hold commas).
- Stores one registration per escalation id under `<main>/.concertino/asks/` (a new `ask` replaces it, except that the same question text and options with a different label-to-token mapping is refused, since an open form could then be read with the wrong mapping), with the exact question object and the commit the question is about (HEAD of the run's worktree from `run.start`; `unknown` if unavailable).
- Prints one JSON object: `{"questions": [...], "metadata": {"source": "concertino:<main>"}}`. For two tickets the driver concatenates `questions` (same project, at most 4).

### 3. Hook

One script, `hooks/ask-record/hook.cjs`, registered in `hooks/hooks.json` for both events with matcher `AskUserQuestion`; logic in `lib/ask/`. It runs in every session, so it does nothing unless the source starts with `concertino:`. It prints nothing that blocks or alters the tool call and always exits 0; an internal failure is reported to the driver as `additionalContext` when possible.

- PreToolUse: note `tool_use_id -> source` in the plugin data directory (fallback: a per-user temp directory). Never reads answers from this event.
- PostToolUse: source from `tool_input.metadata`, else from the note. Records nothing if `tool_response.afkTimeoutMs` is present, or no answers.
- A question is recorded only when the whole question object (text, header, option labels and descriptions, multiSelect) equals a registration. So a changed gate description records nothing.
- Per escalation: all of its sub-questions must be matched and answered in this call, else nothing for it. Escalations settle independently.
- An answer equal to a label yields that token; anything else is free text with no token.
- Writes the full record, word for word, to `.concertino/runs/<T>/form-answers/<escalation-id>/<tool_use_id>.json` (not `answers/`, which waiters read). Created exclusively, so a repeat firing adds no second event. Then appends one event through `emit-event.sh`. If the event line would exceed the 4000-byte limit, the text fields are left out of the event and `record` points at the file. If the append fails, the record file is removed and the driver is told.
- **The script run is the plugin's own `core/scripts/emit-event.sh`, never one found under the source path.** The source is model-supplied; hooks run outside permission checks.
- **Nothing under the source path is executed or sourced.** `emit-event.sh` sources `<checkout>/scripts/concertino/.concertino.env` when none sits beside it, which the plugin copy never has. It gains a switch, `CONCERTINO_NO_PROJECT_ENV=1`, that skips that fallback; the hook sets it and passes `project=` from the escalation's own raise in the run log. The hostile-source test plants both an `emit-event.sh` and a `.concertino.env` and asserts neither ran.
- **Written paths are checked (security review):** the hook writes only where the run's plain, unlinked `events.jsonl` already holds that escalation open and the registration fits its options; ticket, escalation id and `tool_use_id` match strict patterns and nothing is written through a link, else nothing is recorded.
- Because the question stays open, `ask` accepts it again (for example after free text), and a second form appends a second event. Intended: one event per form answer. The record file holds values verbatim; the event may render a value such as `42` as a number.
- Afterwards it tells the driver (`additionalContext`) what was recorded and that the current answer path is still needed.

Payload shape used by tests (synthetic): `session_id`, `transcript_path`, `cwd`, `hook_event_name`, `tool_name`, `tool_use_id`, `tool_input{questions, metadata}`, `tool_response{questions, answers{<question text>: string}, annotations{<question text>: {notes}}, afkTimeoutMs?}`. The record also keeps `transcript_path` for CON-339.

### 4. Doctor

In a new file, called from `doctor.js`, only when `claude-code` is a harness. Config directory is `CLAUDE_CONFIG_DIR` or `~/.claude`.

- Fail: no installed and enabled `concertino` plugin whose `hooks.json` registers both events on AskUserQuestion with an existing script.
- Warn: any other PreToolUse, PostToolUse or PermissionRequest hook whose matcher matches AskUserQuestion, in user settings, project `settings.json` / `settings.local.json`, or another enabled plugin.
- Output names the file and event only, never settings content.
- Existing doctor tests point `CLAUDE_CONFIG_DIR` at a temp fixture.

### 5. Reaching the owner

The installed plugin is a copy of version 0.1.1. `claude plugin validate .` must accept `hooks` beside `modules` in `hooks.json`. Bump `.claude-plugin/plugin.json` and `marketplace.json` to 0.1.2; the owner updates the plugin and restarts sessions. This goes in the PR body and docs.

## Gate-Chain Implications Checklist

Not applicable: `.husky/**` is not touched.

## Out of scope

`verify`, `rule`, transcript checks, refusing `answer_source=owner` in `emit-event.sh`, role file and fleet-driver skill changes, removing old paths.

## Risks

- `afkTimeoutMs` is undocumented; if it vanishes a self-closed form could be recorded. No gate reads the record; CON-339 rechecks the transcript.
- The record file and event can be forged by an agent with the same user. Accepted by the design; nothing relies on it yet.
- Must not edit `stack.sh`, `lib/stack.cjs`, `check-merge-readiness.sh` (live lane CON-323).
