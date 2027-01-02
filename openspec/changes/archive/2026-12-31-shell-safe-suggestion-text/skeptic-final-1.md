## Skeptic Report — final gate (round 1, skeptic-final-1.md)

### What I verified (with evidence)

- Reviewed head `1c04bb7c435d9314ca6f6f10bb91e448a130d5e0` against base `9f18eba62d95b7cc0d0242109ced50ac814ee603`.
- Gate `test` through `run-gate.sh`: `REUSED`; the named log shows `223 of 223 files passed, 0 failed`, exit status 0, with `test/command-free-text.test.js` passed. Spot check (a fresh run): 223 of 223, `SPOT-CHECK PASS test`.
- First criterion: the rendered triage block passes both texts as `"$(cat "<file>")"`, and the behaviour test runs that block with backticks, `$(...)`, quotes, newlines and a forged `TRIAGE_JSON:` line. The two design-gate round 5 requests are fixed in the test (`text-file` expected; paragraphs scanned whole).
- Second criterion: I read the role, law, command and skill diff and searched the shipped prompts for shell places. I found no shown command that still takes typed wording.
- Third criterion: **not met**, probed on a scratch export of HEAD (the worktree was not changed):
  - Appending `emit-event.sh note files="<...>" msg="<1-2 sentences on what the reviewer said>"` to `core/roles/orchestrator.md`: the test passes 7 of 7.
  - Putting the base line `msg="..."` (base orchestrator.md:2047) back at line 2082: the test passes 7 of 7.
  - Control, same invocation, with `note="<what happened>"` appended: 1 test fails.
- No UI is configured, so no UI review.

### Verdict: REFUTE

### Change Requests

1. **[behaviour] A new double-quoted place can pass the test** (third criterion; spec "A new quoted placeholder fails the tests"). `test/command-free-text.test.js:64` matches `<([A-Za-z$][^<>"]*)>`, so a placeholder that does not start with a letter or `$` is never seen: `files="<...>"` (the very form `ticket.md` quotes), `reason="<1-2 sentences on why>"`, `x="<(optional) note>"`, `x="<'quoted' text>"`. A bare `msg="..."` is not seen either, and that is how the orchestrator role itself wrote the note command before this change. Each passes the suite while design D4 says "Default deny: it fails unless its name is on the fixed-shape list".
   Fix:
   - widen the pattern to `<([^<>"\s][^<>"]*)>` (I ran this on a scratch copy: 7 of 7 still pass, no new finding on the shipped prompts);
   - also report a quoted ellipsis value (`="..."` or `="…"`); the current shipped prompts hold none (`grep` over core, adapters, skills and the two renderers);
   - add both shapes to the first test, and make design D4 say what remains uncaught.

2. **[record] The proposal says more than the test does.** `openspec/changes/shell-safe-suggestion-text/proposal.md`, "What Changes": replace "A test refuses a command in the shipped instructions that has a placeholder not on a known-safe list" with "A test refuses a double-quoted placeholder in the shipped instructions that is not on a known-safe list". `evaluation-1.md` asked for this edit and it is not made.

### Non-blocking notes

- `skills/concertino-fleet-driver/SKILL.md`: `queue add ... --gate` (section 1) and the PR comment (near line 163, a file list, likely written with backticks) take wording and do not repeat the file form, and `design.md` "Places checked" lists neither. The general sentence in section 2 covers them, though it sits under the escalation steps. A short pointer at each would help.
- `finding=<class>:<path>` in the evaluator and skeptic roles types paths from the reviewed tree unquoted. A file name holding shell syntax is far-fetched and outside this ticket's double-quoted case.
- The evaluator, skeptic and auditor roles have no "free text" rule of their own. They show no command that takes wording, apart from the fixture note, which now reads a file.
