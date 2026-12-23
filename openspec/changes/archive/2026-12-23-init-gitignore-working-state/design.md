## Context

`lib/cli/init.js` writes config, renders assets and runs sync, and never touches `.gitignore`. CON-253 made both "track the render" and "ignore the render" supported: `setup-worktree.sh` copies every path in the render manifest that git did not check out, and fails only on a path that is neither tracked nor ignored. So ignoring a file sync renders is safe for lanes.

## Goals / Non-Goals

**Goals:** ignore working state and config-derived files by default; warn when working state is exposed.
**Non-Goals:** offering the setup-(b) full-render ignore block from `init`; editing `.gitignore` from `sync`; detecting already-committed cache files; ignoring any harness directory; ignoring or checking a `worktree.base` configured outside `.concertino/`.

## Decisions

**D1. The patterns**, in a new `lib/cli/gitignore.js`:

```
/.concertino/*
!/.concertino/roles/
/concertino.config.json
/scripts/concertino/.concertino.env
/scripts/concertino/speeds.json
/scripts/concertino/follow-up-policy.json
/scripts/concertino/.instrumentation-manifest.json
```

`/.concertino/*` plus the negation, not `.concertino/`: `.concertino/roles/<role>.md` is a hand-written role override a project may want to version, and git cannot re-include a child of an excluded directory. `.concertino/laws/` and the workflow-state template are renders and stay ignored; the manifest lists them, so lanes get copies. `concertino.config.json` is included because `docs/adapting-to-your-project.md` already states that `.gitignore` covers it; a project that tracks it already is unaffected.

**D2. Marked, append-only.** The block sits between `# >>> concertino >>>` and `# <<< concertino <<<`. If the opening marker is present, `init` writes nothing, so a line the project removed from the block stays removed. Otherwise it appends only the patterns not already covered, and writes nothing if none is missing. Existing bytes are never changed; a missing final newline is added first; CRLF files get CRLF.

**D3. "Already covered"** is decided from the file's own lines (works before `git init`, no subprocess): a line equal to the pattern with or without the leading `/`, or one that ignores a parent directory of it (`.concertino`, `.concertino/`, `.concertino/*`, `scripts/concertino/`, ...). Skip a pattern as "the project chose to track it" only for a `!` line naming that pattern itself (with or without the leading `/`; for `/.concertino/*` also `.concertino/**`). A `!` line that re-includes a parent directory (`/scripts/*` + `!/scripts/concertino/`, or `!.concertino/`) says nothing about the files under it, so the patterns are still appended.

The `!/.concertino/roles/` negation is only ever added together with `/.concertino/*`, and is left out when the file already ignores the roles directory itself (`.concertino/roles` or `.concertino/roles/`, with or without the leading `/`; unanchored `roles`, `roles/`, or either path after `**/`, and `*/roles`; a contents-only line such as `roles/*` keeps working under the negation): the negation would un-ignore something the project chose to ignore.

**D4. When.** `cmdInit` applies it right after the config is in place and before rendering, so a failed sync still leaves the ignore. It applies whether the config is new or kept. An unreadable or unwritable `.gitignore` prints a warning and `init` continues.

**D5. Doctor** asks git, not the file text: `git check-ignore -q` in `<out>` on a probe path under each of `.concertino/cache/`, `runs/` and `worktrees/`. Exit 1 for any probe gives one `warn` naming the exposed directories and the two lines to add. Exit 0 for all gives `ok`. Any other status (not a repository) is silent. A `warn` keeps the CON-217 exit-status contract.

## Risks / Trade-offs

- A project that wants `concertino.config.json` tracked must remove that line (it stays removed) → documented.
- Setup (a) "commit everything sync renders" now leaves the ignored entries untracked; lanes copy them. A fresh clone has no config (it is ignored), so `concertino sync` alone fails there: track the config (recommended for setup (a)) or copy it into the clone first, and do not run `init` in its place → documented.
- Once the marker is present, a pattern added by a later Concertino version never reaches that project → accepted; doctor still reports exposed working state.
- The documented setup-(b) block uses `/.concertino/`, which would re-exclude `roles/` → change that line there to the same `/.concertino/*` + `!/.concertino/roles/` pair.
- Line matching misses exotic equivalent globs → worst case is a redundant line.
