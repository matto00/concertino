# CON-218: Add R3 (every probe carries a positive control) and R4 (name the consumer of the signal) to the verification law

## Description

From the CON-192 verification-machinery analysis (spinoff S4). Converts that analysis's central conclusion from a document into an enforced standard.

`.concertino/laws/` already carries `verification-before-completion` (no completion claim without fresh evidence) and `systematic-debugging` (no fix without a probe-confirmed root cause). The analysis found 14 verified instances of verification machinery that reported success while measuring nothing. The two rules everyone reaches for, R1 (demonstrate a gate is failable by mutation) and R2 (count the assertions that actually executed), catch about 6 of 14 and systematically miss five families: (1) measurement-harness error, (2) environmental substitution, (3) configuration-space vacuity, (4) consumer-contract gaps, (5) non-discriminating assertions.

Proposed addition:

- R3: every probe carries a positive control. Before trusting that a probe found nothing, prove it can find something. A zero-hit result is not evidence until the probe has been shown to discriminate. The ticket says this catches families 1, 2 and 5.
- R4: name the consumer of the signal. State who reads the result and what they do differently based on it. A check whose consumer ignores its exit status is not a gate. The ticket says this catches families 3 and 4.

Scope notes: keep R1/R2 and add R3/R4 as peers. Do not present the set as complete; enumerate the misses; an overstated rule is itself an instance of the class. Laws are portable: the phrasing must be usable by a role with no access to this history.

## Acceptance Criteria

1. R3 and R4 are added to the appropriate law in `.concertino/laws/`, phrased for a reader with no prior context.
2. The law states which failure families the rules do and do not cover, rather than implying completeness.
3. The affected role definitions reference the new rules where they already reference R1/R2-style requirements.
4. `concertino sync` renders the change cleanly, and consuming repos pick it up via a deliberate sync (helio's is manual, `cleanup.skipSync: true`). The consuming-repo sync is the owner's manual step and is NOT part of this run.

## Premise corrections (premise check, minor staleness)

- R1 and R2 are not in any law today; they exist only in `docs/verification-vacuity-2026-09.md` section D. This change adds R1 to R4 together.
- The ticket's per-family coverage claim is broader than its source shows (section D derives instances 1, 5, 9 for R3 and 13 for R4; nothing shows family 3 or 5 as caught). AC2 governs: the law states only the coverage that is demonstrable.
