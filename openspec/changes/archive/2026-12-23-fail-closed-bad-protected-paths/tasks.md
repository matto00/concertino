## 1. Tests first

- [x] 1.1 Add cases to test/scripts/check-merge-readiness.test.sh for string, object, number, boolean and null values (exit 5, no PASS, value named), plus the consuming-repo (no lib/config.js) string case
- [x] 1.2 Run them against the unfixed script and record that they fail

## 2. Fix

- [x] 2.1 Condition 4 in core/scripts/check-merge-readiness.sh: present non-array refuses with exit 5 and a PROTECTED line; absent and [] unchanged
- [x] 2.2 Update the script header, core/roles/auditor.md and docs/config-reference.md
- [x] 2.3 Re-sync the rendered copy and confirm the rendered drift test passes

## 3. Verification

- [x] 3.1 Mutation proof: restoring the old `Array.isArray ? pp : []` read makes the new cases fail; record it
- [x] 3.2 Run the test gates in chunks under the resource limits
