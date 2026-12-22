# CON-155: start-servers.sh reuses a stale JVM and reports "already healthy", so an evaluator can review the wrong binary

## Description

`start-servers.sh` decides the backend is already running by probing health, and on success prints `backend already healthy ... reusing` and returns. The health probe answers "a JVM is listening and healthy"; it does **not** answer "the JVM listening is the one built from the current working tree."

So after the executor rebuilds, the previously-started JVM is still serving the **old** binary, and the script hands the evaluator a server that does not contain the change under review, while reporting reassuring success.

Observed twice in the HEL-590 delivery run (helio): cycle 2 and cycle 3 evaluations both got `already healthy` against the previous cycle's binary. Cycle 2's binary returned zero data.

A stale broken binary makes a real fix look broken; a stale working binary gives a confident PASS on a feature that does not work.

Whatever check is chosen, the failure mode should be **loud**: refusing to reuse and restarting is a fine default, and is strictly safer than reusing. Reuse is an optimization; correctness of the reviewed artifact is not. Timestamp comparison is the cheap approach; an artifact-identity check is stronger. The choice should be deliberate.

## Acceptance criteria

- [ ] `start-servers.sh` does not reuse a running backend whose binary predates the current build output.
- [ ] When it does reuse, the reuse is justified by a check stronger than "health endpoint responds", and the check is named in the log line rather than a bare "already healthy".
- [ ] Mutation-proven: with a stale server deliberately left running after a rebuild, the script restarts (or fails loudly) rather than reporting reuse. Confirm the assertion can go **red**.
- [ ] Same treatment considered for the frontend dev server, or an explicit note recording why it does not have the same exposure (do not assume either way without measuring).

## Notes

- The fix belongs in Concertino's `core/`; consuming repos get it via `concertino sync`. Never patch helio's rendered copy.
- Testing constraint from the owner: hermetic fakes only (stub commands, scratch-dir throwaway ports, processes the test starts itself). No real helio, JVM, sbt or npm dev server.
