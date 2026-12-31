## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- `prior-reports.sh` answered `READY count=1`; I read `skeptic-design-1.md` in full.
- Read the current `ticket.md`, `proposal.md`, `design.md`, `tasks.md` and the spec delta. Base is `1c61c0d3`; only the change directory is untracked.
- Ran a scratch implementation of design decision 4's matching rules over the tracked shell files. It flags `assert-phase.sh` 310 and 398, `git-child-env.selftest.sh` 243, `worktree-packages.sh` 29, `setup-worktree.sh` 426, `squash-branch.sh` 356, 358, 665, 669, `start-servers.sh` 137, `stop-servers.sh` 127 and `triage-followup.sh` 155 (plus their rendered copies). That is the ticket's site list, with no other line flagged. So the rule is implementable, reds on unfixed code and can go green once the listed sites are fixed.
- `package.json` `files` read; it matches the definition of shipped shell in decision 4.

### Stated selection criterion
"This is the smallest edit." (decision 2). Decision 1: "It needs no writer process and no temporary file. A here-string can need a temporary file, and a failed redirection would read as \"no match\", which is the fail-open direction here." Guard (decision 4): "The guard is stricter than the ticket".

### Prior change requests
- skeptic-design-1.md #1: "**The guard's matching rule leaves ordinary forms of the banned pipeline undecided** (design.md decision 4, \"What the guard cannot see\", task 1.2). It says \"continued lines are joined\" and counts flags \"after a `| grep` on the same logical line\"."
  - Trailing `|` / `|&` joining, including across comment and blank lines — RESOLVED (design.md "Matching rules": blank and full-line comments are dropped first, then lines ending `\`, `|` or `|&` are joined).
  - Which other forms are flagged — RESOLVED (`|&`, `VAR=value`, `command`, `env`, leading `\`, `egrep`, `fgrep`, path prefix).
  - Unflagged forms listed — RESOLVED ("What the guard cannot see": variable, alias, function, wrappers, group/subshell/`while`, `eval` and embedded shell, files outside `files`).
  - Flag and no-flag cases in task 1.2, including trailing pipe and `a || grep -q x file` — RESOLVED (task 1.2 names both, and `||` is stated not to be a pipe).
- skeptic-design-1.md #2: "**The gate-chain scenario names the wrong long list** (spec.md \"Gate-chain change with a very long file list\", task 1.1 \"long path list\")." — RESOLVED (spec scenario: "more path lines (changed files under `.husky/`, or changed hook-invoked scripts)"; task 1.1: "paths the classifier prints").

The three non-blocking notes of round 1 are also taken up: the Risks sentence on the here-string temporary file, the stubbed port-owner test, and the scanned-file count.

### Criterion drift
Unchanged.

### Verdict: CONFIRM

### Non-blocking notes
- A line ending `cmd | # note` (pipe followed by a trailing comment) is not joined by the stated rules. Either strip a trailing comment before testing for the final pipe, or add it to "What the guard cannot see".
