## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed `6b376e387eab89333a4783bdda26d2b1d13ec07b` against live-resolved base `16e77d20704c0d2ba7e4fb070def650605b03b51`.

### What I verified (with evidence)
- Spawn-cwd guard: `READY ambient=/home/matt/Development/concertino branch=task/do-not-edit-render-banners/CON-137`.
- Gates, my own run: the full `npm test` command list under `nice -n 19`, `--test-concurrency=2`: exit 0. Node tests 4770 pass, 0 fail; the shell suites ran to the end.
- `openspec validate do-not-edit-render-banners --strict`: valid.
- Diff: `lib/cli/`, docs, tests, `core/scripts/pricing-table.json` wording, and the re-rendered `scripts/concertino/` (one added line per file, plus that wording). `git diff --summary` shows no mode change. `.claude/settings.json` is not in the diff. The guard changes are comment lines only.
- AC1: a fresh three-harness sync into a scratch directory shows the marker with the right source in the claude, codex and opencode agent/command/role files, a law, `speeds.json`, `follow-up-policy.json` and scripts. Shebangs stay on line 1 and frontmatter on byte 0. The completeness test walks the manifest and has a short, documented exception list.
- Readers of marked files: `resolve-speed.sh fast` returns the right JSON; `follow-up-policy.cjs labels priority=low` works on the marked policy file, and a later sync without the policy still deletes it; `concertino upgrade` still reads the versions.
- AC5: `git grep` finds no rendered script that reads its own file with sed, awk, head, tail or grep, so the added line shifts no self-read. The only "keep this current yourself" text (`pricing-table.json` and its docs) is reworded.
- AC2-4: `docs/config-reference.md` keeps the rendered-output text; the diff only adds the marker section next to it.
- Doctor/diff: covered by `test/render-markers.test.js` (clean after sync, reports a hand edit), which passed.
- UI: none configured. No servers started.

### Verdict: CONFIRM

### Non-blocking notes
- `adapters/codex/agent.toml.tmpl:1` still says "Edit core/roles/{{role}}.md". For a role rendered from a project override, that contradicts the marker above it, which names `.concertino/roles/<role>.md`. The marker is the correct one; dropping the path from the template line would fix it.
- `lib/cli/marker.js:154` throws on an unknown extension. A stray file under `core/scripts/` or `core/laws/` (`cleanup.sh~`, a vim swap file, `.DS_Store`) used to be copied and would now stop sync part-way. The error names the file. npm packaging excludes the common cases, so this affects source checkouts only. A possible follow-up is to skip dotfiles and backup files.
- Task 3.2 asks for the audit result to be recorded in the PR; carry the "Audit" paragraph of `files-modified.md` into the PR body.
- Delivery: `scripts/concertino/lib/merge-settings.cjs` changes content here, so the main checkout's local mode-only change will likely block its post-merge fast-forward. Report and leave it, as instructed.
