## Skeptic Report — final gate (round 2, skeptic-final-2.md)

Reviewed commit: 4785dbd99c5940542525b58421ce6cf1ce333590, diffed against the live review base bc665739124b95dcf88966cb99233132a7e54cad (origin/main). Scope: the whole change at this head, after CON-327 and CON-333 were merged in.

### What I verified (with evidence)

- Spawn guard: `assert-cwd.sh` READY on `bug/linear-renamed-mcp-tools/CON-324`.
- Merge: `git merge-tree --write-tree bba03a0 bc66573` exits 0 and gives the same tree as HEAD (0456e5a), so the merge commit holds no hand edits.
- `skills/concertino-fleet-driver/SKILL.md`: the diff of HEAD against origin/main is only this change's §follow-up hunk (`CreateIssue`, `relationships`). CON-333's queue text is intact.
- Interaction with the merged work: `git grep` for retired Linear tool names outside `openspec/` and `test/` finds only GitHub MCP names, the guard's legacy `save_issue`, `command.md`'s `mcp__linear__*` example and an old plan under `docs/superpowers/plans/`. The new queue code and docs name no Linear tool.
- CI on PR #191 at this head: `test (16)` and `test (22)` pass. The PR is MERGEABLE and CLEAN, and origin/main is still bc66573.
- Local run under `nice -n 19 taskset -c 0,1`: node tests `linear-tools`, `agent-guard-*`, `config`, `queue-*`, `init-gitignore` 1385 pass, 0 fail; `assert-helpers.test.sh` 347 passed, `follow-up-policy-render.test.sh` 212 passed, `standalone-triage-render.test.sh` 30 passed, 0 failed each. I did not repeat the full `npm test`; CI covers it.
- AC1: `core/scripts/lib/linear-tools.cjs` `ROLE_ACCESS` gives the orchestrator read and write, evaluator, skeptic and auditor read only, executor none; `claudeTools` in `lib/cli/emit.js` is shared by sync, diff and eject.
- AC2: `render.js` `linearProviderText` and `resumeToolCheckText` require the tools and a successful read at Setup and on resume, with a hard stop naming the tool.
- AC3: names are in the one module; `test/linear-tools.test.js` covers it.
- AC4 (read through a script): settled as no by the owner's `mcp-new-names` answer (given in the planning escalation).
- Guard diff read in full: filing calls are recognised on `linear` and UUID server prefixes, label ids on create are refused before follow-up detection, and parked-label removal by name, id or unreadable shape is refused.
- Checked-in `scripts/concertino/` copies of `agent-guard.cjs`, `lib/linear-tools.cjs` and `README.md` differ from core only by the sync header.
- CON-323 constraint: no `stack.sh`, `stack.cjs` or `check-merge-readiness.sh` in the diff.
- Added lines hold no home directory path or Linear key prefix.
- UI review: N/A, none configured.

### Not verified

- The live write-tool names and call shapes. I have no Linear tool, and the tests compare the rendered text with itself, not with the server.

### Verdict: CONFIRM

### Non-blocking notes

- After merge and `concertino sync`, try one live read, status change and comment before relying on an unattended run.
- The PR body's test count (4907) predates the merge; evaluation-3 reports 4944 on this head.
- `linear-tool-access` says text rendered for another provider names no Linear MCP tool; `command.md` still gives `mcp__linear__*` as an example. It names no tool, and design decision 9 records it.
- `openspec/changes/archive/2026-12-29-linear-tool-rename/evaluation-3.md` is untracked; commit it with this report if the run keeps them in the PR.
