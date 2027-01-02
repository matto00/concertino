## MODIFIED Requirements

### Requirement: Setup validates the ticket's premise before branch derivation

The premise step of Setup (`lib/next/procedures/premise.md`, which `concertino next` names first) SHALL include a check,
run after fetching the ticket and before deriving a branch name, that checks the ticket's stated premise against the
live tree: cited facts/paths/symbols/counts, a bug/incident ticket's stated root cause,
whether acceptance criteria are already satisfied on the base branch, and collisions with
recently-merged sibling tickets (scoped to the ticket's own Linear parent/epic relation, if
any). The step SHALL run before `setup-worktree.sh` is called.

#### Scenario: A ticket citing a specific file and root cause is checked before the worktree exists

- **WHEN** Setup begins for a ticket whose description states a root cause tied to a specific
  file or symbol
- **THEN** the orchestrator verifies that claim against the live main checkout before deriving
  a branch name or calling `setup-worktree.sh`

### Requirement: The premise-validation step writes a fixed-shape evidence artifact

The orchestrator SHALL write a `premise-validation.md` artifact at the main checkout's repo
root (a bare filename, required for `persist-evidence.sh` to resolve the correct destination),
containing a `## Premise Validation` section with three answered fields — `**Claims
checked:**`, `**Already-done scope:**`, `**Sibling collisions:**` — a `**Verdict:**` line
whose value is one of `no-drift`, `minor-staleness`, `material-drift`, and the lines `**Type:**`, `**Branch:**`,
`**Speed:**` and `**Agent merge:**` that `concertino next` reads. It SHALL be written apart first; the copy to that
name, the `persist-evidence.sh "$TICKET_ID" premise-validation.md` call, and the removal of the
repo-root copy SHALL be issued as a single shell invocation against the main checkout's
absolute path, to shrink (though not eliminate — see the `premise-validation` capability's
design notes) the cross-run collision window on that fixed filename in the fleet model, and
the copy SHALL be removed regardless of outcome, leaving no stray untracked file behind.

#### Scenario: The evidence artifact is written before branch derivation

- **WHEN** the premise-validation step completes
- **THEN** `.concertino/runs/<TICKET_ID>/evidence/premise-validation.md` exists and contains a
  `## Premise Validation` section with all three fields and a `**Verdict:**` line, and no
  `premise-validation.md` remains at the main checkout's repo root

### Requirement: Material drift raises a structured ticket-drift escalation

The orchestrator SHALL raise an escalation using `gather-escalation-context.sh ticket-drift`
(per the `escalation-context` capability's `ticket-drift` kind) when the premise-validation
step finds drift that changes what would get built — a refuted root cause, scope already
fully implemented, or a sibling collision that invalidates the ticket's enumeration. The
escalation SHALL carry `claimed` set to what the ticket states, `actual` set to what the live
tree/base branch shows, and `options` covering at least `proceed-as-written`,
`proceed-with-restated-scope`, and `halt`, and SHALL be raised via the orchestrator's existing
"How to raise one" escalation procedure (TUI-liveness check, topology branch, per-call
timeout) rather than a bespoke raise path.

#### Scenario: A refuted root cause raises a ticket-drift escalation

- **WHEN** the premise-validation step finds that a bug ticket's stated root cause does not
  hold against the live tree
- **THEN** the orchestrator raises a `ticket-drift` escalation with the claimed root cause, the
  actual finding, and the proceed/re-scope/halt options, and does not call
  `setup-worktree.sh` until it is resolved

### Requirement: The premise-validation cost is bounded on a no-drift ticket

On a ticket with no drift, the premise-validation step SHALL require no sub-agent spawn, no
escalation, and no additional gate/loop beyond the existing Setup sequence — its cost is bounded
to a read/verification pass over the ticket's own cited facts plus one `persist-evidence.sh`
write of the `premise-validation.md` artifact and its step record.

#### Scenario: A ticket that cites no specific facts costs one evidence write

- **WHEN** a ticket describes new, self-contained work with no cited files/paths/counts/root
  cause and no epic siblings
- **THEN** the premise-validation step records `**Verdict:** no-drift` with a brief
  `**Claims checked:**` note (e.g. "no specific facts cited") and proceeds, having spawned no
  sub-agent and raised no escalation
