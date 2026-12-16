## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed: c44893728232b4575d8596a7d4e44e2ba4a491de against live base cf5eb13cb6f48b0932241888516bf9f297f0dbcf.

### What I verified (with evidence)

Own runs, under `nice -n 19`, one test process at a time:

- Full `npm test`: exit 0 in 317 s. Node part 3973 pass, 0 fail; every shell suite 0 failed. CON-283 did not appear.
- Red first, reproduced: the base versions of both scripts with the new tests give 66 FAIL lines (check-pr-mergeable) and 30 (check-merge-readiness). Both suites are clean with HEAD's scripts.
- Two mutations of mine in a copy of the tree: dropping the head comparison fails K.2-K.5 and C13.2, C14.1, C14.2; dropping the "no SUCCESS" refusal fails 23 and 13 cases. `evidence/mutations.txt` did not mutate against the merge-readiness suite; this run does.
- Consuming repo: `concertino sync` into a scratch repo (no `lib/` or `core/`), then the rendered script run from `/` on a linked worktree with a stubbed `gh`. Sync delivers both new lib files.

| Case | Result |
| --- | --- |
| empty list | exit 1, "no CI checks are registered ... not a check failure", names `ci.hasChecks` and the main checkout |
| one SUCCESS | PASS plus NOTE on stderr |
| not JSON, `{}` for the list, `[null]` | exit 1 |
| `hasChecks: false` only in the worktree | exit 1 |
| `hasChecks: false` in the main checkout | PASS plus "no CI was checked" |
| `ci: null` in the main checkout | exit 1 naming the file; `concertino validate` reports the same error |

- Real `gh` responses (read only): concertino #148-#151 with `requiredChecks` set to `test (16)`, `test (22)` pass with no note; helio #1499, #1505, #1507 (one SKIPPED job each) pass with the note.
- `openspec validate ci-zero-checks-not-green --type change`: valid. The five tracked copies are byte-identical to core.

### Acceptance criteria

1. Empty list is refused with its own wording; the owner-ruled opt-out works only from the main checkout (`ci-rollup.cjs` judge, cases A, G). Met.
2. A running check gives PENDING, exit 3 (cases E, J, C7). Met.
3. Required checks must each be present and SUCCESS (cases F, C8, C9). With `requiredChecks` unset no name is known, and a pass says so in a NOTE. Met.
4. Empty-list tests fail before the fix; reproduced. Met.
5. A cancelled leg is listed apart from failures, a running leg is named with its state (cases D, E, C5-C7). Met.

### Attacks that found nothing

- Wrong PASS: node or jq failure, unexpected verdict, unknown conclusion, missing head and stale commit all refuse. The head comparison happens before the opt-out.
- Endless wait: unsettled time is bounded, only a running check resets it, and the overall limit then gives exit 3. Bad settings fall back to defaults.
- Role text matches exit codes 0, 1 and 3, and tells agents never to add `hasChecks: false`.

### Verdict: CONFIRM

### Non-blocking notes

- LOW: `.instrumentation-manifest.json` digests only `.sh` files under `lib/`, so `lib/ci-rollup.cjs`, now the judge of both gates, is not in the instrumentation digest. Existing rule for `.cjs` files, not caused here.
- Owner step after the merge: add `ci.requiredChecks` to the gitignored live config. Until then, in this repo a late-registering check is only covered by the NOTE.
