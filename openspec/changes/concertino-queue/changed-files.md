- `lib/queue/file.js` — new: queue file read/validate, numbered lock, atomic write, change log
- `lib/queue/state.js` — new: merged detection, state derivation, listing and busy count (reads only)
- `lib/cli/queue.js` — new: `concertino queue` commands, `next` with claim and follow-up check, text output
- `bin/concertino` — register `queue` (raw argv)
- `lib/cli/help.js` — `queue` usage block
- `lib/cli/completion.js` — `queue` completions
- `lib/cli/fleet.js` — `queue` field in the snapshot; an unreadable file is `queue.error`
- `lib/cli/gitignore.js` — doctor probes `queue.json` and `queue-log.jsonl`
- `skills/concertino-fleet-driver/SKILL.md` — sections 1 and 11 use the queue
- `docs/queue.md` — new: commands, states, limits
- `README.md` — pointer to `queue`
- `test/queue-fixture.js`, `test/queue-file.test.js`, `test/queue-state.test.js`, `test/queue-cli.test.js` — new tests, temporary directories only
- `test/init-gitignore.test.js` — doctor's list of exposed paths now ends with the two queue files

The `concertino helio night` criterion is not checked here: the fleet driver checks it after merge. The PR must say so.
