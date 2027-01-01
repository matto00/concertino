## Context

Agents compose shell commands from the role instructions. Where an instruction shows `key="<text>"`, the agent types the text inside the quotes, and the shell expands backticks, `$(...)` and `$VAR` in it. The result of a command substitution or a variable is not scanned again.

## Goals / Non-Goals

**Goals:** no free text is typed into a command line by any shipped instruction; the scripts receive it unchanged; a test catches a new such place.

**Non-Goals:** label names (CON-353); enforcing this with a hook; changing script or CLI arguments.

## Decisions

**D1. Write the text to a file, pass `"$(cat "<text-file>")"`.** One mechanism that works for every consumer (`triage-followup.sh`, `emit-event.sh`, `gather-escalation-context.sh`, `squash-branch.sh`, `stack.sh`, `fixtures.sh`, `concertino ask|rule`) with no change to any of them. Old callers are unaffected: the arguments and their meaning are the same. `git commit` uses `-F <file>`, `gh pr create` uses `--body-file`.
- Each text gets its own new file, in a folder made with `mktemp -d` (outside the repository), so concurrent runs and later calls cannot read each other's text. The Write tool must have succeeded before the command runs.
- One limit, stated in the instructions: command substitution drops newlines at the very end of the file. Every other character arrives unchanged.
- Alternative rejected: `*_file=` arguments in each script and CLI command: new user-visible flags and nothing gained.
- Alternative rejected: a quoted heredoc. A line in the text can equal the delimiter.
- Alternative rejected: single quotes with escaping. The agent has to rewrite the text by hand, and one missed quote is the same fault.

**D1a. `options=`.** An option list is typed into the command only when it is one the instructions themselves name (`approve,deny`, the gate lists, `fold-in,standalone,discard` and so on). Any other option text, such as the `Options:` line of a sub-agent's escalation, goes in the file form. The example call under "How to raise one" becomes `options="$(cat "<options-file>")"`, with the rule saying a named list may be typed instead.

**D1b. Branch and change names** hold only letters, digits, `-`, `_`, `/` and `.`; the rule section says so, which is what makes them fixed-shape.

**D2. One section states the rule** (`core/roles/orchestrator.md`, "Free text in a command"); each place shows the form. The other files get the form itself or one short sentence, to keep merges with other work on the role files small.

**D3. The triage block reads the script's last line.** `triage-followup.sh` always prints `TRIAGE_JSON:` last. `TRIAGE_CONTEXT` becomes all lines but the last (`sed '$d'`) and `TRIAGE_JSON` the last line only. Today's `grep` would remove, and `sed` would pick up, any description line that starts `TRIAGE_JSON:`.

**D4. Test (`test/command-free-text.test.js`).** One rule, the ticket's third point: **no `<placeholder>` of wording between double quotes in a shipped prompt.** It replaces the collector of rounds 1 to 4, which had to tell commands from prose and grew a special case or a blind spot each round.
- Corpus: `core/roles`, `core/laws`, `adapters/claude-code` and the driver skill, rendered for each ticket provider with and without the follow-up policy (so the text `render.js` inserts is covered), plus the rendered `/concertino-ticket` command.
- No reading of code fences or code spans. A placeholder counts when an odd number of double quotes stands before it in its paragraph; `$(` starts its own count, as in a shell. Default deny: it fails unless its name is on the fixed-shape list (paths, ids, SHAs, slugs, numbers) or ends in `file`. A value written as a bare ellipsis, `="..."` or `="…"`, fails too.
- A paragraph that leaves a double quote open fails too, so a stray quote cannot flip the count and hide a later command.
- Exemptions are exact lines with what each is (tool-call JSON, an error message, a report template, a list-file format): none is a shell command. One that matches nothing fails.
- Named fix of round 4: the line that rendered text after a closing fence is reworded, and a rendered line that closes a fence and goes on with more text fails.
- A case adds a quoted placeholder after every paragraph of the orchestrator role in turn, and each is found.
- Behaviour: run the rendered orchestrator's triage block in a temporary repository, with `WORKTREE_PATH` set to it (never a real worktree) and `triage-followup.sh` copied in; hostile text in files must arrive unchanged and a marker command must not run.
- Pinned: the "How to raise one" call reads `question=` and `options=` from files.
- **Not caught by the test:** wording typed unquoted or between single quotes in a new place (the ticket asks for the double-quoted case). Between double quotes: literal sample wording with no `<placeholder>` (`--hold "why"`), an ellipsis not written straight after `=` (`--reason "..."`) or with other text beside it, and a placeholder that starts with a space or holds `<`, `>` or `"`.
- Proven red on the unchanged tree. Every place that run lists is one in the table below that this change edits.

## Places checked

| Place | Text | Result |
| --- | --- | --- |
| orchestrator, triage script `description=`, `files=` | reviewer suggestion, paths it names | file form |
| orchestrator, `TRIAGE_CONTEXT` / `TRIAGE_JSON` | script output holding the suggestion | D3 |
| orchestrator, escalation `question=` (the triage step and "How to raise one"), `sub_questions=` | agent wording that quotes reviewers or tickets | file form |
| orchestrator, a sub-agent's question, options and context relayed by it | the sub-agent's text | file form, D1a |
| orchestrator, `undo=` (marked choices) | agent or sub-agent wording | file form |
| orchestrator and `ticket-drafting-escalation.md`, `gather-escalation-context.sh` fields | ticket claims, command output, change requests, draft excerpts | file form |
| `concertino ask --question`/`--option` (orchestrator, launch command text, driver skill) | agent wording that quotes others | file form |
| `concertino rule --reason` (launch command text, driver skill) | driver wording | file form |
| `concertino rule <id> <option>`, `ask --show` | a fixed option token, an id | safe: fixed shape |
| orchestrator, `budget.grant reason=`, spawn and resume `reason=`, `pr label=` | agent wording | file form |
| orchestrator, `squash-branch.sh` message, archive commit, PR title and body, `stack.sh offer` title | ticket title and summary | file form |
| orchestrator, `premise-validation.md` heredoc (found while building) | ticket claims | written with the Write tool, then copied in the same invocation as the persist call |
| orchestrator, `note msg=`; driver skill, `queue set --hold` (found while building) | agent wording that quotes others | file form |
| executor, commit message | ticket text, reviewer change requests | `git commit -F` |
| `render.js` fixture block, `fixtures.sh record` note | agent wording about data rows | file form |
| `context="$CONTEXT"`, `"triage=$TRIAGE_JSON"` | variables | safe: a variable's value is not expanded again |
| ticket filing (`ticket-command.js`, `ticket.md`) | title, body, search words | safe already (CON-332): body from a file, title single-quoted with escaping, search words restricted |
| `labels='<JSON>'`, `--label '<name>'` | label names | CON-353, not changed |
| tool inputs (Linear JSON, the driver's `Agent(…)` call) | ticket text | not a shell line |
| ticket ids, SHAs, ports, branch and change names, report and artifact paths, enums | tokens with a fixed shape | safe; on the test's list |
| evaluator, skeptic, auditor `verdict` events; driver skill `run.end` line | enums, ids, paths | no free text |

## Risks / Trade-offs

- [An agent ignores the form] → the same kind of risk as any role instruction; no hook is added.
- [The test cannot see an instruction that names a command only in prose] → the places above that are prose (PR title, commit message) say the form in words.
