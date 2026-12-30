## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed commit: a34378d23732cbe3a8b89652737991bf08d693e3, base e525fc82aabba0f19818b60f75fbdbcf2ca174f6 (resolved live).

### What I verified (with evidence)

- Spawn-cwd guard: `assert-cwd.sh` printed READY for this worktree and branch.
- Ticket read live from Linear (CON-364, no comments); read the full diff of `core`, `lib`, `config`, `docs` and `test`.
- Gate `test`: `run-gate.sh` answered REUSED. The spot check then re-ran it fresh: "199 of 199 files passed, 0 failed, 0 not run, in 482.3s", `SPOT-CHECK PASS test`. The log shows `test/branch-naming.test.js` and `test/scripts/branch-naming.test.sh` ran, and the new reducer case passed.
- AC1 (rule set): synced a scratch project with a rule for claude-code, codex and opencode. Step 3 of each rendered orchestrator role holds the quoted rule and its limits, and not the built-in format. `{{block:docsOrchestrator}}`, triple quotes and a backslash written inside the rule came out unchanged. The substitution is the last step of `renderBody` in `lib/cli/render.js`.
- AC2 (no rule): the template diff replaces exactly the two old lines with `{{block:branchNaming}}`; with no rule `branchNamingStep` returns those two lines, and `test/branch-naming.test.js` compares them byte for byte for all three harnesses.
- AC3 (four forms): the shell test runs the real `setup-worktree.sh`, `squash-branch.sh` and `cleanup.sh --phase4` on `feature/<d>`, `task/frontend/<d>`, `docs/<d>` and `rc/1.2.3`, with a both-exist control before cleanup. I searched the scripts and `lib` for other code that splits a branch name: the queue's merged-ref reading takes the last part, and `cleanup.sh` reads the whole checked-out or recorded name.
- AC4 (dashboard): `lib/ui/reducer.js:476` gives the part before the ticket id, or the second part of a two-part name. `changeName` is only displayed and searched.
- AC5 (docs): `docs/config-reference.md` documents `project.branchNaming` with helio's four forms and the full-test PR reason.
- Ticket checks: a successful required check beside SKIPPED ones passes, and a skipped required check fails (`test/ci-rollup.test.js`, ran in the suite). The wrong-first-guess behaviour is stated in the rendered step.
- Settings screen: `fieldKind` returns `readonly` for the `["string","array"]` type, so its comma-splitting list editor cannot cut a rule apart.
- No `/home/` or scratchpad paths in the committed diff (0 matches; the same pipeline finds `branchNaming` 38 times).
- UI review: none configured. Not a bug fix, so the debugging law does not apply.
- One call of mine was refused by the agent guard (rule `env-file-read`): a chained command whose recursive grep ran over the scratch project, which holds a rendered env file. Nothing was printed. I followed the route the refusal names (the three excludes) for the search and read the role files by name. No secrets file was read.

### Verdict: CONFIRM

### Non-blocking notes

- `BRANCH_PR_NOTE` is named only in step 3. It is in neither `core/workflow-state.template.md` nor the step 5 PR text, so a `workflow-state.md` rebuilt from evidence would lose it. The orchestrator can re-derive it from the rule and the branch name.
- `lib/ui/reducer.js:476`: the chained `slice(...).pop()` is hard to read; indexing the split parts would say it more plainly.
