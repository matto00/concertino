## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec delta and `workflow-state.md`. `prior-reports.sh` answered `READY count=0`.
- Read CON-325 in Linear. The four "Done when" items match the four criteria in `ticket.md`. The owner's comment of 2026-12-29 allows agents to change `squash-branch.sh` for this ticket.
- Read `core/scripts/squash-branch.sh` (parse loop, eligibility rules, `is_allowed`, both refusal paths). The premise holds: a span with no slash and no dotted extension falls into the `*)` arm and adds nothing.
- D1 matches the code it extends. `STAGED_FILES` is the list the guard already compares against, `is_allowed` is an exact whole-string match, and a slashless span can only equal a root path, so the new rule admits no file that is not named whole.
- D2 describes the eligibility code as written (anchor span always; first span of a continuation line needs both connectors clean; other bare spans need a clean connector before).
- D3 matches `git diff --cached --name-only`, which the script uses for every name.
- Read the current `delivery-squash-guard` spec. The delta adds two requirements and contradicts none of the existing ones.
- `openspec validate root-files-without-extension --type change`: "Change 'root-files-without-extension' is valid".
- `git grep -ln squash-branch`: no second copy of the declaration parser besides the rendered script.
- AC coverage: criterion 1 by D1/D3 and task 1.1; criterion 2 by D1 and task 1.2; criterion 3 by D2 and task 1.3; criterion 4 by D4 and tasks 1.1-1.4, 2.2.

### Stated selection criterion
"No gate is loosened for any file that is not named, whole, in the declaration." (`proposal.md`). D1 rejects its alternative because "it would inflate the declared count and so turn a flags-only declaration into a \"parsed\" one."

### Verdict: CONFIRM

### Non-blocking notes
1. The "no usable declaration" path already prints a `Note:` saying none of the spans "are in a position this parser recognizes as a declaration" whenever any span exists (`core/scripts/squash-branch.sh`). With `- ` + `` `Dockerfile` `` declared and `docker/Dockerfile` staged, that is false: the span is in the anchor position and failed only the whole-path rule. D4 adds the correct reason beside it but does not say to fix the Note. Reword it (or print it only when no span was eligible) so the refusal does not give two conflicting reasons, and have test 1.4 cover that case.
2. D1's `grep -Fx` needs `-e` or `--` before the span. A flag span starts with `-` and is otherwise read as an option. Probe: the span `LICENSE` returned 0 against a list holding it, while `--allow-empty-declaration` and `-vfoo` returned 2 with a usage or file error. Flags are exactly what criterion 2 names, so test 1.2 should include a dash-leading span and assert no stray `grep:` output.
3. D4's `dir/Name` case needs its own message before the existing second diagnostic pass. That pass prints "declared as `Dockerfile`" for an eligible span, which would be false for an extensionless span that was not counted.
4. D4 says "a span that looks like a path" for the glob notice without defining it. This affects message text only. State the test used in a script comment.
5. D2 discloses that a changed root file named after `,`, `/` or "and" behind another span inside a reason now counts. That matches how dotted bare names behave today, and it is still limited to a name written whole.
