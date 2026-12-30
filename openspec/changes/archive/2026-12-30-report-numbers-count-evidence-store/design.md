## Context

`next-report-number.sh <change-dir> <kind>` scans `<change-dir>` only. `persist-evidence.sh` copies
a report to `<main checkout>/.concertino/runs/<TICKET_ID>/evidence/<path relative to the source's
working tree>`, where the main checkout is the parent of `git rev-parse --git-common-dir`. So the
persisted copy of `openspec/changes/<name>/evaluation-3.md` is
`runs/<T>/evidence/openspec/changes/<name>/evaluation-3.md`, and of an archived one
`.../openspec/changes/archive/<date>-<name>/evaluation-3.md`.

## Goals / Non-Goals

**Goals:** never offer a number that a report of this change already used; keep the arguments and
output, so installed role files keep working.

**Non-Goals:** the doubled evidence paths (CON-240, CON-251); round counting (CON-328); changing
`persist-evidence.sh --no-clobber` or `prior-reports.sh`.

## Decisions

### 1. Match by relative path across every run, not by ticket id

The script takes the change directory's path relative to its working tree and looks for that path
suffix under `runs/*/evidence/`. It needs no ticket id.

Alternatives: parsing the ticket out of the worktree path (branch naming is configurable, CON-364);
looking the run up by branch in the event logs (`lib/find-run.sh`: needs `jq` and a `run.start`
record, and a miss would silently fall back); a new argument (older installed roles would not pass
it). Scanning every run can only raise the number, when two tickets use one change name, which is
harmless. It also makes the upper/lower-case run folder question irrelevant, and a suffix match
finds the doubled paths of CON-240/CON-251.

### 2. Folders that count

The name and base come from the change directory: if its parent is called `archive` and its own name
starts with `YYYY-MM-DD-`, the base is the grandparent and the name is the rest; otherwise the base
is the parent and the name is the directory's own name. Counted are:

- the given directory (as before);
- `<base>/<name>` and `<base>/archive/*-<name>` in the working tree;
- in each `runs/*/evidence/`, at any depth, a report whose folder ends in the given directory's
  relative path, in `<base>/<name>`, or in `<base>/archive/*-<name>` (all relative).

No project config is read: the layout follows from the path given, so any spec provider works.
`*-<name>` can also match another change whose name ends the same way; that only raises the number.

### 3. Where the main checkout is, and failures

- No `.git` entry in the change directory or above it: there is no repository and so no evidence
  store; only the folders in the tree are counted. `persist-evidence.sh` refuses such a source, so
  nothing can have been persisted from it.
- A `.git` entry exists but `git` cannot answer: `FAIL`.
- `git` is called with the `GIT_*` variables unset (`lib/git-child-env.sh`), as the other gate
  scripts do, so a hook's environment cannot redirect it.
- No `.concertino/runs`, or a run with no `evidence` folder: nothing to count, not a failure.
- `runs`, a run folder, an evidence folder or a folder inside it, or a counted archive folder, that
  exists and cannot be read or searched: `FAIL`, no `READY` line.

### 4. Walking the store in bash

A small recursive function over globs (dot names included, symlinked folders inside an evidence
store not followed, a folder that vanishes during the walk ignored). `find` would report an error for
a staging file another lane renames mid-walk, which would be a false `FAIL`; bash globs do not.

## Risks / Trade-offs

- [An unreadable folder of an unrelated run fails the call] -> wanted: its content cannot be judged;
  the message names the folder.
- [The walk grows with the number of runs] -> it lists names only; a few thousand files is well under
  a second.
- [A report number with gaps after a same-named change] -> harmless; numbers only need to be unused.
