# CON-210: .instrumentation-manifest.json is an undeclared render product: untracked, not gitignored, and absent from the drift gate

## Description

Filed 2026-09-17 from the CON-190/CON-191 delivery lane. `concertino sync` writes
`scripts/concertino/.instrumentation-manifest.json`, a third config-derived render
product. At filing it was untracked with no `.gitignore` entry, not named by the
`rendered-script-drift-gate`, and undocumented.

## Premise check (2026-12-22, main 09946cb)

Ignored since 74e1b13 (.gitignore:16) and documented since CON-253
(core/scripts/README.md). Only the drift gate still does not know the file.
**This run delivers acceptance criterion 3 only.** Criteria 1, 2 and 4 are
already met on main. Criterion 2 has no test guarding it, and the new gate check
adds one because it is cheap and part of "names it explicitly".

## Acceptance criteria (as filed)

1. The manifest is gitignored; `git status --porcelain` is clean in a synced checkout. (already met)
2. `git add -A` in a synced checkout cannot stage it. (already met)
3. The drift gate names it explicitly and fails on unexpected drift in it. (to do)
4. It is documented as a render product next to the existing two. (already met)

## Out of scope

The "consider a `cleanup` block in concertino's own config" suggestion:
`concertino.config.json` is untracked local configuration owned by the owner.
