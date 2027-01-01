## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md` and the `agent-merge` spec delta. The Linear issue CON-153 and its comment match `ticket.md` on the acceptance criteria and the "Must not" list.
- `prior-reports.sh` printed `READY count=0`.
- `core/roles/auditor.md`: "Step 1: Write report" writes to `<change-dir>/auditor-report.md` and persists it without `--no-clobber`; the stack section writes `CHANGE_DIR/auditor-report.md`. The diagnosis and the planned edit match the role.
- `core/scripts` `persist-evidence.sh` (rendered copy read): refuses a source outside a git tree, keeps the source's worktree-relative path, supports `--no-clobber`. The planned path works with it.
- `verdict-findings.cjs` `dirtyOf` judges the run's worktree. `git check-ignore -v .concertino/cache/audit-reports/x.md` is ignored by `.gitignore:4` here and by `.gitignore:110` in helio, the reporting project.
- `git grep auditor-report`: no other reader of the change-folder path needs an edit (`lib/next/planning.js` only excludes it).
- `lib/cli/gitignore.js`, `lib/cli/init.js`, and `git show 8e58084e^:lib/cli/init.js`: see change request 1.

### Stated selection criterion
For the alternative that was weighed (design.md, decision 2): "Adding an auditor kind to `next-report-number.sh` was considered: it needs a script change and a rule for its `FAIL`, which a time stamp does not." For the location (proposal.md): "under the worktree's `.concertino/cache/`, the project's ignored working state".

### Verdict: REFUTE

### Change Requests
1. [proof] `design.md`, "Risks", first bullet: "Every project set up by `concertino init` ignores it." This is false, and it is the argument that the first acceptance criterion holds for projects. `init` only started writing ignore rules with CON-233 (`8e58084e`, 2026-12-23): `git show 8e58084e^:lib/cli/init.js` has no `.gitignore` write, so a project set up earlier got no rule from `init`. The current `init` also leaves the rule out when the project's `.gitignore` has a `!` line for `.concertino/*` or `.concertino/**` (`missingLines` in `lib/cli/gitignore.js`), and it carries on with only a warning when it cannot write the file (`ignoreWorkingState` in `lib/cli/init.js`). Replace the sentence with a true one, for example: "`concertino init` adds the rule since CON-233, unless the project re-includes `.concertino/*` or the file cannot be written; `concertino doctor` warns when git does not ignore it. A project set up earlier may lack the rule." The chosen approach does not need to change.

### Non-blocking notes
- `core/roles/orchestrator.md` (about line 1545) tells a harness that cannot wait inline to "poll for the auditor's report file". With a stamped name the orchestrator cannot know the file name in advance; naming the folder `.concertino/cache/audit-reports/` there, or accepting the gap, would both do. Claude Code blocks on the spawn, so this is a fallback path only.
- Task 1.1 runs the audit steps twice. With a one-second stamp the test has to give the two runs different stamps, or the second persist fails on `--no-clobber`.
