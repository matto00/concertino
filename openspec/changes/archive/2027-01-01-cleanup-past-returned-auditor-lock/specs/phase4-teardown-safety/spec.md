## ADDED Requirements

### Requirement: A lease whose auditor the run log records as returned is set aside

`cleanup.sh --phase4` SHALL, for a lease matching the worktree, read the run log beside that lease and set the lease aside (remove it and report on stderr that it did and why) only when all of these hold: the lease's timestamp parses; every non-blank line of the log parses as a JSON object; the log holds at least one auditor `agent.spawn` or `agent.resume` (a start line with no `agent` field counts as one); after the last such start there is an auditor `agent.return` with `outcome=finished` in a later second than the lease's timestamp; and, when there is more than one start, the finished auditor returns in the log carry at least as many different `agent_id`s as there are starts. In every other case the lease SHALL block as a held lease does. The lease's recorded pid SHALL NOT be used to decide this.

#### Scenario: the auditor returned without a verdict

- **WHEN** a lease is held and the log records an auditor start and a later finished return, recorded once or twice
- **THEN** teardown proceeds, the lease is gone, and the output says the lease was set aside and why

#### Scenario: the auditor has not returned, or the log cannot tell

- **WHEN** the log is missing, has an unparseable line, has no auditor start, has no finished auditor return after the lease was taken, or records only an `error` or `empty` outcome
- **THEN** teardown refuses and the worktree still exists

#### Scenario: an auditor was started again

- **WHEN** the log holds two auditor starts and the finished returns name only one auditor (a repeated record, or the earlier auditor ending late)
- **THEN** teardown refuses until a finished return with a second `agent_id` is logged

## MODIFIED Requirements

### Requirement: `cleanup.sh --phase4` refuses to tear down while the auditor lease is held

`cleanup.sh --phase4` SHALL check for a held auditor lease before invoking `git worktree remove`, and SHALL exit non-zero without having removed the worktree, deleted any branch, or attempted the base fast-forward when one is held and is not set aside because the run log records its auditor as returned. The lease check SHALL NOT be subject to the settle window applied to the process probe: a held lease is a durable statement that an agent's bracketed lifetime has not closed, and SHALL refuse immediately.

#### Scenario: an auditor was killed before emitting its verdict

- **WHEN** `cleanup.sh --phase4` runs after `check-merge-readiness.sh` acquired a lease that was never released, and the log records no finished return for that auditor
- **THEN** the script exits non-zero, the worktree directory still exists, and the failure output names the held lease, its recorded pid and its timestamp

#### Scenario: teardown proceeds once the verdict has been emitted

- **WHEN** `cleanup.sh --phase4` runs after the auditor's verdict event released the lease
- **THEN** the lease check passes and teardown proceeds

#### Scenario: refusal leaves the run fully retryable

- **WHEN** the guard refuses for any reason
- **THEN** no branch has been deleted and no base fast-forward has been attempted, and a later re-run can complete teardown normally

#### Scenario: refusal is reported on the machine-parseable summary line

- **WHEN** the guard refuses
- **THEN** the `RESULT` line reports the worktree field as not removed, consistent with the script's existing failure reporting
