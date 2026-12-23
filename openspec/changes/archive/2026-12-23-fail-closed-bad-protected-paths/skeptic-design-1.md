## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Spawn-cwd guard: `assert-cwd.sh` printed `READY ... branch=bug/fail-closed-bad-protected-paths/CON-222`.
- `prior-reports.sh` printed `READY count=0`.
- The defect is as described: `core/scripts/check-merge-readiness.sh`, condition 4, reads `Array.isArray(cfg.agentMerge.protectedPaths) ? ... : []`, then returns an empty pattern list before requiring `lib/config.js`. Read from the source, not reproduced by running it.
- Consumers: `git grep` for `protectedPaths` shows one consumption site (the script above). `lib/config.js` only defaults and validates it. `merge-pr.sh` step 4 passes the readiness exit code through, so exit 5 reaches the auditor, whose table (`core/roles/auditor.md`) routes `5 / PROTECTED ...` to `ESCALATE`. No other script under `core/` or `lib/` parses `PROTECTED` lines as paths (AC4).
- AC1: design Decisions and the spec delta cover string, object, number, boolean and `null`, exit 5, value named. `undefined` as the meaning of "absent" is sound, since JSON cannot encode it.
- AC2: absent key and `[]` are unchanged; existing tests P4, P42, P43 (git merge-base call count) and P19 (consuming repo) pin this.
- AC3: tasks 1.1, 1.2 and 3.1 require each shape, a failing run before the fix, and a mutation proof. The suite runs `core/scripts` by default (`SCRIPTS_DIR`, test line 21), so the mutation in 3.1 hits the file the tests read.
- Contracts: the script header, auditor role, config reference, spec delta and rendered copy are all in tasks. No schema change is needed (the schema already types the field).
- No placeholders, contradictions or scope drift found in proposal, design, tasks or spec delta.

### Stated selection criterion
"The check happens inside the existing `node -e` read, before the `lib/config.js` require, so it holds in a consuming repo that has no `lib/` and needs no second predicate."

Stated goal it serves: "a present, non-array value refuses with exit 5 and names the value; absent and `[]` behave byte-for-byte as before."

### Verdict: CONFIRM

### Non-blocking notes
- Do not let the new branch fall through. Today, if `node` returns `ok` other than `true` with no `bad` entries, the bash loop calls `fail` zero times and the pattern list is empty, so the script would reach `PASS`. A new result shape must set `PROTECTED_MATCH=1` explicitly. The tests in 1.1 (exit 5, no PASS) would catch a mistake here.
- The existing text says a protected-path refusal names the matched paths (`openspec/specs/agent-merge/spec.md`, auditor table "Name every path", config reference). The new line names a config value and no path. Task 2.2 should word the auditor's Exit 5 bullet and table row so both cases are covered.
- Out of this ticket's scope, possible follow-up: a non-object `agentMerge` (for example an array or string) still reads as "key absent" in condition 4. The design lists this as a non-goal.
