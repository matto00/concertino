## Skeptic Report — final gate (round 2, skeptic-final-2.md)

Reviewed HEAD `35bcebae1cbfe9331b7be084057ae8ca9358072f` against live base `9d48f0be5b4ca67a0af49df30a3b175c9e058fc6`.

### What I verified (with evidence)

- Round 1's change request is fixed: read the delta `cd1d441..HEAD` (`al_file_digits`, `al_alive`, the four wrappers, the new cases).
- Run at this HEAD, nice 19, one at a time, all rc 0: assert-helpers 310/0, start-servers-freshness 67/0, stop-servers 22/0, escalation-waiter-target 30/0, doctor-artifacts 17/0, follow-up-policy-render 197/0, standalone-triage-render 23/0.
- The Node suite and the other shell suites were not re-run this round. The delta since round 1 (where I ran them) touches only shell test files, and evaluation-2.md reports 4813/0 and all 64 shell suites at exit 0.
- AC2, AC3, AC4: unchanged since round 1.
- Listed every function defined in the shell tests and read the call sites of those whose empty or "no" answer can be expected. Two gaps remain, both reproduced below.
- UI: none.

### Verdict: REFUTE

### Change Requests

1. `test/scripts/follow-up-policy-render.test.sh:25`: `hasnt` is a "does not contain" helper that was not routed through the library, and it passes over a file that could not be read. Probe, with the real definition cut from the file and the file missing:

   ```
   cat: .../nope/.claude/settings.json: No such file or directory
   PASS no save_issue in the hook matcher
   ```

   The call sites that read in the argument are lines 88, 159, 182 and 183 (`hasnt "..." "$(cat ...)" ...`); line 165 takes `$SETTINGS`, read at line 161. At 159 an unmatched glob passes the same way. This contradicts AC1, the spec requirement "A search that cannot run is a failure" (scenario "Negative assertion over a missing file") and the proposal's "every search-based assertion and counting helper".

   Required: an unread input must not pass these. For example, make `has`/`hasnt` library wrappers and read through a value helper whose failure token `hasnt` rejects (`al_found` or `al_counted`; an empty string from a failed `cat` must not pass either), or give `hasnt` a file form and pass it the path. A wrapper change alone is not enough, because `assert_str_lacks` also passes on an empty string or on the token. Add the case to `assert-helpers.test.sh` so it fails on the current definitions.

2. `test/scripts/standalone-triage-render.test.sh:30` (`extract_standalone_bullet`) and `render_with_label` (about line 160): when they cannot read or render, they give an empty string or `SYNC-FAILED: ...`, and both satisfy the negative checks. Probe, running lines 191-200 as written with an empty `BULLET`:

   ```
   PASS label: linear with no followUpLabel emits no label instruction
   PASS label: linear with no followUpLabel emits no relatedTo instruction
   ```

   The `linear ''` render (line 190) and the `local ''` render have no positive assertion on the same value, so a failed sync, a missing orchestrator file or a moved bullet leaves those three checks green. The extractor's own `awk` error on a missing file does not fail anything. This contradicts the spec requirement "A failed read is not an empty answer".

   Required: a failed render or an empty extraction must fail those checks (the extractor yields the library token, and the negative checks test `al_found` first, or each render gets a presence check as the `local` fixture has at its `[ -n "$BULLET" ]` line). Add the case to `assert-helpers.test.sh`, and list both files in `files-modified.md`.

### Non-blocking notes

- `escalation-waiter-target.test.sh:56` `_gone` is `! kill -0`, so a failed probe reads as "gone", unlike the other wait predicates the proposal exempts. It is only given `$!` pids, so I ask for no change.
- `check-merge-readiness.test.sh:244-245` (`run_check_spied`) counts with `cat` and defaults to 0. Its one assertion expects 5, so it cannot pass falsely.
- `emit-event.test.sh:83` expects "" from an inline `pgrep ... 2>/dev/null`, so a broken `pgrep` passes it. Inline assertions are a stated non-goal.
- `evaluation-2.md` is untracked in the worktree.
