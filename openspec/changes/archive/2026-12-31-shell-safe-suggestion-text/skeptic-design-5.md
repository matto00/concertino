## Skeptic Report — design gate (round 5, skeptic-design-5.md)

### What I verified (with evidence)
- `prior-reports.sh` printed `READY count=4`; all four reports read in full. HEAD is `b151e2b025c39784ba9595f6276c01778294cb31`; the tree holds only the untracked change directory and `test/command-free-text.test.js`.
- Read `ticket.md`, proposal, design, tasks, the spec delta and the test.
- Ran `test/command-free-text.test.js` alone: 7 tests, 1 passes, 6 fail. Test 2 lists 24 violations (design "Places checked" covers each, and this change edits it). Test 4 reports the one `— this design ticket never` line. Tests 6 and 7 fail because the old form is still there. Test 1 fails for a reason no instruction edit can change (request 1). Test 3 reports the squash block, which task 2.1 rewrites.
- Probed `quotedPlaceholders` in memory: it finds `note="<what happened>"` (control) and returns nothing for the same placeholder wrapped over two lines (request 2).
- Searched the merged roles, laws, commands, the driver skill and `render.js` for free-text key assignments, text flags and script calls. I found no shell place that the table lacks.

### Stated selection criterion
"One mechanism that works for every consumer (`triage-followup.sh`, `emit-event.sh`, `gather-escalation-context.sh`, `squash-branch.sh`, `stack.sh`, `fixtures.sh`, `concertino ask|rule`) with no change to any of them." (design.md, D1)

### Prior change requests
- skeptic-design-1.md #1, argument "`options=` is missing from Places checked": "Add `options=` to the table with its treatment (file form, or a stated rule that only fixed tokens may be typed and any other option text goes through a file), apply it at the examples" — RESOLVED (D1a; the table rows for relayed options; task 2.1; test 7 pins the form).
- skeptic-design-1.md #1, argument "the planned test cannot see it": "say how the test catches a new free-text value in that position (for example by requiring a placeholder or a `"$(cat ...)"` form there, or by listing the literal gate tokens it accepts)" — RESOLVED (test 7 pins the example call; D4 states that new unquoted wording is not caught, and the ticket's third Done-when covers only double quotes).
- skeptic-design-1.md #2, argument "corpus misses `ticket-command.js`": "Include that text (lint the rendered output, or add the source)." — RESOLVED (`prompts()` adds `ticketBody` per provider, with and without the policy).
- skeptic-design-1.md #2, argument "exemption by name": "The exemption must be tied to that quoting (single-quoted only, or an exact listed command)" — RESOLVED (single quotes are not flagged; `EXEMPT` matches exact line text; `title`, `words` and `name` are not on `FIXED`).
- skeptic-design-2.md #1: "D4's rule fails on text the plan says it leaves alone ... exempt them in the test by exact command line, not by placeholder name, with CON-353 named beside the exemption so that ticket removes it." — RESOLVED (no longer applies: the merged `render.js` and `ticket-command.js` write the label placeholders in single quotes, and test 2 lists none of them).
- skeptic-design-2.md #2, argument "collector misses key-first spans": "State that the collector also takes any inline code span holding a free-text key assignment" — RESOLVED (no collector any more; the triage `question=` span is in test 2's list).
- skeptic-design-2.md #2, argument "event-kind form": "list the event-kind form if it counts as a command" — RESOLVED (no command list any more).
- skeptic-design-3.md #1: "State the rule in D4: for example, a `key=` with an empty value (bare or `""`) names the key and passes, and the literal values the instructions themselves use ... are listed" — RESOLVED (only placeholders are flagged; none of those prose mentions appears in the run).
- skeptic-design-4.md #1, argument "Reword line 899": "Reword line 899 (task 2.1) so the block is not followed by text on the fence's closing line." — RESOLVED (task 2.1 names the line; design D4 names it).
- skeptic-design-4.md #1, argument "fail on that shape": "Make the test fail on that shape: a line inside an open fence that starts with the closing ticks and then has other text is a violation" — RESOLVED (test 4, red on the current tree).
- skeptic-design-4.md #1, argument "mid-role mutation": "adding a case that injects in the middle of the orchestrator role would." — RESOLVED (test 5 injects after every paragraph; it passes).

### Criterion drift
D1's sentence differs from the earlier one only by dropping `concertino answer` from the list of consumers (`ask|rule` remain). D4's test rule is new: a paragraph-level quote count replaces the command collector. Both are refinements: the rule is the ticket's third Done-when as written, its limit is stated, and every prior argument is answered under it.

### Verdict: REFUTE

### Change Requests

1. **[proof] The test can never go green as written.** `test/command-free-text.test.js`, first test: `quotedPlaceholders` returns every quoted placeholder, fixed-shape ones included (the `isFixed` filter is in `violations`, not in it). The assertion `deepEqual(names('`x note="$(cat "<text-file>")" --t \'<title>\' r=<why>`'), [])` therefore gets `['text-file']`. It fails now and will still fail after every instruction edit, so task 2.3 (test green) cannot be done, and task 1.1 is ticked over a test whose "red" is partly its own error. Fix: expect `['text-file']` there (which also shows the file form is seen and then passed by `isFixed`), and add `assert.ok(isFixed('text-file'))` beside it.

2. **[behaviour] A quoted placeholder that wraps over a line is not found (third Done-when; spec "A new quoted placeholder fails the tests").** `quotedPlaceholders` scans line by line and the placeholder pattern excludes `\n`. Input `x --reason "<why you chose\nit>"`, in a fence or in an inline span, returns `[]`. These prompts are hard-wrapped, so a new place can easily have this shape, and the test then passes. Fix: scan each paragraph as one string (split on `/\n[ \t]*\n/`, reset `open` and `outer` per paragraph) and drop `\n` from the excluded characters, taking the reported `line` from the line where the match starts (keep it usable for `EXEMPT`); add a wrapped case to the first test. I ran that variant in memory: it finds the wrapped case and reports no new placeholder names in the shipped prompts.

### Non-blocking notes
- `proposal.md` still says the test refuses any "placeholder not on a known-safe list"; D4 and the spec limit it to double-quoted ones.
