## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md, specs/rendered-scripts-lint-clean/spec.md, workflow-state.md at c1565af (change dir untracked).
- Premise reproduced: `concertino sync --out=<scratch>/out --config=config/examples/helio.json`, a copy of helio's eslint.config.cjs beside it (helio's node_modules symlinked, read only), then `eslint . --max-warnings=0`: 34 errors (27 no-unused-vars, 6 no-control-regex, 1 no-useless-escape), matching the proposal. 15 rendered JS files, all under scripts/concertino/.
- No `catch`/unused-binding shape needs a non-trailing parameter removal. guard-shell.cjs:862 `nextIsXargsNonMeta(next, state)`: `state` is trailing, with its call site in the same file.
- guard-mutation tests select lines by `guard-mutation:<id>` comment (test/agent-guard-mutation.test.js header).
- helio's `lint` script is `eslint . --max-warnings=0`, and its pre-commit hook runs `npm run lint`.
- `.github/workflows/pr-ci.yml`: Node 16 and 22, no install step.
- `openspec validate ... --strict`: valid.
- ESLint probe: `let n = 0; n++;`, `let last; last = 1;`, `t += 2` and a function referenced only by itself are all reported by no-unused-vars.

### Verdict: CONFIRM

The approach (fix the source, test the rendered output, no new dependency) covers both acceptance criteria. No placeholders, contradictions or scope drift that would block implementation.

### Non-blocking notes (the executor should act on 1 and 2; the final gate should check them)
1. The checker must treat write-only bindings as unused. design.md decision 3 does not define "used". The spec requirement ("no unused binding ... that ESLint's recommended rules reject") already includes `assigned a value but never used` (probe above: `n++`, `last = 1`, `t += 2`, self-recursion). A checker that counts any second occurrence as a use would let that common regression through, against AC 2. Add fixtures for at least plain, compound and update writes; name any shape left out (e.g. self-recursion) in the header's blind spots.
2. design.md decision 4 / task 1.2: `concertino sync --out=<tmp>` alone does not render (it stops with "no config at <out>/concertino.config.json"). Pass `--config=config/examples/helio.json` or write a config into the tmp dir; concertino.config.json is untracked, so CI has none. Assert that the rendered set includes every core/scripts JS file, not only a non-zero count.
3. design.md decision 3: "ESLint 9 does not run on Node 16" is true, but ESLint 8 does. The stronger reason for no ESLint is the zero-dependency, no-install CI. The PR should not overstate it.
4. The checker covers only `\/` in a character class and control characters in regex literals. The spec's "no useless escape" is wider than the test enforces; state this in the checker header and the PR.
5. Task 1.3's comparison only shows agreement on the 34 existing findings. A few seeded mutations checked with both ESLint and the checker would give evidence about false negatives.
