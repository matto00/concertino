# ticket-definition Specification

## Purpose
One outcome-first ticket definition for every project using concertino, rendered as a command and used wherever an agent files a ticket.

## Requirements

### Requirement: Sync renders the ticket definition as a command
With `claude-code` among the harnesses, `concertino sync` SHALL render the definition from concertino core to `.claude/commands/concertino-ticket.md` and, with the same body, to `.concertino/ticket.md`, both carrying the do-not-edit marker. Agent text that points to the definition SHALL point to `.concertino/ticket.md`. `diff` SHALL compare both and `doctor` SHALL report either when missing. No Codex or OpenCode copy of the command SHALL be written.

#### Scenario: Claude Code project
- **WHEN** a project with `claude-code` runs sync
- **THEN** both files exist with the marker, the same body and no unsubstituted placeholder

#### Scenario: Other harnesses only
- **WHEN** a project without `claude-code` runs sync
- **THEN** no ticket command is written

### Requirement: The definition states a checkable format
The command SHALL define: a first line with no heading saying what is true afterwards; `Why`, for a bug what happens now marked `reproduced`, `measured`, `read from code` or `reported`; `Done when`, at least one observable result, for a bug one that fails today, never a code instruction; optional `Must not`; `Decide` (an open question and who settles it, or `none`); `Surfaces` (risk surfaces or `none`); `Check` for mechanical work only; and a non-binding Agent notes block dated by commit. Part names SHALL be fixed. It SHALL give one invented example each for a feature, a bug and mechanical work. It SHALL say that a ruling which changes scope edits the body, that `Decide` is `none` before pickup, that a ticket has one outcome, and that the approach in the notes is never binding.

#### Scenario: Parts and examples
- **WHEN** the rendered command is read
- **THEN** every part name appears and there are three examples, each using the fixed part names

### Requirement: The definition keeps the filing rules
The command SHALL keep: a duplicate check; no questions for a clear ticket and at most three otherwise; an epic breakdown confirmed by the owner before anything is created; the origin rules (original work, follow-up with `origin_kind` and `origin_ticket`, scope addition); priority rules; and a read-back of every filed ticket. For a ticket filed from a person's description, the priority SHALL be inferred from its urgency wording (Urgent, High, Medium or Low), defaulting to Medium. For a follow-up filed from a run, the priority SHALL be judged from the effect of the finding and not from the suggestion's wording, with no Medium default, a minor finding being Low or none. On GitHub, which has no priority field, the priority SHALL be stated without inventing a label. The provenance lines SHALL be outside the Agent notes block. The follow-up path SHALL take no input, ask no questions and need no epic confirmation.

#### Scenario: A follow-up keeps its provenance lines
- **WHEN** the rendered command is read for any provider
- **THEN** it requires `origin_kind: followup` and `origin_ticket` on a follow-up, outside the notes block

#### Scenario: A minor follow-up is not raised by its wording
- **WHEN** a run's suggestion reads "we should improve this message" and the finding is cosmetic
- **THEN** the definition has the filer set Low or none, so a follow-up policy parks it

### Requirement: The command reads right for the configured provider and policy
The command SHALL name only the configured provider's way to search, create, link and read back: the Linear tools named in `core/scripts/lib/linear-tools.cjs` on Linear, `gh` on GitHub, ticket files and `next-ticket-id.sh` on local. It SHALL name the follow-up label when `ticketProvider.followUpLabel` is set and tell the filer to invent none when it is unset. It SHALL name the follow-up policy commands only when `followUpPolicy` is set.

#### Scenario: GitHub and local name no Linear tool
- **WHEN** the command is rendered for GitHub or local
- **THEN** it names no Linear tool

#### Scenario: Policy
- **WHEN** `followUpPolicy` is set
- **THEN** the command tells the filer to run `follow-up-policy.cjs labels` before filing and `check` after, with no parent
- **AND** with it unset the command names neither

### Requirement: A project adds its own ticket rules
The command SHALL list every `canonicalDocs` entry bound to `ticket`.

#### Scenario: Bound document
- **WHEN** a `canonicalDocs` entry has `bindTo: ["ticket"]` and sync runs
- **THEN** the command names that path

### Requirement: A hand-written ticket command is not overwritten
When the command's destination exists without a concertino marker, `sync` SHALL leave it byte for byte, say so, exit non-zero after completing the rest of the render, and not list it as rendered. `.concertino/ticket.md` SHALL still be written.

#### Scenario: Hand-written file
- **WHEN** `.claude/commands/concertino-ticket.md` was written by hand and sync runs
- **THEN** the file is unchanged, the output names it and sync exits non-zero

#### Scenario: Filing rules survive a hand-written command
- **WHEN** that sync has run on a project with a follow-up policy
- **THEN** the rendered orchestrator points to `.concertino/ticket.md`
- **AND** that file carries the `origin_kind` and `origin_ticket` lines and the `follow-up-policy.cjs` `labels` and `check` commands

### Requirement: Planning binds on Done when and Must not only
The rendered orchestrator SHALL tell the planning step that only `Done when` and `Must not` bind the plan, that an open `Decide` is escalated, and how to read an older ticket: its acceptance criteria and out-of-scope or must-not statements read as those two, and with neither heading its stated outcome is `Done when`.

#### Scenario: Older ticket
- **WHEN** a ticket has `Acceptance criteria` and no `Done when`
- **THEN** the text says the acceptance criteria are read as `Done when`

### Requirement: The definition says how mechanical work is marked
The definition SHALL say that mechanical work carries the `Check` part, and that the tracker label `mechanical`, where the project has one, marks a ticket as mechanical work for `concertino ticket check`.

#### Scenario: Marker
- **WHEN** the rendered command is read
- **THEN** it names the `mechanical` label and `concertino ticket check`
