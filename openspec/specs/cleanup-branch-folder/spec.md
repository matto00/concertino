# cleanup-branch-folder Specification

## Purpose
cleanup.sh --phase4 tries to remove the folder that held the removed worktree when that folder lies inside the worktree base, and only an empty folder is removed.

## Requirements

### Requirement: cleanup.sh removes the empty folder that held the worktree
Once the worktree at the given path is gone, `cleanup.sh --phase4` SHALL try to remove the folder that directly held it with a plain `rmdir`, and only when that folder lies strictly inside the worktree base. It SHALL NOT remove any other folder for this purpose. A folder that stays SHALL NOT change the exit status or the `RESULT` line.

#### Scenario: The held folder is empty
- **WHEN** `cleanup.sh --phase4` removes a worktree that was the only entry in its folder, and that folder lies inside the worktree base
- **THEN** the folder is removed, and the folder above it stays

#### Scenario: The held folder has other content
- **WHEN** the folder still holds anything else, such as another ticket's worktree
- **THEN** the folder and its content stay, and cleanup succeeds

#### Scenario: The worktree lay directly in the base
- **WHEN** the folder that held the worktree is the worktree base itself
- **THEN** the base stays, even when it is now empty

#### Scenario: The folder lies outside the base
- **WHEN** the folder that held the worktree does not lie inside the worktree base
- **THEN** it stays

#### Scenario: The worktree was already absent
- **WHEN** `cleanup.sh --phase4` is run for a path where no worktree folder exists, and its holding folder is empty and inside the worktree base
- **THEN** the holding folder is removed
