## Skeptic Report — design gate (round 3, skeptic-design-3.md)

### What I verified (with evidence)
- `prior-reports.sh` printed `READY count=2` (`skeptic-design-1.md`, `skeptic-design-2.md`), both read in full. HEAD is `7df3edb4573202a9516f1a73065450617b6ce949`; the only change in the tree is the untracked change directory.
- Read `ticket.md`, proposal, design, tasks and the spec delta.
- Ran a scratch script (outside the tree) that lists every inline code span in the source prompts, wrapped spans included and fenced blocks removed, that holds a `key=` of D4's third bullet. It found 37 spans, among them the known one at `core/roles/orchestrator.md:1255` (`question="... '<description>'?"`).
- Searched `lib/cli/render.js`, `lib/cli/ticket-command.js`, the roles, laws, commands and skill for double-quoted placeholders.
- No test was run; nothing is implemented yet.

### Stated selection criterion
"One mechanism that works for every consumer (`triage-followup.sh`, `emit-event.sh`, `gather-escalation-context.sh`, `squash-branch.sh`, `stack.sh`, `fixtures.sh`, `concertino answer|ask|rule`) with no change to any of them." (design.md, D1)

### Prior change requests
- skeptic-design-1.md #1, argument "`options=` is missing from Places checked": "Add `options=` to the table with its treatment (file form, or a stated rule that only fixed tokens may be typed and any other option text goes through a file), apply it at the examples" — RESOLVED (D1a; the `options=` table row; example calls become the file form).
- skeptic-design-1.md #1, argument "the planned test cannot see it": "say how the test catches a new free-text value in that position (for example by requiring a placeholder or a `"$(cat ...)"` form there, or by listing the literal gate tokens it accepts)" — RESOLVED (D4 third bullet). The breadth of that bullet is now change request 1.
- skeptic-design-1.md #2, argument "corpus misses `ticket-command.js`": "Include that text (lint the rendered output, or add the source)." — RESOLVED (D4 first bullet: the rendered `/concertino-ticket` command per provider).
- skeptic-design-1.md #2, argument "exemption by name": "The exemption must be tied to that quoting (single-quoted only, or an exact listed command)" — RESOLVED (D4 second bullet; "Exemptions are exact command strings").
- skeptic-design-2.md #1: "D4's rule fails on text the plan says it leaves alone ... exempt them in the test by exact command line, not by placeholder name, with CON-353 named beside the exemption so that ticket removes it." — RESOLVED (D4 fourth bullet; the new table row; task 1.1).
- skeptic-design-2.md #2, argument "collector misses key-first spans": "State that the collector also takes any inline code span holding a free-text key assignment (the keys of D4's third bullet)" — RESOLVED (D4 first bullet). Its effect with the third bullet is change request 1.
- skeptic-design-2.md #2, argument "event-kind form": "list the event-kind form if it counts as a command" — RESOLVED (D4 first bullet names "an event kind such as `budget.grant`").

### Criterion drift
Unchanged: the D1 sentence is the one rounds 1 and 2 quoted.

### Verdict: REFUTE

### Change Requests

1. **D4's collector and third bullet together fail on about twenty prose mentions that the plan does not edit or exempt.** The first bullet now collects any inline code span holding an assignment to a free-text key. The third says such a key "may hold only the file form, a shell variable, a fixed-shape placeholder ... or, for `options`, one of the fixed lists". An empty value or a literal is none of these. In `core/roles/orchestrator.md` as it stands:
   - `` `reason=` `` (line 336)
   - `` `context=` `` (469, 1244, 1258, 1854, 2036, 2082, 2181) and `` `context=""` `` (2083)
   - `` `sub_questions=` `` (879, 1880, 2180, 2195)
   - `` `question=` `` and `` `options=` `` (1856, 2182)
   - `` `files=` `` (1210) and `` `files=unknown` `` (887)
   - `` `label=address-failure-audit` `` (695)

   D4 says "The only ones planned" exemptions are the two `render.js` commands and the `pgrep` span, so task 2.3 (test green) cannot be done as written. This is the fault of round 2's first request again, introduced by the fix for its second. State the rule in D4: for example, a `key=` with an empty value (bare or `""`) names the key and passes, and the literal values the instructions themselves use (`files=unknown`, `label=address-failure-audit`) are listed in the test beside the `options` lists. A literal that is not listed, such as `options=yes,no`, still fails, and `question="..."` with any placeholder or prose inside stays failing.

### Non-blocking notes
- `core/roles/orchestrator.md:841` has `label=<artifact name>` unquoted. It passes only if "artifact name" goes on the fixed-shape list, which holds because it is a file name; say so or use the file form.
- D4's behaviour test runs the rendered triage block in a temporary repository; the block also uses `$WORKTREE_PATH`-style variables, so set them to the temporary paths and never to a real worktree.
