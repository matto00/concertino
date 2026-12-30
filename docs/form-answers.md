# Form answers

When the owner answers an escalation in the driver's form (Claude Code's `AskUserQuestion`), a hook in the concertino
plugin records the answer in the run log. No agent types it. Claude Code only.

## The command

```
concertino ask <escalation-id> --question "<wording>" \
  --option "<label>=<option>" [--means "<what it does>"] ... [--out=DIR]
```

It prints the exact form input as JSON (`questions` and `metadata`). The driver passes it to `AskUserQuestion` unchanged.

- Map every option of the escalation, once. A form question takes 2 to 4 options.
- An escalation with sub-questions takes one `--question` group for each, in order, in one call (at most 4).
- An option that passes a refused gate (`proceed-to-execution`, `proceed-to-delivery`) always shows the description in
  `lib/ask/policy.json`. `--means` is refused for it.
- Each question ends in the ticket and a short code. For two tickets in one form, concatenate the two `questions` arrays
  (same project, at most 4 questions).
- It refuses a project whose rendered scripts predate form records. Run `concertino sync` first.

## What the record is, and is not

The hook records only a question that equals a registered one word for word. It stores the option, the raw answer, notes,
the commit the question was about, the session and the tool call, in
`.concertino/runs/<ticket>/form-answers/<escalation-id>/<tool-call-id>.json`, and appends one `escalation.answered` event
with `answer_source=form-hook`. Free text is stored word for word and is never one of the options. A dismissed,
unanswered or timed-out form records nothing. A long answer is left out of the event; `record` names the file.

**A `form-hook` event is not the recorded answer that the role files speak of.** It closes nothing: the question stays
open, no waiter wakes, and no gate accepts it. Answer the escalation through the current answer path as well
(`concertino answer`, the dashboard, or `--await`). The record can be forged by an agent running as the same user, so
nothing relies on it until it can be verified.

A form record also stops the driver ruling on that escalation (`concertino rule`, docs/driver-rulings.md).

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

It does not stop an agent running as the same user from forging a record. The registration and the run log are files that
agent can write: it can prepare a checkout that passes every check, or write an event or a record itself. The checks also
happen before the write, so a process that swaps a link in between them can still redirect it. Whether an answer really
came from the owner is for `verify` (not built yet) to decide, from the session transcript.

A project whose `.concertino` folder is itself a symbolic link gets no records, and `ask` refuses it.

## Installing and updating

The hook ships with plugin version 0.1.2. What it takes to get it depends on where Claude Code reads the plugin:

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
file holds.
