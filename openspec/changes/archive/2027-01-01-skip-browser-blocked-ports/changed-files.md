- `core/scripts/setup-worktree.sh` — blocked port list as data, and a listed dev or backend port moves by a fixed step; port block marked for the test
- `scripts/concertino/setup-worktree.sh` — the same change in the tracked render
- `lib/ui/screens/launchplan.js` — derivePorts() uses the same list and step
- `test/port-block.js` — runs the script's port block for many ids, with the test's own copy of the list
- `test/blocked-ports.test.js` — wide-range checks of blocked, kept and neighbouring ports
- `test/launchplan.test.js` — derivePorts() against the list and the script
- `docs/config-reference.md` — mentions the step
- `docs/adapting-to-your-project.md` — mentions the step
- `openspec/changes/skip-browser-blocked-ports/proposal.md` — planning document
- `openspec/changes/skip-browser-blocked-ports/design.md` — planning document
- `openspec/changes/skip-browser-blocked-ports/tasks.md` — tasks, marked done
- `openspec/changes/skip-browser-blocked-ports/specs/worktree-ports/spec.md` — spec delta
- `openspec/changes/skip-browser-blocked-ports/ticket.md` — ticket copy
- `openspec/changes/skip-browser-blocked-ports/workflow-state.md` — run state
- `openspec/changes/skip-browser-blocked-ports/skeptic-design-1.md` — design review report
- `openspec/changes/skip-browser-blocked-ports/changed-files.md` — this list
- `openspec/changes/skip-browser-blocked-ports/.openspec.yaml` — openspec change metadata

## Root cause
The port derivation in `setup-worktree.sh` (mirrored by `derivePorts()`) adds base, team offset and ticket number with no check against the ports browsers refuse.

Probe, on base 6b921362: `node -e 'const {derivePorts:d}=require("./lib/ui/screens/launchplan"); for (const t of ["HEL-1233","HEL-1235","1506"]) console.log(t, d(t,null).devPort)'`
Output: `HEL-1233 6665`, `HEL-1235 6667`, `1506 6679`.
