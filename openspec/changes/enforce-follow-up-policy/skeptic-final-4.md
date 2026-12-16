## Skeptic Report — final gate (round 4, skeptic-final-4.md)

Reviewed head: 5772eb9bd93e4b6347c14b6dba90798b8ff8c062 against base a2d8fd895f8a87b005abd4d72cce31c24ddd36a6. Judged for Linear and GitHub only.

### What I verified (with evidence)

- **Round 3's request is fixed.** The orchestrator rendered for GitHub with the policy files with `gh issue create`, one `--label` for each label, and reads back with `check "#<number>" priority=<word>`. Its filing step names no Linear tool. The flags it names exist in `gh`'s offline help. `check` with `HEL-12`, `GH-12`, `#0`, `012`, `12abc`, `##12` or a URL exits 1 and `gh` is not called. Putting the Linear text back on GitHub turns `follow-up-policy-render.test.sh` red.
- **Full `npm test` chain, run once at this head.** 58 of 58 steps exit 0. Node step: 4205 pass, 0 fail, 0 skipped. `openspec validate --strict` passes.
- **AC1, met.** `labels` and `check` give the right labels for none, low, medium and urgent, and for a low bug. Mutations of my own on a scratch copy all went red: `none` dropped, `low` dropped, `medium` parked, the never-park line off.
- **AC2, met.** Rendered scripts, invented key, stubbed `https` and `gh`.
  - Parked gives exit 3 (also with a lower-case id, and on GitHub with `GIT_DIR` and `GH_REPO` set by the caller). Label gone gives exit 0.
  - Exit 1 for: another ticket's answer, a cut-off or missing label list, HTTP 401, a partial error, a connection error, a timeout, text that is not JSON, no key, an unknown parked label, `Parked`, a no-break space, `--force`, and an extra `labels=[]`. The key is masked.
  - `setup-worktree.sh` end to end is in the chain. Letting it stop only on exit 3 turns that test red. So do mutations of the parked check and the cut-off check in the unit tests.
- **AC3, met.** Three example configs, four provider kinds, with and without `followUpLabel`, three harnesses together: 24 pairs rendered by a clean copy of base and of this head, each with its own core. Every pair differs only in the copied scripts, their README and the manifest.
- **AC4, met in the draft.** The table in `design.md`, the docs and the draft PR description are byte for byte equal. I found no false row.
- **AC5** is the owner's and is not judgeable yet.
- **Owner's ruling, met.** `local` and `manual` with the policy: sync exits 1, says it is not supported yet, writes nothing. `report parked` says the same.
- **Guard, rendered script, 26 payloads.** Wrong labels, a missing priority, a parent, near misses, the `origin_kind` line without labels, and removal of the parked label are refused with the right reason. Ordinary tickets, scope additions with a parent, low bugs and ordinary updates pass. Without the policy nothing is judged.
- **`report parked`.** Oldest first, notes for a near miss, a never-park label, a priority and a parent. A failed read exits 1 on both providers and says it is not "no parked tickets".
- **Tracked copies** match `core/scripts/`.

I did not reach Linear or GitHub. The live run is the orchestrator's claim in `evidence/live-lookup.txt`.

### Verdict: CONFIRM

### Non-blocking notes

1. **Spec wording.** `openspec/specs/followup-triage/spec.md`, "A standalone verdict files a concrete follow-up ticket", still says a GitHub follow-up is filed through "that provider's MCP tool ... or the GitHub equivalent". The new `follow-up-policy` spec says `gh issue create` when the policy is set. A small delta could say so; no rendered text is affected.
2. **Codex sandbox.** The docs and D3 say Codex with its network sandbox on cannot reach Linear. The same holds for `gh` on GitHub.
3. **Driver skill.** A line break splits the `check "#<number>" priority=<word>` command in the GitHub paragraph. Copied as it stands, `check` asks for `priority=`, so nothing passes silently.

### Draft PR description (not in the repository)

No false sentence found. Two optional touches: "Codex ... cannot reach Linear" also holds for `gh` on GitHub, and the `evidence/...` paths could name the change folder they are in.
