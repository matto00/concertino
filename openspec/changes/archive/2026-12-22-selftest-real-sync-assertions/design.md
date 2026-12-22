## Current behaviour (the enumeration the ticket asks for)

`test:selftest` = `node bin/concertino sync --out=/tmp/concertino-selftest --config=config/examples/helio.json --dry-run`. It runs no test file. It invokes no real sync. Its only assertion is the exit status: non-zero on a thrown error, on `cmdValidate` blocking errors, or on the other `process.exit(1)` paths in `lib/cli/sync.js`. It inspects no output.

## Decisions

1. **One script, `test/scripts/selftest.test.sh`**, matching the existing bash suites (source `lib/tmp-scratch.sh`; all output lands under the scratch dir, never a fixed `/tmp` path). `test:selftest` runs it, and it is appended to the `npm test` chain so CI runs it. A small node helper beside it is allowed if assertions are clearer in JS.
2. **One check function, reused by the green and red cases.** The check takes a core directory and a config path, runs the real sync (`--core`, `--config`, `--out=<fresh dir>`), and returns pass/fail with a reason per failed assertion. The red cases drive this same function, so they prove the shipped assertions can fail.
3. **Expectations must not be derived from the input under test.** The role list (orchestrator, executor, evaluator, skeptic, auditor) is pinned in the script; script and law file lists are enumerated from the repo's own `core/`, not from the core directory passed in. Otherwise deleting a source file would also delete its expectation.
4. **Assertions on the written output**, at least:
   - sync exits 0;
   - for the two harnesses `helio.json` declares, each with a substantive body (a minimum size, not merely one byte): a claude-code agent file for all five pinned roles; `.codex/roles/concertino-<role>.md` for all five; `.codex/agents/concertino-<role>.toml` for executor, evaluator and auditor only (the renderer writes no codex agent file for orchestrator or skeptic); both claude commands, the codex prompt and `AGENTS.md`, each named explicitly (a manifest-derived check cannot notice an emitter that stopped writing one);
   - every `core/scripts/**` file has its rendered counterpart under `scripts/concertino/`, `.sh` files executable; `.concertino.env` and `speeds.json` exist; `speeds.json` parses and carries the config's budget values;
   - every `core/laws/*` file is rendered;
   - config-derived values appear in the rendered output where the renderer puts them: project name, ticket id example, commit trailer, and the `speeds.json` budget numbers. These expected values are pinned as literals in the script and are never read from the config under test;
   - no unrendered template token remains in any rendered prompt file (excluding only text that is literal in the sources, each with a reason);
   - every `{{var:...}}` key used in the role, law and adapter sources of the core under test resolves to a non-empty value against the config. This is needed because a misspelt var renders to an empty string and leaves no token (an unknown `{{block:...}}` does stay literal). Use the renderer's own resolution (`lib/cli/render.js`), not a copy of it; any intentionally empty key is listed with a reason. If some sources cannot be covered this way, the report says so;
   - the file count equals the render manifest's list, every listed path exists, and the count is at least a pinned floor.
   Exact output paths are read from a real render, not guessed.
5. **Red cases** (committed, each asserting both non-zero AND the specific failure reason, against copies in the scratch dir, never the real `core/`): (a) a template with an unknown `{{block:...}}` injected, failing on the leftover-token assertion, and (a2) one with a misspelt `{{var:...}}`, failing on the empty-var assertion; (b) a role source removed or truncated to near-empty; (c) a config without `commitTrailer`, where the sync itself exits 0 and only the pinned-value assertion fails (a config that `cmdValidate` rejects does not count, the old command already failed on it). A red case that fails for an unrelated reason does not count.
6. **Isolation.** The script sets `HOME` to a scratch dir for the sync so no user-level file can be read or written, and must not touch the repo's working tree. It must not use `--dry-run`.

## Risks

- A pinned role list and count floor need updating when roles are added or removed. That is intended: a silent change in the rendered set should be noticed.
- Overlap with existing render suites is accepted; those test individual features, this one is the whole-render smoke check.
