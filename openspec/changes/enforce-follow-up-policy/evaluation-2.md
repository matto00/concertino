## Evaluation Report — Cycle 2 (evaluation-2.md)

Reviewed: `16a0d0175cbc8c1385e55e6aed36ab76fac688e2` against base `a2d8fd895f8a87b005abd4d72cce31c24ddd36a6`.

### Phase 1: Spec Review — PASS

Issues: none.

- AC1, AC2 and AC3 are met. AC4's table is in the design and the docs, with the two gaps from cycle 1 added. AC5 and the PR description cannot be judged until there is a PR.
- The spec, design D3, D5 and D7, and the docs describe the new behaviour as the code has it. Two small wording points are under suggestions.
- Constraints C1 to C5 are honoured. The render test no longer reads out or prints `.concertino.env`.

### Phase 2: Code Review — PASS

**Change requests of evaluation-1.md**

1. `GIT_DIR` redirect: fixed. I reran my own end-to-end probe. `setup-worktree.sh` now refuses the parked GitHub ticket with `GIT_DIR` set to another repository, and creates no worktree. One helper, `core/scripts/lib/repo-selectors.cjs`, drops every `GIT_*` variable, `GH_REPO` and `GH_HOST` for both lookups and for `report parked`.
2. Render test: fixed. It uses `diff -rq` without the env file, `cmp -s` for the env file, and `grep -q` for the name check.
3. Unused imports: removed.
4. CON-91 comment: back above `standaloneTicket`.

**Suggestions of evaluation-1.md**: all taken up. The extra request is done too: a label that equals the parked label except for case is refused with exit 1 on Linear, GitHub and local.

**Regression checks**

- Guard: the same 17 payloads as in cycle 1. `removeLabels: null` and `priority: null` are now read as absent. Every other verdict is unchanged.
- Local lists: `[[parked]]`, `[Parked]` and an unclosed quote refuse. Plain and correctly quoted lists are still read.
- Linear: the six broken or unexpected replies from cycle 1 still refuse.
- `ORIGIN_NEEDLE` is the same pattern as before, now defined once and used by the guard and the report.
- Unset config: three configs rendered with a2d8fd8 and with this commit differ only inside `scripts/concertino/`. The env file is equal by `cmp -s`.
- Tracked copies: all eight changed files are byte-equal to `core/scripts/`.

**Gates, run fresh**

- Full `npm test` chain, 58 steps one at a time: 58 of 58 exit 0, with no rerun needed.
- `openspec validate enforce-follow-up-policy --type change`: valid.
- Six of the new mutations rerun and reverted, all red: the `GIT_*` strip, the `GH_REPO` strip, the case-only refusal, the bracket in a local list, null `removeLabels`, and the "not a retry" line.

### Phase 3: UI Review — N/A

### Overall: PASS

### Non-blocking Suggestions

- `docs/agent-guard.md`, the paragraph on an ordinary ticket that quotes the marker: "drop the quoted marker or the parent and file again" is not quite right. Dropping only the parent leads to a second refusal for the missing labels. Dropping the quoted marker is what works.
- `design.md` D1 says `dispatch` is "the one place a case-only difference is not ignored". `labels`, `check` and the guard report near misses too.
