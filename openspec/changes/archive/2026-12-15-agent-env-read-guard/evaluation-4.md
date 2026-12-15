## Evaluation Report — Cycle 4 (evaluation-4.md)

Reviewed HEAD: 6256796d4d8cfd43e9924df5c1dba819e81fba96. The same probes were run against this commit and against 68e6560 (cycle 3).

### Phase 1: Spec Review — FAIL
Issues:
- `docs/agent-guard.md:47` and the "Cycle 4, print rule" entry in `design.md` are not true of the delivered rule (change request 1).
- The redaction list in the docs now exists, and the comment in `redact-secrets.cjs` is true.
- `.claude` has no difference from `origin/main`. Tracked script copies are byte-equal to `core/scripts`.

### Phase 2: Code Review — FAIL
Gate: `nice -n 19 npm test` exit 0, 3798 of 3798, and every shell suite passed.

**Change request 1 of evaluation-3 (child-process commands): the false refusals are fixed, and the fix opened new leaks.** All nine commands are allowed, and so are nearly all of my further spawn variants. No ordinary command that was allowed at 68e6560 is refused now. In the other direction, plain environment dumps that 68e6560 refused are allowed now. See change request 1 below.

**Change request 2 of evaluation-3 (JSON evidence): fixed.** Multi-line dumps, tab, colour code, arrow, quoted value and doubly encoded JSON are masked, and each level still parses. No sample masked at 68e6560 is unmasked now.

**The allow fixture** is ordinary and varied: about 250 commands over git, gh, npm, sbt, docker, find, grep, loops and the concertino scripts, each with and without the executor role. It was not chosen to pass: 39 lines of the red run (tests and summary) came from it and the redaction tests. Its weak spot is inline code. Those entries are nearly all one-liners, with no comments and no loops over a held environment, which is where the defects below are.

**The INT and TERM test is meaningful.** Removing the INT and TERM traps fails 3 of its checks. Removing the staged file from the EXIT trap fails both signals and 5 other checks. My own signal probe passes again for every write step.

**The red evidence is genuine.** The tests of 6c2ce89 on that commit's sources reproduce the Cycle 4 section line for line.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests

1. **Plain dumps of a held environment are allowed (regression).** `core/scripts/lib/guard-shell.cjs`, `scanCode` and `printsEnvironment`. All of these were refused at 68e6560, and all are allowed now. There are three separate causes.

   a. **Loops with a variable key.** The skip for `[` and `.get(` ignores what the key is.
      - `env = os.environ`, then `for k in sorted(env): print(k, env[k])`
      - `env = dict(os.environ)`, then `for k in sorted(env.keys()): print(k, env.get(k))`
      - `const env = process.env; for (const k of Object.keys(env).sort()) console.log(k + '=' + env[k])`
      - `Object.keys(env).forEach(k => console.log(k, env[k]))`

      This is the usual way to list an environment. My own wording in evaluation-3 ("followed by `[` or `.get(`") was too loose and led here.
      Change: skip only a literal key, `['NAME']`, `["NAME"]`, `.get('NAME'...)`. Any other index or `.get(` inside a print call counts as printing.

   b. **Spread.** The lookbehind `(?<![\w$.])` also drops a name after `...`.
      - `const env = process.env; console.log({...env})`
      - `const e = process.env; console.log(JSON.stringify({...e}, null, 2))`

      Change: exclude a name after a single dot only, not after `...`. Then let the `keyed` test accept `env: {...env` and `env={**env`, so that `console.log(execSync('x',{env:{...env,A:'1'}}))` stays allowed. The Python form `print(subprocess.run(['x'], env={**env,'X':'1'}).stdout)` is refused today, although the docs say an `env` value of an inner call passes. The same edit fixes it.

   c. **An apostrophe in a comment.** `scanCode` starts a string at the apostrophe and runs to the next quote or the end, so the code after it counts as plain text.
      - a heredoc with `# what's in the environment?`, then `env = os.environ`, then `print(env)`
      - a heredoc with `// it's the env`, then `const e = process.env;`, then `console.log(e);`

      Change: a `'` or `"` string that is not triple quoted ends at the newline. If no closing quote comes first, the text is not a string.

   The docs say such a variable "is refused when it is used inside a print call" and "Looping over it is refused". Both are untrue for the commands above. Add each one to `STILL_REFUSED`, and add the two spread forms of a child's `env` to `ALLOWED`. Correct the docs and design text where the rule changes: a literal key only.

### Non-blocking Suggestions
- Class "loop over a call on the held variable": `for k, v in sorted(env.items()): print(k, v)` is allowed, and was at 68e6560. The docs sentence on looping covers it wrongly. Best fixed with 1a, by looking for the name in the whole loop expression up to its `:` or closing bracket.
- Class "environment inside another object": `const o={env:process.env}; console.log(o)`, `opts = dict(env=os.environ); print(opts)`, `console.log(util.inspect({env:process.env}))`. The first two were allowed before. The docs rule implies it. One explicit bullet would help.
- Class "other use of the whole environment": `env = {k: v for k, v in os.environ.items() if k != 'CI'}` is refused although it prints nothing. The docs cover it, and it was refused before. It is common enough in Python to be a follow-up.
- Redaction: in a JSON string an unquoted value ends at the first of `, ; & | )` or a space, so the rest of such a password stays. `design.md` says so. The docs list should too.
- `scanCode` takes 1.4 s on 60,000 unclosed brackets, because `snap` walks the stack.

### Critical Path
One function is left, with three small causes and a sample for each. Redaction, persist, the signal test and the docs list are done.

Recommendation for the human: the guard is a guardrail, and direct dumps such as `print(os.environ)` and `env` are still refused. The choices are:
1. One more short round for 1a to 1c. I recommend this: the edits are local, and the failing samples are listed.
2. Ship as it is, after correcting the two docs sentences so that they name these three classes as open. The documents would then be honest, and the guard would be weaker than at 68e6560 for held variables.
