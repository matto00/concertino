# CON-233: concertino init writes no .gitignore, so .concertino/ (worktrees, run logs, ticket cache) ends up unignored

## Description

`concertino init` (`lib/cli/init.js`) writes no `.gitignore` entries, although `docs/adapting-to-your-project.md:37` says one covers the config.

In a fresh consuming project, `.concertino/` is untracked but not ignored. That directory holds:

* worktrees;
* run logs;
* `.concertino/cache/`, which contains full ticket descriptions and comment threads.

`concertino doctor` doesn't check for this either.

**Seen in:** the fleet-pane sandbox, set up with `concertino init`.

**Proposed:**

* Have init append an idempotent, marked `.gitignore` block covering `.concertino/` and the config-derived renders (as this repo's own `.gitignore` does), without duplicating entries on a re-run.
* Add a doctor warning when `.concertino/` isn't ignored.
* Reconcile with CON-137's "stop recommending a blanket gitignore". This block should ignore working state only, not rendered scripts.

## Acceptance criteria

1. `concertino init` appends a marked block to the project's `.gitignore` (creating the file if absent) that ignores `.concertino/` working state and the config-derived renders, and `concertino.config.json` (which the docs already say is covered).
2. A re-run adds nothing; entries the project already ignores are not duplicated; existing `.gitignore` content is never rewritten.
3. The block ignores no rendered script, agent or command file (CON-137 / CON-253: tracking versus ignoring the render stays the project's choice), and lanes still set up.
4. `concertino doctor` warns when `.concertino/` working state is not ignored.
5. Docs agree with the behaviour.
6. Tests use scratch repositories only.

## Notes

Premise validated at 08c853d (minor staleness only): CON-253 superseded CON-137's track-it guidance; `docs/config-reference.md` "Rendered output" supports both setups.
