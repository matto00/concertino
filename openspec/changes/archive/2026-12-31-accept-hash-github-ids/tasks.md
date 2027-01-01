## 1. Inventory

- [x] 1.1 Run each reader design.md lists as "read from code" with the five forms on a scratch GitHub project (fake `gh`) and add its row to the table; add any reader found that way. Do this before changing it.

## 2. The function

- [x] 2.1 Add `core/scripts/lib/ticket-id.cjs` and `ticket-id.sh`; render `CONCERTINO_TICKET_KIND='github'` for GitHub only. `kindOf` falls back to the main checkout's env file (design.md Decision 2), without sourcing it.

## 3. Callers

- [x] 3.1 Shell scripts: map the id where it enters, before its shape check.
- [x] 3.2 CLI readers: `queue`, `next`, `done`, `ticket check`, `fleet --tickets`, and `usage.cjs`. Not `answer` or the dashboard (CON-345 removes them).
- [x] 3.4 After CON-238 is on main: map `REVIEWED_RUN` in `squash-branch.sh`.
- [x] 3.3 Refusal: `ticket-lookup.cjs`, `ticket/read.js`, `setup-worktree.sh`; update the comment in `follow-up-policy.cjs`.

## 4. Text

- [x] 4.1 GitHub-only sentence in the orchestrator role; `docs/config-reference.md` (name `#12`, drop "setup refuses `#12`"), `config/examples/generic.json` (`#12`), `core/scripts/README.md`.

## 5. Tests

- [x] 5.1 Table test of the function; GitHub project tests for setup, dispatch, check and a run named by two forms, with fake `gh`.
- [x] 5.2 Linear and local: pin, for `#12`, `12`, `GH-12`, `gh-12`, `HEL-12`, what main at 53434824 does (folder, ports, refusal), and compare the rendered output of those kinds with main's (no difference). The comparison left out `scripts/concertino/`; that the env file of those kinds has no kind line is asserted by `test/ticket-id.test.js`.
- [x] 5.3 GitHub project that tracks its scripts, a plain `git worktree add`: `#12` given to `emit-event.sh` and `persist-evidence.sh` there files under `runs/GH-12`.
- [x] 5.4 Each new test fails with the change removed (the Linear and local pins pass both ways, as they record what main does). Test temp folders are removed.
