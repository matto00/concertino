# dev-server-process-identity Specification

## Purpose
Prevents a canonical server-start script from silently adopting a healthy-but-foreign process as this run's dev/backend server, closing the class of bugs where a run measures or writes into the wrong worktree.

## Requirements

### Requirement: Reuse path verifies process identity before adopting a healthy server
When `start-servers.sh`'s reuse check finds a process already responding healthily on the expected health URL, it SHALL determine the local port from that URL and, when a single local pid can be found listening on it whose `/proc/<pid>/cwd` is readable, verify that the resolved cwd falls under the run's `WORKTREE_PATH` before treating the response as this run's server. A pid found and readable whose cwd does not resolve under `WORKTREE_PATH` SHALL be treated as a mismatch: the script SHALL exit non-zero and SHALL NOT signal that process. Passing this check is necessary and not sufficient for reuse.

#### Scenario: Reusing a server that genuinely belongs to this worktree
- **WHEN** `start-servers.sh` finds a healthy response on the expected port, the responding process's cwd resolves under `WORKTREE_PATH`, and the launch record matches
- **THEN** the script reuses it and prints `READY <label>=<url>`

#### Scenario: A bare, foreign process is healthy on the expected port
- **WHEN** a server was started from a cwd outside `WORKTREE_PATH` and is healthy on the exact local port the resolved health URL points at
- **THEN** `start-servers.sh` does not reuse or signal it; it reports the mismatch and exits non-zero

#### Scenario: Process identity cannot be determined
- **WHEN** the health URL has no discoverable local port, or no local listener pid is found, or more than one is found, or the single pid's cwd is unreadable
- **THEN** the identity check alone is not a mismatch, and the server is reused only if the launch record matches

### Requirement: Role docs prohibit bare tool invocation where a canonical script exists
`core/roles/executor.md`, `core/roles/evaluator.md`, and `core/roles/skeptic.md` SHALL each state explicitly that agents must never invoke `npm`, `vite`, `sbt`, or `npx playwright` bare when a canonical script exists for the same purpose (e.g. `start-servers.sh` for starting dev/backend servers).

#### Scenario: A role doc is read for server-start guidance
- **WHEN** an executor, evaluator, or skeptic reads its own role doc for how to start or verify dev/backend servers
- **THEN** the doc states that the canonical script must be used, and that a bare invocation of the underlying tool is prohibited for that purpose

### Requirement: Reuse requires proof the server was started from the current code
`start-servers.sh` SHALL record at launch a fingerprint of the worktree's code, the start configuration and the listener's process identity, and SHALL reuse a healthy server only when all three match the current state. The code fingerprint SHALL NOT change when only `openspec/changes/` or `.concertino-*` files change, or when identical content is committed. When the fingerprint cannot be computed, the script SHALL NOT reuse. The log line for a reuse SHALL name the check that justified it. The rule applies to backend and frontend alike.

#### Scenario: Code changed since the server was started
- **WHEN** a server started by an earlier run is still healthy and a source file has since changed
- **THEN** the script does not report reuse; it stops that server, starts a new one and the new one serves the current code

#### Scenario: Unchanged code
- **WHEN** the script runs twice with no code change between
- **THEN** the second run reuses the same process and the log names the code fingerprint match

#### Scenario: Healthy server with no launch record
- **WHEN** a healthy server under `WORKTREE_PATH` has no launch record
- **THEN** it is not reused; it is replaced

#### Scenario: Two labels share one port
- **WHEN** both health URLs use one local port and the first label has started or verified it in this invocation
- **THEN** the second label does not stop that server; when healthy it reuses it and the log names the first label

### Requirement: Only an attributable listener is recorded
After the health wait, `start-servers.sh` SHALL record a listener identity only for a process whose cwd resolves under `WORKTREE_PATH` or that belongs to the launched process group. An unattributed listener SHALL never be signalled.

#### Scenario: A foreign process takes the port during the launch
- **WHEN** the single listener after the health wait has a readable cwd outside `WORKTREE_PATH` and is not in the launched group
- **THEN** the script prints `FAIL`, records no listener, and neither this run nor a later one signals that process

#### Scenario: Attribution cannot be determined
- **WHEN** the listener's origin cannot be determined
- **THEN** the record's listener field is empty and reuse rests on fingerprint and configuration

### Requirement: A stale server that cannot safely be stopped fails the run
Before launching, `start-servers.sh` SHALL stop this label's leftover processes, signalling only those it can attribute to this run (matching launch record, or cwd under `WORKTREE_PATH`) through `stop-servers.sh`, without stopping the other label's server. If a stale or unattributable listener remains, the script SHALL exit non-zero, emit a failing `gate.result`, and start nothing.

#### Scenario: Stale server cannot be attributed or stopped
- **WHEN** a healthy server does not match the launch record and cannot be stopped
- **THEN** the script prints `FAIL`, exits non-zero and prints no `READY` line for it

#### Scenario: The launched leader exited but its group survives
- **WHEN** an earlier launch's leader is gone and members of its process group are still running
- **THEN** that run and every later one prints `FAIL` and launches nothing until the group has exited
