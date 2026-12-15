## Evaluation Report — Cycle 2 (evaluation-2.md)

Reviewed commit: 4c7cba9e7f347100b7fd33ffa1075c94266ea2c2, against d9165c0 (cycle 1) and the review base.

### Gate

`nice -n 19 npm test` in the worktree: exit 0. Node part: 3197 tests, 3197 pass, 0 skipped. All shell suites finished.

### Status of the cycle 1 change requests

| CR | Status | Evidence |
| --- | --- | --- |
| 1 `${...}` parsing | Fixed, one hole left (CR5 below) | Every leak and false refusal listed in evaluation 1 now gets the right verdict. The corpus test parses every script |
| 2 `xargs` | Fixed, with a false refusal (CR4) | Later stages, `-a FILE`, `-aFILE`, `--arg-file` all refused |
| 3 glob operands | Fixed, with a false refusal and a sibling gap (CR5) | `*`, `./*`, `$PWD/*`, `[a-c]*`, `*/` refused |
| 4 proc and sbt shapes | Fixed | Brace, glob and `;show` forms refused |
| 5 URL password and JSON | URL rule fixed. The new assignment rule breaks JSON again (CR2) | Three of three URL samples intact |
| 6 environment passing | Not done as asked (CR3) | Some passing forms still refused, and printing forms now pass |
| 7 `permissions` type | Fixed | String and array cases: untouched, exit 1, `diff` agrees |
| 8 duplicate test block | Fixed | One `repoSubsetCopy`, no `renameSync` left |

Other items taken up: glob matching is linear (200 repeated stars: under 1 ms). A hand-written plugin file is kept, with a warning and exit 1. The masked copy keeps the mode, but see CR1. The docs additions are right.

**Tests for CR2, 3, 4 and 6 can fail.** Against the cycle 1 sources, every `REFUSE_R2` case fails. In a scratch copy I also reverted each piece on its own: adjacent stage only (4 tests fail), `-a` off (3), globs skipped (4), brace alternatives off (1), glob `environ` off (1), `;` off (2), environment passing off (5), `PWD` off (2), `--no-index` off (1). 7 of the 20 `ALLOW_R2` cases also passed on the old code. They are guard cases, which is fine.

**Settings merge** re-run over 20 variants: no change from cycle 1, apart from the two intended fixes. **Role prompts** re-rendered for all three harnesses: no real command is refused.

**Timing:** a 1.2 MB heredoc takes 3 ms quoted and 141 ms unquoted, 20,000 `${a:-${b}}` take 30 ms, `grep -rn X *` in `/usr/lib` takes 176 ms. Fine.

### Phase 1: Spec Review — FAIL

- The spec for secret redaction and D9 ("evidence is never stored unmasked by accident") are broken by CR1.
- The design deviation "Printing forms are still refused" is not true (CR3).
- D3 allows a `find` that excludes the protected names. It is refused (CR4).

### Phase 2: Code Review — FAIL

See the change requests.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests

1. **A failed persist leaves the secret unmasked in the evidence directory (new in this commit).** `core/scripts/persist-evidence.sh:199` first copies the raw source to the destination with `cp -fp`, then writes the masked text over it. With a read-only source (mode 444) the copy is read-only too, the overwrite fails with "Permission denied", the script prints `FAIL`, and the unmasked file stays in `.concertino/runs/<T>/evidence/`. I reproduced this. A full disk gives the same result, and even a good run has a moment with the raw text on disk. Never write the raw source to the destination. Set the mode on the temp file (`chmod --reference` with a portable fallback, or have the redactor copy the mode) and the mtime, then `cp -fp` the temp file. Test with a 444 source: it succeeds, the copy is masked and has mode 444.

2. **The new assignment and key-block masks destroy JSON and prose (the CR5 problem again, new in this commit).** `core/scripts/redact-secrets.cjs:28`, `:47`, `:49`. The assignment may now start anywhere in a line but still runs to the end of the line. It happened to this report: the first persisted copy was cut inside this change request and lost everything after it, the remaining change requests included. The samples below are therefore written with `(=)` for the equals sign and `(->)` for the arrow, so that the copy survives. Use the real characters in the tests.

   These JSON documents no longer parse:
   - `{"cmd":"export DB_PASSWORD(=)inventedpw1 && run","n":1}`
   - `{"out":"12:DB_PASSWORD(=)inventedpw1\n13:X(=)1","n":3}` (with `\n` as the JSON escape)
   - `{"q":"said \"DB_PASSWORD(=)inventedpw1\" ok","n":5}`
   - `{"m":"renames OLD_TOKEN (->) NEW_TOKEN","n":2}`
   - a JSON string holding a key block that is cut off

   Prose and tables lose text too: `| X_TOKEN(=)abcdefgh1 | PASS | evidence |` loses the verdict column, `if (API_TOKEN(===)undefined) throw` is cut, and "The API_TOKEN (->) config mapping is described in ..." loses its sentence. A report that only mentions the BEGIN line of a private key block loses everything after it, its verdict included. It also leaks: `X_TOKEN(=)$A DB_PASSWORD(=)inventedpw1` is left as it is, because the first match consumes the line.

   Fix:
   - Keep "to the end of the line" only where the name starts the line, as in D9 (with the `grep -n` prefix if you want it). Elsewhere, end the value at white space, a quote, a backtick, a backslash, `|`, `,`, `;`, `&` or a closing bracket, or at the matching quote if the value is quoted.
   - Use the same end for the arrow form, and require that the value is not another upper-case name.
   - Do not match `==`.
   - For a cut-off key block, mask only the following lines that look like key data (base64 or `Name: value` headers), and never past a quote.
   - Make sure a later assignment on the same line is still seen.
   - Test: each JSON sample above still parses and holds no invented value, and each prose sample keeps the text after the value.

3. **Environment passing: printing forms now pass, and the plain passing forms are still refused.** `core/scripts/lib/guard-shell.cjs:50-56`.
   - Allowed now, refused in cycle 1: `print(os.environ.copy())`, `print(json.dumps(os.environ.copy()))`, `const e = process.env; console.log(e)`, `const env = {...process.env}; console.log(env)`, `console.log({env:{...process.env}})`, `env={**os.environ}; print(env)`, `let x = process.env; for (const k in x) console.log(k, x[k])`.
   - Still refused: `spawnSync('ls', {env: process.env})`, `env: Object.assign({}, process.env, {A: 1})`, `subprocess.run(x, env=os.environ)`, `env = dict(os.environ)`.

   One workable rule: exempt a whole-environment mention when it is the value of an `env` key or keyword, with or without a spread, `Object.assign` or `dict`, or when it is assigned to a variable. Then refuse if the code also prints it: a print call (`print`, `pprint`, `console.*`, `process.stdout.write`, `json.dumps`, `JSON.stringify`) that holds the mention itself or the name of that variable as a whole word, or a loop over that variable. Do not exempt `.copy()` inside a print call. Add both lists as tests. If you leave some indirect form open, name it in `docs/agent-guard.md` and correct the deviation text in `design.md`.

4. **Commands that exclude env files are refused.** `guard-shell.cjs:396`, `:511` and the named-word check for `find`.
   - `git ls-files | grep -v .env | xargs grep -n X` and `git diff --name-only | grep -v .env | xargs cat`. The search pattern counts as a named path. The same shape with a stage in between is refused since this commit.
   - `find . -type f ! -name '.env*' ! -name '*.env' | sort | xargs grep X`, and the same with `-exec grep X {} +`. D3 says a find that excludes them is allowed, and the walk code already handles negated names. The word check refuses first.

   Do not let exempt words (search patterns, negated `-name` values) set `anyNamed`, and exempt a `-name`/`-iname`/`-path` value that follows `!` or `-not`. The positive form (`find . -name .env | xargs cat`) must stay refused. Add tests for both.

5. **Two gaps next to the CR1 and CR3 fixes.**
   - `core/scripts/lib/shell-words.cjs:361`: an apostrophe in a `${...}` default inside double quotes is an ordinary character, but it is read as an opening quote. `echo "${x:-it's}"; env` is a parse error and is allowed, and `echo "${x:-don't}"; git commit -m 'no .env'` is refused. This is the CR1 failure for a smaller set of commands. Skip single-quote handling when called from `parseDouble`.
   - `guard-shell.cjs:194-206`: the walk reads `e.text` and not `e.alts`, so `grep -rn DB {backend,src}` is allowed. Walk every alternative.
   - Same place: a root that comes from a glob is not checked against `--exclude-dir` or the built-in `node_modules` and `.git` skip. `grep -rn X * --exclude-dir=node_modules` is refused when a package ships an env file, while `grep -rn X .` is allowed. Apply `skipDir` and the built-in skips to glob matches.
   - Add tests for all three.

### Non-blocking Suggestions

- A `cd` inside a subshell changes the tracked directory for the commands after it: `(cd clean && ls); grep -rn DB .` is allowed.
- Backticks inside `$(( ))`, `` `pwd` `` as a search directory, and a quoted parenthesis in a nested default (`"${x:-$(echo ")")}"`) are not handled.
- `'A' in process.env` and `os.environ.update(...)` print nothing and are refused.
