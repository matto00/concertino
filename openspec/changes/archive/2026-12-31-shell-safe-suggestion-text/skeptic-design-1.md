## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- `prior-reports.sh` printed `READY count=0`. HEAD is `7df3edb4573202a9516f1a73065450617b6ce949`; the only change is the untracked change directory.
- Read `ticket.md`, proposal, design, tasks and the spec delta, and the ticket in Linear: the acceptance criteria match; no comments.
- `core/scripts/triage-followup.sh`: it takes `key=value` arguments, expands `${DESCRIPTION}` once in a heredoc, and writes `TRIAGE_JSON:` as its last line. D3 (all but the last line is context, the last line is JSON) holds, including the empty-output case.
- `core/roles/orchestrator.md` triage block: `description=`, `files=` in double quotes and the two `grep`/`sed` lines are as the design describes.
- Command and placeholder search over `core/roles`, `core/laws`, `core/commands`, `adapters`, `skills`, `lib/cli/render.js` and `lib/cli/ticket-command.js`.
- `lib/cli/emit.js` lines 17 and 80-82: the ticket command is emitted from `lib/cli/ticket-command.js`, not through `render.js`.

### Stated selection criterion
"One mechanism that works for every consumer (`triage-followup.sh`, `emit-event.sh`, `gather-escalation-context.sh`, `squash-branch.sh`, `stack.sh`, `fixtures.sh`, `concertino answer|ask|rule`) with no change to any of them." (design.md, D1)

### Verdict: REFUTE

### Change Requests

1. **Top-level `options=` is missing from "Places checked", and the planned test cannot see it.** In `core/roles/orchestrator.md` ("How to raise one") the three example calls write `options=approve,deny` unquoted (about lines 2094, 2109, 2154). The agent replaces that value with its own options for the escalation at hand, and those can come from a reviewer: evaluator, executor, skeptic and auditor escalation reports carry an `Options: <comma-separated, or "free-form">` line. Unquoted text is as open to `$(...)` and backticks as double-quoted text, and the literal example holds no `<placeholder>`, so the D4 lint passes it. The `sub_questions=` row covers only the multi-part form. Add `options=` to the table with its treatment (file form, or a stated rule that only fixed tokens may be typed and any other option text goes through a file), apply it at the examples, and say how the test catches a new free-text value in that position (for example by requiring a placeholder or a `"$(cat ...)"` form there, or by listing the literal gate tokens it accepts).

2. **D4's test corpus and safe list do not fit `lib/cli/ticket-command.js`.** D4 names `core/roles`, `core/laws`, `core/commands`, `adapters/claude-code`, `skills` and the text `render.js` inserts. The `/concertino-ticket` command's shell commands (`gh issue create --title '<title>' ...`, `gh issue list --search '<words>'`, `labels='<JSON array ...>'`) live in `ticket-command.js` and are emitted by `emit.js`, so a new `key="<text>"` added there would not fail any test, which misses the third acceptance criterion for a place the table itself lists. Include that text (lint the rendered output, or add the source). Also say how the existing safe forms there and in `render.js` pass: they rest on single quoting with escaping or a restricted alphabet, not on a fixed shape. The exemption must be tied to that quoting (single-quoted only, or an exact listed command), because putting `title`, `words` or `name` on a by-name safe list would let `title="<title>"` in double quotes pass anywhere.

### Non-blocking notes
- At least one command in the orchestrator role is an inline code span that wraps over two lines (`concertino ask <escalation_id> --question "<wording>"` / `--option ...`, about line 2399). The lint should collect wrapped spans, and should assert a minimum number of command lines examined so it cannot pass on an empty collection.
- `"<branch>"` is a slug the agent makes from the ticket title, under a project's own naming rule where one is configured. It is on the "fixed shape" row; one sentence in the rule section saying a branch or change name holds only letters, digits, `-`, `_`, `/` and `.` would make that true.
- The fields of `gather-escalation-context.sh` in `ticket-drafting-escalation.md` are a bullet list, not a command, so the lint cannot guard them. The risk section covers prose in general; this is one such case.
