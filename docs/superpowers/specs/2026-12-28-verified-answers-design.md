# Verified answers

Status: draft for review, 2026-12-28.

## Why

The owner answers in the driver session. Everything after that is hearsay: the driver retypes the answer into
`concertino answer`, and the orchestrator has to trust it. That fails in ways the logs show:

- Auto mode has refused to let an agent record the owner's answer (helio session, CON-234).
- A driver's own ruling is logged as the orchestrator approving itself (CON-314), and one was then logged as a human's (CON-306).
- A refused final gate can be cleared by an agent's answer (CON-310).
- Reviewers and auditors spend effort judging whether an answer was real.

**Goal:** no agent vouches for the owner. The harness records the answer, and every agent checks the record.

**Not a goal:** stopping an agent that sets out to forge a record. It runs as the same user. This stops mistakes,
mislabelled relays and paraphrase, and makes forgery require editing Claude Code's own transcript.

## The flow

```
orchestrator   raise ............ escalation X in the run log, returns to the driver
driver         concertino ask X . registers the wording, prints the form
driver         AskUserQuestion .. the owner answers
hook           records the answer (no agent involved)
driver         "X is settled" ... a pointer, not the answer
orchestrator   concertino verify X
```

### 1. Raise

As today with `--raise-only`, except the raiser no longer waits or polls. Code looks up `decides: owner | driver` from
the kind and options in a policy file. The raiser cannot set it.

### 2. Ask

`concertino ask X --question "<plain wording>" --option "<label>=<token>" ...`

The driver may reword a question for the owner, but must fix the wording and what each label means **before** asking. The
command stores that and prints the exact form input. It refuses a mapping that omits one of the escalation's tokens. Each
question carries its ticket and a short code. Several asks can share a form, up to the tool's limit of four questions.

A token that passes a refused gate has a fixed plain description in the policy file, such as "Continue although the final
review refused". `ask` puts it in the option and the driver cannot change it, so a friendly label cannot hide what it does.

`metadata.source` is `concertino:<main checkout>`, which tells the hook where the ask is registered. A form therefore
covers one project.

### 3. Record

A `PostToolUse` hook on `AskUserQuestion` handles only questions whose text exactly matches a registered ask. It writes
the token, the raw answer, any note, the commit the question was about, the session id and the tool call id, and appends
`escalation.answered` with `answer_source=owner`. It then tells the driver which escalations are settled.

- **Free text** (108 of 1,505 past answers) is stored word for word with no token. It never clears a gate. If a gate needs
  a token, the driver asks again with the reading it took as an option.
- **No answer, declined, or closed by the timeout:** nothing is recorded and the question stays open. The owner's
  `askUserQuestionTimeout` is `10m`, which is useful because it frees the driver to tend other lanes. The driver re-asks
  when the owner is back.
- A typed reply in chat is not an answer to a gate. The driver turns it into a form.

### 4. Verify

`concertino verify X` prints one JSON line and exits:

| Exit | Meaning |
| ---- | ------- |
| 0 | Answered by the owner. The record matches the transcript |
| 10 | Ruled by the driver, within its powers |
| 11 | Still open |
| 12 | A record exists but does not match. Treat as unanswered and report it |

It finds the tool call in the driver session's transcript and checks that it is in the main thread, that question and
answer match the record, and that Claude Code marked it `permissionDecision: accept, user_temporary`. An answer without an
escalation id never verifies.

Gate scripts run the same check each time and never trust `answer_source` or a saved result. A copy is kept for history,
but if the transcript is gone the gate refuses and the question is asked again. The code lives in `core/scripts/lib`,
because projects receive the scripts and not `lib/`; the CLI command wraps it.

## The driver's own rulings

`concertino rule X <token> --reason "..."` records `answer_source=driver`. It accepts only what the owner delegated:

| Decision | Who |
| -------- | --- |
| One extra round, once per gate per run | driver |
| Follow-up triage: fold in, separate ticket, discard | driver |
| Continue past a refused gate, or merge past a failure | owner |
| Scope change, new dependency, breaking change, blocker, a second extra round | owner |

Each gate has its own token: `proceed-to-execution` for design and `proceed-to-delivery` for final, as today, and a new
one for the evaluator (CON-255). A verified owner answer clears only the gate its escalation names, and **only at the
commit it was about**. Today an override skips the content check, so code added afterwards would ship unreviewed. A driver
ruling never clears any gate.

In an `--inline` run the orchestrator is the main session, so there is no separate driver. `rule` is refused there and
everything goes to the owner.

## Messages between agents

A message carries a pointer and never authority. Driver to orchestrator: `RESUME <ticket>`. Orchestrator to driver:
`ESCALATION <id>`, `DONE <pr>` or `BLOCKED <reason>`. Executor, evaluator and skeptic return a report path. Self-notify
(CON-139) is removed.

## Approaches considered

| Approach | Trade-off |
| -------- | --------- |
| **Hook plus transcript check (picked)** | No agent in the path. Rests on transcript fields that are not documented |
| Hook only | Simpler, but a stray write to the log looks the same as an answer |
| Owner types a command | Strong, but it is the chore this removes |
| Concertino's own MCP server asks | Harness-neutral, but a new service, and hooks can answer for the user there too |
| Signed answers | The key would be readable by the same agents |

## Evidence, and what to prove first

Measured across 1,017 past form calls in the CLI and the desktop app: every answered one carries
`accept / user_temporary`, and only the two declined ones do not. None came from a sub-agent. A live call confirmed that
`metadata.source` survives into the transcript.

Not proven, so this is the first task, and the design stops if any answer is no:

1. Does `PostToolUse` fire for this tool in the CLI, the desktop app and Remote Control, and does it carry the answers?
2. What does a timed-out form look like? None is in the history. If it cannot be told from a real answer, `verify` must
   refuse whenever a timeout is set.
3. What is recorded when another hook supplies the answer? The docs allow it. `verify` must refuse it.

`concertino doctor` checks that the hook is installed, warns about any other hook on this tool, and verifies a sample
record so that a Claude Code update that changes the format is noticed. If the fields disappear, `verify` exits 12: runs
stop and ask, and never proceed.

## Done when

- An owner answer reaches the orchestrator with no agent having typed it, and `verify` exits 0.
- A driver ruling, a hook-supplied answer, a timed-out form, a hand-written log line and a mismatched question each fail
  to clear a refused gate. One test each.
- One answer gives one event. No code path writes `answer_source=human`.
- Two asks for two tickets in one form settle independently.
- `emit-event.sh` refuses a caller that supplies an owner answer. Its generic path accepts any source today.
- Claude Code runs use only the new path. The old commands stay until the dashboard goes in design 3.
- Old logs still read, but an old `human` answer clears nothing. Runs open at the switch ask again.

## Where the hook lives

In the concertino plugin, which already ships the fleet pane, so it works wherever the driver session was started. `sync`
does not wire it per project. `doctor` fails if it is missing.

## Open

- Overnight, owner questions wait until morning. That is today's behaviour, and the driver power above is what keeps lanes moving.
