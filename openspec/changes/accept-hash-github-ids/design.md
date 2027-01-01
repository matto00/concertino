## Context

No script knows the provider kind: `.concertino.env` does not carry it. Every id shape check is `^[A-Za-z#][A-Za-z0-9_-]*[0-9]$` or a copy, so `#12` already passes them (and `12` does not). Only setup fails on it, on the port arithmetic.

## What each form does today (run on a scratch GitHub project at 53434824, fake `gh`)

| Reader | `#12` | `12` | `GH-12` | `gh-12` | `HEL-12` |
| --- | --- | --- | --- | --- | --- |
| `setup-worktree.sh` | FAIL, no number | FAIL at dispatch (without a policy: passes, then no `run.start`) | works | works | **works, as issue 12** |
| `follow-up-policy.cjs dispatch` | PASS | REFUSED, not a ticket id | PASS | PASS | **PASS, read issue 12** |
| `follow-up-policy.cjs check` | reads it | reads it | refused | refused | refused |
| `emit-event.sh` | `runs/#12` | refused | `runs/GH-12` | `runs/GH-12` | `runs/HEL-12` |
| `persist-evidence.sh` | `runs/#12` | refused | `runs/GH-12` | **`runs/gh-12`** | `runs/HEL-12` |
| `check-gate-verdicts.sh` | reads `runs/#12` | refused | works | works | own folder |
| `fixtures.sh` | own `#12` | refused | works | works | own |
| `assert-phase.sh setup` | looks in `#12` | refused | works | looks in `gh-12` | own |
| `concertino queue add` | stores `#12` | refused | stores `GH-12` | stores `GH-12` | stores `HEL-12` |
| `concertino answer` | answers `#12` | refused | works | works | own |
| `concertino next` | reads `#12` | "not a ticket id" | works | works | own |
| `concertino ticket check` | issue 12 | issue 12 | issue 12 | issue 12 | **issue 12** |
| `concertino fleet --tickets=` | `#12` row | no row | works | works | own |

The executor ran the rest before changing them (same scratch project with a run `GH-12`, render of the branch before the change):

| Reader | `#12` | `12` | `GH-12` | `gh-12` | `HEL-12` |
| --- | --- | --- | --- | --- | --- |
| `merge-pr.sh` | looks in `#12` | refused | works | looks in `gh-12` | own |
| `check-merge-readiness.sh` | takes `#12` | refused | works | takes `gh-12` | takes `HEL-12` |
| `run-gate.sh --status` | taken as given | taken as given | works | taken as given | own |
| `test-gate-in-isolation.sh` | takes `#12` | refused | works | takes `gh-12` | own |
| `stack.sh offer` | no run for `#12` | refused | works | works | own |
| `stack.sh build` | takes `#12` | refused | works | works | own |
| `cleanup.sh`, `start-servers.sh` | used as given | used as given | works | used as given | own |
| `concertino done` | reads `#12` | reads `12` | works | works | own |

Two readers of the shape were not run as commands: the `watchdog.sh` lanes file upper-cases the id it is given (`#12`, `12`, `GH-12`, `GH-12`, `HEL-12`), and `lib/usage.cjs` uses a transcript's id as given and does not see a bare `12`. It still does not after this change: a number alone in a transcript does not name a ticket.

Readers found on the way and mapped too: `lib/verdict-findings.cjs round|check-since`, which the reviewer roles call with a ticket id.

**After merging main (CON-342, CON-365).** `concertino rule`, `ask` and `verify` take an escalation id, and `away` takes no ticket, so none needs the mapping. `squash-branch.sh` gets a reader with CON-238: `REVIEWED_RUN=<id>`, which is mapped like the other scripts once CON-238 is on main.

**Code CON-345 removes is left alone** (owner's ruling relayed by the driver): `concertino answer` and the dashboard (`lib/ui/launcher.js`, `prompt.js` and the screens) take no new form, although the table lists `answer`. Until CON-345 merges they read an id as before.

Readers that take no new form and stay: `concertino ask`/`verify` (an escalation id, which already holds the filed spelling), `STACK-<n>` ids, `report` commands, commit subjects read by the queue (`#12` in a subject is still never read, `docs/queue.md`).

## Decisions

1. **One function, `core/scripts/lib/ticket-id.cjs`.** `issueNumber(id)` matches the whole string against `^(?:#|gh-)?([1-9][0-9]*)$` (case-insensitive) and returns the number or null. `canonicalTicketId(id, kind)` returns `GH-<n>` when `kind` is `github` and there is a number, else the input unchanged. It never refuses. `kindOf(scriptsDir)` reads the one line below. Run as a program it prints the canonical id for the project it sits in.
2. **The kind comes from the render.** `renderEnv` writes `CONCERTINO_TICKET_KIND='github'` only for GitHub, so other projects render byte for byte as before, and one that has not re-synced behaves as today. `kindOf` matches that line only and prints nothing else from the file.
   **Where it is read.** The file is gitignored, so a worktree made by hand (or the evaluator's detached one) of a project that tracks `scripts/concertino/` has the scripts and no env file. As `emit-event.sh` does, `kindOf(scriptsDir)` reads `scriptsDir/.concertino.env` when that file exists, and otherwise the main checkout's `scripts/concertino/.concertino.env`, the main checkout being the parent of `git -C scriptsDir rev-parse --git-common-dir` (resolved against `scriptsDir`, with inherited `GIT_*` variables dropped; no git, or no file there: no kind). Without this, `#12` from such a tree would silently file under `runs/#12`. It reads with a regular expression and never sources, so `CONCERTINO_NO_PROJECT_ENV=1` (the form hook's "source nothing from this path") does not apply to it. CLI readers pass `<main checkout>/scripts/concertino`, the main checkout resolved from their `--out` directory the way each already resolves it.
3. **Shell callers source `lib/ticket-id.sh`**, `ticket_id_canonical <id>`: it starts `node` only for an id starting with `#`, a digit or `gh-` in any case, so a Linear or local id never reaches it. A failure is a failure of the caller, never a fallback to the given text. The id is passed as one quoted argument.
4. **Mapping happens where an id enters**, before its shape check and before any path, grep or log line is built from it: each script and CLI reader named above, including `STACK` members and `#12` stored in a queue file (mapped when the queue is read; two entries for one issue then give the queue's existing "listed twice" error).
5. **Refusal is only where an id is turned into an issue number**: `lookupGithub` (`ticket-lookup.cjs`, so dispatch) and `readGithub` (`ticket/read.js`, so `ticket check`) use `issueNumber`; `setup-worktree.sh` on a GitHub project refuses a canonical id that is not `GH-<n>` (`STACK-<n>` apart), with or without a policy, before it creates anything. `STACK` members are mapped and not refused there: each was set up as its own ticket, and dispatch (with a policy) still refuses a foreign one. Elsewhere `HEL-12` stays `HEL-12`, so an old `HEL-12` run can still be read and cleaned up.
6. **`check` keeps `#12`/`12` only.** It reads a newly filed issue; the spec and rendered text say so, and nothing here needs more.
7. **The agent spells it `GH-12`.** The GitHub render of the orchestrator gets one sentence near `TICKET_ID`: from Setup on write `GH-12` in branch, folders, commands, sub-agent inputs and `.concertino/runs/` paths; read the issue by number; keep `#12` in commit subjects and PR text.

`12` and `gh-12` map too: `check` takes `12` today, and `gh-12` today splits a run over two folders.

## Risks

- A tracked copy of the scripts updated without `sync` lacks the env line: behaviour as today, no error.
- An issue number with a leading zero (`GH-012`) passes setup today and is refused after this. No run is likely to be spelled so.
- Old `runs/#12` folders (only possible from calls made by hand; setup never succeeded for `#12`) are no longer addressed by `#12`.
- The gate and merge scripts now read another spelling of the same ticket. No check is loosened: each still reads exactly one log, the `GH-12` one. How the owner's answers are recorded is not touched.

## Lanes

Main with CON-342 and CON-365 is merged in. CON-238 (`squash-branch.sh`) merges next; take it in before the PR. CON-345 and CON-352 are open and edit some of the same scripts: keep each edit small.
