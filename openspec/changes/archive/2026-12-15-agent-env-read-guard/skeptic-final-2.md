## Skeptic Report — final gate (round 2, skeptic-final-2.md)

Reviewed commit: f321b97b2c92ea08b00cc20a41d8c60f79e4b8cc. Probes and inputs are in
`.concertino/scratch/CON-261/skeptic2/` of the main checkout. I treated the evaluator reports as claims.

### What I verified (with evidence)

- **Round 1 change request is fixed.** All eight bare names are masked in 29 forms (plain, export, quoted,
  diff, grep prefix, table, JSON, arrow, shell): 232 of 232. `docs/agent-guard.md` now says "do not end in",
  which matches the code. With the three sources put back to 3924af4 in a scratch copy, 19 of the new tests
  fail; `evidence/red.txt` holds the matching red output.
- **Gate.** `nice -n 19 npm test` exits 0: 3933 of 3933 node tests, 2187 shell checks ok, no failure line.
  Output: `.concertino/scratch/CON-261/logs/skeptic2.txt`. Run as one background process, no other suite
  beside it.
- **Leaks by ordinary shapes (A1, A4, B1, C3).** 241 new commands that should be refused, judged against an
  invented tree. 234 refused. The 7 misses are rare: note 1. Read, Grep and Monitor payloads behave as the
  spec says, and bad payloads are refused.
- **False refusals (B3, D-1).** 86 ordinary delivery commands, as skeptic and as executor: none refused.
  20886 code blocks and spans from 1606 tracked markdown files, run as the executor: 99 refused. I read
  all 99: recursive greps over a tree with an env file, real dumps, and text that is not a command. No
  command that a role prompt orders is refused.
- **The new `ps` rule.** About 70 forms. Values of `-o`, `-p`, `-C`, `-u`, `--sort`, `--pid` and BSD `o` are
  not taken for option clusters. Two rare false refusals: note 2.
- **Sync (D-4).** Temp project, three harnesses, tab-indented settings with foreign hooks and an empty
  foreign group. Foreign entries kept, second sync byte-identical, `diff` reports 0 changed, `doctor`
  reports each harness. The rendered Claude Code and Codex commands, run as rendered, refuse with exit 2.
  Disabling gives back the original object and removes the Codex file and the plugin. The round 1 edge
  fault is fixed: a foreign `{"hooks":{}}` stays byte for byte. This repo's tracked settings are unchanged.
- **Masked evidence still works in the tools that parse it.** `assert-phase.sh setup` accepts a masked
  `premise-validation.md`; its only FAIL was the env file my temp project does not have.
  `check-constraints-carryover.sh` gives OK on the originals and on masked copies of `tasks.md` and
  `workflow-state.md`, whose JSON fields still parse. Over 2106 tracked text files, masking changes 13, all
  inside a value, and breaks no JSON and no line count.
- **persist-evidence.sh.** The relayed claim does not hold on this commit. With `cp`, `chmod` and `touch`
  slowed, the destination keeps its old content mid-run and no raw value is anywhere under the evidence
  directory. A failed `cp`, `chmod` or `touch` prints FAIL and keeps the old copy. INT and TERM leave the old
  copy and no staged file. A missing redactor prints FAIL. A `--no-clobber` retry succeeds, and mtime is kept.
- **Docs.** I ran the refused and not-refused examples of `docs/agent-guard.md`. They hold, apart from the
  loose wording in note 3. The page says plainly that following a variable is a best effort and that the
  env-file and direct-dump rules are the real protection.
- **Prompt rule (A2, C1, C2).** Present in all five rendered roles on the three harnesses, with the route
  sentence, and in the fleet-driver skill.

Not run: a kill line and two parent-pid `ps` lookups in my allow list. A hook on my own session refused the
command that held them as data, so I left those cases out. The repo's tests cover `ps --ppid 12 -o etime=`.

### Verdict: CONFIRM

### Non-blocking notes

1. **Misses that the docs do not list (LOW).** `npm run env` and `npx env`, `php` with `getenv()`, `deno eval`
   with `Deno.env.toObject()`, and a command string given to `su -c`, `script -c` or `tmux new`. `npm run env`
   is the one worth a rule, since it is a built-in npm command that prints the environment. `ps -ostat e`
   also passes, because an attached `-o` value that ends in a value letter skips the next word.
2. **`ps --User postgres` and `ps --Group postgres` are refused (LOW).** The two options are missing from
   `PS_LONG_VALUE` in `core/scripts/lib/guard-shell.cjs`.
3. **Two loose sentences in `docs/agent-guard.md` (LOW).** Text piped into a shell is listed as missed "when
   the text is built at run time", but `echo 'cat backend/.env' | bash` is missed too: drop the condition.
   `! -name '.env*'` is called an allowed filter, but it does not leave out `.concertino.env`, so in a
   Concertino project that `find` is still refused: name `*.env` as well.
4. **Redaction (LOW).** A name with a leading underscore (`_TOKEN=`) is not masked and not listed. A URL with a
   port and an `@` in its query (`https://h:8080?x=a@b`) is masked as if it held a password. Many secrets on
   one very long line take quadratic time: 2.5 s for 50,000 on a 450 KB line.
5. **The pull request text (required by the stop rule).** It does not exist yet. It must say that following a
   held variable is a best effort, and that the env-file and direct-dump rules are the real protection.
