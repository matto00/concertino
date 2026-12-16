## Evaluation Report — Cycle 6 (evaluation-7.md)

Reviewed HEAD: ced5562618dbe1b867bf81277b3777684cea6fbe, base a2d8fd895f8a87b005abd4d72cce31c24ddd36a6. Judged against the owner's scope ruling: Linear and GitHub only. Commit 73697cd is an ancestor of HEAD.

### Phase 1: Spec Review — PASS

Section 9, each item by halves:

- 9.1 The local lookup, strict reader, local report and their tests are gone; no reference to the removed `lib/local-ticket.cjs` is left. The remaining mentions of local files in code, docs, schema, skill and tests all say "not supported yet" or test the project without a policy. `lib/ui` is identical to a2d8fd8.
- 9.2 Run by hand for `local` and `manual` on an existing render: `validate`, `sync` and `sync --dry-run` exit 1 with the reason and the remedy; the render stayed the same, env file included (`cmp -s`); no policy file or policy text. `report parked` exits 1 with the same text. `diff` and `doctor` exit 0 and claim nothing about the policy. `followUpPolicy: null` is refused too. A hand-made policy file of either kind is refused by `labels`, `dispatch`, `check` and by the guard.
- 9.3 Base and branch side by side for a local project with no policy, a ticket labelled `parked` included: same exit codes and output of `sync`, `setup-worktree.sh` and `triage-followup.sh`, apart from paths, the commit hash and the count of rendered paths. The render differs only in the copied scripts, their README and the manifest; env file equal.
- 9.4 Near misses are listed with a note on both providers. Names that only contain the parked name (`unparked`, `parked cars`) are dropped. Unreadable label lists are failed reads. Totals count parked and near-miss tickets apart, and "none open" never stands above a listed ticket.
- 9.5 The README row is in the right order.
- 9.6 The D7 table and the docs table are equal, row for row (21 rows).
- 9.7 Evidence is refreshed, and the two mutants that did not go red are named as such.

Ticket clauses, the clause map and each SHALL were read against the code for Linear and GitHub. All hold. Request 3 of evaluation-6 is answered in the spec: the parent check is Linear only, and the guard refusal is limited to `removeLabels`. `openspec validate --strict` passes. CONSTRAINTS C1 to C5 are honoured.

Issues: none blocking (see suggestion 1).

### Phase 2: Code Review — PASS

- Full chain at this HEAD: 58 of 58 steps exit 0; step 1 ran 4199 node tests, 0 failed, 0 skipped (with `--test-concurrency=3`). `follow-up-policy.test.sh` 47, `follow-up-policy-render.test.sh` 139.
- 11 mutations, all red: both local refusals, the `manual` name, the Linear query, the two row filters, the unreadable GitHub label list, the near-miss note, the near-miss refusal in `dispatch`, the GitHub lookup, and the exit check in `setup-worktree.sh`.
- The `GIT_DIR` probe still refuses the parked ticket.
- Removing the local tests did not open a gap: parked, failed lookup, nothing left behind and label gone stay covered end to end on Linear, and parked and label gone on GitHub.
- All changed files under `core/scripts/` equal their tracked copies.

Not run: no live tracker call by me. The live result is the executor's, in `evidence/live-lookup.txt`.

Issues: none

### Phase 3: UI Review — N/A

### Overall: PASS

### Non-blocking Suggestions

1. The D7 and docs row "A parent on a GitHub follow-up ..." ends with "`report parked` can note only a never-park label there". Since 9.4 it also notes a near miss on GitHub, so the sentence understates the code. The same wording is in D10 of design.md (first paragraph), in the docs sentence "on GitHub only the never-park label", and in the header of `lib/cli/report-parked.js`. The next sentence corrects it in all but the table. Suggested: "only a never-park label or a near miss". If it is changed, change D7, the docs and the PR description together.
2. `docs/config-reference.md`, `labels` row: "except for case" should be "except for case or surrounding white space", as the code does.
3. A ticket with both `parked` and `Parked` gets the note "dispatch refuses this ticket until the spelling is fixed". It stays refused after that fix, because it is parked.
4. `lib/cli/help.js`, `report parked`: the text does not mention near misses.
