# escalation-answer-cli Specification

## Purpose
Defines `concertino answer <ticket> <value>`, the chat-channel counterpart to the dashboard's escalation-answering controller: a thin CLI wrapper over `lib/ui/store.js`'s `writeAnswer`/`writeSubAnswer` that also self-records `escalation.answered` whenever its own write resolves the escalation, so a chat-given answer and a dashboard-given answer share one authoritative resolution.

## Requirements

### Requirement: `concertino answer` writes through the same authority as the dashboard
`bin/concertino answer <ticket> <value>` SHALL call `lib/ui/store.js`'s `writeAnswer(root, ticket, value)` — the exact function `lib/ui/controllers/escalation.js`'s dashboard write path already calls — rather than constructing `answer.json` independently. Both functions SHALL take the id of the escalation being answered; the latest raise SHALL be stored in `answer.json` and any other raise in its own file under the run's `answers/` directory, with the same shapes and first-write-wins guarantees. A second, `--sub <index> --total <n>` form SHALL call `writeSubAnswer(root, ticket, index, value, total)` for answering one step of a multi-part (wizard) escalation.

#### Scenario: A chat-given single-question answer is written through the shared authority
- **WHEN** `concertino answer CON-1 approve` is run against a standing escalation for `CON-1`
- **THEN** `answer.json` is written via `writeAnswer`, identical in shape and atomicity guarantees to a dashboard-given answer for the same escalation

#### Scenario: A chat-given multi-part sub-answer is written through the shared authority
- **WHEN** `concertino answer CON-1 rename --sub 1 --total 2` is run against a standing multi-part escalation
- **THEN** `answer.json` is updated via `writeSubAnswer` exactly as the dashboard wizard's own sub-answer write would

### Requirement: A second answer to an already-resolved escalation is refused, not applied
`concertino answer` SHALL surface `writeAnswer`/`writeSubAnswer`'s existing `reason: 'answered'` refusal (rather than swallowing it or reporting success) when the targeted escalation was already resolved by another writer (the dashboard, or a race with another `concertino answer` invocation).

#### Scenario: A losing `concertino answer` call reports the refusal
- **GIVEN** an escalation for `CON-1` was already answered via the dashboard
- **WHEN** `concertino answer CON-1 deny` is subsequently run for the same escalation
- **THEN** the command reports that the escalation was already answered and does not exit as if its own value had been recorded

### Requirement: `concertino answer` is a thin CLI wrapper over `store.js` for `answer.json` itself
`lib/cli/answer.js` (dispatched from `bin/concertino answer`) SHALL contain no independent logic for constructing or locking `answer.json` — all read-modify-write and atomicity behavior for that file SHALL remain solely in `lib/ui/store.js`'s existing exports. (This does not extend to event-log writing — see the following requirement — which is a distinct concern delegated to `emit-event.sh`'s own existing, unmodified mechanism, not reimplemented either.)

#### Scenario: The implementation delegates entirely to `store.js` for `answer.json`
- **WHEN** `lib/cli/answer.js` is read
- **THEN** its only interaction with `answer.json` is via calling `store.js`'s exported `writeAnswer`/`writeSubAnswer` — no separate file-write, lock, or JSON-shape logic for that file is duplicated

### Requirement: `concertino answer` records `escalation.answered` when, and only when, its write resolves the escalation
Per design.md Decision 4a (revised), `concertino answer` SHALL, immediately after a successful (non-refused) `writeAnswer`/`writeSubAnswer` call, invoke `emit-event.sh`'s existing generic non-blocking event-write path (`emit-event.sh escalation.answered ticket=<id> answer=<value>`, or `sub_answers=<array>` for a multi-part completion — no `--await`/`--raise-only`/`--wait-only` flag, the same generic write-one-event-and-exit mechanism every other event kind already uses) — but only when that write actually resolves the escalation: unconditionally for a single-question answer, and only when `writeSubAnswer`'s own returned `complete` is `true` for a multi-part sub-answer. `concertino answer` SHALL contain no independent JSON-line-writing or `events.jsonl`-appending logic of its own — this event write, like the `answer.json` write, is delegated to an existing canonical implementation (`emit-event.sh`), not duplicated.

That emission SHALL additionally carry the resolution-provenance fields defined by the `escalation-resolution-telemetry` capability: the `escalation_id` of the escalation being resolved, read back from that escalation's own `escalation.raised` event (the same event this command already reads to learn the escalation's real multi-part shape, so no second source of truth is introduced); a `resolution_channel`; and an `answer_source`. The command SHALL accept an explicit channel selector choosing among the legal `resolution_channel` values, defaulting to `cli` when none is given, so that an answer collected in chat is recorded as `chat` rather than being indistinguishable from an operator-typed CLI answer. An unrecognized channel value SHALL be refused with a non-zero exit before any write occurs.

#### Scenario: A resolving single-question answer records `escalation.answered`
- **WHEN** `concertino answer CON-1 approve` succeeds against a single-question escalation
- **THEN** `events.jsonl` gains an `escalation.answered` event for `CON-1` carrying `answer: "approve"`, written by `concertino answer` itself, immediately following the successful `answer.json` write

#### Scenario: A completing multi-part sub-answer records `escalation.answered` with the full set of sub-answers
- **GIVEN** a multi-part escalation with `total=2`, one sub-question already answered
- **WHEN** `concertino answer CON-1 rename --sub 1 --total 2` succeeds and makes `writeSubAnswer`'s returned `complete` `true`
- **THEN** `events.jsonl` gains an `escalation.answered` event for `CON-1` carrying the full `sub_answers` array (both slots), not just the value of this last sub-answer

#### Scenario: A partial multi-part sub-answer records nothing in `events.jsonl`
- **GIVEN** a multi-part escalation with `total>1`, at least one sub-question still unanswered after this write
- **WHEN** `concertino answer CON-1 rename --sub 0 --total 2` succeeds but `writeSubAnswer` returns `complete: false`
- **THEN** `answer.json` reflects the new sub-answer, but `events.jsonl` gains no new event from this command — the escalation remains open

#### Scenario: A refused write records nothing in `events.jsonl`
- **GIVEN** an escalation for `CON-1` was already answered
- **WHEN** `concertino answer CON-1 deny` is subsequently run and refused (`reason: 'answered'`)
- **THEN** `events.jsonl` gains no new event from this command — only the write that actually won the race ever causes an event to be recorded by this path

#### Scenario: The recorded event references the escalation it resolved
- **GIVEN** an escalation was raised for `CON-1`, yielding `escalation_id` `X`
- **WHEN** `concertino answer CON-1 approve` succeeds
- **THEN** the emitted `escalation.answered` event carries `escalation_id` `X`

#### Scenario: A CLI answer defaults to the `cli` channel
- **WHEN** `concertino answer CON-1 approve` succeeds with no channel selector given
- **THEN** the emitted `escalation.answered` event has `resolution_channel` `"cli"` and `answer_source` `"human"`

#### Scenario: A chat-collected answer is recorded as the `chat` channel
- **WHEN** `concertino answer CON-1 approve` is run with the channel selector set to chat, against a standing escalation
- **THEN** the emitted `escalation.answered` event has `resolution_channel` `"chat"` and `answer_source` `"human"`

#### Scenario: An unrecognized channel is refused before any write
- **WHEN** `concertino answer CON-1 approve` is run with a channel selector value outside the legal set
- **THEN** the command exits non-zero naming the legal values, and neither `answer.json` nor `events.jsonl` is modified

### Requirement: The command reads and writes the run's one log
`concertino answer` SHALL read the raises from, store the answer in, and record the event in the run directory that `emit-event.sh` writes to: the main checkout of the repository that holds `--out` (or the current directory), with the ticket id in upper case. When it cannot establish that directory, the ticket id has a form `emit-event.sh` drops, or `emit-event.sh` is not found, it SHALL exit 1 and record nothing. An answer without an `escalation_id` SHALL be recorded only when that log holds no raise, or when the raise it answers carries no id.

#### Scenario: Run from a worktree or with a lower-case ticket
- **GIVEN** two escalations are open for `CON-1`
- **WHEN** `concertino answer con-1 proceed-to-delivery` runs, or `concertino answer CON-1 proceed-to-delivery` runs inside a linked worktree
- **THEN** it exits non-zero, lists both escalations, and records nothing anywhere

#### Scenario: One open escalation, answered from a worktree
- **GIVEN** exactly one escalation `X` is open for `CON-1`
- **WHEN** `concertino answer CON-1 approve` runs inside a linked worktree
- **THEN** the answer is stored and recorded with id `X` in the main checkout's run directory

### Requirement: An answer can name its escalation
`concertino answer` SHALL accept `--escalation-id <id>` and record the answer against exactly that escalation, whether or not it is the latest raise. The checks of `--sub` and `--total` SHALL use that escalation's own shape. An id that is not in the ticket's log SHALL be refused with exit 1 and the list of open escalations. An id that is already answered SHALL be refused with exit 2. An escalation that timed out without an answer SHALL still count as open.

#### Scenario: Two open escalations are both answered
- **GIVEN** escalations `X` and `Y` were raised for `CON-1`, in that order, and neither is answered
- **WHEN** `concertino answer CON-1 a --escalation-id X` and `concertino answer CON-1 c --escalation-id Y` run, in either order
- **THEN** the log holds one `escalation.answered` with id `X` and answer `a`, and one with id `Y` and answer `c`

#### Scenario: A poll loop on the latest raise does not see an older one's answer
- **WHEN** `X` is answered by id while `Y` is the latest raise
- **THEN** `answer.json` is not created or changed

#### Scenario: Unknown id
- **WHEN** `--escalation-id` names an id that the ticket's log does not hold
- **THEN** the command exits 1, says that nothing was recorded, and lists the open escalations

### Requirement: An answer without an id is never guessed
With no `--escalation-id`, `concertino answer` SHALL answer the latest raise when it is the only open escalation. When an older escalation is open as well it SHALL record nothing, exit non-zero, say that nothing was recorded, and list each open escalation with its id, its question and a ready-to-run command that names the id and keeps the caller's value and options. When the latest raise is already answered it SHALL exit 2, say that it is already answered, record nothing, and list any older open escalation in the same way; it SHALL NOT use the answer for an older one.

#### Scenario: Several open
- **WHEN** two escalations are open and `concertino answer CON-1 approve --channel=chat` runs
- **THEN** the exit code is non-zero, `events.jsonl`, `answer.json` and `answers/` are unchanged, and running one of the printed commands records `approve` on that escalation with channel `chat`

#### Scenario: One open
- **WHEN** the latest raise is the only open escalation
- **THEN** the answer is recorded against it with its id, as before this change

#### Scenario: A late answer after the dashboard won
- **GIVEN** `X` was raised and never answered, and the later `Y` was answered on the dashboard
- **WHEN** `concertino answer CON-1 proceed-to-delivery --channel=chat` runs
- **THEN** it exits 2, records nothing on `X` or `Y`, and lists `X` with a command that names its id

### Requirement: Unknown options are refused
`concertino answer` SHALL refuse an option it does not know, an option without its value, an option given twice, more than two positional arguments, and an answer too long for one event line, before any write, so that a misspelled `--escalation-id` is never dropped. Every refusal of the command SHALL say that nothing was recorded.

#### Scenario: Misspelled option
- **WHEN** `concertino answer CON-1 approve --escalation_id X` or `concertino answer CON-1 approve -escalation-id X` runs
- **THEN** the command exits 1, names what it did not understand, and records nothing

### Requirement: concertino answer reports a failed escalation.answered write
When `concertino answer` stores an answer that resolves the escalation, but the `escalation.answered` event it then writes is not recorded (the emitter exits non-zero), the command SHALL say that the answer is stored and the event was not logged, SHALL include the emitter's reason, SHALL NOT print "recorded" or "answered", and SHALL exit with a status distinct from both "nothing was recorded" (1) and "already answered" (2).

#### Scenario: The log cannot be written
- **WHEN** `concertino answer <TICKET> approve` resolves an open escalation while the run's log is read-only
- **THEN** answer.json holds the answer, stdout does not contain "recorded" or "answered", stderr says escalation.answered was not logged and how to recover, and the exit status is 3

#### Scenario: A normal answer is unchanged
- **WHEN** the log is writable
- **THEN** the command prints and exits exactly as before this change
