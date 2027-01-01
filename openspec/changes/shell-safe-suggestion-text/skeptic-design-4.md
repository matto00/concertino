## Skeptic Report — design gate (round 4, skeptic-design-4.md)

### What I verified (with evidence)
- `prior-reports.sh` printed `READY count=3` (rounds 1 to 3), all read in full. HEAD is `7df3edb4573202a9516f1a73065450617b6ce949`; the tree holds only the untracked change directory and `test/command-free-text.test.js`.
- Read `ticket.md`, proposal, design, tasks, the spec delta and the test.
- Ran `node --test test/command-free-text.test.js` (that file only): 5 tests, 2 pass, 3 fail, exit 1. The lint collected over 1000 pieces of code and lists 21 violations. Each of the 21 is a place in design "Places checked" that this change edits. The behaviour test fails because the marker ran.
- Probed the collector in memory, without changing the tree: added a quoted placeholder before the end of each shell fence, and in a new inline span between paragraphs, in the rendered prompts.
- Reproduced at source level: inserting `` `scripts/concertino/emit-event.sh note note="<what happened>"` `` as its own paragraph under "### A verdict counts only with its record" in `core/roles/orchestrator.md`, then rendering and running `violations()`, reports **nothing**. The same insertion in `core/roles/executor.md` is reported, so the probe can see a hit.

### Stated selection criterion
"One mechanism that works for every consumer (`triage-followup.sh`, `emit-event.sh`, `gather-escalation-context.sh`, `squash-branch.sh`, `stack.sh`, `fixtures.sh`, `concertino answer|ask|rule`) with no change to any of them." (design.md, D1)

### Prior change requests
- skeptic-design-1.md #1, argument "`options=` is missing from Places checked": "Add `options=` to the table with its treatment (file form, or a stated rule that only fixed tokens may be typed and any other option text goes through a file), apply it at the examples" — RESOLVED (D1a; the `options=` table row; task 2.1).
- skeptic-design-1.md #1, argument "the planned test cannot see it": "say how the test catches a new free-text value in that position (for example by requiring a placeholder or a `"$(cat ...)"` form there, or by listing the literal gate tokens it accepts)" — RESOLVED (the three example calls are pinned by the fifth test; D4 says new unquoted wording is not caught, and the ticket's third Done-when asks only for the double-quoted case).
- skeptic-design-1.md #2, argument "corpus misses `ticket-command.js`": "Include that text (lint the rendered output, or add the source)." — RESOLVED (`prompts()` adds `ticketBody` for each provider, with and without the policy).
- skeptic-design-1.md #2, argument "exemption by name": "The exemption must be tied to that quoting (single-quoted only, or an exact listed command)" — RESOLVED (single quotes are not flagged; `EXEMPT` entries are exact command strings; `title`, `words` and `name` are not on `FIXED`).
- skeptic-design-2.md #1: "exempt them in the test by exact command line, not by placeholder name, with CON-353 named beside the exemption so that ticket removes it." — RESOLVED (the first three `EXEMPT` entries, with the CON-353 comment; an entry that matches nothing fails).
- skeptic-design-2.md #2, argument "collector misses key-first spans": "State that the collector also takes any inline code span holding a free-text key assignment" — RESOLVED (every inline span is collected; the `question="... '<description>'?"` span is in the run's list).
- skeptic-design-2.md #2, argument "event-kind form": "list the event-kind form if it counts as a command" — RESOLVED (no command list any more).
- skeptic-design-3.md #1: "State the rule in D4: for example, a `key=` with an empty value (bare or `""`) names the key and passes, and the literal values the instructions themselves use ... are listed" — RESOLVED (D4 now flags only placeholders inside double quotes; none of the prose mentions round 3 listed appears in the run).

### Criterion drift
The D1 criterion is unchanged. D4's test rule is narrower than in rounds 1 to 3. I rule it a refinement: it is the ticket's third Done-when as written, the limit is stated in D4, and every prior argument is answered under it.

### Verdict: REFUTE

### Change Requests

1. **The test is blind to part of the orchestrator role, so a place added there does not fail it (third Done-when; D4 "every shell fence and every inline code span").** `core/roles/orchestrator.md:899` inserts `{{block:specArtifacts}}` in the middle of a sentence. The rendered block ends with a fence, so the output holds the line "``` — this design ticket never" (rendered linear orchestrator, line 944). `codeOf()` closes a fence only on a line with nothing but the ticks (and a language), so it stays inside that fence and mis-reads what follows. In my probe, a quoted placeholder in an inline span was missed at 9 paragraph positions from about rendered line 987 on, including the section "A verdict counts only with its record". The planned edits of task 2.1 do not touch line 899, so the test would go green with this hole. Fix both halves and state it in D4 or the tasks:
   - Reword line 899 (task 2.1) so the block is not followed by text on the fence's closing line.
   - Make the test fail on that shape: a line inside an open fence that starts with the closing ticks and then has other text is a violation (or is treated as the close). Without this the hole can return unseen. The mutation test appends only at the end of the evaluator role, which cannot detect it; adding a case that injects in the middle of the orchestrator role would.

### Non-blocking notes
- The fifth test requires exactly 3 matches of `question="$(cat "<question-file>")"`. The triage step 4 span (`question="How should this suggested follow-up ..."`, around line 1255) is a fourth place the table sends to the file form. Writing it the same way makes the count 4; decide the wording, or set the count to match.
- Untagged report templates are read as shell, and an apostrophe in their prose opens a quote that hides the rest of that block (auditor, evaluator, executor, skeptic, driver skill). Those blocks are not commands. Every other shell fence detected an injected placeholder.
