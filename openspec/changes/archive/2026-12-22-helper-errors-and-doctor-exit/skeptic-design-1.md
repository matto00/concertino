## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md, both spec deltas and workflow-state.md. No prior skeptic reports in the change dir.
- Helper definitions, via `git grep` over `test/scripts/`: the swallow shapes design.md describes are real (for example `agent-merge-permission-render.test.sh:23-28`, `assert-phase.test.sh:287-288`).
- `lib/cli/doctor.js:306-404`: `process.exit(1)` only when `errs.length`; `fail()` is used for node, invalid config JSON and the three harness CLIs; every artifact finding is `warn`.
- `test/scripts/doctor-artifacts.test.sh`: the header says doctor's exit code is not asserted; the drift case asserts only that "action required" is absent.
- `git grep` for doctor in `.github`, `package.json`, `core`, `adapters`, `config`, `plugin`: no consumer of its exit status.
- Sentinel behaviour probe: under `set -u`, two identical word-like sentinels compare equal, and arithmetic on them aborts with "unbound variable".

### Judgment on the doctor contract (asked by the orchestrator)
Advisory-for-artifacts is NOT an owner decision. The ticket says "decide doctor's contract explicitly", and AC3 accepts either outcome, with AC4 conditional on choosing gating. The chosen option changes no runtime behaviour and is reversible. No escalation is needed.

Decision 4 words its evidence a little strongly. The test comment and `action required` assertion show that drift is classed as a warning. They do not state an exit-status contract (the same file's header says the exit code is not asserted). The repo evidence supports the choice; it does not by itself "settle" it. `CONTRIBUTING.md:60` ("treat a doctor drift warning as a real bug") is addressed to a human and does not contradict it.

### Verdict: REFUTE

### Change Requests
1. Bring the counters that do not use grep into scope, explicitly. design.md frames the work as "search-based" helpers and its counting list omits at least:
   - `merge-pr.test.sh:220` `all_calls` (`cat ... 2>/dev/null | wc -l`), used at lines 579, 581 and 587 to assert "made no gh call" equals 0. A missing or unreadable log passes. This is exactly the ticket's shape, and AC1 is not met if it stays.
   - `lib/wait-bounded.sh:117` `poll_count` (absent file gives 0), used in zero-poll assertions (`emit-event.test.sh:262`, `escalation-raise-wait.test.sh:56`).
   - `now-ms.test.sh:93` `node_calls` (absent file gives 0), used at line 124 as "GNU date starts no node".
   - `report-cost.test.sh:59` `event_count` (absent file gives 0).
   `emit-event.test.sh:1524` `log_lines` is listed, but it is `find 2>/dev/null | xargs cat | wc`, and design.md does not say how a non-grep counter goes through the library.
   Revise design.md and task 1.1 so the scope is every counting helper, whatever command it uses. For each of the above say whether it takes the strict form or the named `..._or_absent` form (or is excluded, with the reason).
2. Extend Decision 3 to match. Its proof covers "a missing file and a stub grep that exits 2", and its guard rejects only helpers that call `grep` directly. A counter built on `cat`, `wc` or `find` keeps the old swallow shape and passes both. State how the new test exercises those counters (a missing or unreadable input, including the globals they read such as `$GHD`, `$REPO` and `$STUB_NODE_LOG`) and what the guard rejects for them (at minimum, `2>/dev/null` or a bare `wc`/`cat`/`find` count in a named counting helper).

### Non-blocking notes
- A counter's failure signal is only its output, because `bad` called inside `$( )` does not change the parent's FAIL count. Pick a sentinel that cannot pass arithmetic or an equality of two counts (`log_lines` is compared as `after - before` at `emit-event.test.sh:1532-1539`). Two failed counts must not come out as delta 0.
- `has_str` (`harness-identity.test.sh:276`) is a multi-line definition, so an extractor that reads only one-line definitions will not run its old form. Say so or handle it.
- The spec says doctor exits non-zero "only" for an error-level finding. An unhandled exception (for example an unreadable rendered file in `checkArtifacts`) also exits non-zero. Consider wording it as "findings".
- Inline negative assertions written as `grep -q x f && bad || ok` stay able to pass on a missing file. The non-goal is stated and AC1 says "helper", so this is acceptable; worth one line in the delivery notes.
