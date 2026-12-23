- `docs/verification-vacuity-2026-09.md` — classification lines on every §B and §E entry; figures and id lists moved into generated blocks; hand-typed counts removed; #7 family, ordinal/control claims and ledger path corrected
- `scripts/vacuity-figures.cjs` — parses the entries, renders the blocks; check (default), `--print`, `--write`
- `test/verification-vacuity-figures.test.js` — runs the check on the tracked document and on mutated temporary copies, each asserting its diagnostic

## Verification of the previous figures (CON-219 AC4)

Against the entries: 14 instances, 11 probe failures, R1+R2 6 caught (#2, 3, 4, 6, 9, 10) and 8 missed (#1, 5, 7, 8, 11, 12, 13, 14), R3 #1, 5, 9 and 8 of 11 probe failures (missed 4, 8, 9), R4 #13. All match. The one inaccuracy: the five listed families plus "#14 standing outside" left missed instance #7 in no family.

Section F, measured at commit `8a96bd1` (the commit that added the artifact; `git diff --stat 5a8edb8 8a96bd1 -- test/scripts lib/cli/doctor.js` is empty), with `P='test/scripts/*.test.sh'`:

| Command | Output |
| --- | --- |
| `git grep -lF "hasnt()" 8a96bd1 -- "$P" \| wc -l` | 14 |
| `git grep -lF "impossible_helper_zzz_xyz" 8a96bd1 -- "$P" \| wc -l` (control) | 0 |
| `git grep -F "hasnt()" 8a96bd1 -- "$P" \| grep -F '2>/dev/null' \| cut -d: -f2 \| sort -u \| wc -l` | 9 |
| of the 14 files, those with no match for `git grep -qE '\[ -[fs] ' 8a96bd1 -- <file>` | 5 |
| `git grep -c -F "fail(" 8a96bd1 -- lib/cli/doctor.js` | 5 |
| `git grep -c -F "warn(" 8a96bd1 -- lib/cli/doctor.js` | 19 |
| `git grep -c -F "impossible_reporter_zzz" 8a96bd1 -- lib/cli/doctor.js` (control) | no match, rc=1 |
| `git grep -lE '^[[:space:]]*SCRIPT=' 8a96bd1 -- "$P" \| wc -l` (B#7) | 25; one of them reads `scripts/concertino/`, so 24 read `core/` |

Not reproducible from any commit, and labelled point-in-time in §F: the class-mention counts (41/297, 21/110, 11/69, 18/249), measured over the untracked `.concertino/runs/`. They were not re-verified. Per-entry measurements inside entries are historical narrative and were not re-run.

## Final-gate round 1 changes

- Unaccepted entry forms in §B/§E (`15)`, leading space, numbered heading, bullet, bold) and classification bullets owned by no entry are now errors.
  - Root cause: script layer; `parseEntries` collected only `N. ` lines and ignored everything else.
  - Probe: both the `4450829` script and the fixed one run in memory on the document with a classified entry in each form.
  - Probe output: `4450829` gave rc=0 for `15)`, `### 15.`, `## 15.`, `- **#15**`, `**15.**` and an unnumbered paragraph (the leading-space form, when classified, already failed on duplicate lines); the fixed script gives rc=1 for all.
- B#7's "24 of the 25" now names the commit it was measured at (`8a96bd1`). B#13's "4 tracked example configs" holds at both `8a96bd1` and `4450829` (`git ls-tree -r --name-only <commit> -- config`).

## Debugging

`test/scripts/tmp-leak-guard.test.sh` failed once on the new test file.

- Root cause: test layer; the new test called `fs.mkdtempSync(path.join(os.tmpdir(), ...))` directly instead of `test/support/tmp.js`'s `mkTmpDir()`.
- Probe: `bash test/scripts/tmp-leak-guard.test.sh`
- Probe output: `found raw mkdtempSync(os.tmpdir()) in: .../test/verification-vacuity-figures.test.js`, `3 passed, 1 failed`; after the fix, `4 passed, 0 failed`.
