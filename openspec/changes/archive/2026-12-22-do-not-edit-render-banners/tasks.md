## 1. Marker

- [x] 1.1 Add the single marking helper (design decisions 1-3) and use it for copied assets, emitters, env and JSON outputs
- [x] 1.2 Make `doctor` and `diff` compare against the marked form; `eject` keeps its version line and gains no do-not-edit text
- [x] 1.3 Mark the OpenCode guard plugin per design 3a, with a test that a sync over a previous-version plugin replaces it and exits 0
- [x] 1.4 Apply design 3b-3d (template exception, pricing-table wording in core and docs, follow-up-policy.json, codex role line)

## 2. Tests

- [x] 2.1 Add the completeness test (decision 7) covering all three harnesses, shown to fail when a marker is dropped; wire it into `npm test`
- [x] 2.2 Update the rendered-scripts drift test to compare against the marked form, keeping its mutation coverage
- [x] 2.3 Test doctor clean after sync and reporting after a hand edit

## 3. Re-render, audit, docs

- [x] 3.1 Re-render this repo's committed `scripts/concertino/` through the new code; only marker lines (and the pricing-table wording) may change there, and no file modes
- [x] 3.2 Audit rendered scripts for self-writes, self-reads by line number and "edit this locally" text; fix or document; record the result in the PR
- [x] 3.3 Document the marker and its exceptions beside "Rendered output" in docs/config-reference.md; verify acceptance criteria 2-4 still hold
