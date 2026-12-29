## Evaluation Report — EVAL_CYCLES=0 (evaluation-2.md)

Reviewed commit: 892f32d3f564ea8fbeb9e23108ac303b9c14030a (delta from 75fcf44).

Evaluation-1 passed 75fcf44 and missed both findings below.

### Phase 1: Spec Review — PASS
Issues: none. `design.md` decisions 5 and 6, the spec delta and `changed-files.md` describe the new behavior. `openspec validate --strict` passes for the change and for `ticket-drafting-escalation`.

### Phase 2: Code Review — PASS
Gate: `npm test`, run once under `nice -n 19 taskset -c 0,1`: exit 0, node tests 4907 pass and 0 fail.

1. Label ids on create: fixed. `judgeNewIssue` marks a call as unnamed when any label carries an `id` or has no string name, and `judgeFollowUp` refuses it before follow-up detection, with the "send labels by name" route. Names beside ids are still read. With no policy, `judgeFiling` returns before this, so the guard stays silent. Tests cover id only, name with id, mixed lists, and no policy.
2. GitHub quoting: fixed. Both GitHub filing texts share one rule: the body goes in a file passed with `--body-file`, the title is single-quoted with `'\''` for an inner quote, and a label with a comma gets CSV quotes. The render tests assert it for both texts.

The two small items are fixed. Removing `follow-up-filing` from `ROUTED` leaves the refusal text's behavior the same. The checked-in guard copy differs from core only by the sync header.

Issues: none.

### Phase 3: UI Review — N/A
No UI review is configured.

### Overall: PASS

### Non-blocking Suggestions
- `lib/cli/render.js`, the policy GitHub text (`githubFiling`): the create command still shows `--label "<name>"` in double quotes. A label name holding `$` or a backtick would expand. Single quotes would match the title rule.
- `openspec/specs/followup-triage/spec.md:192` still names `mcp__linear__save_issue`; the change's spec delta replaces it at archive.
