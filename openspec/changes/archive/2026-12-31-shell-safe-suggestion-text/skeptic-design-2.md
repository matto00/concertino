## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- `prior-reports.sh` printed `READY count=1` (`skeptic-design-1.md`), read in full. HEAD is `7df3edb4573202a9516f1a73065450617b6ce949`; the only change in the tree is the untracked change directory.
- Read `ticket.md`, proposal, design, tasks and the spec delta.
- `core/scripts/triage-followup.sh`: it prints `TRIAGE_JSON:` last, and the description reaches the context block unescaped, so D3 holds.
- `core/roles/orchestrator.md`: the triage block, the "How to raise one" example calls, the multi-part form, the gate-question and ruling sections, the squash and commit-wait steps.
- `lib/cli/render.js` (GitHub filing texts) and `lib/cli/ticket-command.js`, searched for quoted placeholders.
- CON-353 in Linear: status Backlog; it covers `--label "<name>"` in double quotes at those `render.js` lines.
- No test was run; nothing is implemented yet.

### Stated selection criterion
"One mechanism that works for every consumer (`triage-followup.sh`, `emit-event.sh`, `gather-escalation-context.sh`, `squash-branch.sh`, `stack.sh`, `fixtures.sh`, `concertino answer|ask|rule`) with no change to any of them." (design.md, D1)

### Prior change requests
- skeptic-design-1.md #1, argument "`options=` is missing from Places checked": "Add `options=` to the table with its treatment (file form, or a stated rule that only fixed tokens may be typed and any other option text goes through a file), apply it at the examples" — RESOLVED (D1a; the new table row; the three example calls become the file form).
- skeptic-design-1.md #1, argument "the planned test cannot see it": "say how the test catches a new free-text value in that position (for example by requiring a placeholder or a `"$(cat ...)"` form there, or by listing the literal gate tokens it accepts)" — RESOLVED (D4, third lint bullet: a free-text key holds only the file form, a variable, or for `options` a listed fixed value, so `options=yes,no` fails).
- skeptic-design-1.md #2, argument "corpus misses `ticket-command.js`": "Include that text (lint the rendered output, or add the source)." — RESOLVED (D4 first bullet: the rendered `/concertino-ticket` command for each provider, with and without the follow-up policy).
- skeptic-design-1.md #2, argument "exemption by name": "The exemption must be tied to that quoting (single-quoted only, or an exact listed command), because putting `title`, `words` or `name` on a by-name safe list would let `title="<title>"` in double quotes pass anywhere." — RESOLVED (D4 second bullet: single quotes only, "No by-name exemption"). Its effect on the label lines is change request 1.

### Criterion drift
Unchanged: the sentence in D1 is the one round 1 quoted.

### Verdict: REFUTE

### Change Requests

1. **D4's rule fails on text the plan says it leaves alone.** D4 says `name` passes "only inside single quotes; in double quotes or bare they fail. No by-name exemption", over the rendered roles with the follow-up policy. `lib/cli/render.js` renders `gh issue create ... --label "<name>" --label "<name>"` (line 396, a fenced block) and `gh issue edit "<number>" --add-label "<name>"` / `--remove-label "<name>"` (lines 410-411, a code span wrapped over lines), all in double quotes. "Places checked" says these are "CON-353, not changed", and no task edits them. So task 2.3 (test green) cannot be done as written. Decide one and say it in design, table and tasks:
   - fix the quoting at those lines here (the second acceptance criterion's "every other place" arguably covers it only for text from a reviewer, ticket or page, and label names come from config, so this is a scope choice; if taken, keep the comma/CSV handling CON-353 names), or
   - exempt them in the test by exact command line, not by placeholder name, with CON-353 named beside the exemption so that ticket removes it.

2. **The collector cannot see the shape that carries the suggestion into the escalation.** D4 collects fenced blocks, commands quoted in `lib/cli`, and "inline code spans that start with a command". The orchestrator writes some arguments as spans that start with the key itself: `` `question="How should this suggested follow-up be handled: '<description>'?"` `` (under "Triaging a suggested follow-up", step 4) is reviewer text in double quotes, and the table lists it as fixed to the file form. It starts with no command, so the lint would not fail on it today or if someone put it back, which misses the third acceptance criterion for one of the two places the ticket is about. `budget.grant role=orchestrator ... reason=<why>` is a second span of this kind (it starts with an event kind, not an executable). State that the collector also takes any inline code span holding a free-text key assignment (the keys of D4's third bullet), and list the event-kind form if it counts as a command.

### Non-blocking notes
- `core/roles/orchestrator.md` near line 95 holds the wrapped span `` `pgrep -f "<pattern>"` `` (a "never do this" example). A collector that takes wrapped spans will likely fail on it; reword it or list it as an exact exemption.
- D4's behaviour test runs the rendered triage block in a temporary repository; the block calls `scripts/concertino/triage-followup.sh` by relative path, so the test has to place the script there.
