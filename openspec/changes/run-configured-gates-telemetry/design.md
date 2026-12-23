## Context

`gate.result` is emitted only by `assert-phase.sh` and `start-servers.sh`. `lib/cli/render.js` renders `{{block:gates}}` as a list of bare commands for the executor and evaluator.

## Goals / Non-Goals

**Goals:** every configured gate run by the executor or evaluator is recorded mechanically (not from agent narration).

**Non-Goals:** evidence reuse (CON-264); new dashboard views; permission, settings or agent-guard changes; enforcing that a role actually called the script.

## Decisions

1. **A wrapper script, not a self-reported emit.** Having the role call `emit-event.sh` after a bare command would put the status back in agent narration.
2. **The script takes a gate ID, not a command.** `run-gate.sh <TICKET_ID> <gate-id>` looks the command up in the rendered gate list (decision 3). It is therefore not a general command runner that could carry an arbitrary command past the agent guard or a permission rule. An unknown id, or a missing or unreadable list, exits non-zero with a message, runs nothing and emits nothing.
3. **The list is written by `concertino sync`, from the same config the roles are rendered from.** Sync writes `scripts/concertino/gates.json` (an ordered list of `{id, name, when, command}` under the key `gates`, in an object so it can carry the sync marker) in the same run that renders the role text, so a `sync --config=PATH` project gets the gates its roles show. The script never reads `concertino.config.json`. It reads `<main checkout>/scripts/concertino/gates.json` (main checkout found with `git rev-parse --git-common-dir` from its own directory, as sibling scripts find `.concertino.env`), because the role files in use are the main checkout's last sync; if that file is absent it reads the one beside itself. `gates.json` is config-derived, so it is handled like `speeds.json`: never committed, listed in this repo's `.gitignore`, in `lib/cli/gitignore.js` `PATTERNS` and in the "Rendered output" list of `docs/config-reference.md`, and given its own line in `lib/cli/diff.js`.
4. **Run semantics.** The command runs through `bash -c` in the caller's cwd, in the foreground, with stdout and stderr captured to one file and printed to the caller when the command ends (the tool call returns only then anyway). Capturing to a file, not a pipe, means a background process left by a gate cannot hold the script open. The file is a private `mktemp` file (mode 600), removed on every exit path. The script prints the command before running it and exits with the command's status. TERM/INT are trapped only so the script survives long enough to report: bash runs the trap after the foreground child returns, and the CHILD'S exit status alone decides pass or fail, so a late signal never turns a successful gate into a fail.
5. **Event.** `gate.result ticket=<T> gate=<id> status=pass|fail duration_ms=<n> [first_error=<text>]`, `CONCERTINO_ROLE` kept from the caller if set, else `script`. `duration_ms` uses `lib/now-ms.sh`. `first_error` is the first captured line matching, after optional leading whitespace and case-sensitively, `^(not ok |FAIL\b|✖ |(Error|error|ERROR)\b|[A-Za-z]*(Error|Exception):|error\[)`; else the last non-empty line; else `exit <n>`. NUL bytes are stripped from the candidate (the redactor leaves a NUL-holding input unmasked), then it is redacted with `redact-secrets.cjs`, THEN truncated to 300 characters. The redactor's "nothing matched" status (exit 3) means use the line as is; any other redactor failure records `exit <n>` instead of raw text.
6. **Telemetry never decides the gate.** A failed emit is reported on stderr and leaves the exit status unchanged.
7. **Rendering.** Each gate renders as `"$WORKTREE_PATH/scripts/concertino/run-gate.sh" "$TICKET_ID" <id>` (id shell-quoted), with the configured command shown beside it for information, and one sentence saying to run the gate only that way, passing the long tool timeout. The path is absolute through `$WORKTREE_PATH` because the evaluator's clean worktree is a plain `git worktree add` that lacks gitignored rendered scripts; the command still runs in the caller's cwd.
8. **Gate ids.** Gate names are not unique (`concertino init` itself writes two `test` gates for a two-ecosystem repo), and the dashboard folds results by name, so a later pass would hide an earlier fail. At sync each gate gets an id in config order: its name; a repeated name gets `-2`, `-3`, ..., skipping any value that is some gate's configured name or an id already given. One function computes it for both the role text and `gates.json`; the id is both the argument and the event's `gate`. Existing configs with unique names are unaffected.

## Risks / Trade-offs

- The tool call no longer shows the command to the guard or auto mode classifier: a configured command the guard would refuse if typed bare is not seen once wrapped (already true of `npm test`). Accepted, because the ticket asks for this routing and the guard's code is unchanged; the delivery summary tells the owner. "Only configured commands run" assumes agents do not edit the config or `gates.json`, which no guard rule protects.
- A project whose `permissions.allow` covers the bare gate commands may now be prompted for `run-gate.sh`. No permission change is made here; the delivery summary tells the owner.
- A role prompt rendered before this change keeps running bare commands until the next `concertino sync`.

## Migration Plan

`concertino sync` copies the new script, writes `gates.json` and re-renders the roles. A project whose `.gitignore` block predates this change must ignore (or commit) `gates.json` itself, because `init` never updates an existing block and `setup-worktree.sh` fails naming an untracked, unignored rendered path; the delivery summary tells the owner. Rollback is reverting the change and syncing.

## Planner Notes

No escalation: no new dependency, no breaking API change.
