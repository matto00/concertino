## Evaluation Report — Cycle 7 (evaluation-9.md)

Reviewed HEAD: b9a2cd56f359672a990de2d5303c94790879d617, base a2d8fd895f8a87b005abd4d72cce31c24ddd36a6. Read: `git diff 941571d HEAD`. Work list: tasks.md section 10.

### Phase 1: Spec Review — PASS

- Section 10 is done, each item by halves, with one inexact reason in 10.3 and 10.7 (suggestion 1). The change request of skeptic-final-3 is fixed.
- The rendered GitHub filing step was followed in a scratch repository with an invented origin and a `gh` stand-in that keeps state: `labels`; `gh issue create` with an escaped body and with `--body-file`; `check`; a FAIL for a missing label and for a near miss, corrected with `gh issue edit`; `ticket.filed` with `ticket_id="#13"`. Every command worked as written. The bodies arrived with their backticks and `$` intact.
- The Linear step was followed with stubs: `labels`, the `save_issue` payload through the guard (allowed; refused with a parent), `check` FAIL and PASS, `ticket.filed`.
- Rendered text for GitHub with the policy: the only Linear words left are the two older lines named in the brief, the same in the three harnesses. The placement paragraph still follows the filing step. The added policy text is the same for the three harnesses.
- The script messages, the docs and "Check the ticket before every dispatch" name no tool of the other tracker. Section 17 keeps its older Linear text and has the GitHub paragraph beside it.
- `check` on GitHub: 17 odd ids, all refused, `gh` not called.
- The reason for `dispatch` taking `GH-12`, tested on a2d8fd8's own `setup-worktree.sh`: `#12` is refused and `GH-12` is accepted. So the decision is right. The wider sentence "needs an id with a dash" is not: see suggestion 1.
- The D7 and docs tables are equal and unchanged since 941571d. `openspec validate --strict` passes.

Issues: none blocking

### Phase 2: Code Review — PASS

- Full chain at this HEAD: 58 of 58 steps exit 0. Node step: 4205 tests, 0 failed, 0 skipped (concurrency 3). `follow-up-policy.test.sh` 47, `follow-up-policy-render.test.sh` 190.
- 8 mutations, all red: the GitHub text (two ways), the `ticket.filed` id, the quoted check, the id check off and loosened, the comma, the guard wording. Files restored.
- Byte equality, three harnesses, env file by `cmp -s`:
  - policy unset against a2d8fd8, linear, github and local, with and without `followUpLabel`: only the copied scripts, their README and the manifest differ;
  - Linear with the policy against 941571d: only `agent-guard.cjs`, `follow-up-policy.cjs` and the README differ.
- Tracked script copies equal `core/scripts/`.

Not run: real `gh` and real Linear. The `gh` behaviour is a stand-in's.

Issues: none blocking

### Phase 3: UI Review — N/A

### Overall: PASS

### Non-blocking Suggestions

1. "`setup-worktree.sh` needs an id with a dash before the number, like `GH-12`" is not exact. It takes the part after the last dash and wants digits, so it accepts a bare `12` too (tested on a2d8fd8). It is `dispatch` that refuses a bare `12` ("is not a ticket id"), by the id shape the gate scripts share. The sentence stands in `docs/config-reference.md` (`dispatch` row), D3 of design.md, the comment in `follow-up-policy.cjs` and a test name. Suggested: "because `setup-worktree.sh` accepts `GH-12` and refuses `#12`".
2. `skills/concertino-fleet-driver/SKILL.md`, section 17, GitHub paragraph: it gives `--body "<body>"` without the warning the orchestrator text has. A backtick in that body runs as a command. Add "escape any backtick or `$`, or use `--body-file <path>`".
3. The rendered GitHub step: a double quote in the body needs escaping too, and the title has the same problem. Suggested: "escape any backtick, `$` or double quote in the title and the body".
4. A label name that holds a comma: as far as I know `gh` splits a `--label` value at commas, so such a name needs `gh`'s own CSV quoting. Not tested.
