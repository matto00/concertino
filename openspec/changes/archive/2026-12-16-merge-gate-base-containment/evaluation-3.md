## Evaluation Report — Cycle 3 (evaluation-3.md)

Reviewed head: ac5b749fd32a4dd9f77f9cad4d0da03cb9f389e5 (diff from cycle 2: f6f8505..HEAD).

### What I ran
- `nice -n 19 npm test`, once: exit 0. 4029 node tests pass; 54 shell summary lines, all 0 failed. The affected suites (merge-pr 286, auditor-render) ran inside it.
- `openspec validate merge-gate-base-containment --type change`: valid. The tracked copy of merge-pr.sh is identical to `core/scripts`.
- Mutations on merge-pr.sh, each against merge-pr.test.sh. All five are killed:
  - last check removed: 20 cases fail
  - last check moved before readiness: 6 cases fail (A2.1-A2.5, A4.4); it survived in cycle 2
  - base-moved answer after a failed command removed: X6 fails
  - CLOSED reported as merged: X7 cases fail
  - `--max-count=1`: X3c and X3c.1 fail (the executor had not run this one)
- My own probes X1-X6 and P7-P9: no wrong result apart from the known P7 case below.

### Cycle 2 change requests
1. Fixed. The A2 hook fires on readiness's last query, and the order mutation is in `evidence/mutations.py`.
2. Fixed. A failed re-read starts `could not query ... via gh`, so it maps to BLOCKER; X5.2.1 asserts it.
3. Fixed. The docs say the old role text still merges the old way; d.35 asserts it.
4. Fixed. `evidence/full-suite.txt` keeps totals only, and they match my run.

All four suggestions were taken too: the extra line on exit 6, the X3c case, the missing-field messages, and the orchestrator sentence for a PR found merged. That sentence is asserted in all three rendered harnesses (d.28b).

### Phase 1: Spec Review — PASS
Issues: none.

### Phase 2: Code Review — PASS
Issues: none.

### Phase 3: UI Review — N/A

### Overall: PASS

### Non-blocking Suggestions
- Known limit, no change asked for: if another commit lands just before ours, `gh pr merge` fails after merging, and all five state reads still say OPEN, the script exits 6 for a merged PR. It now prints a line telling the reader to check for that, and a re-run reports MERGED and RACED correctly.
