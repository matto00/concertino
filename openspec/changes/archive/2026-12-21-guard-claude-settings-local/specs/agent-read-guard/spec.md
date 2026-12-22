## ADDED Requirements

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
