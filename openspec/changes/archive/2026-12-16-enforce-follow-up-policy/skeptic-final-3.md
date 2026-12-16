## Skeptic Report — final gate (round 3, skeptic-final-3.md)

Reviewed head: 8994710a67777121d45d0e7e848984aeba0acc27 against base a2d8fd895f8a87b005abd4d72cce31c24ddd36a6. Judged for Linear and GitHub only.

The code holds. One rendered instruction does not: with the policy set on a GitHub project, the orchestrator is told to file the follow-up in Linear, and the read-back can then pass on an unrelated GitHub issue.

### What I verified (with evidence)

- **Round 2.** Request 1 is fixed: the placement-ladder row is in D7 and in the docs, and the two tables are equal (`diff`). Request 2 is moot: the local reader is gone.
- **Full `npm test` chain, run once at this head.** 58 of 58 steps exit 0. Node step: 4200 pass, 0 fail, 0 skipped. `openspec validate --strict` passes.
- **AC1, met.** Eight mutations of my own on a scratch copy, all red: `none` and `low` each dropped from the default, the priority test, the never-park line, the parked check, the cut-off list check, the guard's parent rule, and `setup-worktree.sh` stopping only on exit 3.
- **AC2, met.** Rendered scripts, invented key, stubbed `https` and `gh`.
  - Linear: parked gives exit 3, also with a lower-case id. Label gone gives exit 0. Another ticket's answer, a cut-off or missing list, HTTP 401, a partial error, a connection error, a timeout, no key, an unknown parked label, `Parked`, a no-break space and `--force` all give exit 1. The key is masked.
  - GitHub: parked, label gone, another issue's answer, a failed `gh` and bad JSON behave the same way.
  - `setup-worktree.sh` end to end is covered by `follow-up-policy.test.sh`, part of the chain above.
- **AC3, met.** Three example configs, four provider kinds (`manual` included), with and without `followUpLabel`, three harnesses: 24 pairs rendered by base and by this head. Each pair differs only in copied scripts, their README and the manifest. Taking the policy out and syncing again removes the file and narrows the matcher.
- **AC4.** The docs table and the table in the draft PR description are equal. I found no false row.
- **Owner's ruling, met.** `local` and `manual` with the policy: sync exits 1, says it is not supported yet and writes nothing. `report parked` says the same.
- **Guard, rendered script, 22 payloads.** Ordinary creates, a Bug or a scope addition with a parent, and ordinary updates pass. Wrong labels, near misses, a parent, an unlabelled create with the `origin_kind` line, and `removeLabels` with the parked label are refused, with the right labels named.
- **Tracked copies** match `core/scripts/`. Commit 73697cd is an ancestor of the head.

### Verdict: REFUTE

### Change Requests

1. **`lib/cli/render.js`, block `standaloneTicket` (`linearGithubWording`, returned for `github`): with the policy set, a GitHub project is told to file its follow-ups in Linear.**
   Rendered for `kind: "github"` with `followUpPolicy`, in the orchestrator role: "file a new Linear ticket (`mcp__linear__save_issue`, no `id`) ... **Follow-up policy.** ... Apply exactly the policy labels it prints to the new issue ... GitHub has no priority field ...". The GitHub orchestrator is not granted `mcp__linear__save_issue`, or any other tool that creates an issue.
   The first sentence is older than this branch. It is a defect of this change all the same:
   - Scope item 2 (filing) counts for GitHub by the owner's ruling, and the docs say the policy works with `github`.
   - On GitHub this text is the only thing that carries the filing rules, because the guard does not cover it.
   - The read-back does not catch it. With the GitHub policy and issue 12 labelled `Follow-up` and `parked`, `follow-up-policy.cjs check HEL-12 priority=low` prints `PASS HEL-12 has the policy labels ...`. The lookup uses only the trailing digits, so a ticket filed in Linear is confirmed by an unrelated GitHub issue.

   Required:
   - With the policy set and `kind: "github"`, render text that files a GitHub issue in this repository with a tool the role has, for example `gh issue create --title ... --body ... --label ...` through Bash. Keep the `origin_kind` and `origin_ticket` lines, and say that `check` takes the new issue's number as `#<number>`.
   - With the policy unset, the GitHub text must stay byte for byte as it is (AC3).
   - Add a case to `test/scripts/follow-up-policy-render.test.sh`: the GitHub orchestrator with the policy names the GitHub way to file, and its filing step does not name `mcp__linear__save_issue`. It should be red on the current head.

### Non-blocking notes

- **`labels=Bug,UI` parks a bug.** The value is read as one label name, so `labels priority=low labels=Bug,UI` prints both labels. The docs and the rendered text say JSON array, and the guard (Linear) or `check` finds the result. A refusal of a comma in a bare name would stop it earlier, but a tracker may allow such names.
- **Guard text.** The refusal for a parent ends "the placement ladder picks the project". The docs and the skill now say the filer follows the ladder and no code checks it. The same wording would fit here.
