## Context

The design gate passes only on a skeptic `CONFIRM` or a verified owner answer (`gate-verdicts.cjs`). `concertino next` does not drive the design gate; it treats gate status `ok` as "design passed". Findings are classed `behaviour|security|contract|proof|record` (`verdict-findings.cjs`).

CON-352 is merged. It makes a passing verdict count only with `clean: true` and a report no verdict without that record used (`cleanProblem` in `gate-verdicts.cjs`). The logic here is a new module with few-line hooks in the shared files.

## Goals / Non-Goals

Goals: the ticket's five `Done when` points, failing closed. Non-goals: no change to final-gate or evaluator refusal rules, budgets, or the stack review; no config switch.

## Decisions

### 1. Marking a finding small
`fix=<text>` directly after a `finding=<class>:<path>` argument of the verdict emit; it belongs to that finding and is stored as `findings[i].fix`. Giving it is the reviewer's statement that the finding is small: the fix is fully named, needs no choice, changes no scope, touches neither security nor data, and a test can check it (a finding no test can check gets no `fix=`). The emitter refuses the whole verdict when `fix=` is not on a skeptic design-gate `REFUTE`, does not directly follow a `finding=` (other keys may precede the pair, not split it), is empty, multi-line or over 500 characters, or sits on a `security` or `record` finding. On an evaluator or final-gate verdict `fix=` is ignored as any unknown key is today, so those reviews can refuse exactly as before.

### 2. When a refusal is carried
The emitter writes `carried: true|false` on every skeptic design verdict. True only when all hold:
- the verdict is `REFUTE` with a report that counts (`reportProblem` is empty);
- the whole log, across restarts and deliveries, holds no design-gate `CONFIRM` and no executor spawn or return, and no evaluator or final-gate verdict (a review of code says it was built even when no executor event was written): a ticket whose plan was once confirmed or built is never carried again. So a fold-in re-review, a re-review after a restart of built work and any re-review after a `CONFIRM` need a `CONFIRM` as before, and the orchestrator and fold-in rules that demand one stay true;
- the worktree is recorded clean for this verdict, and no earlier verdict anywhere in the log, of any role or gate, used its report (resolved path or content);
- an earlier counted design refusal exists since the last `run.start`, so this is at least the second refusal;
- every blocking finding has a fix;
- the report's change requests match the blocking findings one to one by count, read by a strict grammar where anything unexpected means not carried. The report holds exactly one line `### Change Requests`. The section runs from there to end of file or to the first line that is exactly `### Fix before merge` or starts `### Non-blocking notes`. In it, every non-blank line is either a numbered item at column 0 (`^[0-9]+\. `) or an indented continuation of the item above (starts with a space or tab), and the numbers run 1, 2, 3 in order. Any other column-0 line (another heading, a fence, a `- ` or `2)` line, a plain paragraph) means not carried. A line indented 1-2 spaces that looks like a list item (`-`, `*`, `+`, `1.`, `1)`) means not carried, because markdown shows it as a request of its own; indented further it is continuation text. The number of items equals the number of blocking findings.
- no earlier request reported as still open is left out, read as strictly as the change requests. The report holds exactly one line `### Prior change requests` and exactly one line `### Criterion drift`, the second after the first, and the section is the lines between them. Every non-blank line in it is either an entry starting `- <report file> #<n>: RESOLVED` or `- <report file> #<n>: UNRESOLVED` at column 0, followed by the end of the line or by ` - ` or ` — `, or an indented continuation of the entry above. The disposition is read only there. Any other line (a `*`, numbered or blockquote list, a `####` heading, a plain line) means not carried. There is at least one entry, because a second refusal always has an earlier request. An entry holding "not resolved", "partially resolved" or "partly resolved" anywhere means not carried; the words are bounded by letters, so `_` hides nothing. Each entry is read as written and with markdown marks, link targets and tags taken out, and what either reading finds counts. A design report name (`skeptic-design-<n>`) in an entry that is not followed directly by `.md` and its `#<number>` means not carried. A file name with no space before `#` is read both as that file's request and as a bare one. Every `#<n>` an entry mentions (a bare one means the entry's own report file) must have an entry of its own. For every entry that is `UNRESOLVED` or holds that word anywhere, each request it mentions, its own included, must appear in the `### Change Requests` section with no digit following it, so `#1` is not found in `#10` (the skeptic role says to end a restated request with `(prior: <report file> #<n>)`). Anything that cannot be read this way means not carried.
`record` findings are paperwork: they neither block carrying nor become fixes. `carried` is stripped from caller arguments, and added to the repeat identity's ignored fields so a retried emit stays a repeat.

### 3. The list
Read from the log only, never passed by an agent: every fix of every `carried: true` design verdict (repeats left out) since the last `run.end` with status `delivered`, in log order, identical (class, files, fix) listed once, numbered `F1..`. A restart (`run.start`) or a later design `CONFIRM` does not remove a fix; ids never change as the log grows.

### 4. Code review answers
An evaluator answers each listed fix with `fixcheck=<id>:yes:<test file>` or `fixcheck=<id>:no`. A `PASS` is strict: it is refused unless every listed id is answered exactly once with `yes`, names only listed ids, and each test file is a regular file tracked at the reviewed commit, outside `openspec/`. A `FAIL` is never refused because of `fixcheck`: a missing, invalid, unknown or repeated answer is recorded as not checked, so how the code review can refuse does not change. (The evaluator role still says to answer each one.) Where the answers would put the `FAIL`'s line over the 4000-byte limit, `emit-event.sh` records it again without them: nothing checked. Only answers of a clean verdict with its own report count (`reportProblem`, `cleanProblem`, and no earlier verdict of any role or gate on the same report), so an owner answer over a review that is not clean clears nothing while a fix exists. Other verdicts carry no answers. Stored on every evaluator `PASS`/`FAIL` as `checked: [{id, test}]`, only the fixes answered `yes` and valid (a listed id that is absent is not checked); caller `checked` is stripped. `yes` means: the task is in `tasks.md`, done, and that file holds its own test, which passed.

### 5. The gate check
- Design: the latest design verdict counts as `ok` when it is `REFUTE` with `carried === true` and it meets what a passing verdict must meet (a report that counts, `clean: true`, `cleanProblem`) with a report no earlier verdict of any role or gate used. The other way round, `cleanProblem` refuses a passing verdict that reuses a carried refusal's report, and, once the delivery holds a plan fix, one that reuses any earlier verdict's report. A run with no plan fix is judged as before. `check-gate-verdicts.sh` prints a `NOTE` naming the fixes (members of a stack too).
- Evaluator: whatever cleared it (PASS or owner answer), the judged verdict must list every listed fix id in `checked`; otherwise `fail`, naming the ids. So an owner override does not stand in for an unchecked fix (the ticket says "only when every one of those fixes is recorded as checked"). The rule sits in `ownerAnswer` as well as `judge`, so `facts.ownerCleared` and the gate status cannot disagree.
- "Other code than the one merged" is covered by the existing evaluator stale check on `head_sha`.
Because this is in `gate-verdicts.cjs`, `assert-phase.sh delivery`, `check-pr-mergeable.sh`, `check-merge-readiness.sh`, stack offer and stack readiness all get it. Every other reader of the design gate status gets the same answer.

### 6. next and roles
While a listed fix is not recorded as checked, `proceed-past-evaluation` can clear nothing, so `next` does not offer it: `facts.js` gives `decide` the unchecked ids, and the evaluator budget raise then offers only `extend-evaluator-gate,halt` and its reason names the ids. Without this the owner would be asked the same question forever. A run with no unchecked fix is unchanged.

The driver can no longer grant that extra round: its policy matches the exact three options (`answer-policy.json`, `extra-round-evaluator`), so it refuses the two-option question and the run waits for the owner. The policy is not widened; whether the driver may grant it is the owner's choice.

The orchestrator, after a design `REFUTE`, runs `node scripts/concertino/lib/plan-fixes.cjs carried <TICKET>` before any other handling (budget, same-item escalation): exit 0 means add one task per fix (with its own test) to `tasks.md` and go on to building; any other exit means the old handling. `plan-fixes.cjs carried` exits 0 only when the latest design verdict since `run.start` (repeats left out) is a carried refusal that the gate judge counts as `ok`, so a later uncarried `REFUTE` or a not-clean record does not send the run on. The skeptic role says when to give `fix=`, passes it as `fix="$(cat "<fix-file>")"` (free text is never typed on a command line), and to restate every unresolved request as a Change Request. The evaluator role runs `plan-fixes.cjs list <TICKET>` before reviewing and answers each. The orchestrator puts the output of `plan-fixes.cjs pr <TICKET>` in the PR body (it prints nothing when there is no fix). The auditor role's description of the gates condition says a carried design refusal passes it and the evaluator gate needs the carried fixes checked.

## Risks / Trade-offs

- A reviewer could mark a data or choice finding small: only its judgment and the role text guard this, plus the mechanical bar on `security`.
- A carried fix stays owed until the run is delivered, also after a halt and a replanned plan that drops it. No route removes it; this fails closed.
- A stack's own evaluator does not answer members' fixes, so a test removed by a later stack fix commit is not caught mechanically.
- The list is always read from the whole log, never from a slice such as `stack.cjs` passes to `judge`.
- The PR section is put there by instruction; the log and the gate check do not depend on it.
- Each checked fix takes room on the event line (4000 bytes): with some dozens of fixes a `PASS` could not be recorded, which fails closed.
- Only the carried refusal's fixes enter the list. A request of an earlier round is caught only when the report marks it `UNRESOLVED`; one the reviewer leaves out of the prior list, or wrongly marks `RESOLVED`, rests on the reviewer.
- A long list of fixes can exceed the event line cap: the emitter refuses, and a shortened list no longer matches the change request count.

## Open Questions

None.
