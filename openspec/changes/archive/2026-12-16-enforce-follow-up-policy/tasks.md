# Tasks

## Standing Constraints

- [C1] Red first: each new refusal is shown failing before the fix (raw output committed), and has a mutation that makes its test fail.
- [C2] No test reaches a real tracker or GitHub: `https` and `gh` are stubs that fail on an unexpected call. No real ticket is created, labelled or edited. One test process at a time, under `nice -n 19`.
- [C3] Never read or print an env file, `.concertino.env` or an environment dump. No pkill, pgrep or killall. Quoted heredocs only.
- [C4] Nothing is written outside the worktree and the two scratch directories of this run. The main checkout and the helio checkout are read only.
- [C5] Limits are stated as they are: every claim of enforcement names the code that enforces it.

## 1. Red first

- [x] 1.1 Failing cases against the unchanged code (D9), raw output in `evidence/red.txt`, committed before any fix

## 2. Rules and config

- [x] 2.1 `core/scripts/lib/follow-up-rules.cjs`: normaliser, `labelsFor`, policy-file loading (D1, D2)
- [x] 2.2 `lib/config.js` validation and `config/concertino.schema.json` (D1)
- [x] 2.3 Policy file in sync and diff, removed when the policy is unset, in the render manifest (D1)

## 3. Script and dispatch

- [x] 3.1 `core/scripts/lib/ticket-lookup.cjs` and `core/scripts/follow-up-policy.cjs` (`labels`, `dispatch`, `check`) (D2, D3, D5)
- [x] 3.2 `setup-worktree.sh` refusal (D4)
- [x] 3.3 Orchestrator blocks (dispatch at step 1, resume check, `pr=merged` at Phase 4), rendered only with the policy; `standaloneTicket` text (D4, D5)
- [x] 3.4 Fleet-driver skill: dispatch and resume check, and section 17's filing steps (D4)

## 4. Filing and triage

- [x] 4.1 Agent guard rules and matcher; doctor warns when a shared group's matcher lacks the save-issue names (D5)
- [x] 4.2 `triage-followup.sh` with the policy set (D6)

## 5. Review list and docs

- [x] 5.1 `concertino report parked` with help and completion (D10)
- [x] 5.2 `docs/config-reference.md`, `docs/agent-guard.md`, `core/scripts/README.md`: keys, commands, monthly review, and the table of what is not enforced (D7)
- [x] 5.3 Tracked copies in `scripts/concertino/` refreshed; any list that names each script or test

## 6. Proof

- [x] 6.1 Tests of D9, new bash suites added to the chain in `package.json`
- [x] 6.2 `evidence/mutations.txt`, `evidence/unset-render.txt`
- [x] 6.3 Full `npm test` (split if needed), raw result in `evidence/full-suite.txt`, and `openspec validate enforce-follow-up-policy --type change`

## 7. Accepted notes from design gate round 2 (binding for the executor)

- [x] 7.1 Local frontmatter fails closed: any line inside it that is not `key: value` (for example a `- parked` list under `labels:`) refuses, with a test
- [x] 7.2 The lookup is anchored to the checkout the script belongs to, not to the caller's current directory (`gh` runs there, local tickets are found from there), with a test
- [x] 7.3 A label that equals a `neverParkLabels` entry except for case is refused by the guard and by `labels`, with the right spelling, like the policy labels
- [x] 7.4 D7 and the docs also list: an update that sets a parent on an existing follow-up
- [x] 7.5 `pr=` with any value other than `merged` is a `FAIL` in `triage-followup.sh`
- [x] 7.6 The filing text tells the filer to set on the ticket the same priority it gave to `labels` (local: the numeric `priority:` line)
- [x] 7.7 `checkGuardWiring` also lists the new module the guard loads; docs say that with provider `local` and the policy set, a ticket given inline without a file is refused

Superseded by section 9 (no local provider): 7.1, and the local halves of 7.2, 7.6 and 7.7.

## 8. Final gate round 2 and the clause audit (one extra cycle, allowed by the owner)

Superseded by section 9: 8.2, 8.3, 8.4, and the local half of 8.1.


- [x] 8.1 `report parked` notes the parent of a local ticket (`parent:` or `epic:`), with tests; the GitHub limit is in the docs (D10)
- [x] 8.2 `check` and the local lookup read `epic:` as a parent too, with a test
- [x] 8.3 Local tickets: a used key in another case (`Labels:`) refuses in the lookup, and is a failed read in the report, with tests
- [x] 8.4 `report parked` fails when `tickets/` is missing or unreadable, with a test
- [x] 8.5 White space around a label name is a near miss everywhere a case difference is (`labels`, `dispatch`, `check`, guard create and removal), with tests
- [x] 8.6 An empty `pr=` is a `FAIL` in `triage-followup.sh`, with a test
- [x] 8.7 The ticket placeholders in the fleet-driver skill's commands are quoted
- [x] 8.8 The docs table is the D7 table, row for row
- [x] 8.9 Mutations, unset-render proof and full chain refreshed

## 9. Linear and GitHub only (the owner's scope ruling)

- [x] 9.1 The policy's local-ticket code is gone (lookup, report, strict reader), with its tests and its docs, skill and rendered text; nothing that existed on a2d8fd8 changes for local projects
- [x] 9.2 `followUpPolicy` with `local` or `manual` fails in `validate` and `sync` with "not supported yet", writes nothing, and `report parked` says the same; a policy file of that kind is refused by every command; tests and mutations
- [x] 9.3 A local project without the policy: the render equals base, and `setup-worktree.sh` and `triage-followup.sh` behave as on base, with a test
- [x] 9.4 `report parked` lists near misses (`Parked`, `"parked "`) with a note, on Linear and on GitHub, with tests and a mutation
- [x] 9.5 `core/scripts/README.md`: the near-miss clause of the `follow-up-policy.cjs` row directly after "refuses a parked ticket"
- [x] 9.6 The docs table is the D7 table, row for row
- [x] 9.7 Mutations, unset-render proof and full chain refreshed

## 10. Cycle 7: GitHub filing (owner chose `extend-final-gate`, 2026-12-16)

Proven on main's own code in a scratch repository: `setup-worktree.sh "#12"` stops with "could not derive numeric ticket id from '#12'"; `GH-12` is accepted. So on GitHub `dispatch` must keep taking `GH-12`; only `check` is made strict.

- [x] 10.1 Red first, committed raw (`evidence/red-cycle7.txt`), before any fix: in `test/scripts/follow-up-policy-render.test.sh`, a GitHub project with the policy, for all three harnesses: the `standalone` step of the orchestrator names `gh issue create`, names no `mcp__linear__` tool, no `save_issue`, no "Linear", no `relatedTo`, no `addLabels`. And the script tests for 10.3 to 10.5.
- [x] 10.2 `standaloneTicket` in `lib/cli/render.js`: with the policy set and `kind: "github"`, text of its own: file a GitHub issue in this repository with `gh issue create --title ... --body ... --label ...` through Bash, one `--label` for each label the script printed and each other label; the body holds the summary, a link to the origin issue, and the `origin_kind: followup` and `origin_ticket: $TICKET_ID` lines; labels are worked out before the create; read back with `check "#<number>" priority=<word>`, quoted (an unquoted `#` starts a shell comment); no parent issue; no placement "project" claim that GitHub cannot hold. The `ticket.filed` step follows as before. The text for GitHub without the policy, and for Linear with and without it, stays byte for byte as it is.
- [x] 10.3 `follow-up-policy.cjs check` on GitHub accepts `#12` or `12` only. Anything else (`HEL-12`, `GH-12`, `#0`, `12abc`, a URL) is a refusal that says the id must be the issue's number, before `gh` is called. `dispatch` is unchanged, with a comment that says why.
- [x] 10.4 `labels=` with a comma in a bare value is refused and says to use a JSON array. A JSON array may hold a name with a comma.
- [x] 10.5 The guard's refusal for a parent no longer says that the ladder "picks the project": the filer picks it, by the project's placement ladder.
- [x] 10.6 Fleet-driver skill section 17: say how the same steps look on GitHub (`gh issue create`, the origin link in the body, `check "#<number>" priority=<word>`), in the follow-up policy part only.
- [x] 10.7 Docs (`config-reference.md`, `agent-guard.md` if it quotes the text), design, spec and `core/scripts/README.md` say the same. The D7 and docs tables stay equal.
- [x] 10.8 Mutations, the unset compare for GitHub and Linear, the full chain, `files-modified.md`.
