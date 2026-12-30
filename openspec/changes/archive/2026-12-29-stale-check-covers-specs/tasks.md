## 1. Tests first

- [x] 1.1 Add the failing test: delta spec edited after the final review is STALE; record that it passes silently before the fix
- [x] 1.2 Tests in the real order of events (review, squash, archive with another date, Purpose fill, PR): unchanged archive is PASS; edited binding spec is STALE; proposal/design/tasks/report/evidence edits are PASS
- [x] 1.3 Tests for base merges after review: base changes another spec; base changes the same spec (another requirement) before and after the archive, including a review where the reviewed commit already changed the binding spec (`r != b0`, a re-review after an archive); base changes a requirement the delta MODIFIES, and one it REMOVES, merged before the archive and after it (all STALE); base already holds the delta's result (PASS)
- [x] 1.4 Tests: `--skip-specs` with a delta, delta added or deleted after review, a planning root other than `openspec`, a stack run, Purpose allowance and its limits, a `none`-provider archive (undated, delta with and without operations)

## 2. Implementation

- [x] 2.1 `core/scripts/lib/spec-review.cjs` per design decisions 2-6, with unit tests
- [x] 2.2 Wire it into `stale_check`; update the header comment and `core/scripts/README.md`
- [x] 2.3 Bring the rendered copies under `scripts/concertino/` in line

## 3. Replay on real history

- [x] 3.1 Every archive commit of this repository: parent specs plus delta equals the commit's specs; explain each mismatch
- [x] 3.2 Past run logs under the main checkout's `.concertino/runs/` (read only): run the old and new comparison on the recorded reviewed SHAs against what merged; list each verdict the new check would turn STALE and why. Do the same for the helio logs under `.concertino/replay/` where the commits are readable, else say so
- [x] 3.3 Run the full suite
