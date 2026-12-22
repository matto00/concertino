- `core/scripts/emit-event.sh` — `--wait-only` polls before checking its budget; a leftover `answer.json` is moved aside and recorded inside `append_raise`, not removed after the raise line is visible.
- `scripts/concertino/emit-event.sh` — the tracked render, byte-identical to core.
- `test/answer-targets-old-render.test.js` — waits on the condition; proves the keep-waiting call polled.
- `test/scripts/lib/wait-bounded.sh` — loud bounded condition waits and the `sleep` shim that proves a poll.
- `test/scripts/emit-event.test.sh` — condition waits; regression tests for both races, an answer during the raise build and a failed raise.
- `test/scripts/escalation-loop.test.sh` — condition and poll waits instead of fixed sleeps, including the CON-180 repro window.
- `test/scripts/escalation-raise-wait.test.sh` — poll proof instead of elapsed time; the killed cases signal the process group and assert the exit status.
- `test/scripts/escalation-waiter-target.test.sh` — condition and poll waits; a stuck waiter is killed rather than waited on.
- `test/scripts/escalation-kill-window.test.sh` — anchors follow the moved discard; more points swept, leftover answer asserted recorded.
- `test/scripts/cleanup.test.sh` — wider hang bound on the existing condition wait.

## Root causes (probe-confirmed against the unfixed script)

- **Root cause 1:** `emit-event.sh`'s `--wait-only` loop compared whole seconds before its first poll.
  - Probe: a `date` shim whose `+%s` advances one second per call, with `answer.json` already on disk.
  - Output: `probe1 rc=2 out=[] date+%s calls=2 answer.json={"answer":"a"}`
- **Root cause 2:** a raising call removed `answer.json` after its raise line was already visible.
  - Probe: a DEBUG trap writing `answer.json` before the first command run with the raise line in the log, under `timeout 15`.
  - Output: `probe2 rc=124 out=[]`, log `escalation.raised`, `escalation.answer_discarded`, `escalation.timeout`.
