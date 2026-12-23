# CON-217: Two latent verification gaps: eight helpers swallow stderr without an exists-guard, and doctor detects every artifact problem but gates on none

## Description

Two findings from the CON-192 verification-machinery analysis, filed together because both are latent instances of the class that report catalogues: machinery that appears to check something while being unable to fail.

### 1. Eight helpers swallow stderr with no exists-guard

Measured during CON-192 (with controls): of 14 `hasnt`-style exposure sites, **8 swallow stderr** and **5 are unguarded**, with 2 both. After the mitigation applied in that run, **0 are fully unguarded** — but the stderr swallowing remains.

The hazard is the one this batch hit repeatedly in ad-hoc probes: a command that fails for an unexpected reason (wrong flag, missing binary, different implementation) produces an empty result indistinguishable from a genuine negative. This batch has two concrete instances of exactly that shape — `find` being `bfs` and rejecting `-newermt` while `2>/dev/null` made it look like a clean empty result, and a `jq` invocation that broke silently.

**Direction:** give each helper an exists-guard, and let stderr surface (or capture and report it) rather than discarding it. A helper that cannot distinguish "no match" from "could not look" should say so.

### 2. `doctor` detects every artifact problem but gates on none

Measured (with controls): **5** `fail()` sites versus **19** `warn()` sites, and all five `fail()` sites concern *tooling presence* — not a single artifact problem causes a non-zero result.

This is currently **latent** because nothing consumes `doctor`'s exit status. That is precisely what makes it worth filing now: the moment any workflow starts gating on `doctor`, it will gate on a check that cannot fail for the problems it exists to detect — the CON-207 shape (a check that passes on no information) arriving by a different route.

**Direction:** decide `doctor`'s contract explicitly. Either it is advisory and its exit status is documented as meaningless, or artifact problems escalate to `fail()` and the exit status becomes load-bearing. Whichever is chosen, a test should assert it, so the next person to wire `doctor` into a gate gets a real signal.

## Acceptance criteria

1. No helper returns an empty result that conflates "no match" with "the command could not run"; stderr is surfaced or explicitly captured and reported.
2. A test demonstrates the conflation case and **fails before the fix** (e.g. an intentionally broken invocation).
3. `doctor`'s exit-status contract is documented, and a test asserts it — either artifact problems produce non-zero, or the advisory-only contract is pinned so nothing gates on it by accident.
4. If `doctor` becomes gating, at least one artifact problem is shown to produce a non-zero exit.

## Provenance

Filed 2026-09-17 from the CON-192 lane's report (spinoffs S1 and S2). Related: CON-192 (Done), CON-207 (Done), CON-197 (Backlog).

## Premise check (2026-12-22, main 9d48f0b)

minor-staleness: the helper counts have grown well past 14/8 (see design.md for the enumeration); doctor now has 5 `fail(` and 21 `warn(` sites. Nothing consumes doctor's exit status.
