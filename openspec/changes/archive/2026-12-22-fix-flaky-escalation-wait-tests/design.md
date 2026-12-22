## Context

Two candidate root causes, read from the code. The executor MUST confirm each with a probe before fixing (systematic-debugging law).

1. **Zero-poll `--wait-only`.** `CALL_DEADLINE=$(( $(date +%s) + MAX_WAIT_SEC ))` then `while [ "$(date +%s)" -lt "$CALL_DEADLINE" ]`. With `max_wait_sec=1`, a second boundary between the two `date` calls makes the loop body run zero times, so the call exits 2 with a valid `answer.json` on disk. Matches `2 == 0` in `answer-targets-old-render.test.js`.
2. **Answer discarded as stale.** A raising call writes `escalation.raised` and only then runs `discard_stale_answer`. The test waits for `events.jsonl` to exist and writes `answer.json`; if that lands before the `rm`, the answer is discarded and `--await` never resolves (killed at 20s). Matches `FAIL --await exit 0 when answered` / `prints the answer`.

## Goals / Non-Goals

**Goals:** remove both races; condition-based test waits; mutation proof per changed test.

**Non-Goals:** changing poll interval, timeout values, exit codes, event shapes, `--await`'s own deadline loop (a `TIMEOUT_MIN=0` call must still time out at once).

## Decisions

- **D1 -- `--wait-only` polls at least once.** Make the loop test-after (one `try_resolve`, and the real-deadline check, before the call budget is compared). Exit codes unchanged; `max_wait_sec` stays a budget.
- **D2 -- the stale answer is removed immediately before the raise line is appended.** The removal (and the malformed-warned marker clear) happens inside `append_raise`, directly before the append itself, which every raise path goes through (normal, truncated context, `write_line` fallback) -- not at the start of the call, because building the line can take seconds (persist-evidence, the truncation search). The stale file is moved aside rather than deleted; `append_raise` hands back only a "stale file existed" flag, so `escalation.answer_discarded` is still written after the raise line with the same `escalation_id` attribution. If the append fails the file is restored (never vanish it silently), and the call exits 1 as before. After the raise line is visible the script SHALL NOT delete `answer.json` again. Rejected: making only the test wait for the `rm` (no observable signal, race stays).
  - `escalation-kill-window.test.sh` anchors on the `^discard_stale_answer$` line and sweeps a leftover-answer case by line number. Update the anchors and tallies without reducing what it covers, and report before/after coverage counts. CON-309's kill handling must not reopen.
- **D3 -- the frozen old script cannot change** (`test/scripts/fixtures/old-emit-event`, hash-pinned). Its test must tolerate its zero-poll behaviour with a condition: for the call that must resolve, repeat `--wait-only` while it returns 2, up to a generous bounded deadline; a resolve is status 0, anything else fails. For the call that must keep waiting (status 2), prove it polled so the assertion is not vacuous: a `sleep` PATH shim records a marker (the loop sleeps only after a poll); repeat the call until the marker exists. A larger budget alone only makes a poll likely, not certain.
- **D4 -- test waits.** Replace "sleep N then act/assert" and "file exists" waits in the escalation suites with waits on the actual condition (e.g. the `escalation.raised` line is present; the specific event is logged; the process has exited), bounded, with a generous bound (tens of seconds; a bound is a hang guard, not a timing assumption), and failing loudly on expiry. A sleep that exists to show something does NOT happen may stay only if it is replaced by, or paired with, proof that the waiter actually polled; state each one kept and why. Do not sweep unrelated suites (watchdog etc.); note them in the report if they look fragile.
- **D5 -- deterministic reproduction.** For each race, a test that fails on the unfixed script every time (e.g. a PATH shim for `date` or a slowed step injected through a shim/mutated copy) and passes on the fixed one, plus the mutation check: revert the fix or defeat the wait in a temp copy and show the test fails. No new env-var hooks in the shipped script.

## As implemented

- **D2, record placement.** `append_raise` does not hand a flag back. It writes `escalation.answer_discarded` itself, right after the raise line and while `--await` is still in its `writing` phase, so a kill cannot fall between the move-aside and the record (design-gate round 2 note). The line order in the log is as D2 describes. Only the raising calls set `STALE_DISCARD`, because a plain `escalation.raised` event also goes through `append_raise` and must not touch `answer.json`. The aside file is per process (`.answer-stale.$$`) and restore uses `mv -n`, so it never replaces a newer answer.
- **A third weak wait, found while fixing D4.** The killed `--wait-only` cases in `escalation-raise-wait.test.sh` signalled the script's PID alone. Bash ignores an INT received while its foreground `sleep` then exits normally, so the call ran out its 30s budget and the "wrote no event" checks passed over a live process. They now signal the process group and assert the exit status.

## Risks / Trade-offs

- Residual window: an `answer.json` written between the move-aside and the append survives and can resolve the new escalation. `concertino answer` writes plain `answer.json` (no id) for whatever raise is latest in the log, so such a write would belong to the previous escalation. The window is the gap between one `mv` and one `printf` append; today's ordering has the opposite failure (a real answer destroyed). Accepted; no further guard.
- Specs or tests that pin the old raise-then-discard order must be updated, not silently.

## Migration Plan

Consuming repos get the fix at their next `concertino sync`. Keep `scripts/concertino` renders in step only as the repo's drift test requires.
