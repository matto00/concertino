## 1. Script

- [x] 1.1 Add `core/scripts/prior-reports.sh` per design.md D2
- [x] 1.2 Add `test/scripts/prior-reports.test.sh` (verbatim bytes, numeric order with 10 after 9, count=0, ignores `skeptic-final-*` and non-matching names, each FAIL case with empty stdout) and add it to the `test` script in `package.json`
- [x] 1.3 Add the script to `core/scripts/README.md`

## 2. Role text

- [x] 2.1 `core/roles/skeptic.md`: design-gate steps and report sections per design.md D3
- [x] 2.2 `core/roles/orchestrator.md`: Phase 1 step 5 text per design.md D4 (keep the edit small; open PR #170 edits this file elsewhere)
- [x] 2.3 Add a test asserting the rendered skeptic and orchestrator text carries these rules

## 3. Render and verify

- [x] 3.1 Update the tracked rendered copies under `scripts/concertino/` the way `concertino sync` does, so the rendered-drift test passes
- [x] 3.2 Run the affected tests, then the full suite in chunks, under the run's resource limits
