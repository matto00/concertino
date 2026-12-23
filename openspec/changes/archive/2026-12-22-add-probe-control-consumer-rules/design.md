## Context

See proposal.md. Sources of truth are `core/laws/` and `core/roles/`; `.concertino/laws/` and the harness agent files are rendered by `concertino sync`. The failure-family analysis and its per-instance coverage derivation are in `docs/verification-vacuity-2026-09.md` sections C and D.

## Goals / Non-Goals

**Goals:** R1 to R4 in one law, with honest coverage limits; short role pointers.

**Non-Goals:** fixing any individual vacuous check; a fifth rule; editing the analysis document (another ticket covers its count drift); syncing any consuming repo; mechanical enforcement by script.

## Decisions

1. **Which law: `verification-before-completion.md`.** It already governs the evidence a claim rests on and is read by all four evidence-producing roles. A new law file would need new bindings in every role.
2. **All four rules are added.** R1 and R2 are not in any law today, so adding only R3 and R4 as "peers" is impossible.
3. **One section after "Evidence rules"**, headed so roles can cite "R1-R4". Each rule: one imperative statement, then how to satisfy it in one or two sentences with a generic example (a pipe that reports the last command's exit status; a helper that passes on a missing file). No ticket ids, instance numbers or counts: counts drift and mean nothing to a consuming repo.
4. **Coverage follows the analysis's derivation, not the ticket's summary.** Stated as a short table by family, in plain words:
   - cannot fail / nothing ran: R1, R2.
   - broken measurement (pipe swallowing exit status): R3, only when the control goes through the identical command line.
   - substituted or different tool returning nothing: R3.
   - nobody acts on the signal: R4.
   - vacuous only under some configuration (unset variable, missing prerequisite): NOT reliably covered; a control run in one configuration says nothing about another.
   - assertion that accepts an unrelated symptom: NOT covered; a positive control matches too.
   - false report of failure when the action succeeded: NOT covered; all four assume the risk is a false pass.
   - mutating or controlling a different artifact than the check reads: a misapplication of R1/R3, stated in R1's text.
   Closing sentence: these are the known classes, the list is open, and satisfying all four does not prove a check correct.
5. **Proportion: each rule states when it applies**, so roles are not asked to mutate every project gate on every run. Without this the law would be unfollowable and ignored.
   - R1: when a check is new or changed, or when its ability to fail is itself the claim.
   - R2: whenever a passing check or test run is relied on; read the count of what was examined, and compare it with the expected number when one is known.
   - R3: whenever a claim rests on an ad-hoc probe reporting nothing wrong: no match, a zero count, or a success status from a command line the role composed itself. The project's declared gates are not ad-hoc probes.
   - R4: when a check is added or changed, or is called a gate. The named consumer must actually act on the result; naming a reader who ignores it does not satisfy the rule.

   R1 by mutation must use a scratch copy or a disposable fixture, or be reverted and confirmed reverted; it must never leave the tree modified, and a read-only role uses a disposable copy.
6. **Role pointers**, one sentence each, no restated rule text: executor (verification step near step 6 and/or the Iron Laws bullet), evaluator (gate re-run, "verdict requires fresh evidence", and the "Tests meaningful" checklist item, which is an R1-style demand), skeptic (evidence discipline, and the "Iron Laws actually followed" item), auditor (evidence discipline). The laws README table row stays accurate as is. The Codex/OpenCode headers only list law headlines and need no change.
7. **Sync.** From the worktree, run `node bin/concertino sync --config=/home/matt/Development/concertino/concertino.config.json` (the CLI accepts only the `=` form; the config is gitignored and exists only in the main checkout; it is only read, and output goes to the current directory). Compare the rendered law with core. Rendered `.concertino/` is gitignored. If sync changes any tracked file unrelated to this change, or `.claude/settings.json`, do not commit that change; report it.

## Risks / Trade-offs

- [The law grows and gets skimmed] → keep the addition to about 40 lines.
- [Roles read "positive control" as a new gate to run on everything] → decision 5 states when each rule applies.
