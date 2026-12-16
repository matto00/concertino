## Evaluation Report — Cycle 1 (evaluation-1.md)

Reviewed: `902433caf320f6604a612b593fbe125d61f47225` against base `a2d8fd895f8a87b005abd4d72cce31c24ddd36a6`.

### Phase 1: Spec Review — FAIL

- **AC2 is not fully met with provider `github`.** A parked ticket is accepted when the caller's environment carries `GIT_DIR`. See change request 1.
- **Constraint C3 ("never read or print env files") is not honoured by a new test.** See change request 2.
- AC1, AC3 and AC4's table are met. Tasks 1 to 6 and section 7 (7.1 to 7.7) are implemented. No scope creep found.
- AC5 and the PR description cannot be judged here: there is no PR yet.

### Phase 2: Code Review — FAIL

**Gates, run fresh**

- Full `npm test` chain, 58 steps one at a time: 58 of 58 exit 0. `start-servers.test.sh` passed first time.
- `follow-up-policy.test.sh`: 45 passed. `follow-up-policy-render.test.sh`: 136 passed.
- `openspec validate enforce-follow-up-policy --type change`: valid.

**Mutations, 11 rerun and reverted: all red**

Park priority, never-park, cut-off label list, `GH_REPO` clearing, local frontmatter line, parked refusal, missing parked label in Linear, guard parent, guard parked removal, `pr=merged`, and setup stopping on any non-zero exit.

**Dispatch probes (own stubs, no tracker reached)**

- Linear, real Node HTTP client against a local socket: connection cut in the body, ended early, chunked and cut, closed before headers, a 302, and a garbage reply. All refuse with exit 1.
- A malformed key gives a refusal that does not contain the key. I found no path in the script that prints it.
- GitHub with `GIT_DIR` set: **passes for a parked ticket** (change request 1).

**Unset config**

I rendered `generic` and `helio` with a2d8fd8 and with the branch, each with its own provider, `local` and `manual`, for all three harnesses, with `followUpLabel` set. Only copies of `core/scripts/` and the manifest differ. `.concertino.env` is equal by `cmp -s`.

**Guard**

- Ordinary creates, updates and scope additions are allowed. With the policy off, a mislabelled follow-up is allowed.
- Three odd cases are under suggestions.

**Tracked copies**: all seven changed files are byte-equal, modes included.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests

1. **`core/scripts/lib/ticket-lookup.cjs:104-106` (`lookupGithub`): clear every `GIT_*` variable from the environment given to `gh`.**
   `gh` finds its repository by running `git` in the current directory. An inherited `GIT_DIR` beats that directory, so it redirects `gh` exactly as `GH_REPO` does. Only `GH_REPO` and `GH_HOST` are removed today.

   Reproduced with a rendered github consumer repo and a stub `gh` that answers by `git remote get-url origin`, as real `gh` resolves it. The ticket is parked in the repo's own origin:
   - `setup-worktree.sh CON-5 ...` gives `FAIL REFUSED CON-5 carries the label "parked"`.
   - The same call with `GIT_DIR=<other repo>/.git` exits 0, prints `READY worktree=...` and creates the branch and worktree.

   This does not need an attacker: git exports `GIT_DIR` into hooks, which is why `core/scripts/lib/git-child-env.sh` exists. `mainCheckout()` in the same file already strips `GIT_*` for the local provider, so share that code. Keep clearing `GH_REPO` and `GH_HOST`.

   Add a test with a mutation entry: caller sets `GIT_DIR`, and the `gh` stub logs that it saw none. Update the sentences that name only `GH_REPO` and `GH_HOST`: the `ticket-lookup.cjs` header, `docs/config-reference.md` (`dispatch` row), design D3 and the spec requirement.

2. **`test/scripts/follow-up-policy-render.test.sh:64`, `:66-67` and `:123`: stop reading or printing `.concertino.env`.**
   - Line 66 reads the file into `ALLTEXT`, and `hasnt` prints part of that string on failure.
   - Lines 64 and 123 are the likelier leak. They run `diff -r` over the whole tree without excluding the file, so a difference in it prints its lines into the failure message.

   Use `diff -rq` (names only), or exclude `.concertino.env` and compare it with `cmp -s`. For the "names the policy" check, take it out of `ALLTEXT` and use `grep -c` or `grep -q` on the file, reporting only the count.

3. **Remove unused imports.**
   - `core/scripts/follow-up-policy.cjs:19`: `path` is never used. Refresh the tracked copy.
   - `lib/cli/report-parked.js:20`: `hasHelpFlag` is never used.

4. **`lib/cli/render.js:158-167`: move the three new cases.**
   `followUpDispatch`, `followUpResume` and `followUpMerged` were inserted between the CON-91 comment and the `standaloneTicket` case it explains. The comment ("a pure addition, not a rewording, for those two providers") now reads as being about the dispatch check. Put the new cases above that comment.

### Non-blocking Suggestions

- **Guard, null values** (`agent-guard.cjs`, `judgeUpdate` and `judgeCreate`): an ordinary update with `removeLabels: null` is refused, while `labels: null` on a create is allowed. A follow-up with `priority: null` is refused as unknown, not read as none. Treat null as absent in both.
- **Guard, a description that only quotes the marker**: an ordinary ticket whose text contains `origin_kind: followup` is refused, and told to drop its parent. The design accepted the loose match, but `docs/agent-guard.md` should name this false refusal.
- **Guard text**: refusals that name no route (labels not a list, unreadable policy) still print "Using that route is not a retry." This comes from listing the whole rule in `ROUTED`.
- **Label in another case on GitHub and local**: `dispatch` passes a ticket labelled `Parked` when the config says `parked`. That is the documented exact match. `R.nearMisses` is already there and could refuse it cheaply, which would also make the "No cheap exact check there" row more accurate.
- **Local nested list**: `labels: [[parked]]` is read as a label named `[parked]` and passes. Refusing a bracket inside the list would fit the fail-closed rule of 7.1.
- **Table of what is not enforced**: two gaps could be added. One is a policy set in the config but not yet synced: there is no policy file, so dispatch is not restricted. The other is an update that changes the priority of a filed follow-up, which leaves its labels out of date.
- **`concertino report parked` on GitHub** (`report-parked.js:86`) runs `gh` with `GH_REPO`, `GH_HOST` and `GIT_*` inherited, so it can list another repository. The helper from change request 1 would fix it.
- **Small clean-ups**: `ID_RE`, `parseLocalFrontmatter` and `LINEAR_QUERY` are exported from `ticket-lookup.cjs` with no user outside it. `'{{LABELS}}'` in `render.js` is joined on as a separate literal for no reason. `ORIGIN_NEEDLE` copies `CONVENTION_NEEDLE`; defining it once in `follow-up-rules.cjs` would stop the two drifting. The `report-parked.js` header phrase "an automatic stale close, which needs no mechanism" is unclear.
