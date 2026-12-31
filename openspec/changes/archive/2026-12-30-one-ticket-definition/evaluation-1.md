## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed `d54052be7506055a536bf3dee9e2977b0f4ee8a4` against base `a1b9eefff8f04db9da371cd28d6e0d9ebbba3ad3`.

Gate: `run-gate.sh CON-332 test` answered REUSED (commit 0a5214b). I read the log: `npm test`, 197 of 197 files passed, exit status 0, `test/ticket-command.test.js` among them. HEAD differs from 0a5214b only in `tasks.md`.

I also synced the definition for linear, github, local, linear with policy and github with policy (all exit 0, 992 to 1200 words) and read the rendered text. `core/roles/orchestrator.md` is 22588 words before and after.

### Phase 1: Spec Review — FAIL
Issues:
- The follow-up path does not reach the follow-up policy steps (Change Request 1). The ticket requires the filing rules to be kept, and the old orchestrator text carried the policy steps inside the `standalone` step itself.
- Everything else in design decision 6 is present in the rendered text: origin lines, legal `origin_kind` values, label and link on the create call, Linear relation and team key, label unset, policy labels and read-back, priority numbers, no parent and placement ladder, GitHub quoting and no relation, local allocation and frontmatter, follow-up versus scope addition, read-back. Items assigned to the orchestrator block are still there.
- Linking a follow-up to its origin without `followUpLabel`: accepted. The old skill section 17 listed the link independently of the label, so the single definition follows it. The removed assertion matches that choice.
- `lib/cli/resolve-core.js` one-line change: accepted. `core/commands/` is now a render source, so the core divergence note should cover it. It is listed in `changed-files.md`.
- Public repository: the added lines hold no local paths, ticket ids of the consuming project, people or feature names. The three examples are invented. The consuming project's name appears only in the change artifacts (as the source file's project), as the existing format spec and README already do.

### Phase 2: Code Review — FAIL
Issues: Change Request 1, and Change Request 2 (formatting).

### Phase 3: UI Review — N/A
No UI review is configured.

### Overall: FAIL

### Change Requests
1. `core/commands/ticket.md:107-109` (the "Follow-ups from a run" section, and `{{ticket:policy}}` at :106). The orchestrator is told to "follow its 'Follow-ups from a run' section" (`lib/cli/render.js`, the `standaloneTicket` pointer). That section says "then follow steps 2 and 4 to 7". With `followUpPolicy` set, the labels script, the no-parent rule and the `check` read-back are in the separate "## Follow-up policy" section, which is not one of those numbered steps, and neither step 6 nor step 7 mentions it. A filer that follows the step list creates the ticket without computing the policy labels and never runs `check`. On GitHub no guard catches this. Fix: make the follow-up path name the policy steps when a policy is set. For example, add through a second placeholder in the "Follow-ups from a run" paragraph: "Also follow 'Follow-up policy': its `labels` step before you create, its `check` after." Render nothing there without a policy (the no-policy renders must still not name `follow-up-policy`). Add an assertion in `test/ticket-command.test.js` that, for both policy renders, the "## Follow-ups from a run" section (up to the next heading) names the Follow-up policy, and that it does not in the other renders.
2. `core/scripts/lib/linear-tools.cjs` `module.exports`: `READ_TOOLS,WRITE_TOOLS` lost its space. Restore it and re-render `scripts/concertino/lib/linear-tools.cjs`.

### Non-blocking Suggestions
- `lib/cli/ticket-command.js` (linear `relate`): the old text said the UUID is "the id the read returned". `<X's UUID>` alone does not say where to get it.
- `workflow-state.md` is untracked because it holds a local path. Make sure the archive step does not sweep it into a commit.
- `coresDiffer` now covers `core/commands/`; no test I saw exercises that branch.
