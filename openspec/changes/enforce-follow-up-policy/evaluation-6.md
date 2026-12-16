## Evaluation Report — Cycle 5 (evaluation-6.md)

Reviewed: `3db47043c419930272243d7631e6ec44a9dd04fc` against base `a2d8fd895f8a87b005abd4d72cce31c24ddd36a6`.

### Phase 1: Spec Review — FAIL

Issues: change requests 1 and 3.

**The ticket, clause by clause (my own pass, then compared with the map)**

| Clause | Held by | Row for the rest |
| --- | --- | --- |
| Low or none: both labels, no parent | `labels`, guard, `check` | unmarked follow-up; other tools; honest priority; wrong names; GitHub parent |
| Bug, or Medium and above: `Follow-up` only | the same | honest priority or bug label; priority changed later |
| Placement ladder | nothing | yes, new row. But change request 1: `check` now works against it on local tickets |
| Agents never pick up a parked ticket | `dispatch`, through `setup-worktree.sh` | resume; no setup, or inside another run; order; parked later; not synced; environment; edited files |
| The owner takes the label off | guard, `removeLabels` only | full `labels` list; other tools and trackers |
| Lint, scan, length and 1-2 round work stay in the PR | CI; `triage-followup.sh` recommends | filed instead of fixed; not checked by CI; judgments |
| Monthly review replaces the stale close | `report parked`; no code closes for age | the review, and other documents |
| Scope 1 to 5 | as the map says | as the map says |
| AC1 to AC3 | tests, rerun below | none needed |
| AC4, AC5 | not judgeable without a PR | |
| Agent notes: no second mechanism, no new credential, case stated, generic across trackers, driver has the refusal | met | none needed |
| Agent notes: out-of-scope files | `emit-event.sh` and `lib/cli/answer.js` are untouched | |

I found no clause without code or a row. The map agrees with this table. It does not list the agent notes.

**Each SHALL against the code, per provider.** All hold except two sentences that promise more than the code does: change request 3.

**Section 8.** 8.1 to 8.9 are done as written, checked half by half. 8.1 and 8.2 are wrong as planned for `epic:`: change request 1. The docs and D7 tables are byte-equal.

### Phase 2: Code Review — FAIL

Issues: change requests 1 and 2.

**Tried directly**

- `tickets/`: missing and unreadable are failed reads with exit 1. Empty is "none open" with exit 0.
- `Labels:` and `Priority:` refuse in `dispatch` and `check`, and are a failed read in the report. A repeated key refuses (test).
- White space around a name: refused by `labels`, `dispatch`, `check`, guard create and guard removal. An unrelated label with a space passes.
- Empty `pr=`: `FAIL`.

**Gates**

- Full `npm test` chain at this commit, 58 steps one at a time: 58 of 58 exit 0.
- Step 23, `doctor-base-branch.test.sh`, stood still for about 15 minutes before it passed. `concertino doctor` runs `npx playwright --version`, and npm waited on the network. `doctor.js` is not changed by this branch. I tried to stop my own npm process; a hook refused the command, so I left it and it ended by itself.
- Six new mutations rerun and reverted, all red: the white space trim, the guard removal, the key case, the missing `tickets/`, the parent note, the empty `pr=`.
- Unset config: `generic` as a local project, rendered with a2d8fd8 and with this commit, differs only inside `scripts/concertino/`. The env file is equal by `cmp -s`.
- Tracked copies are byte-equal. `openspec validate` is valid.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests

1. **`epic:` is not a parent. Stop reading it as one.**
   `core/scripts/lib/local-ticket.cjs:50-51` and `:66`, and the docs, say `epic:` is the local store's name for a parent. It is the local form of a Linear **project**:
   - `lib/ui/linear.js:417` fills `epicId` from `node.project.id`, and `lib/ui/tickets/local.js` fills the same field from `epic:`.
   - `docs/config-reference.md` describes `epic` as "Groups tickets in the launch pad", an optional slug, with the example `epic: local-tickets`.

   The ticket asks for both: no parent, and placement by the ladder, which picks a project. On a local project `epic:` is the field for that placement. Now a follow-up placed correctly breaks the policy. Reproduced: a ticket with `epic: local-tickets` gives `check` `FAIL ... it has the parent local-tickets; a follow-up has none`, and a parked one is marked `[has parent ...]` in the report. The filer is told to correct it, so the placement would be removed. Before this cycle `epic:` was ignored.

   Required: read only `parent:` as a parent, and drop `epic` from `USED_KEYS`. Correct the docs ("With provider `local`" and "Monthly review"), D3, D10, the report requirement and its scenario in the spec, and tasks 8.1 and 8.2. Turn the `epic:` tests round: a correct follow-up with `epic: local-tickets` passes `check` and gets no note.

2. **`core/scripts/lib/local-ticket.cjs:62`: accept a quoted priority.**
   `docs/config-reference.md` says quotes are optional on a bare scalar, and the store reads `priority: "4"` as 4. The strict reader refuses it. `dispatch` then refuses a valid ticket. Since this cycle, one open ticket written that way, parked or not, also makes the whole of `report parked` fail.
   Required: unquote the value as is done for `id` and `parent`, with a test for `dispatch` and one for the report.

3. **`specs/follow-up-policy/spec.md:101`: two SHALLs the code does not keep.**
   - "For every provider, `check` ... SHALL ... exit non-zero when its labels or parent break the policy": on GitHub no parent is read.
   - The guard SHALL refuse "a call that removes the parked label": an update with a full `labels` list that lacks it also removes it, and is allowed.

   The table says both of these are not enforced, so the spec contradicts it.
   Required: limit the parent part to Linear and local tickets, and say "an update whose `removeLabels` holds the parked label".

### Non-blocking Suggestions

- **A near miss in `report parked`.** A ticket labelled `Parked` or `"parked "` is refused by `dispatch`, but the report says "no open ticket carries the label ... The read was complete". The owner would not see the ticket in the review. A note for such tickets would help, at least for local ones.
- **Unusual keys in local tickets.** The store reads any line with a colon, so `some key: x` and `a.b: c` are fine there and refused by the strict reader. Only a line without a colon needs refusing, plus the used keys in an odd form. If it stays strict, the local docs should say which characters a key may have.
- **`core/scripts/README.md`, the `follow-up-policy.cjs` row.** The new clause about a near miss sits after "(`setup-worktree.sh` runs it)" and is hard to read. Put it directly after "refuses a parked ticket".

### Critical Path

Change request 1 matters most: it makes the code act against one of the ticket's own rules, for one provider. Change requests 2 and 3 are one line of code and two phrases. All three are small and none touches the dispatch refusal for Linear or GitHub. Recommendation to the human: allow the edits and one more check of the diff.
