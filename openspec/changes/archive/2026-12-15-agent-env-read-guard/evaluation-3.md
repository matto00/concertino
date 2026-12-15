## Evaluation Report — Cycle 3 (evaluation-3.md)

Reviewed HEAD: 68e65603541405d6fdcca17e26b6f956a1b1d815. Compared with 4c7cba9 (cycle 2) by running the same probes against both.

### Phase 1: Spec Review — FAIL
Issues:
- `specs/secret-redaction/spec.md:4` says values assigned to secret-named variables SHALL be replaced. In a JSON string they mostly are not (change request 2).
- `docs/agent-guard.md:47` is not true of the delivered rule (change request 1).
- `redact-secrets.cjs:16-17` says the docs list what redaction does not cover. They do not (change request 2).
- All tasks are ticked. The constraints are honoured: `.claude` has no difference from `origin/main`, and the tracked script copies are byte-equal to `core/scripts`.

### Phase 2: Code Review — FAIL
Gate: `nice -n 19 npm test` exit 0, 3253 of 3253, and every shell suite passed.

**The five change requests of evaluation-2**
1. Persist writes the raw source: **fixed**.
2. Redactor damages JSON and prose: **fixed for every sample listed**. A leak in the same JSON shapes remains (change request 2).
3. Environment printing: **all listed forms are right in both directions**. The new rule also refuses ordinary commands that were allowed before (change request 1).
4. Excluding filters before `xargs` and `find -exec`: **fixed**. The positive forms stay refused.
5. Apostrophe in a default, brace operands, `node_modules` under a glob: **fixed**. The subshell `cd` leak is fixed too.

**Persist write order (the security review's point): confirmed fixed**
- A failing `cp`, `chmod`, `touch`, `mv`, `stat` or `mktemp` gives FAIL and exit 1. No raw value and no extra file is left, and the earlier copy keeps its bytes, mode, mtime and inode.
- INT and TERM were sent to my own process by exact PID during each of `mktemp`, `cp`, `chmod`, `touch` and `mv`. Exit was 130 or 143, with no READY, no leftover, and no raw value in the directory while it was staged. A signal during `mv` can arrive after the rename. The destination then holds the complete new masked copy.
- A mode 444 source succeeds, masked, with mode and mtime kept. An unwritable directory fails cleanly. `--no-clobber` behaves as before.
- The evidence readers match exact names (`lib/ui/ticket-text.js:63`, `assert-phase.sh:311`), so a dot-named leftover from a SIGKILL is never picked up.

**The red evidence is genuine.** The tests of cb9b127 on that commit's sources give exactly the 29 failing lines in `red.txt`, plus the 3 persist failures. The addendum reproduces too: 7 failures against the 4c7cba9 script and 1 against the 822cc37 script.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests

1. **Ordinary child-process commands are refused (regression).** `core/scripts/lib/guard-shell.cjs:74` refuses any whole-environment mention inside a print call, and `:84` refuses when the variable's name appears anywhere in one, even inside a string. The environment in these cases goes to a child and is not printed. All of them were allowed at 4c7cba9 and are refused now:
   - `console.log(execFileSync('bash',['x.sh'],{env:{...process.env,CI:'1'},encoding:'utf8'}))`
   - `console.log(spawnSync('x',[],{env:{...process.env,A:1}}).status)`
   - `print(subprocess.check_output(['x'], env={**os.environ,'A':'1'}))`
   - `env = os.environ.copy(); env['PORT']='5508'; print(subprocess.run(['npm','test'], env=env, capture_output=True, text=True).stdout)`
   - `const env={...process.env}; run(env); console.log('env ready')`
   - `const env = process.env; console.log(env.PORT)`

   These were refused before and should be allowed by the same fix: `console.log(execSync('x',{env:process.env}).toString())`, `print(subprocess.run(['x'], env=os.environ).stdout)`, `env=os.environ; print(env['HOME'])`.

   `docs/agent-guard.md:47` says only uses "neither handed to a child nor assigned to a variable" are refused, so it is untrue for all of these.

   Change: judge by the innermost enclosing call.
   - A mention, or a held variable, that stands as an `env` key or keyword value (`env=`, `env:`, or the shorthand `{env}`) is passing when its innermost enclosing call is not a print call. `console.log({env:{...process.env}})` and `JSON.stringify({env:process.env})` then stay refused.
   - Ignore a held variable's name when it is followed by a single-name access (`.NAME`, `[`, `.get(`), and when it is plain text inside a string literal. An f-string or `${}` may stay as documented.
   - Add the nine commands as allow tests, keep the cycle 3 refuse tests, and correct line 47.

2. **Secret values stay readable in JSON evidence.** `core/scripts/redact-secrets.cjs:49-50` and `valueEnd` (`:64-80`). Samples use a placeholder for an invented value of 11 characters:
   - A JSON string that holds a dump of several lines, `"PORT=1\nDB_PASSWORD=<value>\nX=1"` with `\n` as the JSON escape. The lookbehind sees the `n` of the escape as part of the name, so only a secret on the first line is masked. The same happens after `\t`, after a terminal colour code (`ESC[32m`), in `node:test` diff output, and with the arrow form.
   - A quoted value in a JSON string, `DB_PASSWORD=\"<value>\"`. The value ends at the first backslash, is empty, and counts as a placeholder. With a line before it and `export`, this form **was masked at 4c7cba9 and leaks now**.
   - Doubly encoded JSON, where the text holds `\\\"DB_PASSWORD=<value>\\\"`: the value is masked, but one backslash too many is kept out of the mask's end, and the inner document no longer parses. `:72` steps back over one backslash only.

   The first case is the normal shape of captured command output in a JSON log. I missed it in cycles 1 and 2.

   Change:
   - Let a name start after a JSON escape (`\n`, `\r`, `\t`) and after a colour code.
   - Treat `\"` after the `=` as an opening quote whose value ends before the matching `\"`.
   - Step back over the whole run of backslashes before a closing quote.
   - Add these samples to `SAMPLES` in `test/redact-secrets.test.js`, including a secret on the second line.
   - State in `docs/agent-guard.md` ("Evidence redaction") what is not masked: `NAME: value`, `"NAME": "value"`, `NAME = "value"` with spaces, lower-case names, values under 8 characters. The comment at `redact-secrets.cjs:16` already promises this.

### Non-blocking Suggestions
- `Object.entries(e).forEach(x=>console.log(x))` with `e = process.env` is allowed. The docs cover its class.
- No test sends INT or TERM to `persist-evidence.sh`. My probe did. A short one would guard the traps.
- `maskAssignments` slices from the line start for every match: 400 KB on one line with 40,000 placeholder assignments takes 1.7 s.
- `run DB_PASSWORD=pass,word;...` is left as it is, because the part before the first comma is under 8 characters.
- Still open from evaluation-2: a `` `pwd` `` operand, backticks in `$(( ))`, and a path with a space such as `cat "my dir/.env"`. The last one is not in the docs list and should be added.

### Critical Path
The delivery is close. The write order, the filters, the parser and the glob walks are done. Two things are left for a pass, both local to one function with clear samples:
1. The print rule in `printsEnvironment` (change request 1). It gets in the way of agents' daily test scripts, so it matters most for a hook that is on by default.
2. JSON-escaped text in `redact-secrets.cjs`, and the missing docs list (change request 2).

Recommendation for the human: allow one more bounded execution round for exactly these two, then a re-check with the listed samples. If no round is available, change request 2 could ship with an honest docs list, because redaction is described as a second net. Change request 1 should not ship as it is. No design change is needed.
