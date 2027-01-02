## ADDED Requirements

### Requirement: The staged listing shows every path that moved
`squash-branch.sh` SHALL list both the old and the new name of a renamed file, SHALL list a staged submodule move whatever `.gitmodules` says about ignoring it, and SHALL refuse to commit when the listing fails.

#### Scenario: A file moved into the change folder
- **WHEN** a tracked file is moved into the change folder and only the new name is under the allowlist
- **THEN** the old name must be declared, or the squash is refused

#### Scenario: A submodule with ignore = all
- **WHEN** a submodule move is staged and `.gitmodules` sets `ignore = all` for it
- **THEN** the submodule path is listed and must be declared
