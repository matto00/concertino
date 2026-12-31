## ADDED Requirements

### Requirement: A run leaves no folder in the temp folder
The runner SHALL give each test file its own temp folder through `TMPDIR` and SHALL remove it when the file and its process group have ended, however they ended. A folder that cannot be removed SHALL fail that file and be named. A test SHALL fail when a file under `test/` names `/tmp` as the place to make a folder or unsets `TMPDIR`.

#### Scenario: A failing file leaves folders
- **WHEN** a test file makes a folder under `TMPDIR` and then fails, crashes, times out or is stopped
- **THEN** after the run the folder is gone

#### Scenario: A file goes around TMPDIR
- **WHEN** a file under `test/` makes a folder with a `/tmp` path of its own
- **THEN** the guard test fails and names the file
