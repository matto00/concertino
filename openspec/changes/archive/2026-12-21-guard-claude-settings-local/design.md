## Context

The guard decides by file name (`isProtectedName(segment)`) and never opens a file it judges. The new file is only
secret under one parent directory, so the decision needs a path, not a segment.

## Goals / Non-Goals

**Goals:** parity with env files on every route the guard covers today.

**Non-Goals:** sandboxing; the Write and Edit tools; blocking Claude Code's own loading of the file (a PreToolUse hook
only sees agent tool calls, and that does not change); closing limits that already apply to env files.

## Decisions

1. **One path predicate in `guard-paths.cjs`.** A path is a protected settings file when its last segment is
   `settings.local.json` and the segment before it is `.claude`, after normalising (`.`, `..`, `//`). Every caller
   that asks "is this protected" asks with a path resolved against the tracked cwd, so `cd .claude && cat
   settings.local.json` is caught. When the cwd is unknown (`cd "$DIR"`), a bare relative
   `settings.local.json` is refused. Alternative: protect every `settings.local.json` by name; rejected, other tools
   use that name.
2. **Routes.** Read and Grep paths and their realpath; shell words, redirects, assignments, `xargs -a`; quoted strings
   and heredocs in interpreter and shell code (a quoted `settings.local.json` together with a `.claude` mention
   counts); the parse-failure text fallback; `find` and recursive `grep`/`rg`/`git grep --no-index` walks.
3. **Globs** (shell words; a filtered ripgrep search is judged by decision 3a). A glob names the file only when its last segment could match `settings.local.json` AND one of: its
   parent segment names `.claude` (literally or by glob); with no parent, the effective cwd is `.claude`; or the
   glob's own literal text holds `settings.local` and its parent is absent, a glob or unresolved. A literal parent
   other than `.claude` is never refused (`config/settings.local*` is allowed). `*.json` in a project root stays
   allowed; `.claude/*`, `.claude/*.json` and `.claude/settings*.json` are refused.
3a. **A filtered ripgrep search.** A positive glob (the Grep tool's `glob`; `rg -g/--glob/--iglob`) wins over ignore
   rules, so it reads the gitignored file whenever it matches the name. One rule, failing closed: such a search is
   refused when a settings file exists at or below the target and the last glob that matches it is positive. The match
   is on the glob's last segment, so a slash glob aimed elsewhere (`config/*.json`) is refused too. For `rg` it applies
   when the hidden directory can be reached (`--hidden`, `-.`, `-uu`, or a positive glob matching `.claude`);
   `rg --files` only lists names and is left alone. The Grep glob is split on white space, then on commas outside
   braces, for env files too. A glob that cannot be read (unbalanced braces, escapes, variables) matches and does not
   hide. Routes: the `type` filter keeps ignore rules, and a later negated glob leaves the file out (both probed with
   ripgrep 15.2.0 on synthetic files).
4. **A `.claude` directory as the search target.** `rg` does not skip an explicitly named hidden directory, so a Grep
   tool call whose `path` is a `.claude` directory holding the file, and an `rg`/`ag` operand that is one, are refused
   unless the glob leaves the file out. For
   `rg`, an exclude glob leaves it out only when it matches the file name, or, with a slash, the path
   `rg` builds (the operand relative to the cwd, then the name), segment by segment; a bare directory name does not,
   because `rg` never filters the directory it is given (below the target it prunes directories) (probed with ripgrep 15.2.0 on synthetic fixtures). The
   order of the globs is kept: the last one that matches decides. The Grep tool's negated glob is judged the same way. A Grep or rg over a project root with no path or glob stays the documented
   limit that already applies to env files.
5. **Copies.** For env files, copying into a directory is allowed because the name, and so the protection, survives.
   Copying this file elsewhere loses the `.claude` parent, so `cp`, `mv`, `ln`, `rsync` and `install` of the file, or of
   a `.claude` directory holding it (also through a symlink, or as `dir/.`), are refused when the result is in a
   `.claude` directory other than the source's own, or has a name that is not protected. What stays allowed: the
   source's own directory, and a protected env name outside any `.claude`. A directory holding the file may therefore
   only be copied onto itself. Directories are compared by real path; an unresolved one never matches. Copying a
   template onto the file and copying a whole project root
   stay allowed. Options are read per program (`-f` is a flag for `cp`, a filter for `rsync`; a short cluster holding
   `t` names the target directory, except for `rsync`). The options that change the result path are read too: `-T`
   (the destination is the exact result), `ln -n` on a symlinked destination, `cp --parents` and `rsync -R` (the source
   path is kept below the destination), with long forms and, for GNU programs, their prefixes. A backup or
   `mv --exchange` whose result is the settings file is refused. An unquoted expansion that could be an option makes the
   parse unclear, and a copy involving the file or its directory is then refused.
6. **Refusal route.** Same rule id `env-file-read`, its own detail text: Claude Code loads the file into the
   environment; test a variable by name with `[ -n "${VAR:-}" ]`; search code with `git grep`; for a recursive search
   add `--exclude=settings.local.json`. `Matched:` shows `.claude/settings.local.json`.
6a. **Case.** `.claude` and `settings.local.json` are compared in any case on every route (path, globs, walks, text,
   include and `find -name` patterns), for filesystems that fold case. Exclude globs are matched against the real name,
   so folding never makes a file count as hidden when the tool would still search it. Env-file names are not folded.
6b. **Grep glob pieces.** A part with braces reaches `rg` whole; its pieces at commas outside braces are judged too,
   as positive globs only.
7. **Mutation markers.** Each new deciding line carries its own `guard-mutation:<id>` comment with a case in
   `test/agent-guard-mutation.test.js`.
8. **Unresolved parents and directories** (parity with env files, which are refused under any parent).
   - A `settings.local.json` whose immediate parent segment is an unresolved variable or a command substitution
     (`$D/settings.local.json`, `"$CLAUDE_CONFIG_DIR/settings.local.json"`) is refused.
   - A leading `~`, `$HOME` or `${HOME}` is resolved to the home directory in `cd` targets (a bare `cd` too), in path
     operands and in walk and `rg` operands, so `cd ~/.claude && cat *.json`, `grep -r KEY "$HOME/.claude"` and
     `find ~/.claude -type f -exec cat {} +` are judged. This also applies to env files (stricter, intended).
   - When a `cd` target is unresolved, its last segment is kept: `cd "$X/.claude" && cat s*.json` is judged as inside
     `.claude`. When the last segment is itself unresolved (`cd "$DIR"`), a bare `settings.local.json` and a glob
     whose text holds `settings` and could match it are refused; `*.json` there stays allowed (a documented limit).
9. **Coverage of the other files (the ticket's open question).**
   - `~/.claude/settings.local.json`: covered. It matches the same path rule; no special case.
   - Project `settings.json`, with or without an `env` block: **not covered**. It is tracked configuration that holds
     the guard's own wiring and the permission rules agents are asked to check, and a secret in a tracked file is
     already in the repository.
   - `~/.claude/settings.json`: **not covered by the hook**, although it can be told apart by path. It is the user
     configuration file (permissions, hooks, status line, plugins) that agents are routinely asked to read and change,
     including in interactive sessions this hook also governs; refusing Read would also block the Edit tool, and
     whether the file holds a secret cannot be told without opening it. This accepts a real residual risk: a key kept
     in its `env` block can be printed. The mitigations are the text rule (never print the `env` block of any Claude
     settings file) and keeping keys in `settings.local.json`. The owner can reverse this with one more path in the
     same predicate.

## Risks / Trade-offs

- A recursive `grep` from a repo root that has the local settings file is now refused. That is the point; the message
  names `git grep` and `--exclude`.
- `env-keys.cjs` is exempt for any file. It prints only upper-case names before `=`, so a test must show it prints no
  value from a JSON settings file.
- Archiving a directory that holds the file (`tar -cf x.tar .claude`, `zip -r`) is not caught, as for env files.
- A person, not an agent, edits `.claude/settings.local.json`: refusing Read also stops the Edit tool.
  `docs/agent-guard.md` says so.
- Symlinks are followed for shell operands, input redirects, walk roots and tool paths. A symlink reached only
  through a glob in an earlier segment, or met inside a walked tree (`grep -R`), is not.
- `pushd`, `popd`, `env -C`/`--chdir`, `sudo -D`/`--chdir`, `git -C`, `tar -C`/`--directory` and
  `make -C`/`--directory` are tracked like `cd`, inside short-flag clusters and attached too. A child shell (`bash -c`, a shell heredoc, `find -exec`) gets a copy
  of the tracked state; `eval` shares it. Directory flags of other programs are not tracked.
- The recursive-search route names the env and settings excludes together, so following it does not lead to a second
  refusal.
