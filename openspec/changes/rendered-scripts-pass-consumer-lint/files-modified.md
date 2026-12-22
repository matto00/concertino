# CON-313 files modified

Each `core/scripts/` file below has a byte-identical rendered copy at the same path under `scripts/concertino/`.

- `core/scripts/agent-guard.cjs` — unused catch bindings become `catch {`.
- `core/scripts/follow-up-policy.cjs` — unused catch binding.
- `core/scripts/lib/ci-rollup.cjs` — unused catch bindings.
- `core/scripts/lib/follow-up-rules.cjs` — unused catch bindings.
- `core/scripts/lib/gate-verdicts.cjs` — unused catch bindings.
- `core/scripts/lib/guard-paths.cjs` — unused catch bindings; `UNRESOLVED` built from `SUB` and exported; useless `\/` dropped.
- `core/scripts/lib/guard-shell.cjs` — unused catch bindings; placeholder regexes built from `SUB`; unused `state` parameter of `nextIsXargsNonMeta` removed with both call sites.
- `core/scripts/lib/merge-settings.cjs` — unused catch bindings.
- `core/scripts/lib/ticket-lookup.cjs` — unused catch bindings.
- `test/support/rendered-lint.js` — zero-dependency checker on Node's bundled acorn.
- `test/support/rendered-lint-fixtures.js` — positive and negative cases, each compared with ESLint 9.
- `test/rendered-scripts-lint.test.js` — fixtures, plus a check of a fresh `concertino sync` render.

## Root cause

- Root cause: `core/scripts/**` (source layer of the render) held 34 `eslint:recommended` violations, and nothing in this repo lints it.
- Probe: `concertino sync --out=<scratch> --config=config/examples/helio.json`, then `eslint . --max-warnings=0` there with a copy of helio's config and its `node_modules` symlinked.
- Output before: 34 errors. Output after: none, exit 0.
- `scripts/concertino/agent-guard.cjs` — rendered copy.
- `scripts/concertino/follow-up-policy.cjs` — rendered copy.
- `scripts/concertino/lib/ci-rollup.cjs` — rendered copy.
- `scripts/concertino/lib/follow-up-rules.cjs` — rendered copy.
- `scripts/concertino/lib/gate-verdicts.cjs` — rendered copy.
- `scripts/concertino/lib/guard-paths.cjs` — rendered copy.
- `scripts/concertino/lib/guard-shell.cjs` — rendered copy.
- `scripts/concertino/lib/merge-settings.cjs` — rendered copy.
- `scripts/concertino/lib/ticket-lookup.cjs` — rendered copy.
