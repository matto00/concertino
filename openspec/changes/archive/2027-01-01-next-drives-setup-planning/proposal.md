## Why

`concertino next` already decides building and review. Setup and planning are still about 470 lines of prose the
orchestrator has to remember: order, design-review counting, what a refusal leads to, design tickets. Move that
order into code so a fresh orchestrator continues from the record.

## What Changes

- `next` and `done` cover setup (premise record, drift question, worktree, setup check) and planning (writing the
  plan, design review loop with budget, carried fixes, the `Fix before merge` list, design tickets).
- A new action, `write`: the orchestrator writes something and follows a procedure file of 200 words or fewer.
- The orchestrator prompt's Setup, Phase 1 and design-ticket sections are deleted; one loop covers setup to the last
  review.
- Delivery and cleanup are unchanged (CON-344). What a plan contains is unchanged (CON-346).

## Capabilities

### New Capabilities

- none

### Modified Capabilities

- `next-action`: covers setup and planning; adds the `write` action.

## Impact

`lib/next/` (new `plan.js` and `procedures/`, small edits to `decide.js`, `facts.js`, `done.js`, `safe.js`,
`replay.js`), `core/roles/orchestrator.md`, tests. No change to `emit-event.sh`, `setup-worktree.sh`,
`resolve-speed.sh`, `cleanup.sh`, `lib/ask` or any gate script.

Overlap with the open CON-345: only `core/roles/orchestrator.md`. It edits wording in the Setup input list, the
telemetry section, the address-failure section and one line of Phase 1 step 2 ("dashboard's drill-down TICKET
panel"). Whichever merges second keeps this change's deletion of Phase 1 and CON-345's wording elsewhere. CON-345
does not touch `lib/next`.
