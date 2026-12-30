# Changed files

- `lib/cli/ask-doctor.js` — checks the copy of the plugin Claude Code uses; warns and names both copies when it cannot tell
- `test/ask-doctor.test.js` — 13 tests for the folder, installed-copy and cannot-tell cases, with a stub `claude`
- `test/support/claude-config.js` — writes a `known_marketplaces.json` with a `github` source
- `docs/form-answers.md` — "Installing and updating": when an update is needed and when a new session is enough

## Root cause

- **Root cause:** doctor's form-hook check (`lib/cli/ask-doctor.js`) read only `installPath`, although Claude Code reads a
  relative-path plugin of a local marketplace from the folder.
- **Probe:** `claude plugin list --json`, filtered to the id `concertino@concertino`.
- **Probe output:** Claude Code 2.1.358 reports installed `version` 0.1.1, an `installPath` in the plugin cache, a
  `readFromFolder` naming the marketplace folder and `folderVersion` 0.1.2.
