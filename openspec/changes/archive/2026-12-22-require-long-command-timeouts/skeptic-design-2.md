## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)

- cwd guard: `assert-cwd.sh` printed `READY ambient=/home/matt/Development/concertino branch=task/require-long-command-timeouts/CON-184`. HEAD is `a7be188c08a6a97ff7251879c97ea308e7bcb17f`; `git status --short` shows only the untracked change directory.
- `openspec validate require-long-command-timeouts --type change` prints `Change ... is valid`, exit 0.
- Round 1 change request 1 (auditor conflict) is resolved: design decision 4 separates "still running" (wait, never re-run) from "ended without a result" (check the effect, re-run where the role doc says it is safe); decision 8, task 1.4 and the spec scenario "Merge script times out" carry it into `core/roles/auditor.md` (the text at lines 352-364 and 473-476) and keep the limit of 3 runs.
- Round 1 change request 2 (completion signal) is resolved: decision 4 and the first spec scenario of the second requirement name the harness's exit report, state that silent output is not completion, give neutral wording, and bound the wait at 30 minutes.
- Round 1 note on the sentinel file (fresh path, status written on failure too, file read afterwards) is in decision 5. It matches `core/scripts/await-sentinel.sh`, which returns `READY` as soon as the file exists.
- Re-checked for further conflicts by searching all five role docs for timeout, background, await and re-run text. `orchestrator.md:71-95` (sentinel polling), `orchestrator.md:1987-1993` (escalation `--await`), `auditor.md:91` and `:316` (10-minute extended timeout) are compatible with the planned rule. The only stale example is `await-sentinel.sh ... 900` at `orchestrator.md:97`, which decision 6 and task 1.3 change.
- A foreground `sleep` used as the wait call ran here (`sleep 45`, exit 0). This probes 45 s only, not 540 s; `core/scripts/yield-guard.cjs` already instructs `sleep 540`.
- AC1 is covered by tasks 1.1, 1.2 and 2.1. AC2 is covered in part by task 2.2; design.md states that a full slow-hook delivery stays unverified until the next consumer run.
- No test suite was run (design gate). Load 3.6-4.0, available memory 45 GB.

### Verdict: CONFIRM

### Non-blocking notes

1. `core/roles/orchestrator.md:1991` already puts the literal `timeout: 600000` into the Codex and OpenCode orchestrator docs (scoped there to "Claude Code's Bash tool ... On another harness ..."). The "Other harnesses" assertion in the new test must therefore be scoped to the rendered long-command section, not to the whole document.
2. In `design.md` the decisions are numbered 1, 2, 3, 4, 8, 5, 6, 7. Cosmetic.
3. Keep the rendered block short, as decision 5 says: it becomes standing text in five role docs.
