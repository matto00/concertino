## ADDED Requirements

### Requirement: A list refusal says whether the list is to be rewritten
When the guard refuses a list for a file outside the declared set, it SHALL exit `3` with a line beginning `FAIL LIST-FORMAT` if any non-blank line of the list is not in the documented form, and `4` with a line beginning `FAIL LIST-UNDECLARED` otherwise, a missing list included. A line is in the documented form when it is `- ` and one backtick span holding exactly the path of a staged file, followed by nothing or by ` — ` and a rationale. A list that is only badly handed over to the index SHALL give `3`. What the guard accepts SHALL NOT change.

#### Scenario: Brace form
- **WHEN** the list declares `docs/{a,b}.md` and both files are staged
- **THEN** the guard commits nothing and exits `3`

#### Scenario: Undeclared file
- **WHEN** every line of the list is in the documented form and a staged file is not declared
- **THEN** the guard commits nothing and exits `4`

### Requirement: The list is checked before the reviews
In a ticket's own run, as long as the archive step has never run for the change, the orchestrator SHALL run the guard as a dry run before each evaluator spawn or resume, SHALL send a `3` or `4` refusal back to the executor once, and SHALL stop at the owner if the next check still refuses. Once the archive step has run it SHALL NOT run this check, a `fold-in` reopen included, and it SHALL NOT run it for a stack's review.

#### Scenario: Bad list before review
- **WHEN** the dry run refuses the list
- **THEN** the executor is resumed before any reviewer is spawned

### Requirement: At the squash only a format refusal returns to the executor
The orchestrator SHALL run the dry run before the committing squash, SHALL send exit `3` to the executor once, which changes and commits only the list, and SHALL stop at the owner for every other refusal.

#### Scenario: Undeclared file at the squash
- **WHEN** the squash check exits `4`
- **THEN** the run stops for the owner

### Requirement: A file changed after the reviews is never a writing fault
When the check is given the run whose reviews passed, it SHALL exit `4` for any refused file that differs between the reviewed commit and the index, SHALL exit `4` for a hand-over fault while any staged file outside the change directory differs from that commit, and SHALL exit `4` when no reviewed commit can be read.

#### Scenario: Stray file committed after the last review
- **WHEN** a file under a globbed folder is added after the last review
- **THEN** the guard exits `4`
