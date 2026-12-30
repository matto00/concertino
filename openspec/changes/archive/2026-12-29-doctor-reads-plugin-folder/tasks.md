## 1. Check

- [x] 1.1 `lib/cli/ask-doctor.js`: decide the copy used (design decision 1), with a bounded `claude` call
- [x] 1.2 `lib/cli/ask-doctor.js`: pass / warn / fail and messages (decisions 2 to 6)

## 2. Tests

- [x] 2.1 `test/ask-doctor.test.js`, all with a stub `claude` on a controlled PATH and a temporary
      `CLAUDE_CONFIG_DIR`: folder read (pass, fail); installed copy (fail although a folder has the hook; pass); cannot
      tell (no `claude` (assert on the Form answers section), older version, `plugin list` failing / hanging / non-JSON,
      ambiguous entries); agreeing copies both have (pass, both named, says cannot tell) and both lack (fail, both named)
- [x] 2.2 Folder resolution: `file` source; `metadata.pluginRoot` with a bare name; object source checks the installed
      copy without calling `claude`; a non-local marketplace likewise; unresolvable folder and missing / broken
      `known_marketplaces.json` (warn, not fail, not registered)
- [x] 2.3 Another hook in the folder copy is warned about when the folder is used, and in both copies when unknown
- [x] 2.4 A stub `claude` that prints a sentinel on stdout and stderr and fails: the sentinel is not in doctor's output
- [x] 2.5 `test/support/claude-config.js`: add the `known_marketplaces.json` entry (design decision 7)

## 3. Docs

- [x] 3.1 `docs/form-answers.md`, "Installing and updating" only: when an update is needed, when a new session is enough
