# CON-325: squash-branch.sh refuses a changed root file without an extension, such as Dockerfile

## Description

`squash-branch.sh` accepts only files that `changed-files.md` declares. It takes a name in backticks as a path only if the name has a slash or a file extension, so `Dockerfile` in the repo root is never counted. The script then lists it as an unexpected file and refuses, although it is declared. The same would happen for `Makefile`, `LICENSE` or `Justfile`.

## Acceptance Criteria

- A declared root file without an extension is accepted.
- An inline-code flag or type name that isn't a changed file still never counts as a declaration.
- An undeclared root file is still refused.
- Each of the three has a test, and the refusal says why a name was not counted.

## Constraints

- Owner's answer (form, 2026-12-29): agents may change `squash-branch.sh` for this ticket; the auditor merges after green CI and a passed final review. No gate is loosened. A refused edit parks that step.
- CON-352 (both names of a renamed file must be declared) is a later ticket and is not done here.
