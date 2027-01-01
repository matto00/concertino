# Form answers

When the owner answers an escalation in the driver's form (Claude Code's `AskUserQuestion`), a hook in the concertino
plugin records the answer in the run log, and `concertino verify` checks it against Claude Code's own transcript. No
agent types it. Claude Code only.

**Such an answer is the only thing that clears a refused gate.**

## How a run uses it

1. The orchestrator raises with `emit-event.sh escalation --raise-only answer_via=form`. The emitter prints
   `ESCALATION <id>`.
2. A spawned orchestrator ends its turn with that line. An `--inline` one asks in its own session.
3. The driver reads the question (`concertino ask <id> --show`), rules what the policy delegates
   (docs/driver-rulings.md), asks the owner the rest by form, runs `concertino verify <id>` and sends `RESUME <ticket>`.
4. The orchestrator runs `verify` itself and acts on that only.

No run polls or waits, and no agent records an answer. `answer_via=form` is the stamp: every behaviour below that is
about a form question is keyed on it, so a role from before this flow behaves as it did.

## The commands

```
concertino ask <escalation-id> --question "<wording>" \
  --option "<label>=<option>" [--means "<what it does>"] ... [--out=DIR]
concertino ask <escalation-id> --show [--out=DIR]
concertino verify <escalation-id> [--out=DIR]
```

`ask --show` prints an open question from the log (ticket, role, question, options, context, gate descriptions) and
registers nothing.

`ask` prints the exact form input as JSON (`questions` and `metadata`). The driver passes it to `AskUserQuestion`
unchanged.

- Map every option of the escalation, once. A form question takes 2 to 4 options.
- An escalation with sub-questions takes one `--question` group for each, in order, in one call (at most 4).
- An option that passes a refused gate (`proceed-to-execution`, `proceed-past-evaluation`, `proceed-to-delivery`) always
  shows the description in `core/scripts/lib/answer-policy.json`. `--means` is refused for it.
- Each question ends in the ticket and a code. The code covers the escalation, the position, the worktree's commit and
  the label-to-option mapping. For two tickets in one form, concatenate the two `questions` arrays (same project, at
  most 4 questions).
- It refuses a project whose rendered scripts predate form records. Run `concertino sync` first.
- It refuses an escalation whose records do not verify: raise the question again and ask that one.

`verify` prints one JSON line, `{id, ticket, status, options, answers, notes, head_sha, reason}`:

| Exit | `status` | Meaning |
| --- | --- | --- |
| 0 | `owner` | Every record of the escalation verifies. `options` holds `null` where the answer was free text. |
| 10 | `driver` | No record, and the log holds a driver ruling the policy delegates. For a marked question it must be timed inside an away period (docs/driver-rulings.md). |
| 11 | `open` | No record and no claim of one. An answer given another way (`concertino answer`, the dashboard, `--await`) lands here: it is not a form answer. |
| 12 | `mismatch` | Anything else, including anything that cannot be checked. |
| 1 | | Usage error. |

## What verifies

The record only points at a session and a tool call. The question, the answer and who decided come from the transcript
(`<CLAUDE_CONFIG_DIR or ~/.claude>/projects/*/<session>.jsonl`, exactly one, a plain file), read again on every call.
All of this must hold:

- one call and one result of the form, in the session itself (not a sub-agent's), not ended in an error;
- the form was asked for this project;
- the decision is `accept` by `user_temporary`, with no hook, no dismissal and no replaced input;
- the form did not close itself (`afkTimeoutMs`), even when it holds an answer;
- the question is word for word the registered one, its code fits the registered commit and mapping, it offers exactly
  the escalation's options, and a gate option shows the policy's description;
- the record holds the same answer.

Several records of one escalation must all verify and must not choose different options. Free text chooses no option and
disagrees with none, so asking again after free text is the normal path. A note is reported and changes nothing.

**Taking back a chosen option.** A later free-text answer does not take it back: `verify` still reports the option. Raise a
new escalation with the same options. The gate check reads only the latest question offering the option, so the earlier
answer no longer counts. Showing the same form again and dismissing it does not take it back either: a form dismissed
with Esc runs no `PostToolUse` hook and writes nothing, so the earlier answer stays.

## What clears a refused gate

| Gate | Option |
| --- | --- |
| design | `proceed-to-execution` |
| evaluator | `proceed-past-evaluation` |
| final | `proceed-to-delivery` |

The gate check (`check-gate-verdicts.sh`, run before the PR and before every merge) takes the **latest** question offering
the option that was raised after the gate's latest verdict. It clears the gate only when that question verifies, the
owner chose the option, and the answer was given after the verdict. An answer among several questions of one form counts
for its own question only. A gate that never ran is never cleared.

For the evaluator and final gates the code is compared with the commit the question was about and with the commit the
refusing review read. Code added after either needs a review (`STALE`). The design gate is not compared: the code written
afterwards is what the evaluator and final gates review.

`concertino next` follows the same rule: an override counts only while it covers the code, else the review runs again.

In a stack, a member's refused final gate counts as cleared only when the answer was about exactly the commit built into
the stack. **An evaluator override does not travel into a stack**: deliver that ticket on its own.

## What this proves, and what it does not

It proves that the records under `.concertino` and Claude Code's transcript agree that a form with this question was
answered by the owner's own choice. A hand-written log line, a driver ruling, a hook-supplied answer, a form that closed
itself and a changed question all fail.

**It does not stop an agent that sets out to forge a record.** The record, the registration, the run log and the
transcript are files the same user can write, and `CLAUDE_CONFIG_DIR` or `HOME` can point `verify` at a made-up folder.
An answer sent to the terminal by another program looks like typing. Free text typed exactly like a label counts as that
option, because the form returns nothing that tells them apart.

The transcript fields are not documented by Claude Code. If they change, `verify` exits 12 and no answer clears a gate;
it never guesses. The format was checked with Claude Code 2.1.355 to 2.1.358, and `concertino doctor` warns with any
other version: answer one test form and run `concertino verify`.

## What the hook writes

The hook records only a question that equals a registered one word for word. It stores the option, the raw answer, notes,
the commit the question was about, the session and the tool call, in
`.concertino/runs/<ticket>/form-answers/<escalation-id>/<tool-call-id>.json`, and appends one `escalation.answered` event.
Free text is stored word for word and is never one of the options. A dismissed, unanswered or timed-out form records
nothing. A long answer is left out of the event; `record` names the file.

**A form question (`answer_via=form`):** that event is the answer. It carries `answer_source=owner` and closes the
question, unless the question offers a gate option and a part was typed as free text: then it stays open and the same id
is asked again. `concertino answer` refuses a form question, a dashboard answer to one is not read, and only an `owner`
answer or a `driver` ruling closes it.

**A question without the stamp:** the event carries `answer_source=form-hook` and closes nothing. The question stays open
and no waiter wakes. Close it through the current answer path as well (`concertino answer`, the dashboard, or `--await`),
after `verify`. A form record also stops the driver ruling on that escalation (`concertino rule`).

`emit-event.sh` refuses a caller that supplies `answer_source=owner` or `human`. That is no security boundary: an agent
can still append to the log by hand, and `verify` calls an `owner` line without a record a mismatch.

## The switch: answers given before this

Gates used to clear on the text of an `escalation.answered` line. They no longer do.

- **Open runs:** an old `proceed-to-execution` or `proceed-to-delivery` answer clears nothing.
- **What you see:** the gate check fails with `no owner answer clears it: ...` and says to raise the question again.
- **What to do:** run `concertino sync` in the project, start new sessions, have the run raise the question again, and
  answer it with `concertino ask` and the form. Or run the gate again.
- A project that raises the evaluator budget question with only `extend-evaluator-gate,halt` (not yet synced) gets no
  driver ruling on it: sync. A synced project asks it that way only while a carried plan fix is not recorded as checked,
  and then only the owner answers it.
- A run that is open when its project syncs raises its pending question again, stamped. Sync a project when no lane runs.
  Until it syncs, its lanes raise unstamped questions and answer them as before.

## Counting ten real escalations

The switch is proven once ten real escalations in helio were settled with none retyped. After helio syncs, in its run
logs:

1. Take `escalation.raised` events with `answer_via=form`, and the first ten whose `escalation.answered` has
   `answer_source=owner`.
2. `concertino verify <escalation-id>` must exit 0 for each. None of these can have been retyped: `concertino answer`
   refuses a form question.
3. Also count the form questions that ended with no `owner` or `driver` answer, and report that number beside the ten.

## When no answer can clear a gate, and the way out

| State | What you see | Way out |
| --- | --- | --- |
| No `AskUserQuestion` | nothing to ask with | below |
| The hook is missing or disabled | `verify` exits 11 after you answered | `concertino doctor`; fix the plugin, start a new session, ask again |
| A record does not verify (hook-supplied, edited, conflicting answers) | exit 12; `ask` refuses the id | raise the question again |
| The transcript is gone or ambiguous (deleted, two config folders) | exit 12 | raise the question again in the current session |
| The transcript format changed | exit 12 again after raising again | below, until concertino reads the new format |
| The project's policy and the CLI's differ | the reason names `concertino sync` | sync, then raise again |
| The run has no verdict of that gate | `verdict: MISSING` | run the gate |
| The question had more than 4 sub-questions | `ask` refuses | raise the gate question on its own |
| Code changed after the refusing review, before or after the answer (evaluator and final gates) | `STALE` | only a new verdict: run the gate again (extend it first if its rounds are spent). A new answer is `STALE` too |
| The code is what the review read, but the answer was about other code (changed, then changed back) | `STALE` | raise the question again, or run the gate again |
| A stack member with an evaluator override | refused at offer and in the stack | deliver it as a single ticket |

**Getting through a refused gate without the form** (no hook, a changed format):

1. Extend the gate (`extend-design-gate`, `extend-evaluator-gate`, `extend-final-gate`) for a fresh review. A driver
   ruling can give that once (`concertino rule`), except the extra evaluator round while a carried plan fix is not
   recorded as checked, and a passing review needs no answer at all. For a question without the form stamp any answer
   path can give it.
2. Or halt.
3. Or take the branch over: push it, open the pull request and merge it by hand on GitHub. The concertino delivery scripts
   stay refused for that run.

## What the hook's checks protect against, and what they do not

The hook runs without a permission prompt, and the folder it writes to comes from `metadata.source`, which the model
writes. So before writing anything it requires all of this, and records nothing otherwise:

- the folder is a git main checkout whose run log for the ticket already holds this escalation, still open;
- a registration there matches the question word for word, offers exactly the escalation's options, and shows the
  policy's description for a gate-passing one;
- `.concertino`, `asks`, the run folder, `form-answers` and the files read or appended to are what they appear to be: no
  symbolic link, no hard-linked log, no FIFO;
- the ticket, escalation id and tool call id have the exact shape concertino gives them.

This stops a form from being used to create or append to files somewhere the model merely names, or through a link
planted under the run folder.

It does not stop an agent running as the same user from forging a record. The checks also happen before the write, so a
process that swaps a link in between them can still redirect it.

A project whose `.concertino` folder is itself a symbolic link gets no records, and `ask` refuses it.

## Installing and updating

The hook ships with plugin version 0.1.2, and closes form questions from 0.1.5. What it takes to get it depends on where Claude Code reads the plugin:

- **In place, from a folder** (a marketplace added from a local path, with a relative-path plugin, as concertino's is):
  update the folder, then start a new session or run `/reload-plugins`. No plugin update is needed.
  `claude plugin list --json` shows `readFromFolder` for such a plugin (Claude Code 2.1.289 or later). The documentation
  does not say from which version a plugin is read in place.
- **From the installed copy** (any other marketplace): update the copy and restart sessions:

  ```
  claude plugin marketplace update concertino
  claude plugin update concertino@concertino
  ```

`concertino doctor` checks the copy Claude Code uses. It fails when no installed and enabled concertino plugin registers
the hook or `disableAllHooks` is set. When it cannot tell which copy is used, it names both: it passes if both have the
hook, fails if neither has it, and otherwise warns without failing. It also warns about any other hook on
`AskUserQuestion`, since such a hook could answer the form itself. It names the file and the event, never what a settings
file holds. It also runs `verify` over a made-up sample answer, and fails when that does not come out right.

## The live check (about 3 minutes, to re-check a Claude Code version)

The check passed on 2026-12-30 with Claude Code 2.1.358. Run it again when `concertino doctor` says that gate answers
are not checked with your version. `<main>` is the project's main checkout; `ZZ-1` is a throwaway ticket id.

1. Raise a test question in the main checkout, and note the `escalation_id` in the new line:

   ```
   cd <main>
   scripts/concertino/emit-event.sh escalation --raise-only ticket=ZZ-1 question="Live check" options=proceed-to-delivery,halt
   tail -n 1 .concertino/runs/ZZ-1/events.jsonl
   ```

2. Before answering, `concertino verify <id> --out=<main>` must exit 11.
3. In a Claude Code session in `<main>`, ask the session to run this and pass the printed JSON to `AskUserQuestion`
   unchanged:

   ```
   concertino ask <id> --question "Live check: which?" \
     --option "Ship it=proceed-to-delivery" --option "Stop=halt" --out=<main>
   ```

4. Choose **Ship it**. The session should say that the form hook recorded `proceed-to-delivery`.
5. `concertino verify <id> --out=<main>; echo $?` must print `"status":"owner"`, `"options":["proceed-to-delivery"]`
   and `0`. Anything else: no answer can be relied on to clear a gate with this version; keep the output and see the
   table above.
6. Raise a second question (step 1), ask it (step 3) and dismiss the form. `verify` must exit 11.
7. Clean up: `concertino answer ZZ-1 halt --escalation-id <id>` for each id, then remove `.concertino/runs/ZZ-1` and the
   two files `.concertino/asks/ZZ-1-*.json`.
