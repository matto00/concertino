## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md, both spec deltas, workflow-state.md and skeptic-design-1.md. HEAD 9d48f0b; only the change dir is untracked.
- Round-1 CR1 (non-grep counters): addressed. design.md Context lists `all_calls`, `poll_count`, `node_calls`, `event_count`, `log_lines`; Decision 2 assigns each a form; task 1.1 says "whatever command it uses".
- Round-1 CR2 (proof and guard): addressed. Decision 3 adds stubs for grep/cat/wc/find, missing-directory globals, and the guard terms.
- Round-1 non-blocking notes (sentinel, `has_str`, "findings") : sentinel and `has_str` are handled in Decisions 2 and 3.
- Re-ran the enumeration over `test/scripts/*.sh` and `lib/*.sh` (one-line and multi-line definitions), and checked the new or-absent and guard rules against existing call sites. Two of them do not hold, below.

### Verdict: REFUTE

### Change Requests
1. The guard contradicts the stated non-goal. Decision 3 rejects, "under any name, a one-line function outside the library that counts with `wc` or `grep -c`". `test/scripts/lib/wait-bounded.sh:101` is exactly that:
   `_log_has() { [ "$(grep -c "\"kind\":\"$2\"" "$1" 2>/dev/null)" -ge "$3" ] 2>/dev/null; }`
   proposal.md Non-goals excludes `_log_has` as a wait predicate. As written, the new test fails on the finished tree, or the implementer must invent an exemption or convert an excluded function. Say which: a named exemption in the guard (with the reason), or convert it through the library.
2. The or-absent rule fails an existing, correct assertion, and neither form fits it. `test/scripts/report-cost.test.sh:164`:
   `check "6.2 no event emitted for a missing transcript" "$(event_count "$REPO/.concertino/runs/CON-6/events.jsonl")" "0"`
   `REPO` comes from `new_repo` (lines 32-37: `git init` plus an empty commit, no `.concertino`). `core/scripts/report-cost.sh` exits on an unreadable transcript (the `readFileSync` catch) before the `mkdirSync(cursorDir)` that would create the run dir. So the parent directory does not exist, the or-absent form yields the sentinel, and 6.2 fails although the product is right. The strict form fails too. Decision 2 puts `event_count` in or-absent on the premise that an unset or mistyped path is the only way the parent is missing; that premise is false here. State the rule for "nothing was ever created, including the directory" (for example, the or-absent form takes an existing anchor directory that must exist, as `log_lines` already does with the repo root), and make the spec delta's "only when the file's parent directory exists" match it.
3. Add `tally` (`escalation-kill-window.test.sh:173-176`) to the enumeration and give it a form. It is a counting helper with its own `[ -f "$1" ] || { echo "0/0/0"; return; }`, so a mistyped or unset log path yields a zero count with no parent-directory check, against the spec's counting requirement. It calls no `grep`/`wc`/`cat` directly, so the guard cannot catch it. `valid_lines` (`:177-183`, prints `ok` for a missing log) has the same shape as an assertion helper; include it or exclude it with the reason.

### Non-blocking notes
- With a sentinel inside a composite such as `tally`'s "a/b/c", the result still fails a `check` equality, which is fine.
- The spec sentence "SHALL exit non-zero when it has an error-level ... finding; no other finding changes the status" does not cover an unhandled exception in doctor; harmless wording.
- The doctor decision (advisory for artifacts) is within the ticket's AC3 and needs no escalation.
