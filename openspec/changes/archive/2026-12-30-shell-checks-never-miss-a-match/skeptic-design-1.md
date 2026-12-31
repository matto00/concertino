## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- `prior-reports.sh` answered `READY count=0`, so there are no earlier change requests.
- Site list is complete for quiet greps: a `git grep` for pipes into `grep ... -q/--quiet/--silent` over `core`, `scripts`, `adapters`, `bin`, `lib`, `hooks` found exactly the sites the ticket and tasks name, in `core/scripts/` and their rendered copies.
- `assert-phase.sh:310` and `:399` read as described. The `member-of` line is fail-closed on a miss (the stricter mode stays).
- `check-gate-chain-change.sh`: stdout is `GATECHAIN yes`, then `HUSKY` lines (changed paths under `.husky/` only), then `SCRIPT` lines (hook-invoked scripts only). Other changed paths are not printed.
- `pkg_named` ends in `return 0`, as design decision 3 says.
- `package.json` `files` and the shebang list: the shipped shell is `core/scripts/**/*.sh`. No `.husky` in this repo, so no gate-chain checklist applies to this change.
- Probe (bash 5.3, `pipefail`, match on line 1 of 20,001): a pipeline broken after a trailing `|` gives rc=141; `| LC_ALL=C grep -qx` gives rc=141; the here-string control gives rc=0.

### Stated selection criterion   (design gate only, every round)
"This is the smallest edit." (decision 2). For decision 1: "It needs no writer process and no temporary file. A here-string can need a temporary file, and a failed redirection would read as \"no match\", which is the fail-open direction here." For the guard (decision 4): "The guard is stricter than the ticket ... That removes the blind spot of a file sourced by a script that sets it."

### Verdict: REFUTE

The fix itself (decisions 1 to 3) is sound. The two requests below are small text edits.

### Change Requests
1. **The guard's matching rule leaves ordinary forms of the banned pipeline undecided** (design.md decision 4, "What the guard cannot see", task 1.2). It says "continued lines are joined" and counts flags "after a `| grep` on the same logical line". An implementer can read "continued" as backslash continuation only. Then `printf ... |` with `grep -qx` on the next line passes the guard, although it fails the same way (probe: rc=141). Read literally, `| grep` also misses `| LC_ALL=C grep -q` (rc=141; the repo already writes `LC_ALL=C grep`, `cleanup.sh:743`), `| egrep -q`, `| fgrep -q`, `| command grep -q` and `|& grep -q`. None of these is listed as a known blind spot, and the spec requirement says the suite SHALL fail when a shipped script pipes into a quiet grep. Required: state that a line ending in `|` or `|&` is joined with the next one (including across comment or blank lines, or say that it is not); state which of the other forms the guard flags, and list any it does not under "What the guard cannot see"; name in task 1.2 the flag and no-flag cases, including at least the trailing-pipe form and one `||` non-pipe line that must not be flagged (`a || grep -q x file` contains the text `| grep`).
2. **The gate-chain scenario names the wrong long list** (spec.md "Gate-chain change with a very long file list", task 1.1 "long path list"). A delivery diff that "lists more changed paths than a pipe buffer holds" is already handled correctly today when those paths are ordinary files, because the classifier does not print them. A test built from that wording would be green on unfixed code. Required: say that the long list is of paths the classifier prints (changed files under `.husky/`, or hook-invoked scripts), in the spec scenario and in task 1.1. The spec delta is archived as the lasting requirement, so it has to be accurate.

### Non-blocking notes
- Decision 2 does not weigh decision 1's own point (a here-string over 64 KB needs a temporary file, and a failed redirection reads as "no match") at the other sites. On bash 5.1+ this needs both very long text and an unwritable temp folder; the pipeline it replaces fails on long text every time. Worth one sentence in Risks, in particular for `triage-followup.sh` (overlap `none`) and `pkg_is_named` (`pkg_clear_stale` removes a marker on "not named").
- Task 1.1: a real port cannot have a pipe buffer of listening inodes. The port-owner test needs stubs (an `awk` answering only the `/proc/net/tcp` call, and a `PATH` without `lsof`), with the matching inode sorting first after `sort -u`. Say so, so the test is not replaced by a copy of the function body.
- The guard test should assert how many shell files it scanned, so that an empty file list cannot pass.
