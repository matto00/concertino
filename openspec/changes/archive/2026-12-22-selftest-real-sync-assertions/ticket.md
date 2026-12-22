# CON-142: npm run test:selftest is itself a dry-run that asserts nothing

## Description

`npm run test:selftest` is a `--dry-run` sync: it writes nothing and asserts nothing about the rendered output. It is the same defect class CON-130 fixed (a validation gate that silently no-ops). Three instances of this vacuity class surfaced in the CON-130 delivery run: a nonexistent `openspec validate` flag, a `concertino sync --dry-run` used as verification (0 files written versus 47 for a real sync), and `test:selftest` itself. "The selftest passes" is currently non-evidence.

## Acceptance Criteria

- Enumerate exactly what `npm run test:selftest` currently asserts (read what it runs; do not assume from the name).
- Determine whether it invokes a real (non-dry-run) sync at any point, and if so what it checks against the written output.
- Fix it to perform a real sync (no `--dry-run`) against a scratch/throwaway target and assert on the actual rendered file contents and count, not just exit code.
- Demonstrate a red: construct a deliberately broken input (a config field the renderer depends on, or a corrupted template), run the selftest, and capture the failure.
- State explicitly, with evidence, whether the fixed selftest can now fail, and on what conditions.

## Context

Related: CON-130 (delivered, PR #112). No parent. No comments.
