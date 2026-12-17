# CON-215: emit-event.sh can return exit 1 after successfully appending, causing callers to retry and write duplicate events

## Description

As filed: `emit-event.sh` was believed to report exit 1 after successfully appending an event, so a caller retried and the event was written twice (CON-192's round-4 design verdict, lines 65 and 66 of its log).

Premise validation (2026-12-16, evidence `.concertino/runs/CON-215/evidence/premise-validation.md`) refuted that cause. After a successful append the script runs only `return 0` and `exit 0`. 276 of 276 emits exited 0 and appended, on each of 5a8edb8 and a2d8fd8. The CON-192 lane's own record says the exit 1 came from "the outer wrapper" around the call, not from the script. Which command it was is not recorded. The opposite fault does reproduce: an event that is NOT written still exits 0, silently, in five ways.

The owner ruled `proceed-with-restated-scope` (escalation `CON-215-1797416199410-26444d`, recorded in this run's events.jsonl).

## Acceptance criteria (restated scope, owner ruling 2026-12-16)

1. A lost event exits non-zero, after every caller of `emit-event.sh` has been checked. The documented refusals (invalid field, wrong role, malformed event) stay non-zero. A test asserts this and fails before the fix.
2. A successful write prints one confirmation line. A test asserts this and fails before the fix. With 1 and 2, written means exit 0 and a confirmation, and not written means non-zero.
3. Readers ignore an immediate identical repeat of a verdict, so a retried emit cannot change a count or a gate answer. The emitter never drops an event, and two genuine reviews are never merged.
4. No historical event is rewritten. The recorded duplicates stay; readers tolerate them.
5. A ticket id that does not end in a digit, which today exits 0 without writing (found by the CON-309 lane), exits non-zero.

## Scope of criteria 1 and 2 (design Decisions 1, 2)

The confirmation line is printed by the plain event write. `--raise-only` keeps its documented, tested empty stdout; its exit status is already faithful. `--await`/`--wait-only` print the answer, and once a question is raised their exit status reports the question's outcome, so the event writes inside their poll are a stated exception to criterion 1. Their early checks (bad ticket, no checkout, run folder) do exit non-zero.

## Out of scope

CON-216 (answering a specific escalation), CON-223 (verdict round field), CON-295 (follow-up policy).
