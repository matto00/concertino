## Context

The ticket's counts date from 2026-09-17. On main 9d48f0b the same shape is wider. Search-based helpers in `test/scripts/`:

- File form `has` / `hasnt` / `lacks` / `lacks_in` / `lacks_sync`: agent-merge-permission-render, assert-phase, auditor-render, check-agent-merge-permission, check-merge-readiness, cleanup, codex-ollama-render, codex-role-render, cwd-guard-render, doctor-artifacts, doctor-base-branch, doctor-ollama-models, harness-identity, local-provider-render, merge-pr, opencode-render, openspec-validate-cmd, phase4-teardown-guard, sync-core-resolution, watchdog.
- String form (`printf | grep -q` or herestring): assert-cwd, check-constraints-carryover, check-gate-chain-change, check-gate-verdicts, check-pr-mergeable, premise-validation-demonstration, resolve-review-base, resolve-speed, test-gate-in-isolation; also `is_sha` and `has_str`.
- Counting, whatever command it uses (`grep`, `cat`, `wc`, `find`): `count_substr`, `merge_calls` (two files), `all_calls`, `count`, `COUNT_KIND`, `esc_count`, `log_lines`, `poll_count` (lib/wait-bounded.sh), `node_calls`, `event_count`, `count_lines`, `reused`, `errs`.

The scope is every assertion helper and every counting helper, not only the `grep` ones. The executor re-runs the enumeration and treats it, not this list, as the scope.

Three failure shapes: (1) grep status 2 or 127 read as "no match", so a negative assertion passes; (2) the same in a counter, giving 0; (3) `printf | grep -q` under `pipefail`, where grep's early exit can SIGPIPE `printf` and make the pipeline non-zero although the needle was found, so `lacks` passes falsely.

## Decisions

### 1. One library, local names kept
`test/scripts/lib/assert.sh` holds the search logic: file and string forms, positive and negative, and counters. Status 0 = match, 1 = no match, anything else = "could not search", reported with the captured stderr. String forms use a herestring, never a pipe. Each test file keeps its helper names and argument order as one-line wrappers, so no call site changes and each file keeps its own `ok`/`bad`. Alternative rejected: patching some thirty definitions in place, which repeats the logic the ticket found wrong.

A string-form helper has no file to be missing; it can still fail to search (broken or absent `grep`).

### 2. Absent-file zero is explicit
Counters have two forms. The strict form fails on a missing file. The `..._or_absent` form takes an **anchor**: a directory the fixture itself creates before any run. It yields 0 when the anchor exists, the counted path lies under it, and the file (with any directories between) does not exist, because nothing has been written yet. A missing anchor or a path outside it, which is what an unset or mistyped variable gives, is an error. A file that exists and cannot be read is an error. The wrapper supplies the anchor from the test's own globals, so call sites do not change. Forms and anchors:

- or-absent: `merge_calls` and `all_calls` (the gh mock dir), `count`, `COUNT_KIND`, `tally`, `event_count` (the repo root; for example report-cost's "no event for a missing transcript" case, where the run directory is never created), `log_lines` (the repo root it is given), `poll_count` and `node_calls` (the directory the fixture made for the mark or node log).
- strict: `count_substr`, `esc_count`, `count_lines` (string input), `reused`, `errs`.

Two other shapes in `escalation-kill-window.test.sh` are in scope. `tally` answers `0/0/0` for a missing log: it takes the or-absent form, and an error shows in the composite. `valid_lines` answers `ok` for a missing log: it keeps `ok` only for the or-absent case under the repo root and prints the reason otherwise. The value extractors `ids_of` and `anchor` (same file) return a search result: they go through the library, so "no match" stays empty and "could not search" prints the sentinel.

Implementation additions, from the design gate's non-blocking notes and the re-run enumeration:

- `poll_count` anchors on `$REPO` (every mark file lives under it), never on `dirname`, so an unset `REPO` is an error. `wait_polled` records a failure before doing arithmetic on a count it could not read.
- `markers_balanced` returns 0 balanced, 1 unbalanced, 2 could not count, because its a.7 call site expects "unbalanced": a failed count must not satisfy it.
- `nothing_left` counts `git` output through the library.
- Helpers whose empty (or "no") answer is what some assertion expects are also in scope, as search results: `extract`, `branch_in`, `repo_state`, `harness_of`, `events_of`, `field_of`, `json_field`, `manifest_has`, `capture_children` (read by `assert_children_dead`), and the drift gate's file listing in `run_drift_check`. Because a sentinel is non-empty, a `-n` test on one of these results uses `al_found`.
- Composite assertion helpers (`expect_fail`, `redact_case`, `unaudited_refused`, `nw`) count through the library too.
- `pid_of` and the `alive` / `ALIVE` probes (final-gate change request): two unread pids compared equal, and `alive ""` answered the expected "no". `pid_of` yields the token when it reads no number; the probes yield it for anything that is not a pid, so a token passed on to them is not "no" either. The same `alive` in the stop-servers suite had this shape.
- Not converted, each checked at its call sites: `run_field`, `run_end_ticket` and `manifest_list` are compared with a literal or a value proven non-empty; `lock_pid` with a `$!` pid; an empty `list_files` fails the "at least 40 files" check; `pid_alive` (await-sentinel) is only given `$!` pids.
- Negative checks over text that was never read (second final-gate change request). `follow-up-policy-render`'s `hasnt` matches with `case`, so it cannot fail to run, but it now fails on an empty string or the token, and its call sites read files through `al_run cat`, so a partly matched glob fails too. In `standalone-triage-render`, `extract_standalone_bullet` yields the token for a missing file or an empty extraction and `render_with_label` for a failed sync; the four negative checks on a bullet go through a local `lacks` that requires `al_found`.

The executor confirms each assignment against its call sites and reports any it changes, with the site. The same holds for a negative assertion over a file that is legitimately never created: it is written as an explicit absence-tolerant assertion. No existing assertion is weakened to make the suite green; each one that newly fails is either a real defect to fix or an explicit use of the named form, listed in the executor's report.

A counter runs inside `$( )`, so it cannot call `bad`: its output is its only signal. On error it prints a sentinel to stdout (the reason also goes to stderr) that is not a number, is not a valid arithmetic expression, and carries a per-call token, so two failed counts are not equal. A bash arithmetic error can skip the enclosing command without recording anything, so no call site does arithmetic on an unchecked count: each (the `nw` delta over `log_lines` is one) records a failure when either value is not numeric. Predicates over a count (`_polled_to`) already fail closed.

### 3. The proof runs the real definitions
`test/scripts/assert-helpers.test.sh` extracts each in-scope helper definition from its file, one-line or multi-line (`has_str`), evaluates it with recording `ok`/`bad` stubs, and calls it:

- against a missing file, or for a counter that reads globals (`$GHD`, `$GH_MOCK_DIR`, `$REPO`, `$STUB_NODE_LOG`) with those set under a directory that does not exist, so that or-absent forms must also report an error;
- with stubs for `grep`, `cat`, `wc` and `find` on `PATH` that exit 2;
- for a counter, two failed calls must differ and neither may be numeric.

On the old definitions this fails; the executor records that run (the new test against the unmodified test files) in its report. The same test rejects, in any named assertion or counting helper, a direct `grep`, `cat`, `wc` or `find` and any `2>/dev/null`: helpers delegate to the library. It also rejects, under any name, a one-line function outside the library that counts with `wc` or `grep -c`. The only exemptions are listed by name in the test, each with its reason: the wait predicates (`_log_has` in `lib/wait-bounded.sh` is the one the rule would catch), where a failed probe reads as "not yet" and ends in a timeout failure. `tally` and `valid_lines` are exercised by name (missing anchor, broken `grep`/`node`), since they do not call a counted command directly. Limit: a new helper under a new name in another shape is not detected.

### 4. `doctor` stays advisory for artifacts
The ticket leaves the choice to the implementer (AC3 accepts either). The repository's existing behaviour supports this one, though nothing yet states an exit-status contract: `test/scripts/doctor-artifacts.test.sh` says "A warning, never a hard failure: drift is recoverable and doctor must still report the rest of the environment" and asserts it, and `lib/cli/doctor.js` repeats that network checks never fail doctor. Nothing consumes the exit status. The ticket allows either contract; pinning the current one needs no behaviour change and breaks no user. The exit status is not "meaningless": error-level prerequisite findings still exit 1. Gating (for example `--strict`) would be a new feature for a later ticket. The contract is stated in `doctor`'s help text, a comment at the exit, and `docs/quickstart.md`; `docs/config-reference.md` is left alone (the parked PR #170 edits it).

The exit-status assertions go in `doctor-artifacts.test.sh`, with exit 1 on invalid config JSON as the control that the status can differ.

## Risks / Trade-offs

- The sweep touches many test files. Mitigation: wrappers only, no call-site edits except those Decision 2 forces.
- `package.json`'s single-line test chain also changes in the parked PR #170, which will have to resolve it.

## Migration Plan

Test, help-text and doc changes only. Revert the commit to roll back.
