# CON-359: Merge checks miss a moved submodule when .gitmodules says to ignore it

## Description

The merge checks compare commits with plain `git diff` and `git diff-tree`. Git then follows `ignore = all` in `.gitmodules`, so a moved submodule does not show.

- "Changed since the review" (`check-gate-verdicts.sh`): a submodule moved after the final review gives PASS, exit 0. Without `ignore = all` it gives STALE, exit 4, and names the submodule.
- Protected paths: a moved submodule under a protected path is not matched.

This was on main before the stack path existed; the stack path has it too. Neither Concertino nor Helio has a `.gitmodules` file, so neither is exposed today.

Priority: Medium. Origin: CON-323 (follow-up).

## Acceptance criteria

- [ ] AC1: Every git comparison that a merge decision rests on uses `--ignore-submodules=none`, in both the single-PR and the stack path, whether a script runs it or a reviewing role is told to run it. `squash-branch.sh` is excepted (see Scope).
- [ ] AC2: A submodule moved after review gives STALE, and one moved under a protected path is matched, both with `ignore = all` set.
- [ ] AC3: Tests cover both and fail without the fix.
- [ ] AC4: The rendered copies in `scripts/concertino/` match core.

## Scope

- The owner allowed agents to change the merge scripts for this ticket (form, 2026-12-29). No gate is loosened.
- `squash-branch.sh` is left unchanged, by the coordinator's instruction: CON-325 is changing it now, and the gap is handed to CON-352.
- CON-339 has uncommitted changes to `check-gate-verdicts.sh` and `lib/stack.cjs`: the diff there stays limited to the option, and new tests go into a new file.
- Follow-up ideas are reported, not filed and not folded in.
