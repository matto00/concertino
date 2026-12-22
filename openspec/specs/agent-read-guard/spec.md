# agent-read-guard Specification

## Purpose
Keep agents from printing secrets: a pre-tool hook that refuses reads of env files and dumps of the environment, the rules it applies, and how sync installs and removes it.

## Requirements

### Requirement: The guard refuses reads of env files
`agent-guard.cjs` SHALL refuse, with exit code 2 and the reason on stderr, a Read, Grep or shell call that would read a file named `.env`, `.env.*` or `.concertino.env`. It SHALL allow names ending in `.example`, and shell commands that only use the name or metadata of such a file. It SHALL NOT open the file it judges.

#### Scenario: Printing an env file
- **WHEN** the payload is a Bash call with `cat backend/.env` or `grep DATABASE_URL backend/.env`, or a Read of `backend/.env`
- **THEN** the guard exits 2 and names the rule `env-file-read`

#### Scenario: The example file
- **WHEN** the payload reads `backend/.env.example`
- **THEN** the guard exits 0

#### Scenario: Text that only mentions the name
- **WHEN** the command is `git commit -m "never read .env"` or `grep -n ".env" .gitignore`
- **THEN** the guard exits 0

#### Scenario: Recursive search over a directory that holds an env file
- **WHEN** the command is `grep -rn DATABASE_URL backend` and `backend/.env` exists
- **THEN** the guard exits 2 and names `git grep` and `--exclude` as the way to search

#### Scenario: The same search after a directory change
- **WHEN** the command is `cd <worktree> && grep -rn DATABASE_URL backend` and the env file is under that worktree
- **THEN** the guard exits 2

#### Scenario: Search through find
- **WHEN** the command is `find . -type f | xargs grep DATABASE_URL` and an env file is below the directory
- **THEN** the guard exits 2

#### Scenario: Prose, filters and search patterns
- **WHEN** the command is `gh pr create --title "Guard reads of backend/.env"`, `jq .env package.json` or `git grep -n '\.env'`
- **THEN** the guard exits 0

#### Scenario: Copying an env file
- **WHEN** the command copies `backend/.env` to a path whose last segment is `.env`, or into a directory
- **THEN** the guard exits 0
- **AND** copying it to `/tmp/x.txt` exits 2

### Requirement: The guard refuses environment dumps
The guard SHALL refuse reads of `/proc/<pid>/environ`, and shell commands that print the whole environment: `env` without a command, `printenv`, bare `set`, `export -p` and `sbt "show …/envVars"`. It SHALL judge `env VAR=x cmd` as `cmd`.

#### Scenario: Process environment
- **WHEN** the command is `cat /proc/$PID/environ | grep X`
- **THEN** the guard exits 2 and names the rule `proc-environ`

#### Scenario: Setting a variable for one command
- **WHEN** the command is `env NODE_ENV=test npm test`
- **THEN** the guard exits 0

#### Scenario: Shell options
- **WHEN** the command is `set -euo pipefail`
- **THEN** the guard exits 0

### Requirement: In-place rewrites are refused for the executor and evaluator
When `agentGuard.refuseInPlaceEdits` is true and the payload's `agent_type` is `concertino-executor` or `concertino-evaluator`, the guard SHALL refuse `sed -i`, `perl -pi` and inline scripts that write files, and SHALL point to Write/Edit.

#### Scenario: Executor runs sed -i
- **WHEN** `agent_type` is `concertino-executor` and the command is `sed -i s/a/b/ src/x.js`
- **THEN** the guard exits 2 and the message names Write/Edit

#### Scenario: Project opts out
- **WHEN** `agentGuard.refuseInPlaceEdits` is false
- **THEN** the same call exits 0, and env-file reads are still refused

### Requirement: A refusal tells the agent to park
Every refusal SHALL name the rule, tell the agent to park and report, and tell it not to retry in another shape or through another agent. It SHALL NOT repeat the whole command. Where a refusal names a route, the line directly after the route SHALL say that using that route is not a retry.

#### Scenario: Refusal text
- **WHEN** any rule refuses a call
- **THEN** stderr contains the rule id and the park-and-report instruction, and does not contain the full command

#### Scenario: Refusal with a route
- **WHEN** a rule that names a route refuses a call
- **THEN** the line after the route reads "Using that route is not a retry.", and the park-and-report instruction follows it unchanged

### Requirement: The guard fails closed on input it cannot judge
The guard SHALL exit 2 when stdin is not a JSON object with a string `tool_name`, when a Bash or Read call's main field is missing or not a string, when a Monitor call's `command` is present but not a string, or when the guard itself throws. A missing script is outside its control and SHALL be reported by `concertino doctor`.

#### Scenario: Malformed payload
- **WHEN** stdin is empty or not JSON
- **THEN** the guard exits 2

#### Scenario: Monitor without a command
- **WHEN** the payload is a Monitor call with no `command`
- **THEN** the guard exits 0

#### Scenario: Script missing
- **WHEN** the hook is wired and `scripts/concertino/agent-guard.cjs` does not exist
- **THEN** `concertino doctor` warns

### Requirement: Sync merges the guard into existing hooks and can remove it
With `agentGuard.enabled` true (the default), `concertino sync` SHALL wire the guard for each configured harness and keep every other hook and key. A second sync SHALL change nothing. With it false, sync SHALL remove only what it added. `concertino diff` SHALL show the same result.

#### Scenario: Project already has hooks
- **WHEN** `.claude/settings.json` holds other PreToolUse hooks and sync runs twice
- **THEN** those hooks are unchanged, the guard appears once, and the second run leaves the file byte-identical

#### Scenario: Turning it off
- **WHEN** `agentGuard.enabled` is set to false and sync runs
- **THEN** the guard's entry is gone and every other hook remains

#### Scenario: Settings file is not valid JSON
- **WHEN** `.claude/settings.json` cannot be parsed
- **THEN** sync leaves the file untouched, warns naming it, and exits non-zero

### Requirement: Sanctioned scripts keep working
The guard SHALL allow running Concertino's own scripts, which source `.concertino.env` in a subprocess, and `env-keys.cjs`, which prints key names only.

#### Scenario: Starting servers
- **WHEN** the command is `scripts/concertino/start-servers.sh <args>`
- **THEN** the guard exits 0

#### Scenario: Listing key names
- **WHEN** `env-keys.cjs` runs on a file holding a quoted multi-line value
- **THEN** it prints the key names and no part of any value

### Requirement: Every role prompt carries the secrets rule
The rendered prompt of all five roles, for every harness, SHALL carry the standing rule, rendered from one source, and the fleet-driver skill SHALL carry it as lane-brief text.

#### Scenario: After sync
- **WHEN** sync renders a project for all three harnesses
- **THEN** each role file contains the rule

### Requirement: The guard judges ticket-filing calls only when the follow-up policy is set
When the follow-up policy is set, the provider is Linear and the guard is on, sync SHALL add the Linear save-issue tool names to the guard's Claude Code matcher, and the guard SHALL apply the `follow-up-policy` rules to those calls. When the policy is not set, the matcher and the guard's verdicts SHALL be as before. A filing refusal SHALL name the corrected labels as its route. When the guard's handler sits in a group with a project's own handlers, whose matcher sync does not change, `concertino doctor` SHALL warn if that matcher lacks the save-issue names. If the policy file is wired but cannot be read, such a call SHALL be refused.

#### Scenario: Policy off
- **WHEN** no policy is configured and sync runs
- **THEN** the matcher is `Bash|Monitor|Read|Grep` and a save-issue payload is allowed

#### Scenario: Policy on
- **WHEN** the policy is configured and sync runs twice
- **THEN** the matcher also holds the save-issue names, the guard appears once, and the second run changes nothing

#### Scenario: Handler in a shared group
- **WHEN** the policy is configured and the project's own group holds the guard with matcher `Bash|Edit`
- **THEN** sync keeps that matcher and doctor warns that filing calls are not checked

### Requirement: The guard refuses reads of the local Claude settings file
`agent-guard.cjs` SHALL treat a file named `settings.local.json` whose parent directory is named `.claude` as a
protected file, in any directory including the home directory. It SHALL refuse a Read, Grep or shell call that would
read, search, copy or print it, by path, glob, symlink target or recursive directory walk, with the rule
`env-file-read` and a route that says to test a variable by name (`[ -n "${VAR:-}" ]`). It SHALL NOT open the file.
A `settings.json` file, and a `settings.local.json` outside a `.claude` directory, SHALL NOT be protected.
The names `.claude` and `settings.local.json` SHALL be compared in any case; an exclude glob SHALL NOT be folded.

#### Scenario: Reading and printing
- **WHEN** the payload is a Read of `.claude/settings.local.json`, a Bash `cat .claude/settings.local.json`, or
  `cd .claude && cat settings.local.json`
- **THEN** the guard exits 2 and the message holds the route `[ -n "${VAR:-}" ]`

#### Scenario: Globs
- **WHEN** the command is `cat .claude/*.json` or a Grep call has the glob `**/settings.local.json`
- **THEN** the guard exits 2
- **AND** `cat *.json` in a project root exits 0

#### Scenario: Filtered searches that ignore ignore rules
- **WHEN** a `.claude/settings.local.json` exists at or below the search target, and a Grep call has a positive glob
  that can match the name (`settings.local.json`, `*.json`, `**/*.json`, `*`, one part of `*.md,*.json`, or a glob that
  cannot be read), or `rg` gets such a glob with `-g`, `--glob` or `--iglob` and can enter the hidden directory
  (`--hidden`, `-.`, `-uu`, or a glob such as `*` that matches `.claude`)
- **THEN** the guard exits 2 and the message names `type` and a negated glob as routes
- **AND** a glob that cannot match (`*.ts`), a negated glob after the positive one (`*.json !settings.local.json`), the
  `type` parameter, and a `*.json` search of a tree without the file exit 0
- **AND** a Grep glob `*.md,.env` or `*.md .env` exits 2

#### Scenario: Home directory and unresolved paths
- **WHEN** the command is `cd ~/.claude && cat *.json`, `grep -r KEY "$HOME/.claude"`,
  `find ~/.claude -type f -exec cat {} +`, `cat $D/settings.local.json` with `D` set outside the command, or
  `cd "$X/.claude" && cat s*.json`
- **THEN** the guard exits 2

#### Scenario: Symlink and copy
- **WHEN** a Read names a symlink that resolves to the file, or a command copies, moves or links the file to a name that
  is not protected, or into a `.claude` directory other than its own
- **THEN** the guard exits 2

#### Scenario: Symlinked directories and directory copies
- **WHEN** `link` points at `.claude` and the command is `cat link/settings.local.json` or `grep -r KEY link`, or the
  command is `cp -r .claude /tmp/x`, `mv .claude/ x`, `ln -s .claude x`, or
  `cp .claude/settings.local.json $D/`
- **THEN** the guard exits 2
- **AND** a copy of a whole project root and a copy of a template onto the file exit 0

#### Scenario: Copies into another .claude directory
- **WHEN** the command is `cp .claude/settings.local.json other/.claude/`, `cp -r .claude backup/`,
  `ln -s .claude/settings.local.json other/.claude/`, `rsync -a .claude other/` or
  `install .claude/settings.local.json other/.claude/settings.local.json`
- **THEN** the guard exits 2

#### Scenario: Names in another case
- **WHEN** the payload is a Read of `.CLAUDE/SETTINGS.LOCAL.JSON`, `cat .Claude/settings.local.json`, or a recursive
  search of a directory holding `.Claude/Settings.Local.json`, with or without `--exclude=settings.local.json`
- **THEN** the guard exits 2
- **AND** the same search with `--exclude=Settings.Local.json` exits 0

#### Scenario: Pieces of a Grep glob
- **WHEN** a Grep glob is `*.{md,txt},settings.local.json` and the tree holds the file, or `*.{md},.env`
- **THEN** the guard exits 2

#### Scenario: Directory changes
- **WHEN** the command is `sudo -D .claude cat settings.local.json`, `tar -C .claude -c settings.local.json`,
  `make -C .claude show F=settings.local.json`, or `cd .claude; bash -c 'cd /'; cat settings.local.json`
- **THEN** the guard exits 2

#### Scenario: Options that change the result or the directory
- **WHEN** the command is `cp -rT .claude dir`, `ln -sfn .claude/settings.local.json <link to a directory>`,
  `rsync -R <link>/settings.local.json other/.claude/`, `sudo -nD .claude cat settings.local.json`, or
  `rg KEY sub/.claude -g '!.claude/**'`
- **THEN** the guard exits 2
- **AND** `rg KEY sub/.claude -g '!sub/.claude/**'` exits 0

#### Scenario: Recursive walks
- **WHEN** the command is `grep -rn KEY .` or `find . -type f -exec cat {} +` and a `.claude/settings.local.json` is
  below the directory
- **THEN** the guard exits 2
- **AND** the same search with `--exclude=settings.local.json` or `--exclude-dir=.claude` exits 0

#### Scenario: Names, metadata and writing
- **WHEN** the command is `ls -la .claude/settings.local.json`, `git check-ignore .claude/settings.local.json`, or a
  copy of a template onto `.claude/settings.local.json`
- **THEN** the guard exits 0

#### Scenario: Other settings files
- **WHEN** the payload reads `.claude/settings.json` or `config/settings.local.json`
- **THEN** the guard exits 0
