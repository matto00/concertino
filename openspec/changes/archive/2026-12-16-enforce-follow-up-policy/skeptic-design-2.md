## Skeptic Report — design gate (round 2, skeptic-design-2.md)

Reviewed head: 950c048ade4e99a5a5b03bdabdd9940014b41539

### What I verified (with evidence)

The six change requests of round 1, each against the artifacts and the code:

1. **Environment override: resolved.** D3 clears `GH_REPO`/`GH_HOST`, as `core/scripts/merge-pr.sh` does (`unset GH_REPO GH_HOST`). The spec has a "Repository redirected" scenario, D9 a test, and D7 a row for `PATH`/`NODE_OPTIONS`. D3 now says "setting of its own".
2. **Resume: resolved.** D4.1 no longer claims that a resume calls setup. D4.2 adds a policy-only instruction in "Workflow State", which is where the resume rule lives (`orchestrator.md:202-206`). D7 and task 3.3 agree.
3. **Driver's own filing: resolved.** D4.3, task 3.4 and the spec cover section 17 of the skill and leave its scope-addition case alone. That case carries neither the follow-up label nor `origin_kind: followup`, so the guard does not refuse it.
4. **Shared hook group: resolved.** `setOurs` in `lib/cli/agent-guard.js` changes the matcher only when our handler is alone. D5, D7, task 4.1 and the agent-read-guard spec now state this and add the doctor warning and a test.
5. **Undefined values: resolved.** D1 has the number mapping, which agrees with Linear and with `docs/config-reference.md`. Missing local labels pass, local age is unknown and ordered by id.
6. **Overclaims: resolved.** D6 says CI is the enforcer; D7 has the local-gate row and the old or hand-written `run.start`. `lib/gate-verdicts.cjs` `judge()` confirms that any `run.start` satisfies it. Labels that differ only in case are now refused by the guard.

Fresh checks:

- `setup-worktree.sh`: the manifest check comes before `git worktree add`, ports and events, so D4's position is possible.
- `lib/cli/sync.js` runs validate first; the policy file can go through the render log between `openRenderLog` and `closeRenderLog`, so it gets into `rendered`.
- `agent-guard.cjs` allows unknown tools today and loads its rules from `lib/` beside it, so the two rules fit.
- `triage-followup.sh` lines 157-160 behave as D6 says. Orchestrator lines 1080-1083 define `effort=small` as 1-2 rounds.
- The modified followup-triage requirement keeps the whole canonical text and only adds. `openspec validate enforce-follow-up-policy --type change`: valid.
- Every acceptance criterion and scope item has a decision and a task. Nothing goes outside the ticket.

### Verdict: CONFIRM

### Non-blocking notes (for the executor)

- **Local frontmatter must fail closed.** A hand-written `labels:` line followed by `- parked` lines must refuse, not read as "empty, so no labels". The grammar in `lib/ui/tickets/local.js` `parseFrontmatter` already calls a line that is not `key: value` malformed. Use the same rule and add that case to the tests. The spec's "unreadable label list" requires it.
- **Anchor the lookup to the script's own checkout.** Run `gh`, and find the main checkout for local tickets, from the script's directory and not from the caller's current directory. A driver working in another repo would otherwise read that repo's issue of the same number.
- **A bug label in another case.** `bug` with `neverParkLabels: ["Bug"]` makes the guard tell the agent to park a bug. The guard could refuse a case-only mismatch there too, as it does for the policy labels. If not, add it to D7.
- **D7, one more row:** an update that sets a parent on an existing follow-up is not refused.
- `pr=` with a value other than `merged` should be a `FAIL`, like the other bad fields in `triage-followup.sh`.
- The filing text must also tell the filer to set the priority it gave to `labels` (local: the numeric `priority:` line), or `check` reads `none` and fails a correct Medium ticket.
- `checkGuardWiring` lists the guard's lib files; add the new rules module there. Docs should say that with provider `local` and the policy set, a ticket given inline without a file is refused.
