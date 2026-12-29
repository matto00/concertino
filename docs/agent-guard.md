# Agent guard

The agent guard stops an agent from reading a secrets file by accident. It is a hook that runs before a tool call and refuses the call when it would read or print one. It is a guardrail. It is not a sandbox, and it does not catch every way to read a secret.

## What it protects

A protected file is any file named `.env`, any file named `.env.<name>` (such as `.env.deploy`), any file named `.env~...`, and `.concertino.env`. A name that ends in `.example` is not protected.

A file named `settings.local.json` whose parent directory is named `.claude` is protected too, in any directory, the home directory included, with both names compared in any case (an exclude glob is not folded). Claude Code loads its `env` block into the environment of every command, so a key kept there is a secret. To check a variable, test it by name: `[ -n "${VAR:-}" ]`. A `settings.local.json` under any other directory is not protected.

### Settings files that are not covered

- A project's `.claude/settings.json`, with or without an `env` block. It is tracked configuration that holds the guard's own wiring and the permission rules agents are asked to check, and a secret in a tracked file is already in the repository.
- `~/.claude/settings.json`. It holds permissions, hooks, the status line and plugins, which agents are often asked to read and change, and refusing Read would block the Edit tool too. The guard cannot tell whether it holds a secret without opening it. So a key kept in its `env` block can be printed. Never print the `env` block of any Claude settings file, and keep keys in `settings.local.json`.

### How the settings file is judged

- The path is resolved against the directory the command is in, following `cd`, `pushd`, `popd`, `env -C`/`--chdir`, `sudo -D`/`--chdir`, `git -C`, `tar -C`/`--directory` and `make -C`/`--directory`, inside a flag cluster too (`sudo -nD dir`, `make -sCdir`). A `cd` inside a child shell (`bash -c`, `find -exec`) ends with it, and `eval` keeps it. A leading `~`, `$HOME` or `${HOME}` is the home directory, for env files too.
- Symbolic links are followed for shell operands, input redirects, walk roots, and Read and Grep paths, so `link/settings.local.json` and `grep -r KEY link` are refused when `link` points at `.claude`.
- A glob that could match the name is refused when its directory is `.claude`, or when the glob itself spells `settings.local` and its directory is not a literal other one. A shell `*.json` in a project root is allowed.
- A positive glob given to a search (the Grep tool's `glob`, `rg -g`, `--glob`, `--iglob`) wins over ignore rules. It is refused when it can match `settings.local.json`, a settings file is at or below the target, and no later negated glob leaves it out. For `rg` this needs a way into the hidden directory (`--hidden`, `-.`, `-uu`, or a glob such as `*`). The match is on the glob's last part, so `config/*.json` is refused too, and a glob that cannot be read counts as matching. Filter by `type` instead (it keeps ignore rules), or add `!settings.local.json` after the glob. The Grep glob is split on white space and on commas outside braces, and every piece is judged, for env files too.
- When a directory is not known (`$D/settings.local.json`, `cd "$DIR"`), the file is refused under it. After `cd "$X/.claude"` the last part is still known to be `.claude`.
- A Grep call, or `rg` or `ag`, aimed at a `.claude` directory that holds the file is refused unless a glob leaves the file out. An `rg` exclude with a slash is matched against the path `rg` builds from its operand, and the last glob that matches the file decides.
- A `cp`, `mv`, `ln`, `rsync` or `install` of the file, or of a `.claude` directory that holds it, is allowed only when the result stays in the same `.claude` directory, or is a protected env name outside any `.claude`. A copy into another `.claude` directory is refused. A destination directory that is not known (`$D/`) does not count. The options that change where a result lands are read: `-T`, `ln -n`, `cp --parents`, `rsync -R`, and their long forms or prefixes. A backup or `mv --exchange` that would move what is at the file is refused, and so is a copy of the file or its directory with an option held in an unquoted variable. Copying a whole project root is allowed, and so is copying a template onto the file.
- Listing it, `git check-ignore` and writing it with a redirect are allowed. The Edit tool needs a Read first, so a person edits this file, not an agent.
- A recursive search from a directory that holds the file is refused. Use `git grep`, or add `--exclude=settings.local.json`.

## What it refuses

| Rule | What it refuses |
| ---- | --------------- |
| `env-file-read` | A Bash, Monitor, Read or Grep call that reads, searches, copies, links, sources or hands a protected file to a program. This includes a recursive search that would print lines of one. |
| `proc-environ` | A read of `/proc/<pid>/environ`. |
| `env-dump` | `env`, `printenv`, a bare `set`, `export -p`, `declare -x` and `typeset -x` when they print the environment, and `ps` with the BSD `e` modifier (`ps eww`, `ps -p 123 eww`, `ps -e e`). `env VAR=x cmd` is allowed. So are `ps aux`, `ps -eo pid,etimes,args`, `ps -p 123 -o args=` and `ps -C node -o pid`. |
| `in-place-edit` | `sed -i`, `perl -i` and similar in place edits, for the executor and the evaluator only. See the config below. |
| `follow-up-filing` | Only with `ticketProvider.followUpPolicy` set, on Claude Code with Linear: a `CreateIssue` (or older `save_issue`) call that creates a follow-up with the wrong policy labels for its priority, a policy label or never-park label in another case or with white space around it, or a parent; and any `CreateIssue`, follow-up or not, with a label given by id. The refusal names the exact labels to send, and says that using that route is not a retry. |
| `parked-label-removal` | Only with the policy set: an `UpdateIssue` or `BulkUpdateIssue` call (or an older `save_issue` update) that removes the parked label, or a name that differs from it only by case or white space. For the parked label there is no route: only the owner takes it off, in the tracker. A removal by id, or a label operation that cannot be read, is refused too, and the route is to name the labels. |
| `bad-payload` | A call the guard cannot read. It refuses rather than guess. |
| `guard-error` | A fault inside the guard. It refuses rather than allow. |

A refusal names the rule and the part of the call that matched. It tells the agent to park that step and report it to the caller. The agent must not retry the call in another shape, with another tool, or through another agent. Where the refusal names a route (key names through `env-keys.cjs`, `git grep`, Write and Edit, a health or config endpoint), a line right after it says that using that route is not a retry.

Handing an env file to a program is refused too, for example `docker compose --env-file .env up` or `node --env-file=.env`. The guard cannot know what the program prints. Put the call in a project script instead. A script under `scripts/concertino/` may source `.concertino.env` itself, because the guard judges the command line and not what a script does.

To list the key names in an env file, run `node scripts/concertino/env-keys.cjs <file>`. It prints key names only. To search code, use `git grep`, which skips untracked env files.

## The follow-up filing rules

With `ticketProvider.followUpPolicy` set (see [config-reference.md](config-reference.md#follow-up-policy)), the provider Linear and the guard on, `concertino sync` widens the Claude Code matcher to an anchored regular expression that also matches `CreateIssue`, `UpdateIssue`, `BulkUpdateIssue` and `save_issue` on a server whose name holds `linear` (any case) or is a UUID, and the guard judges those calls. The names are in `core/scripts/lib/linear-tools.cjs`. For `CreateIssue`, labels are read as `[{"name": ...}]`, the parent as `parent`, and the priority as a number, `{value}` or `{type}`; every create with a label given by id is refused, a follow-up or not, because an id cannot be compared with a policy label; send the labels by name. For `UpdateIssue` and `BulkUpdateIssue`, only label operations are judged: a `remove` of the parked label, a `remove` by id, and an operation that is neither `add` nor `remove` or cannot be read are refused. The rest of this paragraph uses the field names of the older `save_issue`; the same follow-up rules apply to `CreateIssue`. A create counts as a follow-up when its `labels` or `addLabels` hold the follow-up label or the parked label (or one that differs from them only by case or by white space around it), or its description names `origin_kind: followup` as loosely as `concertino report followup-survival` matches it. Other labels are left alone. A priority that is missing, or `null`, counts as none, and `null` for `labels`, `addLabels`, `removeLabels` or `parentId` counts as absent. A list that is not a list of strings is refused. The match on the description is loose, so an ordinary ticket whose text quotes `origin_kind: followup` is refused too, for the parent it carries or for lacking the labels; dropping only the parent leads to a second refusal for the missing policy labels, so drop or reword the quoted marker, and file again. The line "Using that route is not a retry." is printed only when the refusal names the labels or the field to fix, not for a list that cannot be read or an unreadable policy. If the policy file is wired but cannot be read, such a call is refused. With the policy unset, the matcher and every verdict are as before in a synced checkout. (A checkout with no policy file and no render manifest, such as a fresh clone, cannot tell "unset" from "lost", so a guard in a group with a wide matcher refuses every filing call there until `concertino sync` runs.)

What these rules do not catch is a table in [config-reference.md](config-reference.md#follow-up-policy). In short: a follow-up with no label and no `origin_kind` line, any other tool or harness or tracker, label ids in an added label, `MergeIssueLabels`, `DeleteIssueLabel`, templates and automations, an update that adds follow-up labels, sets a parent or changes the priority later, and a full `labels` list on an update that drops the parked label. When the guard's handler sits in a group with a project's own handlers, sync keeps that group's matcher, so the rules do not run there. `concertino doctor` warns when that matcher lacks a filing name. `concertino doctor` also lists `lib/follow-up-rules.cjs` and `lib/linear-tools.cjs`, which the guard loads, among the files it expects. A Linear server registered under another name is not matched.

## What it cannot catch

The guard reads the command line, and some reads do not show there. These are not caught:

- A script on disk that opens an env file.
- A name built at run time, or held in a variable set outside the command.
- `docker exec ... env`, `docker inspect`, `docker compose config`, `gcloud ... describe` and `systemctl show -p Environment`.
- `bash -x` on a script that sources an env file.
- Remote shells, MCP file tools and PowerShell.
- `@file` mentions.
- A tracked env file inside `git diff` or `git log -p`.
- The Grep tool over an env file that is not gitignored, when the call names no path or glob.
- Lines echoed back by the Edit tool.
- `.envrc` and other names that are not in the list above.
- `echo $SECRET_NAME`.
- Other ways to rewrite a file in place: `tee`, `ed`, a temp file and `mv`.
- `diff -r` over trees that hold env files, `rg --hidden` over a tree that is not ignored, `cat $(find ... -name .env)` and `find ... | while read f`.
- Text piped into a shell, such as `echo '...' | bash`, when the text is built at run time.
- `awk` with `ENVIRON`, and `jq -n env`.
- Destructured or imported environment access: `const {env} = process`, `from os import environ`.
- Printing the environment through a path the guard does not follow: a variable passed to a function that prints it, a name built at run time, an f-string or template literal that holds the variable.
- Following a variable that holds the environment is a best effort. The env-file rules and the direct-dump rules (`env`, `printenv`, `print(os.environ)`, `console.log(process.env)`) are the real protection. The guard follows a variable only in the forms below, and a gap here is a known limit, not a defect that blocks a release.
  - An `env` key or keyword (`env:`, `env=`, `{env}`, `env:{...e}`, `env={**e}`) passes unless the call it stands in is a print call.
  - A variable that holds the environment is refused when it is used inside a print call. It is not refused as `.NAME`, as an index or `.get(` with a literal key (`env['HOME']`, `env.get('HOME')`), as plain text in a string, or as an `env` value of an inner call. Any other index or `.get(` is refused inside a print call, and so is a spread (`{...env}`).
  - A loop whose expression names the variable (`for k in env`, `for k, v in sorted(env.items())`, `for (const k of Object.keys(env))`) is refused. A loop over other data is not, and neither is a loop over the output of a child that gets the variable as its `env`. A `for` in a string, or after a `#` or `//` comment mark on its line, is not read as a loop.
  - Known limits of the loop rule: a loop or comprehension without round brackets whose header or closing bracket is on a later line is not followed. A loop that stands after a `#` or `//` that is not a comment (floor division, a template literal with a URL, a private field, a regular expression) is not followed. A `/* */` comment that reads like a loop over the variable is taken as code and can be refused.
  - A quote that has no closing quote on its line is not read as a string.
- Environment code that is refused although it prints nothing: `'A' in process.env`, `os.environ.update(...)`, `Object.assign({}, process.env).PORT`, `{k: v for k, v in os.environ.items() if k != 'CI'}`, and any other use of the whole environment that is not an `env` key or keyword of a call, not assigned to a variable, and not a single-name access.
- Environment held in another object or passed on is not followed: `const o = {env: process.env}; console.log(o)`, `opts = dict(env=os.environ); print(opts)`, `console.log(util.inspect({env: process.env}))`, `dump(env)` where `dump` prints, and `Object.entries(env).forEach(([k, v]) => console.log(k, v))`.
- A command that spawns children is judged by its text. `console.log(f(env))` with a variable that holds the environment is refused, because the guard does not know what `f` does.
- Direct dumps the guard does not catch: `uv run`, `poetry run` or `npx tsx` in front of inline code that prints the environment, `compgen -e` with `${!v}`, `rgrep`, `coproc env`, `function f { env; }`, `xargs cat <<< FILE`, and a `ps` option written some other way than a BSD cluster.
- A positive filter that names env files and feeds `xargs`, such as `git ls-files | grep .env | xargs cat`. A filter that leaves them out (`grep -v .env`, `! -name '.env*'`) is allowed.
- An env file named in another case (`.ENV`) on a case-insensitive filesystem.
- An abbreviated directory option the guard does not know, such as a short prefix of `--chdir` or `--directory`.
- A directory or command passed inside the value of `env -S`.
- A filtered search of an unknown directory (`"$D"`), or one past the walk bounds.
- For the settings file: archiving a directory that holds it (`tar -cf x.tar .claude`, `zip -r`), a symbolic link reached only through a glob in an earlier segment or met inside a walked tree (`grep -R`), a directory flag of another program, and a Grep or `rg` over a project root with no path or glob.
- A command that changes directory inside a function, or a directory that depends on a variable, is not tracked.
- A glob operand under a recursive search or `find` is expanded one level, in its last segment only. A glob in an earlier segment, such as `*/src`, is not walked.
- A recursive search in a directory named by an unknown variable, or past the search bounds (depth 6, 20,000 entries, 200 ms). A search that hits a bound is allowed.

Because of this, every role prompt carries the secrets rule as text, and the fleet-driver skill carries a block to paste into lane briefs. The rule is wider than the hook.

A project's own `.concertino/roles/<role>.md` override replaces the role body, so it does not pick up the rule. Add it there by hand.

## Where it is enforced

| Harness | Wiring | Enforced |
| ------- | ------ | -------- |
| Claude Code | A `PreToolUse` entry in `.claude/settings.json` for `Bash`, `Monitor`, `Read` and `Grep`, and the Linear filing tools when the follow-up policy is set. | Yes. |
| Codex | A `PreToolUse` entry in `.codex/hooks.json` for `Bash`. | Yes, after you trust the hook with `/hooks` in Codex. Until then Codex skips it. `concertino doctor` reminds you. The in place rule is off. |
| OpenCode | The plugin `.opencode/plugins/concertino-agent-guard.js`. | Tested against the documented plugin shapes only, not a live session. The minimum version for the V1 shape is 1.18.29. The in place rule is off. |

The OpenCode plugin runs `node` from PATH. If `node` cannot run, or a call does not have the documented arguments, the plugin logs that the call was not checked and lets it go ahead.

Every Bash, Read and Grep call starts a Node process, about 40 ms.

## Config

```json
"agentGuard": { "enabled": true, "refuseInPlaceEdits": true }
```

Both default to `true`. `enabled: false` removes Concertino's entries on the next sync and leaves everything else in the file. `refuseInPlaceEdits: false` keeps the guard and allows in place edits.

`concertino sync` merges the entries and keeps your own hooks. A handler is ours when its command contains `scripts/concertino/agent-guard.cjs`. A settings file that is malformed or oddly typed is left untouched, with a warning, and sync exits non-zero at the end.

## Worktrees

A lane worktree holds only tracked files, and `setup-worktree.sh` refuses a rendered path that is neither tracked nor ignored. Track `.claude/settings.json`. Track or ignore `.codex/hooks.json` and `.opencode/plugins/concertino-agent-guard.js`. See [Rendered output](config-reference.md#rendered-output-track-it-or-gitignore-it).

## Evidence redaction

`persist-evidence.sh` runs `redact-secrets.cjs` over a file before it copies it into the main checkout. Known token shapes, private key blocks, passwords in URLs and secret assignments become `[REDACTED:<kind>]`. A file with no match is copied byte for byte. A file with a NUL byte is not redacted. If the redactor is missing or fails, `persist-evidence.sh` fails. This is a second net. Do not rely on it.

What redaction does not cover:

- `NAME: value` and `"NAME": "value"` (YAML and JSON keys) are not masked.
- `NAME = "value"` with spaces around the equals sign is not masked.
- Lower-case and mixed-case names are not masked, and neither are names that do not end in one of the words in the name list (`JWT_SECRET_KEY` and `SECRET_KEY_BASE` carry a word and do not end in it). A name may be just the word (`PASSWORD`, `TOKEN`). The words are `SECRET`, `PASSWORD`, `PASSWD`, `TOKEN`, `API_KEY`, `ACCESS_KEY`, `PRIVATE_KEY` and `MASTER_KEY`.
- In JSON text a value that is not in quotes is masked only up to its first separator (a space, `,`, `;`, `&`, `|` or `)`). The rest of such a value stays.
- Values under 8 characters are kept, and so are values that start with `$`, `<`, `{` or `[REDACTED`.
- A secret with no known shape and no name next to it is not found.
- A name that follows a letter or a digit is not a name start. The only things that may stand before it inside a JSON string are the escapes `\n`, `\r` and `\t` and a colour code.
- A value in a quote whose closing quote is on another line, or is missing, ends at the first space or separator.
- Text that is encoded (base64, URL encoding, a Unicode escape of the name) is not decoded.
