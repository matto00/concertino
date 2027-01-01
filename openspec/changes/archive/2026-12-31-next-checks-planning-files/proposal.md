## Why

After a confirmation's `Fix before merge` list, `concertino next` is meant to accept only what `check-since` accepts.
It accepts more in two cases: a planning file replaced by a symlink to an allowed file, and any planning file edited in
the run that also archives the change folder.

## What Changes

- The list check treats a path that is not a regular file on disk as one a record finding may not name.
- After the change folder is archived, the list check still runs once an executor has returned since the confirmation.
- A moved planning file is compared with its copy in the archive; unchanged is not a change.
- The auditor's report in the change folder is not a planning file.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `next-action`: "Fix before merge is a step" covers links and archived change folders.

## Impact

`lib/next/{decide,planning,facts}.js` and their tests. No change to `core/`, to any gate script or to rendered files.
