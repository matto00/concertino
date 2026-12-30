- `core/scripts/lib/spec-review.cjs` — new: judges spec deltas and binding specs under the planning root
- `core/scripts/check-gate-verdicts.sh` — `stale_check` calls the helper and adds its paths to the STALE line; header comment
- `core/scripts/README.md` — one sentence: what under the planning root is compared
- `scripts/concertino/lib/spec-review.cjs` — rendered copy
- `scripts/concertino/check-gate-verdicts.sh` — rendered copy
- `scripts/concertino/README.md` — rendered copy
- `test/spec-review.test.js` — new: unit tests and integration tests in the real order of events
- `test/scripts/check-gate-verdicts.test.sh` — the delta-edited-after-review case (failed before the fix)
- `test/scripts/merge-pr.test.sh` — the consuming-repo layout case copies the new helper too

## Root cause and probe

- **Root cause:** `stale_check` in `core/scripts/check-gate-verdicts.sh` diffed with `:(exclude)<planning root>/*`, so no spec under that root was ever compared.
- **Probe:** `test/scripts/check-gate-verdicts.test.sh` cases P0, P1, P1.1, run before any change to the scripts.
- **Probe output:** `ok P0 control: the reviewed commit passes`; `FAIL P1 a delta edited after the final review: exit 4 — expected [4] got [0]`; `FAIL P1.1 names the file — expected to find [changed=openspec/changes/x/specs/cap/spec.md] in []`; `passed: 224  failed: 2`.
