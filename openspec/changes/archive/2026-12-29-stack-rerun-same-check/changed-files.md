- `core/scripts/lib/ci-rollup.cjs` — `dropSuperseded` follows design D1 to D6: an older failed, cancelled or running entry is left out only when the same check ran again
- `scripts/concertino/lib/ci-rollup.cjs` — rendered copy of the module (core content plus its one sync header line)
- `test/ci-rollup.test.js` — cases for the ticket's three rows and D2 to D6; the old expectations updated; fixtures carry `run_attempt`
- `test/scripts/merge-stack.test.sh` — the `actions/runs` fixture carries `run_attempt`
- `test/scripts/lib/stack-gh-stub.js` — the `actions/runs` stub carries `run_attempt`
- `docs/ticket-stacks.md` — states when a newer run replaces an older one, the way out and its limit, and the untested lower-PR cancel case

## Root cause and probe

- **Root cause:** in the rollup layer, `dropSuperseded` left out every entry of a superseded run once the newer run had any check that was not skipped or neutral, whether or not the same check ran again.
- **Probe:** `node --test test/ci-rollup.test.js`, with the new and changed tests, against the unfixed module.
- **Probe output:** 62 tests, 48 pass, 14 fail. The failing ones:
  - `stack: every pair of an older and a newer run (36 cases)`
  - `stack: a run between a failure and a skipped-only run that ran another check keeps the failure`
  - `stack: a failed check that the newer run skipped fails, whichever checks are required`
  - `stack: a failed check that the newer run left out, or skipped as neutral, still counts`
  - `stack: two jobs of one name need two newer jobs of that name, none skipped`
  - `stack: two newer runs with one job of a name each do not add up to two`
  - `stack: an entry without a name is never hidden and never hides`
  - `stack: a check name that is also an object property is matched like any other`
  - `stack: the same name in another workflow or event does not hide`
  - `stack: a run with more than one attempt keeps its failed, cancelled and running checks`
  - `stack: a run without a numeric run_attempt is an unreadable answer`
  - `stack: a cancelled older run gets no exception`
  - `stack: an older run still in progress counts, superseded or not`
  - `stack: a superseded run that ended badly with no check counts, unless cancelled once`
- **After the fix:** 62 tests, 62 pass.

## Run 2: two tests for unpinned lines

No module change. Two tests added to `test/ci-rollup.test.js` (64 tests, 64 pass). Each was run against `core/scripts/lib/ci-rollup.cjs` with its line changed, then the line was restored.

- `stack: only a newer run hides a failure, never an older success of that name`: fails with `other > id` changed to `other !== id` in `ranAgain` (63 pass, 1 fail).
- `stack: a skipped entry of a superseded run is left out, even after a re-run`: fails with `|| kind === 'neutral'` removed from the filter (63 pass, 1 fail).

Review reports added in the same commit:

- `openspec/changes/stack-rerun-same-check/evaluation-1.md`
- `openspec/changes/stack-rerun-same-check/skeptic-final-1.md`
