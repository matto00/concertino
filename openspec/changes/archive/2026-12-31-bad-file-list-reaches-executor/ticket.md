# CON-238: A badly written list of changed files no longer stops a finished ticket

## Description

A finished ticket is not stopped because its list of changed files uses short forms.

**Why:** The squash check reads `changed-files.md` and accepts only full names, but the executor is never told so. Lists with braces or globs, such as `docs/{a,b}.md`, are found only at the squash, after every review, and the refusal goes to the owner.

## Done when

* The executor's instructions name the forms the list may use: one full path in backticks per line, no braces, no globs.
* A list the squash would refuse is found and sent back to the executor before the reviews start. (fails today)
* At the squash, a refusal that is only about how the list is written goes back to the executor, not to the owner. (fails today)

## Must not

* Expand braces or globs: that widens what a list can cover.
* Let a lane add a file to the list that the reviewed change does not contain. A file nobody declared stays a stop for the owner.

## Owner's decision (binding, 2026-12-31, after the evaluation rounds)

The helper that guesses from odd spellings who should fix a refused list goes away. The rule is:

1. If any line of a refused list is not in the documented form, the list goes back to the executor, once.
2. If a file is still undeclared after that, it goes to the owner.
3. Unchanged: a file that changed after the last review always goes to the owner, however the list is written.

No support is added for more spellings. The red lint test goes with the old helper. The spec and design text describe this simpler rule, and the PR says that this part of the plan is newer than its design review.

## Notes (not binding)

CON-325 already made the refusal name braces and globs. Left: `core/roles/executor.md` step 4 and `core/roles/orchestrator.md` Delivery step 2. A check that only reads the list could reuse the script's own parser. The list was called `files-modified.md` before CON-226.

In flight and close to these lines: CON-342 (escalation steps in the role files), CON-341 (will let `concertino next` drive execution and review, so the pre-review check must be a script with a clear answer and the role text short), CON-352 (changes the staged listing line in `squash-branch.sh` and the executor's listing command; keep those lines easy to merge).
