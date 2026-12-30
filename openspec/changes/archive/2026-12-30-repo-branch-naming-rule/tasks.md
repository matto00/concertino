## 1. Setting and rendering

- [x] 1.1 Add `project.branchNaming` to `config/concertino.schema.json` (`type: ["string","array"]`, string items) and validate it in `lib/config.js`
- [x] 1.2 Replace the two lines of step 3 in `core/roles/orchestrator.md` with `{{block:branchNaming}}` and render it last in `lib/cli/render.js` (design decisions 2 to 4); reflow nothing else

## 2. Dashboard

- [x] 2.1 `lib/ui/reducer.js`: change only the change-name line (design decision 5)

## 3. Tests

- [x] 3.1 Render and validation tests: rule set, rule unset (byte for byte today's step 3), placeholders verbatim, invalid values
- [x] 3.2 Reducer test for the four branch forms and a two-part name
- [x] 3.3 Shell test running the real `setup-worktree.sh`, `squash-branch.sh` and `cleanup.sh --phase4` over the four forms, plus the `..` refusal (under `test/scripts/`, found by name)

## 4. Docs and renders

- [x] 4.1 Document the setting in `docs/config-reference.md` under `project`, with helio's rule as the example
- [x] 4.2 Re-render any tracked rendered copy that changes; record the orchestrator word count with no rule, before and after

No tracked rendered copy changes. Orchestrator words with no rule, rendered with this repo's config: claude-code 24751 before and after, codex 24219 before and after, opencode 24238 before and after (output identical).
