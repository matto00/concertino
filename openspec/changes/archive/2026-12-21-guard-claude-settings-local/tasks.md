## 1. Tests first

- [x] 1.1 Add tests with synthetic fixtures (temp dirs, fake values) for every route and every scenario in the spec
      delta, including allowed cases; run them on the unchanged code and record that each refusal case is red
- [x] 1.2 Include cases for design decision 8 (unresolved parent, `~` and `$HOME` with a temp HOME, unresolved cd
      targets) and the allowed cases of decision 3
- [x] 1.3 Add a test that `env-keys.cjs` on a synthetic JSON settings file prints no value

## 2. Guard

- [x] 2.1 Path predicate and glob rule in `guard-paths.cjs`; walk support
- [x] 2.2 Read, Grep path and glob, symlink target and `.claude` directory target in `agent-guard.cjs`
- [x] 2.3 Shell routes in `guard-shell.cjs`, including the stricter copy exemption and the unknown-cwd case
- [x] 2.5 Home and unresolved-path handling (design decision 8); recursive route names all excludes
- [x] 2.4 Refusal route text; `guard-mutation:` markers and mutation cases

## 3. Text

- [x] 3.1 `secretsRule` block in `lib/cli/render.js` and fleet-driver skill section 19 name the file
- [x] 3.2 `docs/agent-guard.md`: protected files, route, coverage decision, limits
- [x] 3.3 Run the full test suite
