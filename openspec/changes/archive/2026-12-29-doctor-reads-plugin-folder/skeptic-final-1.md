## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed commit `1461aa5125889e3f030344d853844bd4f93e34f1` against the live-resolved base
`54d4eb280a93c98cc6abc2aa207f09e976fa0c95`.

### What I verified (with evidence)

- **Full gate:** `npm test` (two CPUs, `nice -n 19`): exit 0. Node tests 5018, pass 5018, fail 0, skipped 0; the shell
  scripts that follow completed (last one: 180 passed, 0 failed).
- **Tests can fail (R1):** in a throwaway copy of HEAD I made `usedCopy` trust a folder on disk when `claude` cannot
  settle which copy is used (the "Must not" violation). `test/ask-doctor.test.js` went to 12 pass, 8 fail.
- **The reported symptom, on a real machine, read-only:** Claude Code 2.1.358 lists the plugin with `version` 0.1.1, an
  `installPath` in the cache, a `readFromFolder` and `folderVersion` 0.1.2. The cached 0.1.1 copy has no
  `hooks/ask-record`, which is all the old code looked at. `inspect()` from HEAD returns
  `{"fail":null,"registered":true,"warnings":[]}`.
- **External facts:** the public Claude Code docs (`plugins/cli-reference`, `plugins/loading`) say `readFromFolder` is
  the plugin's source directory inside the marketplace folder, requires 2.1.289 or later, and that a relative-path
  plugin of a locally added marketplace loads in place. The code and `docs/form-answers.md` agree with this.
- **Acceptance criteria:**
  1. Folder read is checked there: `usedCopy` returns `said.folder`; test "a plugin read from a folder is checked there".
  2. Installed copy without the hook still fails: `said.installed` and `local.copied` return the install path; tests
     "a plugin read from the installed copy ..." and "a plugin that is always copied ...".
  3. Cannot tell names both: the `cannotTell` message in `inspect`; tests for each reason, plus both-agree and
     unlocatable-folder cases.
  4. Docs: "Installing and updating" in `docs/form-answers.md` separates the in-place case (new session or
     `/reload-plugins`) from the copied case (plugin update and restart).
  5. Each case has a test with a stub `claude` or none on PATH.
- **Must not:** a folder copy alone never yields "registered". That needs `readFromFolder` from `claude`, or both copies
  registering the hook. The mutation above shows the tests guard this.
- **Callers:** the only consumer of `checkFormHook` is `lib/cli/doctor.js`; its signature is unchanged.
- **Merge with current `origin/main`** (one commit ahead of the base): `git merge-tree` reports no conflict. The test
  run above is of the branch, not of the merged tree.
- **Privacy:** the committed change dir has no home-directory path; `claude` output and errors are never printed.
- **Debugging law:** `changed-files.md` records the root cause and probe, and the new tests cover the fixed path.

### Verdict: CONFIRM

### Non-blocking notes

- "Cannot tell" with copies that differ is a warning (exit 0 for this check). It is a sound reading of the third
  acceptance criterion, and the design states the trade-off: a caller that reads only the exit status will not see it.
  On a local marketplace with a Claude Code older than 2.1.289, an installed copy without the hook therefore warns
  instead of failing. No action recommended.
- The evaluator's suggestion to split `inspect` is reasonable when the function is next changed; not now.
- Follow-up, not filed; recommendation: low priority. Committed `workflow-state.md` files under `openspec/` already
  hold `WORKTREE_PATH` with a local home path in a public repository (157 tracked files match). This change's copy is
  still untracked and will carry the same if delivery commits it. It predates this ticket.
