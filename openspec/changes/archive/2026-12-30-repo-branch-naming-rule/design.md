## Context

Step 3 of `core/roles/orchestrator.md` states the only branch format. Scripts take the branch as an argument and never parse its parts: `setup-worktree.sh` builds the worktree path from the whole name, `squash-branch.sh` takes the worktree path, `cleanup.sh` reads the checked-out or recorded name. The ticket id fallbacks in `cleanup.sh` and `assert-phase.sh` take the last part of the path. The one place that splits a branch name is `lib/ui/reducer.js` (change name).

## Goals / Non-Goals

**Goals:** a project can state its own rule; projects without one see no change at all.

**Non-Goals:** no script validates a name against a project's rule (the rule is free text, and CI is what enforces it). No change to the merge checks. No removal of the empty parent folders `git worktree remove` leaves (that happens today with three-part names too).

## Decisions

1. **Setting:** `project.branchNaming`, a string or an array of strings (lines, joined with a newline). Free text, because the ticket asks for the rule to say how to choose. An array keeps a long rule readable in JSON. The schema types it `["string","array"]`, which the settings screen shows read-only: its list editor splits on commas and would cut a rule apart. Alternatives: a `canonicalDocs` entry (only points at a file, the built-in format stays in the role) and a `.concertino/roles/orchestrator.md` override (replaces the whole role).
2. **Rendering:** step 3 becomes `{{block:branchNaming}}`. With no rule it renders today's two lines unchanged. It is substituted after every other placeholder, with `split`/`join`, so the owner's text is inserted verbatim (`{{var:...}}`, `<base>` and `$` patterns are not expanded). The rule is indented and quoted (`> `), so a list or table in it stays inside step 3.
3. **Fixed limits rendered with a rule** (not without one):
   - the last part is the run's `TICKET_ID`, one id only (`cleanup.sh`, `assert-phase.sh`, the queue's merge reading);
   - other parts are built by the orchestrator from lowercase letters, digits and `-`, a version also from single dots; ticket text is never pasted into a command (the shell would expand it before any script could check it);
   - pick from the files the ticket is expected to change, narrowest option the rule allows;
   - a resumed or held run keeps its branch; never rename (a rename breaks the worktree path, run records and an open PR);
   - take an option whose CI refuses other files only when the ticket leaves no doubt; if CI would refuse the change under the name anyway, raise a `BLOCKER` and let the human choose between dropping the extra change and starting again on another branch. Otherwise carry on under the old name.
4. **PR text:** the block tells the orchestrator to note what the rule asks for as `BRANCH_PR_NOTE` in `workflow-state.md` and to put it in the PR body. All of this stays in step 3; Phase 3 is not edited.
5. **Dashboard:** with three or more parts the change name is the second to last part, otherwise the second. For `rc/<version>/HEL-N` that is the version.
6. **No script change.** Git's ref rules already refuse `..`, `.`-led parts and spaces, and `setup-worktree.sh` stops at `git worktree add` with nothing created. A test holds this.
7. **Merge checks:** `lib/ci-rollup.cjs` already passes a successful required check beside `SKIPPED` ones (`test/ci-rollup.test.js`, "SKIPPED"; `check-merge-readiness.test.sh` 3.2), and the auditor's text asks only for that script. No change.

## Risks / Trade-offs

- A rule is followed by a model, not checked by code → CI reading the name is the check; the fixed limits keep the parts scripts depend on.
- A stack's pull request head is `stack/STACK-<n>/a<k>/<ticket>`, which no project rule chooses → one sentence in the docs.
- Notes from the design gate, settled: the PR note is written when step 7 creates `workflow-state.md`, kept on later rewrites, and goes in the PR body and in the body file for `stack.sh offer`; the "CI would refuse it" check is made before pushing, not only at setup.
