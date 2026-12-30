## Skeptic Report — final gate (round 3, skeptic-final-3.md)

Reviewed commit: 6b5487e28153ee4d86c854acc15846f770fd87d8, base 54d4eb280a93c98cc6abc2aa207f09e976fa0c95 (resolved live).

### What I verified (with evidence)
- Spawn guard: `assert-cwd.sh` printed `READY`.
- Read ticket.md, design.md, the token-metrics spec, both earlier final reports, evaluation-5.md, `usage.cjs`, `token-metrics.js`, `usage-traces.js`, `report-tokens.js`, `report-cost.sh`, and the diffs of the docs, `config.js`, `claude-settings.js` and `orchestrator.md`.
- Full suite, run once (`nice -n 19 taskset -c 0,1 npm test`): exit 0, 5045 tests, 5045 pass, 0 fail, 0 skipped. The shell-script section ends with 180 passed, 0 failed.
- End to end in a scratch repo with the real `report-cost.sh`, `usage.cjs` and `emit-event.sh`: four role sub-agents (each stop fired twice) and one main session. `report tokens` showed `in 41 · cache-write 82 · cache-read 123 · out 164`, which is exactly 1 (main) + 4 x 10 by kind. No double count; the ticket read complete.
- Local transcripts, counts only (1981 files, 107659 messages, last 14 days): input and cache counts never differ between the lines of one `message.id`; 14 messages have a `usage.iterations` sum that differs from the top-level figure, under 0.1% of any kind; 7557 ids appear in more than one file, all main+main or sub+sub copies across sessions, which the per-ticket id ledger counts once.
- AC1: `concertino init` in a scratch repo wrote no `costTracking` key and wrote the settings file. AC2: `cost_usd` only under `enabled`. AC3: figures by role and speed in `report tokens` and METRICS. AC4: docs describe the defaults. AC5: `concertino migrate` in scratch repos gave `false` -> tokens false, `true` -> tokens true, absent -> enabled false, tokens true.
- Round 2 change request (re-spawned orchestrator): RESOLVED. Own-evidence attribution and the unattributed trace are in `usage.cjs`; the `RESUME` spawn text now passes `TICKET_ID`. Round 1 (helpers): still resolved.
- Every speed preset runs the evaluator and skeptic, so the required-role set does not make a preset permanently unknown.
- No home paths or addresses in added lines; commit messages carry only the attribution line.

### Verdict: CONFIRM

### Non-blocking notes
- **One more silent loss to name in the limits list.** A `concertino-orchestrator` sub-agent that never reports any stop (killed, interrupted, or ended on an API error and not resumed) leaves no record and no trace. There is no spawn count for the orchestrator, and in a non-inline run the driver session's record satisfies the orchestrator requirement, so the ticket can read complete. The docs name only the stop lost "after a resume". Locally, 16 of about 1180 orchestrator transcripts end in an interrupt or API error; I did not establish whether `SubagentStop` fired for any of them.
- The old Claude Code limit matters for before/after work: in the last 14 days, 24443 sub-agent messages on 2.1.293 have no `stop_reason`. Records start at installation, so current versions are unaffected.
- `evaluation-5.md` is untracked and needs committing with delivery.
- The PR body still has to say the energy estimate was left out, and show the added hooks.
