## Evaluation Report — Cycle 1 (evaluation-1.md)

Reviewed commit: d9165c0909ea425ba4c4a671e2c3df2da2dc1fd4, against base c06be31207a9b21415a134bcd90cabb7ba72d5ea.

### Gate

`nice -n 19 npm test` in the worktree: exit 0. Node part: 2854 tests, 2854 pass, 0 skipped. The shell suites ran to the end (`agent-guard-render.test.sh`: 27 passed, 0 failed).

### Phase 1: Spec Review — FAIL

Issues:
- Any command that holds `${...}` skips almost every rule (CR1). This breaks the spec requirements "refuses reads of env files", "refuses environment dumps" and "in-place rewrites are refused", and it also refuses calls the spec allows.
- The pipeline rule in design D3 (`xargs` after a stage that names a protected path) looks only at the stage directly before `xargs` (CR2).
- `grep -r` on a glob operand is not walked and not listed as a limit (CR3).
- Design "Deviations" says brace expansion is applied to shell words before matching. The `proc-environ` rule does not use it (CR4).
- Design D7 and `docs/agent-guard.md:69` say an oddly typed settings file is left untouched. A wrongly typed `permissions` is overwritten or the grant is lost (CR7).

Acceptance criteria:

| AC | Code | Test | Result |
| --- | --- | --- | --- |
| A1 | `guard-shell.cjs`, `guard-paths.cjs`, `agent-guard.cjs` | `agent-guard.test.js` | Fails with `${...}` (CR1), CR2, CR3 |
| A2 | `render.js` `secretsRule` | `agent-guard-render.test.js`, all roles and harnesses | Met |
| A3 | `redact-secrets.cjs`, `persist-evidence.sh` | `persist-evidence.test.sh` | Met, but damages JSON (CR5) |
| A4 | mutation anchors | `agent-guard-mutation.test.js` | Met |
| B1 | `proc-environ`, `env-dump` | `agent-guard.test.js` | Fails with `${...}` (CR1), CR4 |
| B2 | `in-place-edit`, config opt-out | `agent-guard.test.js` | Fails with `${...}` (CR1) |
| B3 | guard judges the command line only | `agent-guard-render.test.sh` 3.1, 3.2 | Met |
| B4 | `lib/cli/agent-guard.js`, docs | render tests, both OpenCode shapes | Met |
| B5 | `PARK` text | process tests | Met |
| B6 | | `agent-guard.test.js` | Met in form. No test uses `${...}` on a case that only the parser can decide |
| C1, C2 | roles, skill section 19 | render test | Met |
| C3 | `SBT_ENV`, `env-keys.cjs` | `agent-guard.test.js` | Mostly met, see CR4 |
| C4 | `docs/agent-guard.md` | n/a | Met |
| D-1 | `unwrap` | yes | Met |
| D-2 | docs list | n/a | Met, additions suggested below |
| D-3 | D6 table | yes | Met |
| D-4 | planner | yes, and my own runs below | Met, except CR7 |
| D-5 | | `.claude/settings.json` is unchanged on the branch | Met |
| D-6 | | `red.txt` committed in 83b5eaf, before the code in 84d3ebe | Met |

Standing constraints C1, C2 and C3 hold in the diff: invented values only, no live settings file changed. All new files in `scripts/concertino/` are byte-equal to `core/scripts/`.

### Phase 2: Code Review — FAIL

**`${VAR}` breaks the parser.** `skipBraceVar()` in `core/scripts/lib/shell-words.cjs:335` starts its scan on the opening `{` itself, so depth goes to 1 and the closing `}` only brings it back to 0. It then keeps looking for one more `}`.
- With no later `}`, it throws, and the guard falls back to the plain text search. `echo ${x}` alone is a parse error.
- With a later `}`, it swallows the commands in between: `{ echo ${x}; env; }` parses as the single command `echo`.
- I ran the parser over all 118 tracked `*.sh` files in the repo: 110 are parse errors. With the start index moved by one (`this.i + 2`) in a scratch copy: 0 parse errors, 0 desyncs, and the guard and mutation tests still pass (372 of 372). So no existing test notices the bug or the fix.

Allowed now, and refused by the corrected copy:

```
env | sort; echo "${X}"
cd "${WORKTREE_PATH}" && env | grep DATABASE
grep -rn DATABASE_URL backend; echo "rc=${PIPESTATUS[0]}"
find . -type f | xargs grep DB; echo ${x}
cat backend/.env*; echo ${x}
sbt "show Test/envVars"; echo ${PIPESTATUS[0]}
export -p; echo ${x}
sed -i s/a/b/ "${F}"          (agent_type concertino-executor)
```

Refused now, and allowed by the corrected copy:

```
git commit -m "never read .env (${TICKET})"
cp "${D}/.env.example" "${D}/.env"
test -f "${WORKTREE_PATH}/backend/.env" && echo ok
cd "${W}" && node scripts/concertino/env-keys.cjs backend/.env
```

**Role prompts and usage lines.** I synced a project into a temp directory, took every fenced block, fenced line and command-shaped inline code from the rendered roles, plus the script usage lines, and ran 1,674 strings through `evaluate()` as the executor. 15 were refused. All 15 are prose that my extraction picked up, not commands. No real prompt command is refused.

**Settings merge.** Real sync, sync again, diff, then disable, in temp projects:
- Foreign hooks, tabs, 4 spaces, no trailing newline, `{}` and a group with no `hooks`: second sync is byte-identical, diff shows 0 changed, disable returns the original bytes.
- Minified, CRLF and inline arrays: reformatted on first write, content equal, second sync byte-identical.
- Duplicates collapse to one, shared groups keep their matcher and their other handlers.
- `agentMerge`, `costTracking` and the guard together: all three present once, disable removes only the guard.
- BOM, comments, empty file, `hooks: null`, `hooks: []`, an event that is not an array: untouched, warning, exit 1. With the guard off: untouched, exit 0.
- Wrongly typed `permissions`: see CR7.

**Changed existing tests.** The mutation tests in `test/config.test.js` that use a temp copy still detect what they guard. I broke the code three ways in an archive copy: an unreadable template treated as empty (the "unreadable" test fails), the placeholder check made to never fire (the "no docs placeholder" test fails), and the renderer dropping unknown blocks (the "render coverage" test fails). The edits to `diff-coverage`, `agent-merge-permission-render` and `rendered-copy` only switch the guard off or track the new files, and do not weaken the checks. But the edit left a duplicate block behind, and the old in-place test with it (CR8).

**Mutation tests.** Each anchor is checked to exist exactly once, the line is checked to change, and the intact guard is checked first. I found none that passes vacuously.

### Phase 3: UI Review — N/A

No UI in this project.

### Overall: FAIL

### Change Requests

1. **`${...}` disables the guard.** `core/scripts/lib/shell-words.cjs:335`: start the loop after the opening brace (`this.i + 2`). Add tests that fail before the fix:
   - parser: `${x}`, `"${x}"`, `${a:-${b}}`, and `{ echo ${x}; env; }` giving two commands after `{`;
   - refused: at least one case per rule from the first list above, with the right rule id;
   - allowed: the four cases in the second list;
   - a corpus test that `parse()` accepts every tracked `core/scripts/**/*.sh`.

2. **`xargs` is only judged against the stage directly before it.** `core/scripts/lib/guard-shell.cjs:382` and `:465`. `find . -type f | grep -v node_modules | xargs grep DB`, `find . -type f | sort | xargs cat`, `find . -name .env | head -1 | xargs cat` and `ls backend/.env | head -1 | xargs cat` are all allowed. These are ordinary shapes, and D3 says "after a stage that names a protected path". Judge a `find` or a named path against any later `xargs` in the same pipeline. Also `xargs -a backend/.env` and `xargs -a /proc/1/environ` are allowed, because a bare `xargs` counts as `echo` (`:110`, then `:279`). The `-a`/`--arg-file` file is read and printed, so refuse it. Add tests for each.

3. **A recursive grep over a glob is not walked.** `guard-shell.cjs:184` skips any operand with a glob, so `grep -rn DATABASE_URL *` and `grep -rn X b*` are allowed when `backend/.env` exists. Expand the glob one level against the directory entries (names only) and walk the matches, or walk the glob's parent. Do the same for `find` start points. Add tests.

4. **`proc-environ` and `env-dump` miss shapes their own design covers.**
   - `guard-shell.cjs:227-229` tests `e.text` and not `e.alts`, so `cat /proc/1/{environ,status}` is allowed. Check every alternative. Also refuse a glob last segment that matches `environ`, such as `/proc/1/env*`.
   - `guard-shell.cjs:194` needs a space before `show`, so `sbt "compile;show Test/envVars"` and `sbt ";show Test/envVars"` are allowed. Accept `;` as a separator.
   - Add tests for each.

5. **The URL password mask breaks JSON.** `core/scripts/redact-secrets.cjs:38`. The password part accepts quotes, commas and brackets, so in compact JSON a URL with a port followed by any later string that holds an `@` is masked from the port up to that `@`. The key and its quotes are lost and the file no longer parses. All three of my JSON samples were damaged (a URL and an email field, a URL and an array, a URL and a scoped package name). Markdown tables and source lines are damaged in the same way. Stop the password at quotes, backticks, commas, whitespace and the characters `<>()[]{}|\`, or at least at quotes and commas. Test that compact JSON with a URL with a port plus an email still parses and is byte-identical.

6. **Passing the environment to a child process is refused as a dump.** `guard-shell.cjs:41-46` refuses any mention of `process.env` or `os.environ` that is not indexed. D3 says "inline code that prints the whole" environment. These print nothing and are refused: `spawnSync('npm', ['test'], {env: {...process.env, CI: '1'}})`, `subprocess.run(x, env={**os.environ, 'A': '1'})`, `dict(os.environ, A='1')` as an `env=` value, `const e = process.env`. This repo's own tests use that form often, and a refusal tells the agent to park. Exempt the `env:` / `env=` argument forms and `os.environ.copy()`, and keep refusing the printing forms that are tested now.

7. **A wrongly typed `permissions` is not left untouched.** `lib/cli/claude-settings.js:36-37`. With `agentMerge` on, `{"permissions":{"allow":"Bash(x)"}}` loses the user's value, and `{"permissions":["Bash(x)"]}` reports success while the grant is silently dropped. Sync exits 0 in both. D7 and the docs promise untouched, a warning and a non-zero exit. Validate `permissions` (an object) and `permissions.allow` (an array) when `agentMerge` is on, as `validateHooks` does for hooks, and add a test.

8. **Duplicate block in `test/config.test.js`.** Lines 1172-1240 repeat lines 1078-1146: the "all five roles" test, the "unsupported role" test, `repoSubsetCopy()` and the "no docs placeholder" test each exist twice. The original "unreadable role template" test is also still there at line 1242, and it still renames the real `core/roles/auditor.md` (`:1250`, `:1260`). That is the race the new comment says is gone, and a killed run would leave the file renamed. Delete the duplicates and the old in-place test, and keep one copy of each.

### Non-blocking Suggestions

- `persist-evidence.sh:197`: a masked copy gets mode 0600 from `mktemp`, while an unmasked copy keeps the source mode. Copy the mode too.
- Redaction misses close variants that fit its intent: `grep -n` output (`12:DB_PASSWORD=...`), backticked or quoted lines (`> DB_PASSWORD=...`), names ending in `ACCESS_KEY` (the AWS secret key), the `NAME -> value` form that `sbt show envVars` prints, a private key block cut off before its END line, and a URL with an empty user. The last ones are the shapes of the actual leaks.
- The OpenAI shape masks long hyphenated slugs that start with `sk-`, for example a report path. Requiring a digit or an upper-case letter would avoid most of that.
- `rg -u --hidden X` equals `--no-ignore --hidden` and is not walked. `git grep --no-index` also reads untracked files.
- `$PWD` and `$(pwd)` could be resolved from the tracked directory. `grep -rn X "$PWD"` is common.
- `command -v env`, `command -v printenv` and `env --help` are refused as dumps. `gh pr view -q .env` is refused while `--jq .env` is allowed.
- `lib/guard-paths.cjs:31`: a glob with many `*` takes exponential time in the regex, and a hook that runs out of time lets the call go ahead. Match globs without backtracking, or collapse repeated `*`.
- `$(( $(cat backend/.env | wc -l) + 1 ))` is not looked into, because `skipArithmetic` skips the text.
- Add to the docs list: text piped into a shell (`echo '...' | bash`), `awk` `ENVIRON`, `jq -n env`, and destructured or imported forms (`const {env} = process`, `from os import environ`).
- On enable, a hand-written `.opencode/plugins/concertino-agent-guard.js` with no header of ours is overwritten. Deletion is protected and writing is not.
