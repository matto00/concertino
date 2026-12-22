## Context

Consuming repos lint from their root with `eslint:recommended` for `.js`/`.cjs`, and may pass `--max-warnings=0`. ESLint 9 ignores `.gitignore`. This repo's CI runs `npm test` with no install step, on Node 16 and 22.

## Goals / Non-Goals

**Goals:** rendered JS has zero findings under helio's config; a regression fails `npm test`; no behaviour change.

**Non-Goals:** editing a consuming repo's ESLint config; style or Prettier rules; adding ESLint to this repo.

## Decisions

1. **Fix the source, do not suppress.** A file-wide `/* eslint-disable */` in every render is reported as an unused directive in clean files, which fails `--max-warnings=0`. Sync does not own the consumer's ESLint config, so it cannot safely add an ignore entry.
2. **Behaviour-preserving edits only.** Unused catch bindings become `catch {` (Node >= 10; floor is 16). Unused parameters are removed only when trailing, with call sites checked. The `\x01` placeholder regexes are built so that the pattern is not a static literal (for example `new RegExp(String.fromCharCode(1), 'g')`), matching the same characters with the same flags; no disable comment. A useless escape is dropped only where the regex is identical without it.
3. **Zero-dependency checker** in `test/support/`: a scope walk over the AST from the acorn that Node bundles (`node --expose-internals`, run in a child process) that reports unused catch bindings, variable, function, class and import/require bindings, write-only bindings and parameters (ESLint's `after-used` rule), plus control characters in regex literals and useless escapes in regexes, strings and templates. A real parser replaces the hand-written tokenizer first planned: it is more reliable and still adds nothing. The cost is that the module is internal to Node; if it moves, the test fails on the require. Adding ESLint as a dependency was rejected: it is a new external dependency, and CI runs `npm test` with no install step. The checker is not ESLint; it must err toward no false positives on the rendered files, and its blind spots are stated in its header.
4. **The test checks the render**, not `core/`: `concertino sync --out=<tmp>`, then every `.js`/`.cjs`/`.mjs` file under the output. It asserts a non-zero file count, so an empty render cannot pass.
5. **Proof of the checker:** fixtures for each reported shape and for legal shapes that must not be reported; and, once, during this run, its findings on the unfixed render are compared line by line with real ESLint's.

## Risks / Trade-offs

- A heuristic can miss a shape real ESLint reports -> fixtures cover the shapes named above; blind spots documented.
- Guard files change -> existing guard corpus, mutation and render tests must pass unchanged. If any guard test needs an expectation changed, stop: that is a behaviour change.
