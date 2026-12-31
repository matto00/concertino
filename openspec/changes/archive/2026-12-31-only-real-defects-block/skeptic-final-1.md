## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed commit 4d3ae9ff8d26e24b37ff034b76f19dcefb7addc5 against base c880dc0 (`resolve-review-base.sh main origin`).
Judged by the rules in force today, not the ones this change writes.

### What I verified (with evidence)

**Gate.** `run-gate.sh CON-328 'test'` answered `REUSED` (214 of 214 files passed, exit status 0). The spot check then
ran the suite again on this code: 214 of 214 files passed, 0 failed, 0 not run, `SPOT-CHECK PASS test`. Run pinned to
three cores.

**Emitter and reader, probed in a throwaway repository with the worktree's scripts** (the rendered copies differ from
`core/scripts` only by the sync header):
- Refused, nothing written: a `REFUTE` with only `record` findings or with none; `record` on a code file, on a symlink
  in the change directory that resolves to code, on a `..` path to code, on a spec delta, on `ticket.md`, with no path
  or an empty one; a `CONFIRM` with a `security` finding; caller-supplied `findings=` and `round=`; a misspelled class.
- A valid `REFUTE` recorded (positive control). `round` said 1 while `HEAD` was the refused commit, and 2 with the
  report path and `SINCE` after a new commit.
- `check-since` passed a `design.md` edit and failed a code edit, also when the edit had been committed and the file
  then restored in the worktree.

**Acceptance criteria.**
1. `reviewFields` in `core/scripts/lib/verdict-findings.cjs` adds `round`, `findings` and `tree`; the readers accept
   events without them (suite; `lib/next/verdicts.js` falls back).
2. Probe above.
3. `recordProblem`; probe above.
4. Orchestrator "Fix before merge" section, executor `FIX_BEFORE_MERGE` input, `snapshot` and `check-since`.
5. Defaults are 2 in `lib/config.js`, the schema, `init` and every example; no example speed overrides a skeptic
   budget. The late-finding rule is in the skeptic role. The exception for a false sentence is the owner's ruling.
6. Not replayed here: checked by the orchestrator outside the repository, and ruled on by the owner.
7. `concertino report rounds` runs (tried on this repository's own run logs: 10 tickets, defects `not measured`);
   `docs/blocking-rule-baseline.md` holds totals. I did not check the baseline's figures against their source.

**Stale check.** No change to the scripts that decide staleness. `gate-verdicts.cjs` only exports `readEvents`.
`verdict-repeats.cjs` leaves `round` and `tree` out of the repeat identity; `head_sha`, `ref` and `findings` still
count, so a dropped repeat carries the same commit as the one kept.

**Prompts.** Rendered the helio and generic example configs from base and from this commit. Every role file is the same
size or smaller in bytes (skeptic about 3000 smaller, evaluator about 2300, executor about 200, orchestrator 72), with
no unrendered block. The shared finding rules appear once in the skeptic and evaluator. In the role diffs, the removed
rule "only a reproduced failure is a REFUTE" is superseded by the new rule on unconfirmed defects; "re-run it before
concluding" stays.

**Restarted runs.** Final refusals group by commit in `refusedRounds`, so under the design gate's never-reviewed D2a a
restart does not reset the budget for different commits, and two skeptics on one commit count once.

**Public repository.** Added lines hold no home path and no helio ticket id beyond the four (the `HEL-90` and
`HEL-215` lines are made-up ids in an existing shell test). I saw no helio security detail in the change's documents.

### Verdict: CONFIRM

### Non-blocking notes

- `tasks.md` 5.1 is still unchecked and no replay outcome is recorded. Design D10 says the id and refused or not are
  recorded in this repository. Tick and record it before delivery.
- Late findings: the skeptic prompt says "on files that are all unchanged" next to "name every file the fix touches".
  Design D2a says every file the finding concerns. If a fix between rounds breaks agreement with an untouched schema,
  naming only the schema would read as late for a `contract` finding. Saying "concerns" in the prompt would close that
  reading.
- A path that exists in neither tree gives an empty `git diff <SINCE> <NOW> -- <file>`, which reads as unchanged.
- By reading only: `lib/next/decide.js` retries the executor when no code changed since a refusal. A false sentence
  fixed only in planning documents changes no code. No role calls `next` yet; worth a look when the CON-339 merge is
  reviewed.
- The shortened skeptic text no longer says that a verdict without a `ref` must be emitted again once persisting works.
