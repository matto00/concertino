## Skeptic Report — final gate (round 2, skeptic-final-2.md)

Reviewed commit: e3c59ac91f33b2293bb1f4a0753ced2afa6c40eb. Diff base (live): 16aa5318987620b517e61d549458cd09b320ee07.

### What I verified (with evidence)
- `nice -n 19 node --test --test-concurrency=3 test/agent-guard*.test.js`: 1823 pass, 0 fail. The rendered `agent-guard.cjs`, `guard-paths.cjs` and `guard-shell.cjs` are byte-identical to `core/scripts/`. I did not re-run the full suite this round.
- Probes on a synthetic git repo (fake value, temp HOME, the settings file gitignored), comparing the guard's verdict with what ripgrep 15.2.0 `--hidden --glob` really searches:

| Grep call, no path | guard | rg searches the settings file |
| --- | --- | --- |
| glob `settings.local.json` | allow | yes |
| glob `*.json`, `**/*.json`, `*.local.json`, `s*.json`, `*settings*`, `settings*.json`, `*.{json,md}`, `*` | allow | yes |
| glob `*.md,settings.local.json`, `*.ts settings.local.json`, `*.md,*.json` | allow | yes (split as the Grep tool splits) |
| glob `**/settings.local.json`, `.claude/*` | refuse | yes |
| no glob, or `type: json` | allow | no |

- Shell: `rg -g '*'`, `rg -. -g '*.json'`, `rg --hidden --iglob '*.JSON'` and `rg --hidden -t json -g '*.json'` are allowed and search the file. `rg --hidden -g settings.local.json` is allowed too. `grep -r --include='*.json'` is refused, so the same search is judged two ways.
- The split of the glob on white space and on commas outside braces is from the orchestrator's report and my knowledge of the Grep tool. I could not confirm it from the installed binary. The bare-name and `*.json` rows do not depend on it.

### Findings on the raised items
1. Glob splitting: REAL. It is one part of a larger hole (change request 1).
2. Copy then move in one command: REAL (`cp .claude/settings.local.json /tmp/x/.claude/ && mv /tmp/x/.claude /tmp/y` is allowed, and so is the `cp -r` form). Park on CON-299. It takes a deliberate two-step move into a new `.claude` directory, and each direct read of the intermediate copy is refused. The suggested rule (refuse any copy of the file into a different `.claude`) is a reasonable CON-299 change.
3. Case-sensitive names: REAL as string matching (`cat .claude/Settings.Local.json` is allowed). On Linux that is a different file. Env files behave the same way (`cat .ENV`, Read `.ENV` allowed), so this is guard-wide and predates the branch. Park on CON-299 for case-insensitive filesystems.
- Orchestrator observations: both REAL, reproduced above.

### Verdict: REFUTE

AC1 names the Grep tool and globs. A Grep call with glob `settings.local.json`, or the everyday glob `*.json`, prints the key from a gitignored settings file and the guard allows it. This is the careless read the ticket is about. Round 1 (mine included) accepted `*.json` as allowed by reasoning from shell glob expansion, which does not apply to the Grep tool. The bare literal name also contradicts design decision 3 ("or the glob's own literal text holds `settings.local` and its parent is absent"): `namesSettings` only counts that when the name is itself a glob (`guard-paths.cjs`, `spelled = glob && ...`).

### Change Requests
1. Judge a filtered ripgrep search as a walk that ignores ignore rules (fail closed, one rule, not per pattern). In `agent-guard.cjs`, for a Grep call with a positive glob: split the glob as the tool does (white space, then commas in parts without braces), brace-expand, and refuse when any positive part's last segment can match `settings.local.json` and a `.claude/settings.local.json` exists at or below the search target. `walkFindsProtected` with a `visible` filter limited to that name already does the walk. This must refuse every row above that says "allow" and "yes". A glob that cannot match the name (`*.ts`, `*.md`), a negated glob, and a tree with no such file stay allowed. Say in the refusal that the `type` parameter keeps ignore rules.
2. Apply the same rule to `rg` in the shell for `-g`, `--glob` and `--iglob` (case-insensitive match) when the hidden directory can be reached: `--hidden`, `-.`, or a glob such as `*` that also matches `.claude`.
3. Split the Grep glob the same way in `judgeGlob`, so `*.md,.env` and `*.md .env` are refused too (both allowed now; this gap for env files predates the branch and the same split closes it).
4. Update the artifacts that say the opposite: the spec scenario "Globs" (both `specs/agent-read-guard/spec.md` files, "a Grep with the glob `*.json` exit 0"), design decision 3, the glob line in `docs/agent-guard.md`, and the `allowed(...)` cases at `test/agent-guard-settings.test.js:79-80` (keep them only for a tree without the file). Add red tests for the rows above and the matching `guard-mutation` marker cases.

### Non-blocking notes
- Record items 2 and 3, and the two round-1 items (abbreviated chdir options; `env -S` values), on CON-299 with the exact forms.
- A Grep with no glob and no path stays the documented limit.
