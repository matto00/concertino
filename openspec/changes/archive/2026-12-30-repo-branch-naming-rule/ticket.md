# CON-364: Let a repo set its own branch naming rule for the orchestrator to follow

## Description

The orchestrator's branch format is written into its role: `[feature|task|bug]/[3-5-word-description]/[ticket-id]` (step 3, "Derive a branch name", in `core/roles/orchestrator.md`). A repo cannot change it, and its own docs do not override it.

HEL-2334 makes the branch name decide which tests helio's CI runs. Until this ticket lands, helio lanes would keep using the old names and get the wrong tests.

The names helio needs:

| Branch | For |
| -- | -- |
| `[feature\|task\|bug]/<suite>/<description>/HEL-N`, suite is `frontend`, `backend` or `full-test` | changes that need one suite, or all of them |
| `[feature\|task\|bug]/<description>/HEL-N` | changes to both frontend and backend |
| `docs/<description>/HEL-N` | documentation only |
| `rc/<version>/HEL-N` | release tickets |

## What changes

* A repo can state its own branch naming rule, including how to choose between the options. The orchestrator follows it. A repo that states none keeps today's format.
* The rule can also ask for something in the PR. Helio wants a one-line reason in the PR when a lane picks `full-test`.
* The orchestrator picks from the files the ticket is expected to change, and takes the narrowest option the repo's rule allows. It does not choose full coverage to be safe.

## Check while building

* Dashboard: `lib/ui/reducer.js:476` takes the second part of the branch name as the change name, so `task/frontend/some-description/HEL-1` would show as "frontend".
* Scripts: go through every script that reads a branch name, `cleanup.sh` in particular, with a four-part name and with the `docs/` and `rc/` prefixes.
* Merge checks: partial CI runs leave jobs skipped. Confirm that the merge readiness script and the auditor accept skipped jobs when the repo's required check is green.
* Wrong first guess: a ticket can turn out to touch more than planned. Say what a lane does then. In helio, CI adds the missing suite by itself, so renaming the branch should not be needed. The exception is a `docs/` branch, which fails if other files change.

## Acceptance criteria

- [ ] With a rule set, the orchestrator's rendered instructions hold that rule and no longer the built-in format, covered by a test
- [ ] With no rule set, the rendered instructions keep today's format, covered by a test
- [ ] Worktree setup, squash, cleanup and the dashboard work with all four branch forms above, covered by tests
- [ ] The dashboard shows the description as the change name for a four-part branch
- [ ] The setting is documented, with helio's rule as the example

After the merge, helio needs its rule set and a `concertino sync`. HEL-2334 covers that and the real run that proves it.
