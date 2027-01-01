## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md and the spec delta. `prior-reports.sh` printed `READY count=0`. HEAD is 521e732f15e44e5200ffb49bac525b6774e406b5; only the change folder is untracked.
- Read `core/scripts/test-gate-in-isolation.sh`: `run_target` has no `*.cjs` arm and `RUN_EXIT` never affects the verdict, so the premise holds. The rendered copy matches the core file apart from the banner.
- Read `core/scripts/assert-phase.sh` around line 368: `grep -qF '**PASS**'` over the whole transcript. The bold tripwire line matches it on a FAIL verdict, so decision 4 is a real and needed fix. `git grep tripwire` shows no other reader of that line.
- The main spec `gate-chain-live-infra-classification` does not conflict with the added requirement. The plan does not change the fixture or its environment ("Must not"), and does not touch `assert-phase.sh`.
- Probes in `mktemp -d` folders:
  - `#!/usr/bin/env bash -e`: `env: 'bash -e': No such file or directory`, rc=127.
  - `#!/usr/bin/env -S no-such-tool --x`: rc=127.
  - A bad ELF file: `cannot execute binary file`, rc=126.
  - An executable `.cjs` with `#!/usr/bin/env -S node --title=flagged`: run directly it prints `flagged`, run as `node a.cjs` it prints `node`.

### Stated selection criterion
"Decide \"can it be started\" before the run, never from the exit status. 126 and 127 are ordinary results of a script that ran." (design.md, decision 2). For the rejected alternative: "which changes the process and environment the target sees."

### Verdict: REFUTE

### Change Requests
1. [behaviour] Decision 2 checks `env` only when it is followed by one plain word, so two ordinary script shebangs still give a PASS for a script that never ran: `#!/usr/bin/env bash -e` (rc=127, env looks up the whole string `bash -e`) and `#!/usr/bin/env -S missingtool --x` (rc=127). The second also contradicts the spec scenario "names a missing interpreter".
   Fix: (a) when the text after `env` does not start with `-` and has no `=`, treat all of it (trailing spaces and tabs removed) as the name looked up, spaces included; (b) for `env -S <word> ...`, check the first word after `-S` when it does not start with `-` and has no `=`. Add both cases to task 2.2 and to the spec text. Other env options and assignments stay a stated limit.
2. [proof] The artifacts promise more than the design delivers. proposal.md says "the isolation-test helper never passes a target it did not run", design.md Goals says "never PASS a target that was not started", and the spec requirement is titled the same way. design.md Risks then lists targets that are not started and do pass (a wrong-format binary, probe rc=126). Its lead sentence, "once the program the helper chose can be started, everything after is the script's result", does not describe that case: on the direct arm the chosen program is the target, and it cannot be started.
   Fix: state the rule as what it is: the pre-check tests only the listed conditions; a start failure outside them is recorded as a run with exit 126 or 127 and can PASS (name the wrong-format binary, other env options or assignments, a wrapper interpreter that fails). Narrow the Goal, the proposal sentence and the spec requirement title and text to match, and say that this is short of the ticket's "never a pass" for those cases, so the owner sees it. I do not ask for wrong-format detection: the ticket is about scripts.
3. [behaviour] Decision 1 says "An executable `.cjs` with a node shebang behaves the same". It does not when the shebang carries node flags: they apply today and are lost under `node "$TARGET_ABS"` (probe above). The ticket's owner note says an executable `.cjs` already works and needs no change.
   Fix: send a `.cjs` to `node` only when it is not executable; an executable `.cjs` stays on the direct arm as today. Update decision 1, task 1.1 and the spec sentence "with `node` ... whether or not they are executable" for `.cjs`.

### Non-blocking notes
- A relative `#!` interpreter path is resolved by the kernel from the fixture worktree, so the pre-check should run with that cwd.
- A bare `#!` line with an empty interpreter is still run by bash (probe: rc=0); the pre-check should not fail it.
- Task 2 has no case for the CR shebang that decision 2 calls out.
