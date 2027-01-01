## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md, the spec delta and skeptic-design-1.md (`prior-reports.sh`: `READY count=1`). HEAD is 521e732f15e44e5200ffb49bac525b6774e406b5; only the change folder is untracked.
- Read `core/scripts/test-gate-in-isolation.sh` and the main spec `gate-chain-live-infra-classification`: no conflict with the added requirement. `git grep 'tripwire:'` finds only the writer lines, so removing the bold breaks no reader.
- Probe in a `mktemp -d` folder (bash 5.3.20, node 22.23.2), each file executable and run directly:
  - `console.log("RAN-JS")` with no `#!`, named `.cjs`: bash reads it, `syntax error near unexpected token`, rc=2. The JavaScript never runs.
  - The same starting with `"use strict";`: `use strict: command not found`, rc=2.
  - Control: the same with `#!/usr/bin/env node` prints `RAN-JS`, rc=0.
  - `#!/usr/bin/env -S "bash" -e` prints `RAN`, rc=0, while `type -P '"bash"'` fails (rc=1); `type -P bash` succeeds.
  - A `#!` line with trailing spaces after `bash` runs, rc=0.

### Stated selection criterion
"Decide \"can it be started\" before the run, never from the exit status. 126 and 127 are ordinary results of a script that ran." (design.md, decision 2). For the rejected alternative: "which changes the process and environment the target sees."

### Prior change requests
- skeptic-design-1.md #1: RESOLVED — "Decision 2 checks `env` only when it is followed by one plain word, so two ordinary script shebangs still give a PASS for a script that never ran: `#!/usr/bin/env bash -e` (rc=127, env looks up the whole string `bash -e`) and `#!/usr/bin/env -S missingtool --x` (rc=127). The second also contradicts the spec scenario \"names a missing interpreter\"."
    (a) rest of the line: design.md decision 2 looks up the whole rest of the line on Linux and the first word on macOS.
    (b) `env -S`: decision 2 checks the word after `-S`. Both cases are in task 2.2 and in the spec text.
- skeptic-design-1.md #2: RESOLVED — "The artifacts promise more than the design delivers." (proposal.md "What Changes" states the limit and the shortfall against "never a pass"; the Goal is narrowed to what the checks show; the spec requirement title and text are narrowed; design.md Risks leads with the limit.)
- skeptic-design-1.md #3: RESOLVED — "Decision 1 says \"An executable `.cjs` with a node shebang behaves the same\". It does not when the shebang carries node flags" (decision 1, task 1.1, task 2.3 and the spec keep an executable `.cjs` on the direct arm.)

### Criterion drift
Unchanged. Both sentences quoted in round 1 are still in design.md decision 2.

### Verdict: REFUTE

The plan is sound apart from two narrow cases, each with a one-line fix.

### Change Requests
1. [behaviour] Decision 1 sends every executable `.cjs` to the direct arm. One with no `#!` line is then read by bash as a shell script: none of its JavaScript runs and the verdict is PASS (probe above). That is the ticket's "could not be run ... never a pass" for the very file type it is about. The owner note "already works" holds only for one with a shebang.
   Fix: keep a `.cjs` on the direct arm only when it is executable and its first line starts with `#!`; otherwise run it with `node`. Update decision 1, task 1.1, one case in task 2, the proposal bullet and the spec sentence.
2. [behaviour] Decision 2 looks up the raw word after `env -S`, but `env -S` removes quotes and expands `\` escapes and `${VAR}` before the lookup. `#!/usr/bin/env -S "bash" -e` runs today (rc=0) and the planned pre-check would fail it without running it.
   Fix: for the `-S` form, also leave unchecked a word that contains a quote, a backslash or `$`. Add that to decision 2, the spec text and one case in task 2.

### Non-blocking notes
- The kernel drops trailing spaces and tabs from a `#!` line. The pre-check must too, or a working script fails; "spaces and tabs as separators" implies it, and a test case would pin it.
- "The target is not readable" also fails an execute-only binary, which runs today. Unlikely for a commit check.
