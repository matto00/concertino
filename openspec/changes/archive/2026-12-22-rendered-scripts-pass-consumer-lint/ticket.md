# CON-313: Rendered scripts fail the consuming repo's root eslint, so every lane's pre-commit hook fails

## Description

After `concertino sync` at 16aa531, helio's root `eslint .` fails with 24 errors. All of them are in the rendered, gitignored `scripts/concertino/**/*.cjs` files, for example `lib/ticket-lookup.cjs:73` and `:111` ("'_' is defined but never used", no-unused-vars).

helio's pre-commit hook runs `npm run lint`, so every lane commit now fails locally. Lanes have to commit with `git commit -n` and run the other hook steps by hand. CI doesn't see this, because the files are gitignored and are not in a CI checkout.

**Seen:** the HEL-1875 lane, 2026-12-17, confirmed by the driver in the main checkout at 2a037e2bb.

**Expected:** rendered scripts pass a consuming repo's lint, or the render tells the repo's linter to ignore them.

## Acceptance Criteria

- After a sync, helio's `npm run lint` passes on a clean main.
- A test fails if a rendered script brings back an unused binding that a typical ESLint config rejects, or the render adds an ignore entry and a test covers it.

## Run constraints

- helio is read-only for this run: reproduce with a copy of helio's eslint config in a scratch directory against freshly rendered scripts. The helio-side confirmation awaits the owner's next sync; the PR must say so.
- Do not merge if the change widens permissions, touches `.claude/settings.json`, or changes what the agent guard allows or refuses.

origin_kind: followup
origin_ticket: CON-215
