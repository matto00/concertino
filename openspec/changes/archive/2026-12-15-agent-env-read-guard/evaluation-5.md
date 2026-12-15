## Evaluation Report — Cycle 5 (evaluation-5.md)

Reviewed HEAD: 9e5e636f1fdbe378b7f64c967a93de2e8547ffbe. The same probes were run against this commit, 6256796 (cycle 4) and 68e6560 (cycle 3). `STOP_RULE.md` was applied.

### Phase 1: Spec Review — FAIL
Issues:
- The docs say a loop over other data than the environment is not refused. It is, when the loop is over a child's output (change request 1).
- The best-effort wording is in place and plain in both `docs/agent-guard.md` and `design.md`: following a variable is a best effort, and the env-file and direct-dump rules are the real protection.
- `.claude` has no difference from `origin/main`. Tracked script copies are byte-equal to `core/scripts`.

### Phase 2: Code Review — FAIL
Gate: `nice -n 19 npm test` exit 0, 3845 of 3845, and every shell suite passed. `start-servers.test.sh` passed 38 of 38. Output: `.concertino/scratch/CON-261/logs/eval5.txt` in the main checkout.

**Change request 1 of evaluation-4: fixed.** Every sample of 1a (variable key), 1b (spread) and 1c (apostrophe in a comment) is refused again. So is `for k, v in sorted(env.items())`, which was open before. The child forms `env:{...env}` and `env={**env}` are allowed.

**New refusals of ordinary commands: found.** See change request 1.

**The red evidence is genuine.** The tests of bb6aeda on that commit's sources reproduce the Cycle 5 section line for line.

**The intermittent `start-servers.test.sh` failure** did not come back, and I did not find its cause. This branch changes neither `start-servers.sh` nor its test. The test picks a random port from 20000 to 39999 and does not check that its listener came up. That is a possible cause, not a proven one.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests

1. **Ordinary loops over a child's output are refused (regression).** `loopsOver` in `core/scripts/lib/guard-shell.cjs` refuses when the variable's name stands anywhere in the loop expression, also where it is the `env` of a child. It also reads `for ... in ... env` in comments and strings as a loop. Except where noted, these were allowed at both 6256796 and 68e6560, and are refused now:
   - `for line in subprocess.run(['x'], env=env, capture_output=True, text=True).stdout.splitlines(): print(line)`
   - `for line in subprocess.check_output(['x'], env=env).decode().splitlines(): print(line)`
   - `for (const l of execSync('x', {env}).toString().split('\n')) console.log(l)`
   - `for r in [subprocess.run([t], env=env) for t in ['a','b']]: print(r.returncode)`
   - a heredoc with the comment `# run for every lane in this env`, then a plain `subprocess.run(['x'], env=env)`
   - a heredoc with the comment `// for CI, in the env of the child`, then a plain `spawnSync('x', [], {env})`
   - `print('waiting for the server in test env')` beside a held `env` (allowed at 6256796 only)

   The stop rule does not cover this. It names a newly refused ordinary command as work to handle as usual.

   Change, in `loopsOver` only:
   - Skip a `for` or a name inside a plain string.
   - Skip a name that is handed on as an `env` key, keyword or shorthand of a call that does not print. This is the test the print check already uses.
   - Treat a `for` without a round bracket as a loop only when its header ends at a colon or a closing bracket, not at the end of the line. Prose in a comment ends at neither.
   - Add the seven commands to `ALLOWED_5`.

   I tried this on a scratch copy. The seven commands are allowed, every cycle 4 and 5 refusal stays refused, and all `agent-guard*` tests pass (1377 of 1377). The diff is `.concertino/scratch/CON-261/eval/cr5-suggested.patch` in the main checkout. It is a suggestion to review, not applied here.

   With this change the docs sentences need one addition, after "A loop over other data is not.": "A loop over the output of a child that gets the variable as its `env` is not refused either."

### Non-blocking Suggestions
All are in classes the docs name.
- "Any other index or `.get(` is refused": `for k in ['HOME','PORT']: print(k, e.get(k))` is refused. It was allowed at 6256796 and refused at 68e6560. I asked for this rule in evaluation-4. The guard cannot tell such a loop from a full dump. `os.environ.get(k)` used directly is allowed.
- "Environment held in another object": `console.log(o)` with `o = {env: process.env}`, `opts = dict(env=os.environ)`, and `util.inspect`. Still allowed, and documented.
- "Refused although it prints nothing": the filtered `{k: v for k, v in os.environ.items() ...}` and `'CI' in os.environ`. Documented.
- `scanCode` takes 1.7 s on 60,000 unclosed brackets.

### Critical Path
Change request 1 is the only thing between this and a PASS: one helper function, seven allow tests and one docs sentence. No further gap in following a variable is outside the classes the docs name.

Recommendation for the human: apply the small change, then re-run the gate and the listed samples. The alternative is to ship with a docs line saying that these loops are refused. That would be honest, but agents would meet the refusal in normal test scripts, and the guard is on by default.
