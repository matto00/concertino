## 1. Config and refusal
- [x] 1.1 Refusal module with line numbers; wire into validate/sync, diff, eject, doctor, migrate, update (D2)
- [x] 1.2 Drop `harnesses` default, `providers`, other-harness model tiers from `lib/config.js`, schema, types, init, migrate, settings screen (D1, D3)

## 2. Renderer, adapters, CLI
- [x] 2.1 `git rm` adapters/codex, adapters/opencode, the Ollama example; remove emitters, guard wiring, `--harness` choices, completion, help, doctor checks, upgrade, eject, diff (D2, D3)
- [x] 2.2 Remove harness branches from `lib/cli/render.js` and role templates (D6)

## 3. Scripts and telemetry
- [x] 3.1 `resolve-speed.sh`, `setup-worktree.sh`, `stack.sh`, `merge-pr.sh`, `merge-stack.sh`, `stack-common.sh`, comments (D4, D5)
- [x] 3.2 Re-render tracked `scripts/concertino/`

## 4. Dashboard
- [x] 4.1 Remove harness/provider choices and `harness`/`provider` readers (D4)
- [x] 4.2 Refuse removed stored and configured launch commands; old presets and queue files keep loading; tests (D5a)

## 5. Repo files, docs, specs
- [x] 5.1 `git rm` tracked `.codex/`, `.opencode/`, `.cursor/`; `.gitignore` comment (D7)
- [x] 5.2 README, CONTRIBUTING, ROADMAP, docs (delete `docs/harness-capabilities.md`), core/design, core/scripts/README, package.json description/keywords, plugin manifests (no CHANGELOG file is tracked in this repository, so there is no entry)
- [x] 5.3 Specs (D8)

## 6. Verification
- [x] 6.1 Remove/rewrite/add tests; `removed-tests.md` (D9)
- [x] 6.2 Render proof, `validate` and `doctor` on the scratch renders; `render-proof.md` (D10; the `.concertino.env` key comparison is parked, see the proof)
- [x] 6.3 Full suite green; `git grep -iE 'codex|opencode|ollama'` leaves only history and stated exceptions, listed in `render-proof.md`
