## Context

Under `pipefail`, `writer | grep -q` returns the writer's status when `grep` closes the pipe early. With text larger than the pipe buffer this is deterministic.

## Goals / Non-Goals

**Goals:** right answers on long text at every listed place; a guard test.
**Non-Goals:** a clean-up of other shell code; changing other early-exit readers that give a right answer (they are listed in the hand-back).

## Decisions

1. **The gate-chain check (assert-phase.sh) uses a bash `case` on the captured text**, matching `GATECHAIN yes` as a whole line. It needs no writer process and no temporary file. A here-string can need a temporary file, and a failed redirection would read as "no match", which is the fail-open direction here.
2. **Every other site uses a here-string**: `grep -q... <<< "$text"`. This is the smallest edit.
3. **Command writers are captured first, in their own assignment** (`git worktree list --porcelain` in setup-worktree.sh), and a failure stops the script with a `FAIL` line. A command substitution inside the here-string would hide it. `pkg_named` always returns 0, so it may be substituted in place.
4. **The guard is stricter than the ticket**: it bans the pipeline in every shipped shell file, with or without `pipefail`. That removes the blind spot of a file sourced by a script that sets it. Shipped shell = files under the `package.json` `files` entries that end in `.sh` or start with a sh/bash shebang. The guard asserts that it scanned at least the known number of shell files, so an empty list cannot pass.

Matching rules:
- Blank lines and full-line comments are dropped first. Then a line ending in `\`, `|` or `|&` is joined with the next remaining line.
- A pipe is a single `|` or `|&`. `||` is not a pipe.
- The command after the pipe may be preceded by `VAR=value` assignments, `command`, `env` or a leading `\`, and may be `grep`, `egrep` or `fgrep`, with or without a path (`/bin/grep`).
- It is quiet when a short option cluster containing `q`, or `--quiet` or `--silent`, appears anywhere later on the same logical line (over-matching is accepted).

## What the guard cannot see

A pipe followed by a trailing comment (`cmd | # note`, with `grep -q` on the next line); `grep` reached through a variable, alias, function or another wrapper (`timeout`, `nice`, `xargs`, `env` with options); a pipe into a group, subshell or `while` that runs `grep -q`; `eval` strings and shell embedded in other files (JS, Markdown); shell files outside the `files` entries; other early-exit readers (`head`, `grep -m`/`-l`, `awk ... exit`); `GREP_OPTIONS`.

## Risks / Trade-offs

- [Long-text tests could be slow] -> use few files with long names.
- [A here-string over 64 KB needs a temporary file; an unwritable temp folder would read as "no match"] -> accepted at the other sites: it needs both very long text and a broken temp folder, while the pipeline it replaces fails on long text every time. Applies to the overlap score and `pkg_is_named` among others.
- [CON-328/CON-330 touch scripts] -> edit only the affected lines.
