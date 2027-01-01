## Context

`persist-evidence.sh` refuses a source outside a git working tree and copies into the main checkout at
`.concertino/runs/<T>/evidence/<source path relative to its working tree>`. The verdict's `ref` is that copy; nothing
reads the source path afterwards. `.concertino/` is working state that `concertino init` adds to the project's
`.gitignore` and `concertino doctor` checks, and the worktree already holds `.concertino/` files.

## Decisions

1. **Single-PR report path:** `WORKTREE_PATH/.concertino/cache/audit-reports/auditor-report-<UTC stamp>.md`, the stamp
   from `date -u +%Y%m%dT%H%M%SZ`. The Write tool creates the folders.
2. **No overwrite:** the stamp differs between two audits (each takes far more than a second, and a re-created
   worktree does not turn the clock back), and the persist call adds `--no-clobber`, so a clash would fail the copy
   instead of replacing the first report. Adding an auditor kind to `next-report-number.sh` was considered: it needs a
   script change and a rule for its `FAIL`, which a time stamp does not.
3. **Verdicts unchanged:** no condition, exit-code row or verdict rule is edited. The existing rule for a failed
   persist (emit without `ref`) stays.
4. **Stack:** the "Auditing a stack" section keeps `CHANGE_DIR/auditor-report.md`. Step 1 says the new path applies to
   a single PR, and that a stack writes and persists as before.
5. **Nothing is hidden:** the clean check and ignore rules are unchanged. A project that does not ignore
   `.concertino/` would see the report in `git status`, and the verdict would say so.

## Risks

- A project that does not ignore `.concertino/cache/` still gets an untracked file, now under `.concertino/`.
  `concertino init` adds the ignore rule since CON-233, unless the project re-includes `.concertino/*` or
  `.concertino/**`, or the file cannot be written; `concertino doctor` warns when git does not ignore it. A project
  set up earlier may lack the rule. Helio, the reporting project, has it.
- `core/roles/orchestrator.md` names "the auditor's report file" as a fallback to poll for, without a path. The
  verdict's `ref` names the saved copy; the file is not edited here (CON-343 edits it).
- The worktree copy goes with the worktree; the persisted copy is the record.
