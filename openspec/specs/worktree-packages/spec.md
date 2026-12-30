# worktree-packages Specification

## Purpose
A new delivery worktree has its own installed packages for the folders a project names, from the lock file, and the main checkout is guarded against stray npm installs.

## Requirements

### Requirement: Named folders are installed or setup fails
An npm folder is one whose parent has a `package.json` and a `package-lock.json` or `npm-shrinkwrap.json`. For each npm folder named in `worktree.linkModules`, setup SHALL leave the worktree with packages installed from the worktree's lock file, or SHALL exit non-zero naming the folder and the fix. It SHALL NOT change the lock file. A folder that already exists with no unfinished install is kept, even when the lock file has changed since it was installed. A `node_modules` with no entry but dot entries does not count as existing when the lock file requires a package, or when there is no lock file.

#### Scenario: Only tool caches
- **WHEN** a named `node_modules` holds only dot entries and the lock file requires a package
- **THEN** it is removed and populated, and while it is unnamed the warning is still given

#### Scenario: Install fails
- **WHEN** `npm ci` fails for a named folder
- **THEN** setup exits non-zero with `FAIL` naming the folder, leaves no partial `node_modules`, and records no `run.start`

#### Scenario: Main checkout has drifted
- **WHEN** the two lock files are equal but the main checkout's installed versions differ from them
- **THEN** the folder is installed with `npm ci` and not copied

#### Scenario: Named folder with no lock file at all
- **WHEN** a named `node_modules` is absent after the hooks, its `package.json` declares dependencies, and no package manager's lock file exists for it
- **THEN** setup fails naming the folder, the missing lock file and the fix

#### Scenario: Workspaces tree
- **WHEN** the lock file lists a package under a `node_modules` other than the named one
- **THEN** the folder is installed with `npm ci` and not copied

### Requirement: Re-running setup repeats only unfinished installs
Setup SHALL reinstall a named folder whose earlier install did not finish and SHALL NOT reinstall a finished one.

#### Scenario: Interrupted install
- **WHEN** setup is killed during an install and run again
- **THEN** that folder is installed again

#### Scenario: Unfinished install on an existing run
- **WHEN** an install marker is pending in a worktree that already has a `run.start`
- **THEN** `assert-phase.sh setup` fails, naming the folder

#### Scenario: Failed folder is no longer named
- **WHEN** an install marker is pending for a folder that was since removed from `linkModules`, or is no longer an npm folder, and setup runs again
- **THEN** the partial folder and the marker are removed and `assert-phase.sh setup` passes

#### Scenario: Resume
- **WHEN** setup runs again on a worktree whose named folders are installed
- **THEN** no install and no copy runs

### Requirement: Unnamed and non-npm folders never fail setup
A project without npm SHALL behave as before. A package folder with a lock file that is neither named nor installed SHALL produce a warning naming the config change, and SHALL NOT fail setup.

#### Scenario: Unnamed root package
- **WHEN** the root has a lock file with packages and `linkModules` does not name `node_modules`
- **THEN** setup succeeds and warns, naming `node_modules`

### Requirement: Scratch guard in the main checkout
In a project whose main checkout has a root `package.json` or `node_modules`, setup SHALL ensure `.concertino/scratch/package.json` exists and is ignored by git, without overwriting an existing file.

#### Scenario: Existing guard
- **WHEN** a file is already at that path
- **THEN** it is left unchanged

#### Scenario: Not ignored by the repository
- **WHEN** the repository's ignore rules do not cover the path
- **THEN** setup adds an ignore file in the scratch folder, or writes no guard and says so; `git status` shows nothing new either way
