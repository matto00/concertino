## Context

Concertino renders agent prompts and settings into consuming repos. `lib/cli/emit.js` already merges permission rules and cost hooks into `.claude/settings.json`. There is no PreToolUse hook anywhere in the repo.

Facts checked against the vendor docs on 2026-12-15:
- Claude Code: settings hooks also fire inside subagents, and the payload then carries `agent_type`. Exit 2 blocks and shows stderr to the model. Any other failure (missing script, timeout, exit 1) does not block unless the hook sets `onFailure: "block"`. A `Bash` matcher also covers Monitor commands from v2.1.314.
- Codex: `.codex/hooks.json`, same event name and exit-2 contract. Shell calls arrive as `tool_name: "Bash"`. There is no Read or Grep tool. The PreToolUse payload documents no agent type. A project hook is skipped until a human trusts it with `/hooks`, and again after each change.
- OpenCode: `.opencode/plugins/*.js`. V1 uses `"tool.execute.before"(input, output)`, V2 uses `ctx.tool.hook("execute.before", event)`; throwing blocks the call (the vendor's own example refuses `.env`). One default export can carry both.

## Goals / Non-Goals

**Goals:** stop the ordinary, careless ways an agent prints secrets; tell it to park; ship to every consuming repo through sync.

**Non-Goals:** stopping an agent that is trying to get round it. This is a guardrail, not a sandbox. Rotation, file permissions and OS sandboxing are out of scope. Scrubbing existing transcripts is out of scope.

## Decisions

### D1. One Node script, `.cjs`, with pure functions

`core/scripts/agent-guard.cjs` exports `evaluate(payload, opts) -> {allow:true} | {allow:false, rule, detail}`; running it as a program reads stdin and exits 0 or 2. Bash was rejected: telling `git commit -m "never read .env"` from `cat .env` needs a tokenizer. `.cjs`, not `.js`: in a consuming repo with `"type": "module"` a `.js` file would fail on `require`, and a crashing hook does not block. Zero dependencies. Put the tokenizer in `core/scripts/lib/shell-words.cjs` so each file stays focused.

### D2. Which files are protected

A path is protected when its last segment matches `^\.env([.~].*)?$` or is `.concertino.env`, and does not end in `.example`. For Read and for Grep's `path`, the resolved real path is checked too, so a symlink with another name is caught. A missing file is judged by name alone. The guard never opens a candidate file.

### D3. Shell commands: refuse by default, allow a short list

Parse the command into pipelines of simple commands: words after quote removal, assignments, redirects, heredoc bodies. Recurse into `$(…)`, backticks, `<(…)`, subshells, `bash|sh|zsh -c`, `eval`, shell heredocs, and the wrappers `sudo nice nohup time timeout command builtin exec env stdbuf ionice setsid xargs`. Strip keywords (`if then else elif do while until !`, `{`, `(`).

Rule `env-file-read`: a simple command that names a protected path in any word is refused unless one of these holds. A word is split on `=`, `:` and `@`, so `--env-file=.env`, `HEAD:.env` and `@.env` count. A glob whose basename could match a protected name counts (`.env*`, `.e*`, `.*`, `*.env`); a bare `*`, `**` or `**/*` does not, in shell words and in the Grep tool's `glob` alike. A word that contains whitespace is prose (a PR title, a commit message, an event reason) and is not a path, unless the program is a shell or interpreter, or the word as a whole names an existing file.
- The program only touches names or metadata: `ls stat test [ [[ touch rm chmod chown mkdir wc du realpath readlink basename dirname sha256sum md5sum echo printf`.
- `git` with `add` (no `-p`), `rm`, `check-ignore`, `ls-files`, `status`, `commit`.
- `find` without `-exec`, `-execdir`, `-ok`, `-okdir`, and not feeding `xargs`.
- `cp`, `mv`, `install`, `rsync` where the copy stays protected: the destination's last segment is itself a protected name, or the destination ends in `/` or is an existing directory (the name is kept). This covers creating one from `.env.example`, and the evaluator's clean-worktree step, which must populate an env file. A copy to any other name is refused.
- It is only an output redirect target (`> .env`).
- The word is an exclusion: `--exclude=…`, `--exclude …`, `tree -I …`, `!…`, `:!…`, `:(exclude)…`.
- It is the search pattern of `grep egrep fgrep rg ag` or `git grep`, the script of `sed`/`awk`, the filter of `jq`/`yq`, or the value of `--jq`; not a file operand. `git grep` searches tracked files, so it passes unless a file operand names a protected path.
- The program is `node …/scripts/concertino/env-keys.cjs` (or that path directly).

An input redirect from a protected path is always refused. So is assigning one to a variable (`F=backend/.env`), because the later `cat $F` cannot be judged. In a pipeline, `xargs` after a stage that names a protected path is refused unless xargs runs a program on the metadata list.

**Directories.** Relative paths resolve against the payload's `cwd`, then follow literal `cd DIR` within the command, so `cd /abs/worktree && grep -rn X backend` is judged in the right tree. A `$VAR` or `${VAR}` assigned a literal earlier in the same command is substituted. A directory that still holds an unknown variable cannot be judged: the search is allowed, and the docs list it. `git -C DIR` needs no tracking, because git commands are judged by name only.

Recursive search: `grep -r`/`-R` prints matching lines of any env file below its directories, and that is how a search for a setting name leaks. When no `--include`/`--exclude` keeps env files out, walk the named directories (the current one when none is named; names only, breadth first, depth 6, at most 20,000 entries, 200 ms, skipping `.git` and `node_modules`) and refuse if a protected file is there. The refusal names the fix: search tracked files with `git grep`, or add `--exclude='.env*' --exclude='*.env'`. The same walk applies to `rg` only with `-uu`, `-uuu`, or `--no-ignore` together with `--hidden`. It also applies to `find` when it runs another program on what it finds (`-exec`, or a pipe into `xargs`) and that program is not on the metadata list, unless the find has a name filter that cannot match a protected file, or excludes them. If the walk hits a bound it allows; the docs list this.

Inline code (`python|python3|node|ruby|perl` with `-c`/`-e`/`-p` code or a heredoc) is scanned as text for a quoted protected path or `/proc/…/environ`.

Rule `proc-environ`: any file operand, input redirect or inline-code string matching `/proc/<anything>/environ`. Programs that only print their arguments (`echo printf`) and `git commit` are exempt.

Flag clusters are read left to right and stop at a flag that takes an argument, so `ruby -Ilib`, `perl -MTime::HiRes` and `sed -es/i/x/` are not in-place edits. The tokenizer skips `#` comments.

Rule `env-dump`:
- `env` with no command after its options and assignments. `env VAR=x cmd args` is judged as `cmd args`; `env VAR=x` alone dumps and is refused.
- `printenv` with or without a name.
- `set`, `export`, `declare`, `typeset`, `readonly` with no operands; `export -p`, `declare -p`, `declare -x` with no name, and the same for the other three. `set -e`, `set -euo pipefail`, `set -- a`, `set -o`, `set +o`, `export X=1` and `declare -f` pass.
- `sbt sbtn sbtx` when an argument has `show`, `print` or `export` followed by a task ending in `envVars`. Input piped or fed by heredoc to sbt is scanned the same way.
- `ps` whose first argument is a BSD option cluster containing `e` (`ps auxe`, `ps eww`). `ps -e` passes.
- inline code that prints the whole `os.environ` or `process.env`.

Rule `in-place-edit`, only when `refuseInPlaceEdits` is on and `agent_type` is `concertino-executor` or `concertino-evaluator`:
- `sed` with `-i`, a cluster containing `i` (`-Ei`, `-ni`), or `--in-place…`; `perl`/`ruby` with `-i` in a flag cluster; `gawk -i inplace`.
- inline python, node, ruby or perl code that opens a file for writing or calls `write_text`, `write_bytes`, `fileinput` with `inplace`, `writeFile(Sync)`, `appendFile(Sync)`, `createWriteStream`, `File.write`.
- The message points at Write/Edit, or `git apply` for a mutation check (the evaluator has no Edit tool). It applies to every target, temp files included: judging targets inside arbitrary code would be guesswork.

If the tokenizer cannot parse a command (unbalanced quotes), fall back to a plain text search for a protected name, `/proc/…/environ` or `printenv`, and refuse on a hit.

### D4. Read and Grep tools

Read: `file_path` (also `path`, `filePath`). Grep: `path`, or a `glob` that could match a protected name. `!`-negated globs and `*.example` pass. The search `pattern` is not judged. A Grep over a directory relies on the tool's own ignore rules, so an env file that is not gitignored can still be searched; the docs say so.

### D5. The refusal text

Stderr: rule id, the matched name (never the whole command, which may itself hold a secret), then the one sanctioned route for that rule (key names through `env-keys.cjs`, Write/Edit, `git grep`, or a health or config endpoint), then the line "Using that route is not a retry.", then: park this step and report it to your caller; do not retry it in another shape, with another tool, or through another agent. A refusal that names no route (`bad-payload`, `guard-error`) has no route line or sentence.

### D6. Failure behaviour

| Case | Result | Why |
| --- | --- | --- |
| stdin is not a JSON object, or has no string `tool_name` | refuse (exit 2) | The harness always sends one. Nothing can be judged, and a leaked key cannot be recalled while a refused call can be repeated. |
| `Bash`/`Read` with its main field missing or not a string | refuse | same |
| `Monitor` with no `command` | allow | its WebSocket form has none |
| `Monitor` with a non-string `command` | refuse | same as the first row |
| `Grep` with no `path` or `glob` | allow | both are optional in the tool |
| A tool name the guard does not know | allow | the matcher decides what reaches it |
| An exception inside the guard | refuse, naming the guard and `agentGuard.enabled` | same as the first row |
| Script or `node` missing, or the 10 s hook timeout | **call goes ahead**, harness shows a hook error | see below |

The last row is fail open on purpose. A repo may track `.claude/settings.json` while gitignoring rendered scripts (helio does). A fresh clone then has the hook but no script, and `onFailure: "block"` would refuse every tool call, including those needed to run sync. `doctor` reports a wired hook whose script is missing. There is no environment variable or flag that turns the guard off per call.

### D7. Rendering and merging

New module `lib/cli/agent-guard.js` (emit.js is already 560 lines), used by `emitClaude`, `emitCodex`, `emitOpencode` and `diff.js`, so sync and diff cannot disagree.

Claude Code entry, under `hooks.PreToolUse`:

    { "matcher": "Bash|Monitor|Read|Grep",
      "hooks": [ { "type": "command", "timeout": 10,
        "command": "node \"$CLAUDE_PROJECT_DIR\"/scripts/concertino/agent-guard.cjs --in-place-edits=refuse" } ] }

Codex entry in `.codex/hooks.json`, matcher `Bash`, command `node "$(git rev-parse --show-toplevel)/scripts/concertino/agent-guard.cjs" --in-place-edits=allow`.

Ours is any handler whose `command` contains `scripts/concertino/agent-guard.cjs`. The merge:
- keeps every other event, group and handler, in order;
- updates our handler in place if it exists, and appends our own group if not, so a second sync changes nothing. Duplicates of ours collapse to one;
- keeps the file's own indent when it does write;
- leaves the file's bytes alone when nothing changed, but still records it as rendered so worktrees receive it (CON-253);
- on disable, removes our handler, then a group, event or `hooks` object only if our removal emptied it. A `.codex/hooks.json` left as `{}` is deleted. If nothing of ours is present, nothing is written.

**Malformed settings file.** Today `readSettingsJson` turns invalid JSON into `{}` and the merge then overwrites the file. With this guard on by default that would hit every project. If the file exists and is not a JSON object, or our target arrays have an unexpected type, sync leaves it untouched, prints a warning naming the file, and exits non-zero at the end with the rest of the render complete. This covers the two existing mergers too, since they share the file. `diff` reports it and does not print a replacement.

OpenCode: an owned file `.opencode/plugins/concertino-agent-guard.js` carrying a generated-by header, with V1 `server()` and V2 `setup()` in one plain default export with an `id` and no import of the SDK. The docs state the minimum the vendor documents for this form (V1 1.18.29). Neither OpenCode nor Codex gives the hook a role, so the in-place rule is off on both and documented as a gap. It maps `bash`/`shell`, `read` and `grep` onto the guard's payload and throws the refusal text. If the guard script is missing it logs and allows, like the other two. On disable it is deleted only if the header is ours.

### D8. Config

`agentGuard: { enabled: true, refuseInPlaceEdits: true }`, in `withDefaults`, the schema and `docs/config-reference.md`. On by default because CON-286 asks that every consuming project gets it. Unlike `agentMerge` and `costTracking`, turning it off removes the entries: those are grants and telemetry, this one changes what every session may do. `doctor` gets an "Agent guard" section: entry present per configured harness, script present, and for Codex a reminder that the hook must be trusted.

It applies to every Claude Code session in the project, not only Concertino roles. The leak is the same whoever runs the command, and fleet drivers are plain sessions. The in-place rule stays limited to the two roles.

### D9. Redaction when evidence is persisted

Concertino copies evidence and no transcripts (`report-cost.sh` only sums token counts), so `persist-evidence.sh` is the whole surface. `core/scripts/redact-secrets.cjs` masks to `[REDACTED:<kind>]`:
- fixed-shape tokens: Anthropic, OpenAI, Google client secret, Google API key, GitHub, AWS access key id, Slack, Linear, Resend;
- PEM private key blocks;
- the password in `scheme://user:password@host`;
- values on lines that start (after an optional `export `, `+` or `-`) with an upper-case name ending in `SECRET`, `PASSWORD`, `PASSWD`, `TOKEN`, `API_KEY`, `PRIVATE_KEY` or `MASTER_KEY` and `=`, when the value has 8 or more characters and does not start with `$`, `<`, `{` or `[REDACTED`.

A file with no match takes today's code path and is copied byte for byte. A file with a NUL byte is copied as is. The copy keeps the source mtime. `--no-clobber` compares the destination with the redacted source. `READY` stays the only stdout line; a stderr note gives the count, never the value. If the redactor cannot run, persist prints `FAIL` and copies nothing. The source file in the worktree is not changed.

**Write order.** Both paths (masked and unmasked) stage the content in a dot-named temp file made by `mktemp` in the destination's own directory, give it the source's mode and mtime, and `mv -f` it onto `DEST_PATH`. The raw source is never written to the destination. A failure at any step removes the staged file, prints `FAIL`, exits non-zero and leaves an earlier `DEST_PATH` exactly as it was. The EXIT trap removes the staged file, and INT and TERM exit through it, so an interrupted run leaves nothing a reader of the evidence directory takes for evidence. A rename over a read-only earlier copy works, because it needs the directory and not the file to be writable.

### D10. Key names without values

CON-247 suggests `sed -E 's/=.*//' path/.env`. That prints the continuation lines of a multi-line value, such as a PEM body. `env-keys.cjs <file>` prints only upper-case names before `=`, tracks quotes across lines, and reports a count of lines it skipped. The prompts point to it.

### D11. Prompt wording

One block, `{{block:secretsRule}}` in `lib/cli/render.js`, placed near the top of all five `core/roles/*.md`, so the wording has one source. It carries: what is never to be read or printed, key names through `env-keys.cjs`, a DB URL through the app's health or config endpoint or by asking the orchestrator, absence proved by name or hash, and that a refusal is parked and reported. It says that the guard enforces part of this and the rule covers all of it. The fleet-driver skill gets a section with the same rule as text to paste into every lane brief. A project's own `.concertino/roles/<role>.md` override will not pick it up; the docs say so.

### D12. Keeping this repo's own files clean

`scripts/concertino/` is tracked here and byte-checked against `core/scripts/`, so new scripts are copied there by hand in the same commit. `.claude/settings.json` is tracked too and must not gain the hook in this change (D-5). Never run sync with `--out` at this repo's root, main checkout or worktree; use a temp directory.

## Details settled at the design gate

1. **Worktree setup.** `setup-worktree.sh` fails when a rendered path is neither tracked nor ignored, and this change adds such paths. The docs ("Rendered output" and `docs/agent-guard.md`) say: track `.claude/settings.json`; track or ignore `.codex/hooks.json` and `.opencode/plugins/concertino-agent-guard.js`.
2. **Long messages.** `git commit -m "$(cat <<'EOF' … EOF)"` and `gh pr create --body "$(cat <<'EOF' …)"` with an apostrophe and `.env` in the body must parse and pass. Both are tests.
3. The whitespace-is-prose rule applies to `proc-environ` as well.
4. `ln` follows the `cp` rule. `file`, and `tee` writing to a protected path, are allowed.
5. `for f in .env …` is refused: the loop variable cannot be judged later.
6. More listed limits: `diff -r` over trees that hold env files, `rg --hidden` over one that is not ignored, `cat $(find … -name .env)`, and `find … | while read f`.
7. When our handler is alone in its group, the merge also updates the group's `matcher`. In a shared group the matcher belongs to the project and is left alone.
8. Redaction works on bytes (latin1), so the rest of a file is never altered.

## Deviations from the plan

These are where the delivered code differs from the text above. The text above still states the intent. This list is kept current through review.

- Recursive-search and find-walk refusals use rule id `env-file-read`. The `bad-payload` and `guard-error` rule names are additions.
- The guard code is split across `lib/guard-paths.cjs` and `lib/guard-shell.cjs`, and the settings merge for all three features lives in `lib/cli/claude-settings.js`, so `emit.js` only wires.
- The CLI default for `--in-place-edits` is allow. The Claude Code entry passes the flag explicitly.
- Unquoted heredoc bodies are scanned for `$(...)`. `export`, `declare`, `typeset` and `readonly` refuse only with `-p` or `-x`, or with no operand.
- The command after `find -exec`, `-execdir`, `-ok` or `-okdir` is judged as a command of its own for every rule.
- Brace expansion is applied to shell words and to the Grep tool's glob before matching. The Read tool and the Grep path refuse `/proc/<pid>/environ`.
- Only names that end in `.example` are exempt, so `.env.example.bak` is protected.
- OpenCode V2: the hook gets one event with `event.tool` and `event.input`, the directory is `ctx.location.directory`, and `setup` awaits `ctx.tool.hook`. The plugin spawns `node` from PATH, because `process.execPath` inside OpenCode is the opencode binary. When `node` cannot be run, the plugin logs and lets the call go ahead.
- A tool call whose arguments are not the documented shape (a bash call with no string command, a read with no string path) is logged and allowed in the OpenCode plugin. The vendor docs do not say those fields are always present, so refusing would break calls the guard has no reason to doubt. Claude Code and Codex payloads are documented, and there a bash call with no command is refused as `bad-payload`.
- `env-keys.cjs` tracks quotes for every line with an `=`, printed or skipped.
- `xargs` is judged against any later stage of the pipeline, and `xargs -a FILE` and `--arg-file` judge FILE. A glob operand under a recursive search or `find` is expanded one level in its last segment and the matches are walked. `proc-environ` checks every brace alternative and a glob last segment that matches `environ`. `sbt` accepts `;` before `show`.
- `$PWD` and `$(pwd)` resolve to the tracked directory. `command -v NAME` and `env --help` are not dumps. `gh -q` values are filters. `rg -u --hidden` and `git grep --no-index` are walked like the other recursive searches.
- Inline code that hands the whole environment to a child (`env={...process.env}`, `env: Object.assign({}, process.env, ...)`, `env=os.environ`, `env=dict(os.environ, ...)`) or assigns it to a variable is not a dump, unless a print call (`print`, `console.*`, `json.dumps`, `JSON.stringify`, `process.stdout.write`) holds the mention or the variable's name, or the code loops over the variable. Any other use of the whole environment is refused. The indirect forms that stay open are listed in `docs/agent-guard.md`. Printing forms are refused as before.
- A substitution inside `$(( ))` or a `${...}` default is parsed as a command. `${` starts its scan after the brace.
- Glob matching is a linear scan with one backtrack point, not a regular expression, so a hostile glob cannot take exponential time.
- With `agentMerge` on, a `permissions` value of the wrong type is reported like a malformed settings file. A hand-written OpenCode plugin file with no header of ours is left alone on enable, with a warning and a non-zero exit.
- A name filter after `!` or `-not` in `find`, and a search pattern, do not count as a named path. A glob operand match is skipped like a directory name (`node_modules`, `.git`, `--exclude-dir`), and every brace alternative of an operand is walked. A `cd` or assignment inside a subshell, a substitution or a backtick ends with it. A single quote inside a double-quoted `${...}` is an ordinary character.
- Redaction and persist: the content is staged in a dot-named temp file in the destination's directory, gets the source's mode and mtime, and is renamed over the destination (D9, write order). An assignment at the start of a line masks to the end of the line (D9). Elsewhere the value ends at white space, a quote, a backtick, a backslash or one of `| , ; &` and closing brackets, or at the matching quote. `==` is not an assignment. The arrow form needs a value that is not another upper-case name. A cut-off key block masks its BEGIN line and the key data after it, never past a quote. The URL password stops at quotes, commas, backticks and brackets, and an empty user is allowed. `ACCESS_KEY` names are covered. The OpenAI shape needs a digit or an upper-case letter.
- Print rule (cycles 4 and 5): following a variable that holds the environment is a best effort; the env-file and direct-dump rules are the real protection. A mention that stands as an `env` key or keyword (`env:`, `env=`, `{env}`, with a `{...` or `{**` spread) is judged by its innermost enclosing call and passes unless that call is a print call. A held variable is refused when used inside any print call, except as `.NAME` (other than a dump method), as an index or `.get(` with a literal key, as plain text in a string, or as an `env` value of an inner call. A for loop whose expression names the variable is refused, unless the name is handed on as the `env` of a call that does not print, or the `for` sits in a string or after a `#` or `//` on its line (a `/* */` comment is read as code); a bracketless header must end at a colon or a closing bracket on its line. A `'` or `"` quote with no closing quote on its line is not a string. A name after `...` counts, a name after a single dot does not. Open classes: environment held inside another object, and a variable passed to a function that prints. `test/agent-guard-allow-corpus.test.js` holds a corpus of ordinary commands that must be allowed, with no agent type and as `concertino-executor`.
- Final gate round 1: a secret name may be just the keyword (`PASSWORD=`, `TOKEN=`), and an arrow at the end of a line no longer takes the next line as its value. `ps` is judged on every argument that is a BSD option cluster (not a PID list, not the value of an option before it). A refusal that names a route adds the line "Using that route is not a retry." right after it, and the same sentence is in the secrets rule and the fleet-driver skill. Disabling the guard removes an empty `hooks` object only when a handler of ours was removed.
- Cycle 4, redaction: a secret name may start after a JSON escape (`\n`, `\r`, `\t`) or a colour code. A value that opens with an escaped quote (`NAME=\"value\"`, at any level of encoding) ends before the matching run of backslashes and quote, and a closing quote steps back over the whole run of backslashes. `docs/agent-guard.md` lists what redaction does not cover, including that an unquoted value in JSON text is masked only up to its first separator.

## Risks / Trade-offs

- **False refusals slow a lane.** Every allow case above is a test, and the message names the sanctioned route. A consuming repo can turn off either part.
- **False confidence.** `docs/agent-guard.md` has a "What it cannot catch" section, and the prompts repeat that the rule is wider than the guard: scripts on disk that open the file, names built at run time or held in variables set elsewhere, `docker exec … env`, `docker inspect`, `gcloud … describe`, `systemctl show -p Environment`, `bash -x` on a script that sources an env file, remote shells, MCP file tools, PowerShell, `@file` mentions, a tracked env file inside `git diff`/`git log -p`, the Grep tool over an env file that is not gitignored, `docker compose config`, a recursive search in a directory named by an unknown variable or past the walk's bounds, lines echoed back by the Edit tool, `.envrc` and other names, `echo $SECRET_NAME`, other ways to rewrite in place (`tee`, `ed`, a temp file plus `mv`).
- **Handing an env file to a program is refused too** (`docker compose --env-file .env up`, `node --env-file=.env`), because A1 covers any command reading one and what the program prints is unknown. The docs say so and point at a project script.
- **Every Bash, Read and Grep call starts a Node process** (about 40 ms).
- **OpenCode is tested against the documented event shapes, not a live session.** The docs say so.
- **Codex skips the hook until trusted.** The docs and `doctor` say so.

## Test plan

- `test/agent-guard.test.js`: a table of refused and allowed cases per rule; payload failures; CLI exit codes through the real process, with invented values.
- `test/agent-guard-mutation.test.js`: for each rule, rewrite that rule's single marked line in a temp copy so it never fires, and assert that at least one of that rule's refused cases is then allowed. Also one for the `.example` exemption and one for the failure path.
- `test/agent-guard-render.test.js`: merge, idempotence, removal, malformed file, foreign hooks kept, diff parity, OpenCode plugin run through both APIs.
- `test/scripts/agent-guard-render.test.sh`: a real `sync` into a temp project whose settings already hold hooks; sync twice; feed the payload through the exact rendered command string; a script that sources a fake `.concertino.env` still runs; disable and compare with the original.
- `test/scripts/persist-evidence.test.sh`: redaction cases.
- `test/config.test.js`: defaults, schema, rule present in every rendered role.
- Fake tokens are assembled at run time from pieces, so no secret scanner sees one in the repo.
- Red first: the new tests run against the unchanged tree, and that raw output is committed under `openspec/changes/agent-env-read-guard/evidence/` before the fix.

## Acceptance criteria map

| Criterion | Where met |
| --- | --- |
| CON-261 A1 | D2, D3 `env-file-read`, D4 |
| CON-261 A2 | D11 |
| CON-261 A3 | D9 |
| CON-261 A4 | `agent-guard-mutation.test.js` |
| CON-286 B1 | D3 `proc-environ`, `env-dump`; D2 for `.concertino.env` |
| CON-286 B2 | D3 `in-place-edit`, D8 opt-out |
| CON-286 B3 | the guard sees the script's name, not its body; `agent-guard-render.test.sh` |
| CON-286 B4 | D7; gaps in `docs/agent-guard.md` and `docs/harness-capabilities.md` |
| CON-286 B5 | D5 |
| CON-286 B6 | `agent-guard.test.js` |
| CON-247 C1 | D11, `config.test.js` |
| CON-247 C2 | D11, fleet-driver skill |
| CON-247 C3 | D3 `env-dump`, D10 |
| CON-247 C4 | enforced for the listed patterns on Claude Code; per harness in the docs |
| D-1 | D3 `env-dump` |
| D-2 | Risks; `docs/agent-guard.md` |
| D-3 | D6 |
| D-4 | D7 |
| D-5 | D12, test plan |
| D-6 | test plan |

CON-286's in-place block reuses the same tokenizer and adds one rule and one config key, so no split is proposed.
