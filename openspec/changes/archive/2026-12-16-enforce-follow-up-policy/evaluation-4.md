## Evaluation Report — Cycle 3 (evaluation-4.md)

Reviewed: `34b81f12e9906e3c41b98df52b4885ea1b08ef02` against base `a2d8fd895f8a87b005abd4d72cce31c24ddd36a6`.

### Phase 1: Spec Review — FAIL

One issue: task 7.4 is ticked, but only half of it is done. See change request 1. It has been there since cycle 1. My evaluations 1 and 2 said 7.1 to 7.7 were all implemented, and that was wrong for this item.

**The items of skeptic-final-1.md, all addressed**

1. Skill section 11, read in place: the "exception is scale" paragraph again follows the argument it belongs to. The dispatch check is the last part of the section, directly before section 12. It now says it also covers a ticket the driver works itself.
2. The table has a row for a wrong `neverParkLabels` or `followUpLabel` name, in the docs and in D7.
3. The notes: "in a synced checkout" is added to `docs/agent-guard.md`. The filing text and skill section 17 say to report a wrongly parked ticket to the human and not to remove the label. The rows on the check order and on a GitHub parent are added. The `report parked` cell is corrected.

Skill section 17 reads correctly in place and agrees with the rendered filing text.

**The not-enforced table against the code**

I checked every row of `docs/config-reference.md`. All are true. Run against the guard:

- Allowed, as the table says: an update that sets a parent, adds follow-up labels, sends a full `labels` list or changes the priority; a create with label ids; an unmarked follow-up with a parent.
- With `neverParkLabels: ["Bugs"]`, a correct Low bug is refused and told to add `parked`, as the new row says.
- In a checkout with no policy file and no manifest, every `save_issue` call is refused, as `docs/agent-guard.md` now says.

Read in the code: the `run.start` row (`gate-verdicts.cjs:71-72`), the CI row (`ci_gate_wait` in both merge scripts), the GitHub fields, and what `report parked` prints.

D7 in `design.md` has the same rows, and they are true as far as they go, but one lacks a case the docs have.

### Phase 2: Code Review — PASS

Issues: none.

- Full `npm test` chain at this commit, 58 steps one at a time: 58 of 58 exit 0, no rerun needed. Both new bash suites are steps 57 and 58.
- `openspec validate enforce-follow-up-policy --type change`: valid.
- Unset config: `generic` and `helio` rendered with a2d8fd8 and with this commit. Only copies of `core/scripts/` and the manifest differ. The env file is equal by `cmp -s`.
- Tracked copies are byte-equal to `core/scripts/`.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests

1. **`openspec/changes/enforce-follow-up-policy/design.md`, D7, the row "An agent removing the parked label by sending a full `labels` list ...": add the parent case.**
   Binding task 7.4 says D7 and the docs both list "an update that sets a parent on an existing follow-up". The docs row has it. D7 ends at "or an update that adds follow-up labels later".
   The guard does allow such an update. The design's own AC map says D7 is copied into the PR description, so AC4 would go out without it.
   Required: end that cell with "or an update that adds follow-up labels or sets a parent on an existing follow-up", as in `docs/config-reference.md`. Nothing else has to change.

### Non-blocking Suggestions

- D7, row "A wrong label name in the config on GitHub or local": say "parked label name", as the docs do. The new row below it covers the other two names.
- Copy the PR description's table from `docs/config-reference.md`, which is the complete one.

### Critical Path

This is the last evaluation cycle of the run. Change request 1 is the only thing between this change and a pass: one clause in one planning file, with no code, test or rendered text involved. Recommendation: make that edit and have this gate check the diff. The chain result above stays valid if only that file changes.
