# CON-153: The merge auditor's report leaves no stray file behind

## Description

A merge audit leaves the worktree as it found it, and its report is still kept with the run.

**Why:** The auditor is told to write its report into the change folder, but that folder has already been archived by then. The write brings the old folder back with one untracked file in it. A project that checks for stray files there then fails its commit check, and the auditor's own verdict is recorded as made in a worktree that was not clean. Reported in HEL-911, and again on 2027-01-01 (CON-230); read from code at 521e732f.

## Done when

- After an audit of an archived change, `git status` in the worktree shows nothing that the audit added. (fails today)
- The recorded verdict of that audit says the worktree was clean when nothing else was changed. (fails today)
- The report is still saved with the run, and the recorded verdict still points to the saved copy.
- A second audit in the same run does not overwrite the saved report of the first.

## Must not

- Change when an audit merges, refuses or escalates.
- Hide any other untracked or changed file from the clean check.
- Change where the report of a stack's audit goes.

## Not binding

Agent notes (as of 521e732f): `core/roles/auditor.md`, "Step 1: Write report" and the `persist-evidence.sh` call after it. That script refuses a source outside a git repository. `next-report-number.sh` knows no auditor kind (CON-291). CON-345 also edits `auditor.md`.

A comment reports the same on HEL-2113: a STALE auditor run wrote its report into a non-archived change directory after the change was archived.
