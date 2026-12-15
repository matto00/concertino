## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Tickets CON-261, CON-286 and CON-247 fetched from Linear. `ticket.md` carries all their criteria, and the design's map covers each one.
- Claude Code docs (`cc.md`): settings hooks fire in subagents with `agent_type` (279, 790-795). Exit 2 blocks. Other failures and timeouts do not block without `onFailure: "block"` (945, 979). A matcher of letters and `|` is an exact list (306). The design reads these correctly, with one miss (change request 1).
- Codex docs: `.codex/hooks.json`, `Bash` also covers unified exec, exit 2 with stderr (807), no agent type in the PreToolUse fields, trust bound to the hook's hash. All as the design says.
- OpenCode docs: the combined `server()` and `setup()` default export exists (`ocserver.md` 1969-1997); throwing blocks.
- Live code: `readSettingsJson` (`lib/cli/emit.js:36`) does turn malformed JSON into `{}`, and the mergers then overwrite the file. D7's fix is needed, and the merge and removal rules are sound for a tracked settings file. `write()` is what records a rendered path, so "record although unchanged" needs `noteRendered`, which exists. `copyAssets` copies `core/scripts` recursively, so `.cjs` and `lib/` files ship. `persist-evidence.sh:162` is the only evidence copy in `core/scripts`.
- Walk bounds, measured by names only: helio root 81,404 entries at depth 6 in 137 ms. Breadth first meets `backend/.env` at entry 5,560, inside the 20,000 bound.
- `find . -type f | xargs grep X` prints a `.env` line (reproduced with an invented value in a temp directory).

### Verdict: REFUTE

The shape is right: one tokenizing guard, merge by handler, the fail-open and fail-closed split, redaction at the one copy point. Five gaps need text in the design, and tests.

### Change Requests
1. **D6 and the spec's "fails closed" requirement: do not refuse a Monitor call that has no command.** The matcher is `Bash|Monitor|...`, and D6 refuses `Monitor` when its main field is missing. Monitor also has a WebSocket form (`ws`, no `command`). `cc.md` 418 says a plain `Bash` matcher skips that form; naming Monitor in the matcher makes the hook receive it. Every WebSocket watch would be refused. Allow Monitor with no `command` (refuse only a non-string one), or drop Monitor from the matcher and state the v2.1.314 minimum. Fix the spec sentence and add a test.

2. **D3 and D2: say which directory relative paths resolve against.** The recursive-search walk and the symlink check need a base, and none is given. Concertino subagents have their cwd reset between calls, so the normal form is `cd /abs/worktree && grep -rn DATABASE_URL backend`. Resolved against the hook process's directory, that walks the wrong tree and allows the leak the rule exists for. Specify: start from the payload's `cwd`; follow literal `cd DIR` within the command (and `git -C` where relevant); a recursive grep with no operand means the current directory; say what happens when the directory holds a variable (substitute a literal assignment from the same command, otherwise allow and list it as a limit). Test the `cd ... &&` form.

3. **D3: remove four false refusals of common commands.** Add each as an allowed test.
   - `git grep -n '\.env'` and `git grep .env -- docs`. `git` is allowed only for six subcommands, and the search-pattern exemption names `grep egrep fgrep rg ag`, not `git grep`. The refusal text itself sends agents to `git grep`.
   - Prose arguments to programs outside the list: `gh pr create --title "Guard reads of backend/.env"`, `gh issue comment --body "..."`, `emit-event.sh ... reason="cat backend/.env refused"`. The last `/` segment of the title is `.env`, so it counts as a path. Concertino does this on every delivery. For instance, treat a word containing whitespace as text unless the program is a shell or interpreter, or the whole word resolves to an existing file.
   - `jq .env package.json`, `jq -r .env .claude/settings.json`, `yq .env`, `gh ... --jq .env`. The first operand is a filter, as with `sed` and `awk`.
   - `*` and `**/*`, in shell words and in the Grep tool's `glob`. "A glob whose basename could match a protected name" reads either way for `cat src/*`, `prettier --check *` or `glob: "**/*"`. State that a bare `*` does not count and that `.env*`, `.e*` and `*.env` do.

4. **D3 refuses a step the evaluator's own prompt orders.** `core/roles/evaluator.md:149-157` (slow runs, clean-worktree gate re-run) tells the evaluator to populate `.env` in the throwaway worktree. `cp backend/.env /tmp/x/backend/.env` has a protected source, so it is refused and the role is told to park. Either allow `cp`/`install`/`rsync` when the destination's last segment is itself protected (nothing is printed and the copy stays guarded), or change that prompt step to a sanctioned script. A copy to an unprotected name stays refused. A copy into a directory (`cp backend/.env /tmp/x/backend/`) needs a stated answer. Test it.

5. **Risks: common shapes neither caught nor listed.** Catch each, or name it in the design's limits list and `docs/agent-guard.md`:
   - `find . -type f | xargs grep DATABASE_URL` and `find . -exec grep DATABASE_URL {} +`. No protected name appears, so every rule allows them, yet this is the same search as the `grep -r` the design does catch. Applying the same walk would be natural.
   - The Grep tool with a directory `path`, or no path, where an env file is there and not gitignored. D4 judges only `path` and `glob`. State the reliance on ignore rules, or use the walk.
   - `docker compose config`, which prints values interpolated from `.env` without naming it.

### Non-blocking notes
- Walk breadth first. Depth first can spend the 20,000 entries on an early large directory and then allow.
- OpenCode: V2 reads the default export's `id`, so the plugin needs one; D7 does not mention it. The V1 object form is documented for `1.18.29`, and older V1 releases may expect a function, so state a minimum. Say what the in-place rule does on OpenCode: D7 sets `allow` for Codex and is silent here.
- Flag clusters: stop at a flag that takes an argument. `ruby -Ilib`, `perl -MTime::HiRes` and `sed -es/i/x/` all hold an `i` and are not in-place edits.
- The exclusion exemption covers `--exclude=.env` but not `--exclude .env` (rsync, grep, tar) or `tree -I .env`.
- The tokenizer must skip `#` comments, or an apostrophe in one triggers the parse fallback.
- `docker compose --env-file .env up` and `node --env-file=.env` are refused. That fits A1's "any command reading", but document it, since it will surprise consuming repos.
- Rewriting a hand-formatted tracked `settings.json` at two spaces makes a noisy diff on first sync. Detecting the indent is cheap.
- `computeInstrumentationManifest` hashes only `.sh`, so a locally patched guard is invisible to it.
- Editing an env file with the Edit tool can echo lines back. It needs an earlier Read, so the risk is low; worth a line in the limits.
- I could not confirm the Grep tool's hidden-file flags from the installed binary, so change request 5 asks for a statement, not a fix.
