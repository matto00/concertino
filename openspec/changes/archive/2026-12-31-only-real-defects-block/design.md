## Context

Approved design: `docs/superpowers/specs/2026-12-28-blocking-rule-design.md`. Today a verdict event has a verdict-level
`category` and no round and no findings. The stale-review check ignores the planning folder except spec deltas and binding specs
(CON-329), so edits to the change's other documents after review need no gate change.

Selection criterion: **a defect in behaviour, safety, contract or proof must still block; wherever a script cannot tell,
the finding blocks.**

## Goals / Non-Goals

**Goals:** the ticket's seven acceptance criteria.

**Non-Goals:** clean base merges (CON-258), any change to the stale check (CON-329, now on main, stays as it is),
auditor verdicts, helio's repository.

## Decisions

### D1. `class` replaces `category` for reviews

`class` is per finding and decides blocking. `category` says why a whole verdict came out. Keeping both on one review
gives two overlapping vocabularies, and nothing reads `category` to act. So skeptic and evaluator verdicts carry
classes and are no longer asked for `category`. A `category` that is supplied is still validated and recorded. Auditor
verdicts have no findings and keep requiring `category`. Alternative rejected: keep both (more prompt text, two words).

### D2. Wire form

```
emit-event.sh verdict ... finding=behaviour:src/a.js finding=record:openspec/changes/x/design.md finding=proof
```

`finding=<class>[:<path>[,<path>...]]`, repeated once per finding. A blocking class may omit the path. The event stores
`"round":2,"findings":[{"class":"behaviour","files":["src/a.js"]},...]`. No finding means `"findings":[]`. Repeated
`k=v` avoids quoting JSON in a shell. Paths are relative to the worktree root (absolute is accepted). A line that would
exceed the event size limit is refused before anything is written, never truncated.

### D2a. Round and "unchanged text"

The **emitter sets `round`**; a caller's `round=` is ignored. It is 1 plus the number of earlier refusals (`REFUTE`,
`FAIL`) of the same role and gate since the last `run.start` **that count as a verdict**: the `ref` names a non-empty
report in this run's record (the test `gate-verdicts.cjs` already applies), retried emits dropped. A refusal emitted
without a usable `ref` is "no verdict", so the re-spawn for that round gets the same number. A `BLOCKER`, a
confirmation does not move it either: a report number is not a round.

**One round, several refusals** (slow speed's two skeptics, **final gate only**): final-gate refusals with the same
`head_sha` are one round, and those with the current `HEAD` are the current round, not an earlier one. Both skeptics
read the same commit, and a fix is a new commit; what the orchestrator writes between them does not move `HEAD`. `since`
and the earlier report paths come from the latest earlier round (its first refusal). If nothing was committed between
two real rounds they count as one, which is the stricter reading. The design gate has one skeptic and often no new
commit, so it is not grouped. A refusal with no `head_sha` is its own round.

A stated `round` starts again at every `run.start`, while `next` counts a gate's rounds over the whole delivery. So
`lib/next/verdicts.js` groups final refusals by commit first, and by stated round only within one run.

`round` and `tree` differ between a verdict and its retry, so `verdict-repeats.cjs` leaves those two, like `t` and
`session`, out of the repeat identity. A retried refusal is then still one refusal, for counts, gates and the next
round (modified `emit-write-status`).

The reviewer asks first: `node scripts/concertino/lib/verdict-findings.cjs round <TICKET> <role> [gate]`. It prints the
round, the report paths of the earlier refusals, and two tree ids, `since` and `now`. A tree id is a snapshot of the
whole worktree (tracked and untracked, not ignored files), written with a temporary index; the emitter stores one as
`tree` on every skeptic and evaluator verdict. `since` is the last refusal's. `git diff <since> <now> -- <file>` shows
what changed, planning documents included. With no `since` (round one, an old event, an object gone) everything counts
as changed. "New" means not raised by an earlier report. A finding that concerns several files is on unchanged text
only if every one of them is unchanged. An ignored file, and a file inside a submodule, never show in that diff, so
neither can be established as unchanged. Whenever the reviewer cannot establish both, the finding blocks. (A snapshot
writes untracked, not ignored files into the local object store; nothing pushes them.)

### D3. What the emitter refuses (skeptic and evaluator only; auditor verdicts have no findings or round)

- a class outside the five;
- `REFUTE` or `FAIL` with no blocking finding (so: only `record`, or none);
- `CONFIRM` or `PASS` with a blocking finding;
- a `record` finding with no path, or with any path that fails D4.

`BLOCKER` and `ESCALATION` take findings optionally. A refusal writes nothing and exits non-zero, after the
existing auditor lease release. The message names the fix.

### D4. Which files a `record` finding may name

The logic is one node module, `core/scripts/lib/verdict-findings.cjs`, called by the emitter from one block. A path
passes only if it is an existing regular file and, after resolving symlinks and `..`, is either:

- inside the change's own directory: the nearest ancestor below the worktree root whose `ticket.md` first line is
  that ticket's own heading (`# <ID>` and then `:`, a space or the end; a mention elsewhere on the line does not
  count); and there it is `proposal.md`, `design.md`, `tasks.md`, `changed-files.md`, `files-modified.md`,
  `evaluation-<N>.md`, `skeptic-design-<N>.md`, `skeptic-final-<N>.md`, or a `.md`, `.txt`, `.log`, `.json` or `.png`
  file under `evidence/`; or
- under `<main checkout>/.concertino/runs/<TICKET>/evidence/`, which holds persisted copies of anything: a copy is
  judged by the same list (the same ancestor rule, stopping at that folder), and otherwise only `premise-validation.md`
  at its top or a `.log` or `.png` file passes. No path containing a `specs` segment passes. So a persisted spec delta,
  `ticket.md` or source file is refused like its original.

Everything else is refused: code, tests, anything under `specs/`, `ticket.md`, `workflow-state.md`, other Markdown,
another change's documents. No ticket-provider or spec-provider path is hardcoded. A finding that names two files needs
both to pass. A finding that names none cannot be `record`.

**Limit:** a script cannot see a finding that names a document while the defect is in code. Two things hold that:
the role rule (name every file the fix touches; the class is what goes wrong if this ships as it is, not which file
says so), and the unchanged stale check, which reports any code edit made after review.

### D5. Stacks

A stack review's `ticket` is `STACK-<n>`, which no `ticket.md` names, so `record` findings are refused there. That is
intended: nothing is committed on a stack. Its reviewers keep record notes in the report only.

### D6. Role rules

Skeptic and evaluator get the same short text (a shared block or repeated, whichever renders shorter), except the
late-finding rule, which is **the skeptic's only**: every evaluator finding of a blocking class blocks at every round.
The text: the five classes;
a blocking finding states how it fails (input, mutation or command), else it is `record`; class by what goes wrong, not
by file; a refused emit never changes the verdict (a finding the script will not take as `record` is a blocking one, so
fix its class or file and re-decide from the rule); record findings on a `CONFIRM` or `PASS` go under
`Fix before merge`, each with the exact edit; and, skeptic only, from round two a new finding on text unchanged since the last round
blocks only as `security` or `behaviour` (otherwise it is a non-blocking note, not a finding). The design gate's "any
UNRESOLVED prior request means REFUTE" applies to blocking requests only; a request in an older report with no class
counts as blocking. Criterion substitution stays a refusal. The
text replaces the `category` section and existing prose; no rendered prompt gets longer.

The role text names D5's exception: in a stack, a record note stays in the report and is no finding.

**Two rules added after the replays (owner, 2026-12-30),** in the shared finding rules:

- A false sentence in the argument or evidence offered for an acceptance criterion is `proof`, never `record`, however
  small the edit that fixes it.
- Not being able to confirm a suspected `security` or `behaviour` defect never makes it a note: the reviewer blocks and
  says what is unproven and what would settle it. The executor settles it with a test or a source, fixes it if it holds,
  and reports the proof if it does not.

**The first rule wins over the late-finding rule:** such a false sentence blocks at every round, also when it is new
and on unchanged text. The owner's words are that it always blocks; reading that as an exception to AC5 is this plan's
reading, named in the PR body. The second rule does not clash: `security` and `behaviour` already block late.

The script needs no change for either: a `record` finding is limited by file, and a `proof`, `security` or `behaviour`
finding may name any file or none. A script cannot tell a false sentence from wording; that stays with the reviewer.

Design gate: a flaw in `design.md` that would ship wrong behaviour is `behaviour`, even though the file is a document.

### D7. Fix before merge

- Design gate `CONFIRM`: the orchestrator, author of the planning documents, makes the listed edits before Execution,
  between the same `snapshot` and `check-since` as below. On a non-zero exit the design gate runs again.
- Evaluator `PASS` and final-gate `CONFIRM`: after the final `CONFIRM` (and the second skeptic's, at slow speed), the
  orchestrator resumes the executor **once** with the report paths. The executor makes only those edits, commits, and
  no gate runs again. An edit that would need any other file is not made; it goes to the human as a follow-up note.
- **A script checks what the run really changed.** The stale check leaves planning files other than specs out, and
  runs only at delivery, so it cannot see `ticket.md` or `workflow-state.md` edited here. Before the resume the orchestrator runs
  `verdict-findings.cjs snapshot` (the id of a commit no ref points at, not a tree id: D2a's tree with `HEAD` as its
  parent, so that what is committed afterwards shows too), and after it
  `verdict-findings.cjs check-since <TICKET> <id>`: every path that differs, committed or not, must pass D4 (a
  deletion fails). `workflow-state.md` is not record work, so the orchestrator writes its counters **before**
  `snapshot` and writes nothing in the worktree until `check-since` has run. On a non-zero exit the list was not "record" work: the evaluator and then the final skeptic run
  again on the result. The stale check itself is not changed.
- A stack review applies no list (D5).

The evaluator returns whether its `PASS` has a list, so the orchestrator knows to read it.

### D8. Rounds

`skepticDesignRounds` default 3 to 2; `skepticFinalRounds` stays 2; the `slow` and `fast` presets no longer override
either. A project's own config can still set them. Docs name the line a consuming repo with 5 must change:
`budgets.skepticDesignRounds: 2`, plus any speed override of it. One extra driver round stays as CON-340 left it.

### D9. The report

`concertino report rounds [--runs <dir>] [--since <date>] [--first <n>] [--defects <file>]`, read only. Over delivered
tickets, ordered by first delivery: skeptic and evaluator verdicts per ticket by gate (retried emits dropped by the
existing rule), the share of tickets and runs with a skeptic or evaluator verdict after their `pr` event, finding
classes where recorded, and defects found after merge.

Events cannot know about later defects, so `--defects` names a file compiled from the ticket provider, one
`<ticket> <defect ticket> <created date>` line per defect. Comment lines carry `# window: <text>`, `# rule: <text>`,
`# unclear: <ticket> ...`; other comments are ignored. Only defects whose first ticket is in the measured set are
counted. The figure is always printed with the file's window and number of unclear cases. Without the file it reads
`not measured`, never 0.

Young tickets have had less time to show defects, so beside the total the command prints the defects created within 1
and within 2 days (by date) of their ticket's delivery, per 100 delivered tickets. Those two compare a 10-ticket report
fairly with the baseline.

The counting rule is one and the same for the baseline, the 10-ticket and the 30-ticket report: the one in the baseline
list's `# rule:` lines, which the baseline document restates and later lists reuse. A short window has had less time
for defects to show, so the command prints, next to the figure, the days of observation (from the measured tickets'
delivery to the end of the defect window) and says that figures with different observation time are not directly
comparable. The baseline, totals only, goes in `docs/blocking-rule-baseline.md` with the command used.

The baseline defect list is compiled by the fleet driver from the ticket provider into
`.concertino/replay/helio-defects-2026-12-29.txt` (main checkout, git-ignored). The baseline may not ship without the
figure: if the file is still absent when the final review is due, the orchestrator stops and escalates. (It now exists.)
The baseline document states the list's limits as its header and compiler give them: the estimate of the true number
(50 to 80), the unclear and test-only cases left out, the tickets judged by title only, the causes taken from git
history, the mixed leftover tickets and the share carrying the Bug label. Totals only.

### D10. Replay

The four replays are run by the orchestrator, not by code. The refusal replayed is chosen by rule, before any result:
each ticket's **first final-gate `REFUTE`** in its saved log. The tree is that event's `head_sha`, exported from helio
(read only) into a scratch directory; the ticket and planning documents come from that commit, or from the run's saved
evidence when the commit lacks them. If either cannot be had, stop and escalate. A fresh cold skeptic per ticket gets
that, the diff base and the new rendered skeptic prompt, and nothing about what was found. A replay passes only when
the skeptic refuses **and** its blocking findings include the original refusal's main blocking defect, compared by the
orchestrator afterwards. If one does not pass, stop and escalate; the wording is not tuned to these cases. Only the
ticket id and refused or not are recorded in this repository.

**Outcome.** After the two rules of D6: HEL-547 refused, HEL-1840 refused, HEL-1936 refused. HEL-2221 refused, under the
rules as first built; it was not replayed again. The owner saw the results and ruled to deliver (2026-12-30).

## Risks / Trade-offs

- [A skeptic calls a real defect `record`] -> D4 file check, D6 class rule, and the post-merge defect count, with revert
  if it rises.
- [Old prompts with new scripts are refused] -> the message names the missing finding; `sync` updates both.
- [Lane CON-361 also edits `emit-event.sh` and `orchestrator.md`] -> one contiguous block in the emitter, small
  orchestrator edits, merge main after it lands.
- [`slow` loses a final round and three design rounds] -> intended by the ticket; the driver can grant one more.

## Migration Plan

Merge, then `concertino sync` in each consuming repo, then set its design budget to 2. Revert is a plain revert.
Old events are never rewritten.
