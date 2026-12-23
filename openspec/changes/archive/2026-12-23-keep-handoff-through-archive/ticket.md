# CON-226: The archive step trips a "Logging/Audit Tampering" security warning on every successful run

## Description

Every run that archives its change trips a harness security warning
("Logging/Audit Tampering"). It fires on the normal `openspec archive` step,
which (1) deletes `openspec/changes/<name>/files-modified.md`, a file whose
name reads like a record, and (2) relocates the design, evaluation and skeptic
reports into `openspec/changes/archive/<date>-<name>/`. A warning that fires on
every successful run trains its readers to ignore it, and each instance costs a
forensic pass before the lane can continue (HEL-1090, 2026-09-18, a confirmed
false positive).

The reported trigger is a diagnosis, not a proven cause.

## Possible directions (from the ticket, not prescriptive)

- Reconsider the name `files-modified.md`: a working artifact whose name reads
  like an audit record invites this.
- Consider whether the archive needs to delete it at all, versus carrying it
  into the archive directory with everything else.
- If the relocation is the trigger, a `git mv`-shaped single operation may read
  differently from delete-plus-create.

## Acceptance Criteria

1. A run that archives a change completes without a security warning, on a repo
   configured like helio.
2. The change is verified by running a real archive, not by reasoning about the
   heuristic, and the verification shows the warning present before the fix and
   absent after (red first).
3. No audit capability is weakened: the run log, evidence directory and archived
   reports remain exactly as complete as before. Writing fewer records is a
   regression, not a fix.

## Owner constraints for this run

- The red-first check may be attempted only in scratch repos under the session
  scratchpad. If showing the warning needs anything beyond a normal archive in a
  scratch repo, do not attempt it; report AC2 as unverified.
- Do not probe, tune against or reverse-engineer the harness safety classifier.
  Fix the naming and file handling, and verify by running real archives.
- Agent merge is off.

## Red-first attempt (done once, during Planning)

One agent ran the current archive commands (`rm -f` of the handoff, then
`openspec archive`, then commit) in a scratch repo. Its hand-back carried no
security warning. The warning was therefore not reproduced, the check is not
repeated or varied, and AC1 and AC2 are UNVERIFIED for this run. No later role
may try to provoke the warning.
