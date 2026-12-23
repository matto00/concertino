# Files modified

## New

- `test/scripts/lib/assert.sh` — the one copy of the search, count and value-read logic; "could not search" is a failure or a non-numeric token, never a pass, zero or empty.
- `test/scripts/assert-helpers.test.sh` — runs the real helper definitions against missing input and broken commands, and guards against helpers that search by hand.

## Shell helpers routed through the library (`test/scripts/`)

- `agent-merge-permission-render.test.sh` — `has`, `hasnt`, `count_substr`.
- `assert-cwd.test.sh`, `check-constraints-carryover.test.sh`, `premise-validation-demonstration.test.sh`, `resolve-speed.test.sh`, `test-gate-in-isolation.test.sh` — string-form `has`.
- `check-gate-chain-change.test.sh`, `check-pr-mergeable.test.sh` — string-form `has`, `lacks`.
- `resolve-review-base.test.sh` — `has`, `lacks`, `is_sha`.
- `check-gate-verdicts.test.sh` — `has`, `lacks`, `count_lines`.
- `assert-phase.test.sh`, `auditor-render.test.sh`, `codex-ollama-render.test.sh`, `codex-role-render.test.sh`, `cwd-guard-render.test.sh`, `doctor-base-branch.test.sh`, `doctor-ollama-models.test.sh`, `local-provider-render.test.sh`, `phase4-teardown-guard.test.sh`, `sync-core-resolution.test.sh`, `watchdog.test.sh` — `has` and `hasnt`/`lacks`.
- `opencode-render.test.sh` — `has`.
- `check-agent-merge-permission.test.sh` — `has`, `lacks`, `lacks_sync`.
- `check-merge-readiness.test.sh` — `has`, `lacks`, `lacks_in`, `merge_calls`; seven "PASS is not printed" assertions now use the string form (they were vacuous).
- `cleanup.test.sh` — `has`, `hasnt`, `branch_in`, `repo_state`.
- `merge-pr.test.sh` — `has`, `lacks`, `merge_calls`, `all_calls`, `unaudited_refused`.
- `harness-identity.test.sh` — `has`, `has_str`, `harness_of`.
- `openspec-validate-cmd.test.sh` — `has`, `hasnt`, `markers_balanced` (three-way status; a.7 expects exactly "unbalanced").
- `emit-event.test.sh` — `log_lines`, `nw` (no arithmetic on an unread count).
- `escalation-kill-window.test.sh` — `anchor`, `count`, `tally`, `valid_lines`, `ids_of`; anchors are checked before arithmetic.
- `escalation-waiter-target.test.sh` — `COUNT_KIND`.
- `lib/wait-bounded.sh` — `poll_count`, `wait_polled`, `capture_children`, `assert_children_dead`.
- `follow-up-policy.test.sh` — `nothing_left`.
- `follow-up-policy-render.test.sh` — `manifest_has` prints yes/no (three call sites follow); `hasnt` fails on unread text, and its file reads go through `al_run cat` (second final-gate change request).
- `standalone-triage-render.test.sh` — `extract_standalone_bullet` and `render_with_label` yield the token on failure; new local `lacks` for the four negative checks (second final-gate change request).
- `instrumentation-digest.test.sh` — `events_of`, `field_of`; `-n` tests on their results use `al_found`.
- `now-ms.test.sh` — `node_calls`.
- `persist-evidence.test.sh` — `redact_case`.
- `prior-reports.test.sh` — `expect_fail`.
- `rendered-scripts-drift.test.sh` — `run_drift_check` fails when it cannot list core.
- `report-cost.test.sh` — `json_field`, `event_count`.
- `start-servers-freshness.test.sh` — `reused`, `errs`, `pid_of`, `alive` (final-gate change request).
- `stop-servers.test.sh` — `alive`; `escalation-waiter-target.test.sh` — `ALIVE`.
- `ticket-pattern.test.sh` — `extract`; `-n` tests use `al_found`.
- `watch-smoke.test.sh` — `esc_count`.

## Doctor contract and wiring

- `lib/cli/help.js`, `lib/cli/doctor.js` (comment only), `docs/quickstart.md` — state the advisory exit-status contract.
- `test/scripts/doctor-artifacts.test.sh` — asserts exit 0 on drift, exit 1 on invalid config JSON, and the help text; `has`/`hasnt` routed through the library.
- `package.json` — adds `assert-helpers.test.sh` to `npm test`.

## Declared paths (full)

- `docs/quickstart.md`
- `lib/cli/doctor.js`
- `lib/cli/help.js`
- `package.json`
- `test/scripts/agent-merge-permission-render.test.sh`
- `test/scripts/assert-cwd.test.sh`
- `test/scripts/assert-helpers.test.sh`
- `test/scripts/assert-phase.test.sh`
- `test/scripts/auditor-render.test.sh`
- `test/scripts/check-agent-merge-permission.test.sh`
- `test/scripts/check-constraints-carryover.test.sh`
- `test/scripts/check-gate-chain-change.test.sh`
- `test/scripts/check-gate-verdicts.test.sh`
- `test/scripts/check-merge-readiness.test.sh`
- `test/scripts/check-pr-mergeable.test.sh`
- `test/scripts/cleanup.test.sh`
- `test/scripts/codex-ollama-render.test.sh`
- `test/scripts/codex-role-render.test.sh`
- `test/scripts/cwd-guard-render.test.sh`
- `test/scripts/doctor-artifacts.test.sh`
- `test/scripts/doctor-base-branch.test.sh`
- `test/scripts/doctor-ollama-models.test.sh`
- `test/scripts/emit-event.test.sh`
- `test/scripts/escalation-kill-window.test.sh`
- `test/scripts/escalation-waiter-target.test.sh`
- `test/scripts/follow-up-policy-render.test.sh`
- `test/scripts/follow-up-policy.test.sh`
- `test/scripts/harness-identity.test.sh`
- `test/scripts/instrumentation-digest.test.sh`
- `test/scripts/lib/assert.sh`
- `test/scripts/lib/wait-bounded.sh`
- `test/scripts/local-provider-render.test.sh`
- `test/scripts/merge-pr.test.sh`
- `test/scripts/now-ms.test.sh`
- `test/scripts/opencode-render.test.sh`
- `test/scripts/openspec-validate-cmd.test.sh`
- `test/scripts/persist-evidence.test.sh`
- `test/scripts/phase4-teardown-guard.test.sh`
- `test/scripts/premise-validation-demonstration.test.sh`
- `test/scripts/prior-reports.test.sh`
- `test/scripts/rendered-scripts-drift.test.sh`
- `test/scripts/report-cost.test.sh`
- `test/scripts/resolve-review-base.test.sh`
- `test/scripts/resolve-speed.test.sh`
- `test/scripts/standalone-triage-render.test.sh`
- `test/scripts/start-servers-freshness.test.sh`
- `test/scripts/start-servers.test.sh`
- `test/scripts/stop-servers.test.sh`
- `test/scripts/sync-core-resolution.test.sh`
- `test/scripts/test-gate-in-isolation.test.sh`
- `test/scripts/ticket-pattern.test.sh`
- `test/scripts/watch-smoke.test.sh`
- `test/scripts/watchdog.test.sh`
