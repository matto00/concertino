## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed commit: 892f32d3f564ea8fbeb9e23108ac303b9c14030a, diffed against the live review base 183a72e9eaf5da07370bf50ff699971992eaa6d7.

### What I verified (with evidence)

- Spawn guard: `assert-cwd.sh` READY on branch `bug/linear-renamed-mcp-tools/CON-324`.
- Tests, run once under `nice -n 19 taskset -c 0,1`: the node files `linear-tools`, `agent-guard-followup`, `agent-guard-mutation`, `agent-guard-render` and `config` gave 285 pass, 0 fail. `assert-helpers.test.sh` 347 passed, `follow-up-policy-render.test.sh` 212 passed, `standalone-triage-render.test.sh` 30 passed, 0 failed each. The full `npm test` (4907 pass) is the evaluator's pasted output in `evaluation-2.md` for this commit; I did not repeat it.
- AC1 (roles can read, read-only roles get no write tool): `core/scripts/lib/linear-tools.cjs` `ROLE_ACCESS`; the sync and tool-list tests pass; a scratch Linear render gives auditor and skeptic `mcp__linear__RetrieveEntities` with the call shape in their text.
- AC2 (reported at the start): the rendered Setup and resume texts require the four tools and a successful read, with a hard stop naming the tool. This is an instruction to the model, as the design says.
- AC3 (one place, tested): `git grep` finds no retired Linear tool name in `core`, `lib`, `skills` or `adapters` of the branch, apart from the guard's legacy `save_issue`; `test/linear-tools.test.js` covers the lists and the role files.
- AC4 (read through a script): not done, by the owner's `mcp-new-names` ruling recorded in `workflow-state.md`.
- Finding 1 (label ids on create), probed against `core/scripts/agent-guard.cjs` with a temporary policy and a no-policy directory, 20 calls. With a policy: id only, name with id, `id: null`, ids beside a correct follow-up, and a UUID server prefix are all refused; a plain create by name and a correct follow-up are allowed (positive control). With no policy: all 20 allowed.
- Finding 2 (GitHub quoting): a scratch GitHub sync with the label ``a'b "c",$(id) `x` `` renders a single-quoted `--label` argument; evaluating it in bash yields one literal CSV value and runs no substitution. The body goes through `--body-file`, and the title rule is single quotes with `'\''`.
- The guard decision holds: an id cannot be compared with a policy label, the refusal names a working route (send names), and projects without a policy are unaffected.
- Upgrade path: `setHandler` in `lib/cli/agent-guard.js` replaces the matcher when the guard is alone in its group; in a shared group `doctor` warns about the missing names.
- Checked-in `scripts/concertino/` copies of `agent-guard.cjs` and `lib/linear-tools.cjs` differ from core only by the sync header.
- CON-323 constraint: no `stack.sh`, `stack.cjs` or `check-merge-readiness.sh` in the diff. `git merge-tree` of HEAD with `origin/main` (now ahead of the review base) exits 0.
- UI review: N/A, none configured.

### Not verified

- The live tool names beyond what the ticket states, and the call shapes (`selectByType`, `UpdateIssue`, `PostComment`, `CreateIssue` inputs). I have no Linear tool, and the tests check the rendered text against itself, not against the server. A wrong name is caught by the start-of-run check; a wrong write shape shows only when first used.

### Verdict: CONFIRM

### Non-blocking notes

- After merge and `concertino sync`, do one live read, status change and comment before relying on an unattended run (see Not verified).
- `lib/cli/render.js`, policy GitHub text: `--label "<name>"` is still in double quotes (the line is on the base). Label names come from owner config, so the exposure is small; single quotes would match the title rule beside it.
- `openspec/specs/followup-triage/spec.md:192` still names `mcp__linear__save_issue`; the spec delta replaces it at archive.
