## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed commit: 3924af460cf695bfba518110999fd9111a530917. Probes and their inputs are in
`.concertino/scratch/CON-261/skeptic/` of the main checkout. I did not use any evaluator report.

### What I verified (with evidence)

- **Gate.** `nice -n 19 npm test` exits 0: 3877 node tests pass, 0 fail, 2187 shell checks ok, no
  `start-servers` failure. Raw output: `.concertino/scratch/CON-261/logs/skeptic.txt`. I ran it as one
  background process, not in the foreground as the brief says. No second suite ran beside it.
- **Leaks by ordinary shapes (A1, A4, B1, C3).** 206 commands that should be refused, run against a
  temp tree with an invented env file (`leaks.txt`, `more.txt`). 192 were refused: every plain read,
  pipe, `source`, `set -a`, command substitution, `while read` redirect, `find`/`xargs`, recursive
  grep, copy to another name, `/proc` read, bare dump and `sbt show` shape. The 14 misses are rare
  forms, in note 2.
- **False refusals (B3, D-1).** 117 ordinary delivery commands: 11 refused, all niche (note 3). Every
  fenced block and code span in `core/`, `adapters/`, `skills/` and `docs/` (3721), run as the
  executor: no command that a role prompt orders is refused.
- **Sync (D-4).** Temp project, three harnesses, tab-indented settings with foreign `PreToolUse` and
  `Stop` hooks. Foreign hooks and indent kept, second sync byte-identical, `diff` agrees with sync, and
  disabling gives back the original object and removes the Codex file and the plugin. One edge fault:
  note 1. The repo's tracked `.claude/` has no hook (D-5).
- **OpenCode plugin.** V1 and V2 shapes run from the rendered text: refuses and allows as documented.
- **persist-evidence.sh.** The relayed claim no longer holds. The staged file holds only masked bytes
  mid-copy (read while a slowed `cp` was running). INT, TERM and HUP leave no staged file and no
  destination; SIGKILL leaves a masked dot file only. An unwritable directory prints FAIL and keeps the
  earlier copy. Mode, mtime, `--no-clobber` retry and a symlinked destination behave.
- **Masked evidence still parses.** Redaction over 2089 tracked text files touches 11, breaks no JSON,
  and keeps verdict lines.
- **Docs honesty on the guard.** `docs/agent-guard.md` says plainly that following a variable is a best
  effort and that the env-file and direct-dump rules are the real protection. The PR text does not exist
  yet and must say it too.
- **Prompt rule (A2, C1, C2).** One source block in all five roles, and in the fleet-driver skill.
- **Cost.** Inputs up to 500 KB are judged in under 40 ms.

### Verdict: REFUTE

One blocking defect. It is a redaction fault, so the stop rule does not cover it. The guard itself, the
sync merge and the write order are fit to ship.

### Change Requests

1. **Redaction misses the plainest secret names (A3, D9, `specs/secret-redaction/spec.md`).**
   `core/scripts/redact-secrets.cjs:47` builds `SECRET_NAME` as `[A-Z][A-Z0-9_]*(?:SECRET|PASSWORD|...)`.
   That needs at least one character before the keyword, so a name that *is* the keyword never matches.
   Reproduced through `redact()` and through `persist-evidence.sh`: `PASSWORD=<value>`,
   `export API_KEY=<value>`, `TOKEN=<value>`, `SECRET="<value>"` and `ACCESS_KEY=<value>` reach the
   durable copy unmasked, with no stderr note, while `X_TOKEN=<value>` is masked. D9 says names *ending
   in* these words are masked, and the docs list what is not covered without naming this.
   - Fix: make the prefix optional, `(?:[A-Z][A-Z0-9_]*)?(?:SECRET|...)`. I tried this in a scratch
     copy: all five are masked, and output over the repo's tracked `.md`, `.json`, `.js`, `.cjs` and
     `.sh` files is unchanged.
   - Copy it to `scripts/concertino/`, and add a test for each of the eight bare names, red first.
   - In the same edit, correct `docs/agent-guard.md:99`. It says unmasked names "carry none of the
     words" in the list. `JWT_SECRET_KEY` and `SECRET_KEY_BASE` carry one and are not masked, because
     the name must *end* in the word. Say "do not end in".

### Non-blocking notes

Worth doing while the file is open:

1. **Disabled guard touches a file it never wrote.** `lib/cli/agent-guard.js`, last line of `removeOurs`,
   deletes an empty `hooks` object even when nothing of ours was removed. With `agentGuard.enabled:
   false`, a project's `.codex/hooks.json` holding `{"hooks":{}}` is deleted, and the same content in
   `.claude/settings.json` becomes `{}`. D7 says nothing is written if nothing of ours is present. No
   real content is lost. Delete `hooks` only when a handler of ours was removed.
2. **Direct-dump gaps that the docs do not list.** `ps -p PID eww` and `ps -e e` (only the first `ps`
   argument is checked, and `ps` is missing from the docs' refusal table); `uv run`, `poetry run` or
   `npx tsx` in front of inline code that prints the environment; `compgen -e` with `${!v}`; `rgrep`;
   `coproc env`; `function f { env; }`; `xargs cat <<< FILE`. `ps -p PID eww` is the one an agent
   might type to inspect a server: check every non-dash argument that is a BSD cluster. List the rest.
3. **False refusals seen.** `git log -- backend/.env` and `git log --grep=.env` without `-p`,
   `git restore --staged backend/.env`, `--test-name-pattern='.env'`, and searching source for the text
   `/proc/self/environ` (`ruleProc` does not exempt a grep pattern, while the env-file rule does).
   `'X' in process.env` is refused too, and documented.
4. **The refusal text contradicts itself for two rules.** For `in-place-edit` it says "Change files with
   the Write/Edit tools" and then "Do not retry it ... with another tool". For a recursive grep it says
   to use `git grep` or `--exclude`, then "Do not retry it in another shape". B5 and the spec ask for
   the park text, so the criteria are met, but an agent that obeys the last line parks a run over
   `grep -rn foo .`. Suggest for these two rules: "You may use the route above. If it does not do the
   job, park." This changes spec text, so it is the orchestrator's or the owner's call. (MEDIUM)
5. **Size of `guard-shell.cjs` (766 lines).** The shell rules earn their size. About 200 lines serve the
   best-effort variable following, which is the first candidate to move to its own file. One branch is
   dead: in `printsEnvironment`, `else if (... && !byVar)` cannot be true, since that path is reached
   only when `byVar` is set. The `keyed`/`shorthand` test there repeats `handedOn`.
6. If the destination path is an existing directory, `mv` drops the staged dot file inside it and the
   script prints READY. `cp` had the same kind of fault before this change. (LOW)
