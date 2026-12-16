# Tasks

## Standing Constraints

- [C1] Red first: each new refusal is shown failing before the fix (raw output committed), and has a mutation that makes its test fail.
- [C2] Tests stub `gh`; no real PR is opened, merged, closed or commented on. Git is real, in scratch repos. One test process at a time, under `nice -n 19`.
- [C3] Never read or print an env file, `.concertino.env` or an environment dump. No pkill, pgrep or killall. Quoted heredocs only.
- [C4] No settings file outside the worktree is changed. Tests that need user settings use a scratch `HOME`.

## 1. Red first

- [x] 1.1 Add failing cases to `check-merge-readiness.test.sh`: base moved, GitHub says CLEAN, must exit 6 naming the commit (B5); current head passes (B6); fetch failure is not a pass. Run against the unchanged scripts, save raw output to `evidence/red.txt`, commit before any fix.
- [x] 1.2 In the same commit, a red demonstration that today's documented sequence (readiness PASS, then the auditor's merge command) merges a head that lacks the base, and a red permission case (deny on `gh pr merge` still PASSes).

## 2. Scripts

- [x] 2.1 `pr_base_contained` in `lib/pr-reconcile.sh` (D1)
- [x] 2.2 `check-merge-readiness.sh` condition 0 becomes the containment check, no push (D2). Rewrite the old auto-reconcile cases (17, 18) to the new behavior and move the reconcile proof to `check-pr-mergeable.test.sh`; weaken nothing else
- [x] 2.3 `lib/merge-settings.cjs` (D7), used by `lib/config.js` and the scripts
- [x] 2.4 `merge-pr.sh` (D3, D4)
- [x] 2.5 `check-pr-mergeable.sh --update-base` (D5); unknown arguments refused
- [x] 2.6 `check-agent-merge-permission.sh`: third rule, deny/ask check, stale comment about `check-merge-readiness.sh` corrected (D6)

## 3. Settings and text

- [x] 3.1 `lib/config.js` rule list, `lib/cli/claude-settings.js` add and remove, the fix text in `withAgentMergeFixHint` and in `lib/cli/render.js`'s `agentMergePermissionCheck` (D6)
- [x] 3.2 `core/roles/auditor.md`, `core/roles/orchestrator.md`, `core/workflow-state.template.md` (`BASE_UPDATES`), `adapters/` text that names the verdicts or `gh pr merge` (D5, D8). Leave the follow-up triage text alone
- [x] 3.3 `core/scripts/README.md`, `docs/config-reference.md` (grant, files read, files not seen, the remaining race, the limit of 3, per-run use, lanes running during a sync), `docs/harness-capabilities.md` and `README.md` where they list the auditor's conditions, `emit-event.sh` comments only where they list verdicts
- [x] 3.4 Refresh the tracked copies in `scripts/concertino/` for every changed or new core script

## 4. Proof

- [x] 4.1 `test/scripts/merge-pr.test.sh`, added to `package.json`: every row of the criteria map, with a `gh` stub that logs every call and can move the base at a chosen call. Zero merge calls asserted for every refusal. Each method merged for real in a scratch origin by the stub
- [x] 4.2 Stale-review pair with a real base merge (B4); consuming-repo layout test (scripts copied with no `lib/config.js` above them)
- [x] 4.3 `emit.test.js`, `config.test.js`, permission and render suites updated
- [x] 4.4 Mutations, one per refusal, raw output in `evidence/mutations.txt`. The one CON-236 asks for (last containment check removed) must show a merge call
- [x] 4.5 Full `npm test` (split if needed), raw result in `evidence/full-suite.txt`, and `openspec validate merge-gate-base-containment --type change`
