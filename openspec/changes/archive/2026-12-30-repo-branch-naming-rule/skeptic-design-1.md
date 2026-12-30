## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)

- Spawn-cwd guard: `assert-cwd.sh` printed `READY ambient=<main checkout> branch=feature/repo-branch-naming-rule/CON-364`.
- `prior-reports.sh` printed `READY count=0`.
- `ticket.md` matches the Linear description of CON-364 (read live); the ticket has no comments.
- Built-in format: `git grep` for the format over `core lib bin hooks adapters` finds it once, at `core/roles/orchestrator.md:490`, so replacing step 3 satisfies AC1 and AC2.
- Render path: `lib/cli/render.js:519-530` is the one `renderBody`; `emit.js`, `diff.js` and `eject.js` all call it, so a substitution inside it reaches every rendered copy. The block pass returns an unknown `{{block:...}}` unchanged (`render.js:515`), so substituting last is implementable.
- Branch-name readers: the only split of a branch into parts I found for the change name is `lib/ui/reducer.js:476`. `lib/queue/state.js:35` takes the last part of a merged ref, which the "ticket id last" limit covers. `setup-worktree.sh:423-450` builds the path from the whole name; for `rc/../<id>` git rejects the branch name in `worktree add`.
- Change name: `orchestrator.md:717` derives `CHANGE_NAME` from the ticket title, not the branch, so deeper names do not affect change directories.
- Merge checks: `test/ci-rollup.test.js:132` passes SKIPPED beside SUCCESS; `:216` fails a required check that is SKIPPED. Matches design decision 7.
- Schema: no `"type": [` exists today. `lib/config.js:1170` and `settings.js` `fieldKind` treat an array-valued `type` as read-only, as decision 1 says.
- Contracts: the schema, the validator, the config reference and a spec delta are all planned. Every ticket AC has a task and a spec requirement. No placeholders found.

### Stated selection criterion

For the setting's shape (design.md, decision 1): "Free text, because the ticket asks for the rule to say how to choose. An array keeps a long rule readable in JSON." For the change as a whole (design.md, Goals): "a project can state its own rule; projects without one see no change at all."

### Verdict: CONFIRM

The design is sound enough to implement. The notes below are for the executor; note 1 should be handled before the docs are written.

### Non-blocking notes

1. The second item under "Risks / Trade-offs" is factually wrong. Only the orchestrator role receives the rule, and on Codex it is written as Markdown to `.codex/roles/concertino-orchestrator.md` (`lib/cli/emit.js`, `emitCodex`, the `roles` loop). The TOML loop covers only `executor`, `evaluator` and `auditor`. Do not document a backslash or `"""` limitation for this setting.
2. `BRANCH_PR_NOTE` is chosen at step 3, but the worktree is created at step 4 and `workflow-state.md` is first written at step 7. It is also in neither step 7's field list nor `core/workflow-state.template.md`. The block text should say to write it when step 7 writes the file and to carry it through later rewrites. It should also say the note belongs in the PR body from step 5 and in the body file given to `stack.sh offer` (`orchestrator.md:1932-1936`).
3. A stack's PR head is `stack/STACK-<n>/a<k>/<ticket>` (`core/scripts/stack.sh:217`), which no project rule chooses. A repo whose CI reads the branch name, helio included, will see that name. This is outside CON-364, but worth a sentence in the docs or a note on HEL-2334.
4. The "raise a `BLOCKER` if CI would refuse the change" limit lives only in step 3, with no later step that triggers it. Word it as something to check before pushing, so it is not read as a Setup-time check only.
5. `readonlyReason` in `lib/ui/screens/settings.js` will say "the schema declares no editable type for this field" for the new setting. That is slightly inaccurate, and harmless.
