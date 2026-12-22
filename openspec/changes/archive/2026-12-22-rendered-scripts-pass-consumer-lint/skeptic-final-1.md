## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed 1864f3eea424095100dee14b632876c3ab65d2a5 against live base c1565af18fac5dc15939a9397b6a0b49345f0798.

### What I verified (with evidence)

- **AC 1, locally:** fresh `concertino sync --out=<scratch> --config=config/examples/helio.json` of the branch, a copy of helio's `eslint.config.cjs`, helio's `node_modules` symlinked (read only), `eslint . --max-warnings=0`: exit 0, 16 files linted (15 rendered plus the config). helio's `lint` script is that command. Confirmation inside helio still awaits the owner's next sync.
- **Red on base:** the new test run against an export of c1565af fails with findings; real ESLint on the base render reports 34 errors, matching the change's count.
- **Green on branch:** `test/rendered-scripts-lint.test.js`, 4 pass, 0 fail (Node 22.23.2). I did not rerun the whole `npm test`, and Node 16 was not exercised (CI must cover it).
- **Guard behaviour unchanged:** read the full `core/` diff. No changed catch body uses the removed binding; the `new RegExp` forms equal the old literals; the split `alternatives` test is equivalent; `state` was unused in `nextIsXargsNonMeta`. A differential of the base and branch `agent-guard.cjs`, 40000 generated calls (16862 refused), gave 0 differing results. `.claude/settings.json` is not in the diff. The merge restriction on guard allow/refuse changes is not triggered.
- **Tracked copies:** the changed lines in `scripts/concertino/` equal those in `core/scripts/`; no file mode changes.
- **Checker against real ESLint 9:** 271 files (rendered, repo `lib/`, `test/`, `bin/`, `core/`, plus seeded cases), 334 ESLint findings for the three rules.

### Verdict: REFUTE

### Change Requests

1. **AC 2 is not met for a shape the rendered scripts use.** `test/support/rendered-lint.js` (the `beforeUsed` loop, `for (const params of paramLists)`) applies ESLint's `after-used` exemption to every name bound by a parameter list. ESLint applies it only to a parameter that is itself a plain identifier. A destructured property, a defaulted parameter or a rest binding that is unused is reported by ESLint even when a later one is used.
   - `function f({a, b}) { go(b); } f();`: ESLint reports `'a' is defined but never used`; the checker reports nothing.
   - `function f(a = 1, b) { return b; } f();`: ESLint reports `a`; the checker reports nothing.
   - On a copy of the fresh render I changed `function judgeProgram({ cmd, ` to `function judgeProgram({ leftover, cmd, ` in `lib/guard-shell.cjs`. helio's config under `--max-warnings=0` fails with `926:25 'leftover' is defined but never used`; the checker returns `[]`. A consuming repo's hook would break again with `npm test` green. `lib/ticket-lookup.cjs` `lookupTicket({ ... })` has the same shape.

   Fix, tried in a scratch copy: exempt a parameter only when its identifier is a direct entry of `node.params`, for example `for (const e of params) e.direct = node.params.includes(e.id);` before `paramLists.push(params)`, and `if (later && params[i].direct) beforeUsed.add(params[i]);`. With it the checker reports 334 findings on the same corpus, catches the `leftover` mutation and reports nothing on the branch render. Add fixtures for the destructured and the defaulted case to `test/support/rendered-lint-fixtures.js`.

### Non-blocking notes

- After the fix, four exotic differences from ESLint remain in my cases. Missed: `let h; h = function () { h(); };` and `let x = 0; x = x++;`. False positive: `let x = 1; go(() => { x = x + 1; });` and an unused setter parameter (`set s(v) {}`, already noted by the evaluator). Fix them or list them in the header's blind spots. None occurs in the current render.
- The PR should state that the helio-side confirmation awaits the owner's next sync, and that the test covers three rules only, not all of `eslint:recommended`.
- Observed: peak 1-minute load 2.95, lowest available memory 50 GB.
