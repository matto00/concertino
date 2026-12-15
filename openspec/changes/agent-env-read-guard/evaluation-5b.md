## Evaluation Report — Cycle 5, re-check (evaluation-5b.md)

Reviewed HEAD: c7096139908b71b013ebded2adb6f559ee63938b. The same probes were run against this commit, 9e5e636, 6256796 and 68e6560. `STOP_RULE.md` was applied.

**In short: the code passes. One docs paragraph and one design clause are not true, and the new text is given below. No code change is asked for.**

### Phase 1: Spec Review — FAIL
Issues:
- `docs/agent-guard.md:50` and the print rule in `design.md` claim more than the loop rule does (change request 1).
- `.claude` has no difference from `origin/main`. Tracked script copies are byte-equal to `core/scripts`.

### Phase 2: Code Review — PASS
Gate: `nice -n 19 npm test` exit 0, 3877 of 3877, and every shell suite passed. Output: `.concertino/scratch/CON-261/logs/eval5b.txt` in the main checkout.

- **The change request of evaluation-5 is fixed.** All seven commands are allowed, and so are my variants: child output over several lines, `Popen` as a context manager, `for await`, docstrings.
- **No regression in the older probe sets.** Six sets, compared with all three earlier commits: no new leak and no new false refusal.
- **The earlier refusals stay.** Every sample of evaluation-3 and evaluation-4 that must be refused is refused. Direct dumps and env-file reads are refused.
- **The new refuse tests can fail.** Switching off the loop rule fails 11 of them. Letting every name count as handed on fails 11. Reading `#` and `//` inside strings as comments fails the 2 tests written for that.
- **The red evidence is genuine.** The current tests against the sources of 9e5e636 fail on the same 22 commands as `red.txt`. The test numbers are 4 higher, because refuse tests were added after the red run.

**The executor's comment handling**

It can only skip a loop, so it adds no refusal.
- Right: a URL in a quoted string, a `#` in a quoted string, floor division on an earlier line, a comment after code, a shebang line.
- Wrong: a `#` or `//` that is not a comment, on the same line before the loop. These dumps were refused at 9e5e636 and are allowed now:
  - ``const u = `http://a/b`; for (const [k,v] of Object.entries(env)) console.log(k, v);``
  - the same loop after a private field `#p = 1;`, after the regular expression `/#/`, or after `/* # */`
  - `n = 7 // 2; [print(k, v) for k, v in env.items()]`

**Multi-line headers**

A comprehension over several lines is not followed now, and was at all three earlier commits: `rows = [`, `(k, v)`, `for k, v in env.items()`, `]`, then `print(rows)`. A statement header over several lines, `for k, v in sorted(` then `env.items()` then `):`, is not followed at any of the four commits.

All of these are gaps in following a held variable. Under the stop rule they are written into the docs and do not reopen the work.

### Phase 3: UI Review — N/A

### Overall: FAIL (docs only)

### Change Requests

1. **Make the loop paragraph true and name the known limits.** Two sentences in `docs/agent-guard.md:50` are wrong:
   - "A loop whose expression names the variable ... is refused." It is not in the cases above.
   - "A `for` inside a comment or a string is not a loop." A `/* */` comment is read as code: `/* for each child in the env: run */` before an ordinary `spawnSync('x', [], {env})` is refused. It was allowed at 6256796 and 68e6560. The wording needed for this is rare, so the docs line is enough.

   Replace the bullet with:

   > - A loop whose expression names the variable (`for k in env`, `for k, v in sorted(env.items())`, `for (const k of Object.keys(env))`) is refused. A loop over other data is not, and neither is a loop over the output of a child that gets the variable as its `env`. A `for` in a string, or after a `#` or `//` comment mark on its line, is not read as a loop.
   > - Known limits of the loop rule: a loop or comprehension without round brackets whose header or closing bracket is on a later line is not followed. A loop that stands after a `#` or `//` that is not a comment (floor division, a template literal with a URL, a private field, a regular expression) is not followed. A `/* */` comment that reads like a loop over the variable is taken as code and can be refused.

   In `design.md`, print rule, change "or the `for` sits in a comment or a string" to "or the `for` sits in a string or after a `#` or `//` on its line (a `/* */` comment is read as code)".

This is the only thing between this and a PASS. The stop rule asks for the known-limit text in any case. With exactly this text, the re-check is reading the diff and the gate.

### Non-blocking Suggestions
- `for t, e in [('a', {**env,'A':'1'})]: ...` is refused, because the loop expression names the variable. It was allowed at 6256796 and refused at 68e6560. The docs sentence covers it.
- The pull request text must also say that following a variable is a best effort, as the stop rule requires. I did not see that text.
- `for k in ['HOME','PORT']: print(k, e.get(k))`, environment held in another object, and the filtered copy are as in evaluation-5, and documented.

### Critical Path
Apply the docs and design text above. No code, test or design decision is open.
