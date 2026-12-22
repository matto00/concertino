## 1. Checker

- [x] 1.1 Write the zero-dependency checker in `test/support/` with positive and negative fixtures
- [x] 1.2 Write the render test (`test/*.test.js`, picked up by `npm test`) and see it fail on the unfixed scripts
- [x] 1.3 In a scratch directory, compare the checker's findings on the unfixed render with real ESLint using a copy of helio's config (helio stays read-only)

## 2. Fix

- [x] 2.1 Fix every violation in `core/scripts/**` with no behaviour change
- [x] 2.2 Bring the tracked rendered copies in `scripts/concertino/` in line (rendered-scripts-drift test passes)
- [x] 2.3 Re-render to scratch and confirm real ESLint reports zero with `--max-warnings=0`
- [x] 2.4 Targeted tests (guard, merge-settings, ci-rollup, follow-up, gate-verdicts), then `npm test`
