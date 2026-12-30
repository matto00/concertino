## Context

`installed_plugins.json` gives the cache copy's `installPath`. Claude Code documentation (plugins/loading,
plugins/cli-reference, read 2026-12-29) says:

- a relative-path plugin in a marketplace added from a local path loads in place from that folder; every other
  marketplace plugin is copied into the cache and the copy is loaded;
- `claude plugin list --json` reports `readFromFolder` for an in-place plugin, and calls `installPath` the loaded
  directory "except for" those. `readFromFolder` and `folderVersion` require Claude Code v2.1.289 or later.

The documentation gives no version in which in-place loading started. That is treated as unknown.

## Goals / Non-Goals

**Goals:** check the copy that is used; say so when that cannot be established.

**Non-Goals:** `CLAUDE_CODE_PLUGIN_CACHE_DIR` / seed directories (doctor already reads only `<config>/plugins`);
`--plugin-dir` and skills-directory plugins (not installed plugins); any change to the hook or to `doctor.js`.

## Decisions

**1. Which copy, per enabled concertino entry of `installed_plugins.json`.**

1. `known_marketplaces.json` names the marketplace with a `source.source` other than `directory` or `file`, or the
   local marketplace's manifest gives the plugin an object source: the installed copy. `claude` is not called.
2. Otherwise the plugin may be read in place. This includes a `known_marketplaces.json` that is missing, unparsable or
   has no entry for the marketplace, and a local manifest that is unreadable or does not list the plugin: none of these
   is evidence that the installed copy is used. Ask `claude plugin list --json` (cwd = the project, 15 s timeout):
   - the listed entry with this id has a non-empty `readFromFolder`: that directory is the copy used. With several
     entries of the id, take the one with the same `installPath`; with none matching and the entries disagreeing on
     `readFromFolder`, **cannot tell**;
   - the entry has none, and `claude --version` is at least 2.1.289: the installed copy;
   - anything else (no binary, non-zero exit, timeout, not JSON, plugin not listed, older or unreadable version):
     **cannot tell**, between the installed copy and the folder's plugin directory.

The folder's plugin directory comes from the manifest under the marketplace root (`source.path` for `directory`; for
`file`, the parent of the manifest's `.claude-plugin` directory, else the manifest's directory), joining
`metadata.pluginRoot` for a bare name. When it cannot be resolved (no local root known, no readable manifest, no
entry), the folder copy is **unresolved**: it neither has nor lacks the hook, and the message says it could not be
located, naming the marketplace folder when one is known.

Alternative rejected: trust the files alone and always check the folder for a `directory` marketplace. No source says
from which version that is true, and the ticket forbids reporting the hook from a folder Claude Code does not read.

**2. Outcome when it cannot tell.** The output always says so and names both copies.

| installed copy | folder copy | result |
| --- | --- | --- |
| has the hook | has the hook | pass ("registered"), plus a note: cannot tell which copy is used, both named |
| lacks it | lacks it | fail, both named |
| they differ, or the folder copy is unresolved | | warning, never "registered" |

**3. "Cannot tell" (copies differ or one is unresolved) is a warning**, exit 0 as far as this check goes. A failure would be the reported
bug again for every owner whose folder is in fact read; a pass would claim a hook that may not be loaded. The warning
never prints "registered"; it names both directories, says which one has the hook, why doctor could not tell, and what
settles it. Trade-off: a CI that only reads the exit status does not see it.

**4. Aggregation.** `disableAllHooks` fails first, as today. Otherwise any concertino entry whose used copy registers
the hook passes; else any cannot-tell entry that is not "both lack" warns; else fail. A passing entry does not hide another entry's cannot-tell warning. `claude --version` has the same timeout. A failure for a folder that is read names the folder and
says to update the folder and start a new session, not to run `claude plugin update`.

**5. Other-hook warnings** scan the copy used; both resolved copies when unknown.

**6. Output** takes only paths from `claude`'s answer, plus a fixed reason of our own; never its raw output or errors.

**7. Testing.** `inspect(out, { timeoutMs })` takes the timeout as a function argument (default 15 s) so the hanging
case can be tested in-process with a short one; there is no environment knob. `test/support/claude-config.js` also
writes a `known_marketplaces.json` with a `github` source, so the existing tests keep a certain installed copy.

## Risks / Trade-offs

- `claude plugin list` can be slow: it runs only for a local marketplace, once per doctor run, with a timeout.
- The `claude` on PATH may not be the one that runs sessions: accepted, doctor already checks that binary.
- Disabled and project-scoped state keeps coming from the settings files, unchanged.
