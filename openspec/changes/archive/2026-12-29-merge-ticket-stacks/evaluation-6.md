## Evaluation Report — EVAL_CYCLES=1 (evaluation-6.md)

Reviewed head: `de06545525ccb83470e59f840458d8f1db8ba65b`, base `c987db720e17825956dbaf10256d89f12e70d63e`. Scope: the diff since `6c388af`, the gap the executor found, and a sweep over all state the stack commands read or write.

**In short:** the new check works, but the same kind of loss is still possible in two places, and both ended in a merge in my probes. One patch for all of it is below, tried in a scratch copy.

### Phase 1: Spec Review — FAIL

- The fourth final review's request is met as written: after `offer T false`, a plain `true` is refused, and `released` frees the ticket. The table row, D5, the spec scenario and the docs match the code.
- AC6 ("a ticket reserved for the owner stops the whole stack") does not hold after a restarted run (CR1), nor after a person's "no" on a PR followed by a rebuild (CR2).

### Phase 2: Code Review — FAIL

**Gates**
- Full run, read from `npm-test-129ac32.log`: node 4906 pass, 0 fail, 0 skipped; no suite reports a failure; last line `exit 0`. Nothing outside `openspec/` changed since `129ac32`.
- Own run in the foreground: `stack-review` 602/0. `openspec validate` passes. The rendered copies equal `core/scripts` apart from the header line.
- The guard removed in a scratch copy: 28 checks red, in U1-U5, U8 and U9.
- C1: the two edited controls (`offer CON-2 released`) were written on this branch.

**The main question: the restarted run.** Reproduced: `offer CON-1 false`; new `run.start` with fresh verdicts; `offer CON-1 true` exits 0; build, reviews and merge follow, and CON-1 is on `main`. Nobody is told.

- *Can it happen in normal use?* Yes. A new `run.start` comes from the address-failure entry point, and from any second `setup-worktree.sh`. Inside an open stack it is even asked for: readiness then says "has no offer in its current run: offer it again".
- *What does the single path do?* `AGENT_MERGE` lives in `workflow-state.md`. The address-failure entry point keeps that file, so a restart keeps the decision. Only when the file is lost is it resolved again.
- *Is the stack weaker?* Yes. A reservation made with `offer T false` stands only in the event log, not in `workflow-state.md`. The role text calls the next offer "a first offer" and passes `"$AGENT_MERGE"`, which is `true`.
- **Severity: medium.** It is the owner's own "no", it ends in a merge, and nothing says so.
- *The executor's idea* (the last offer of any run) works, but it would keep a reservation for ever. A ticket that was reserved, merged by the owner and reopened months later would need `released`. The patch ends it where a delivery ends: at `run.end` with `status=delivered`. That is the window the role text already uses for the round counters ("Legacy state file"). An escalated `run.end` does not end it.

**The sweep.** "Probed" means that I ran the case, here or in an earlier evaluation.

| State | Who changes it, when | Changed, gone, repeated, or from another run, attempt or stack | Judgement |
| --- | --- | --- | --- |
| Offer: `agent_merge` | `offer`, any time | later offer: asked everywhere (probed). **Earlier run: forgotten** (probed) | **CR1** |
| Offer: `head` | `offer` | compared with the branch and the record at build, `open`, readiness, last read | sound |
| Offer: `title`, `body` | `offer` | missing: build refuses. A title edited on GitHub is lost at a rebuild (probed) | low, cosmetic |
| Offer: `stack` | `offer`, from the lookup | counts only for that stack; after `close` the strict rule applies (st R4) | sound |
| Offer repeated | `offer` | same result (probed) | sound |
| Member `run.start` | `setup-worktree.sh` | a new one voids offer and verdicts: readiness refuses (probed) | sound, apart from CR1 and CR3 |
| Member design and evaluator verdicts | reviewers | later refusal: asked until the last read (W8) | sound |
| Member's own final verdict | its skeptic | after the build: refused (W1-W13). **From before a restart: not in `stack.md`** (probed) | **CR3** |
| Owner answers | the owner | clear a refusal until a newer verdict. If the code changes later, the answer still holds and no skeptic looks again. The single path does exactly the same (both probed) | equal, a NOTE is printed |
| Stack `run.start`: `stack`, worktree, branch | `build` | a second one by hand: all commands say "no built record", `close` too; the tickets are free (probed) | loud; low |
| `human` (run and record) | `build --human` | either one blocks the merge; `rebuild` keeps it. After `close`, a new `build` without `--human` is an agent's stack (probed). Reserved tickets keep their "no" | low, role text (CR4) |
| Attempt record | `build`, `rebuild`, `open` | gone: everything refuses, `close` too, and no stack can take the tickets (probed) | loud; low |
| Record: base, commits, trees | `build`, `rebuild` | compared with git and GitHub each time | sound |
| Record: PR numbers, stack number | `open`, the lookup | missing: found again (F7, K10-K18) | sound |
| `stack.built` | `build`, `rebuild` | the last one names the attempt | sound |
| `stack.opened` | `open` | nothing reads it | sound |
| `stack.landed` | merge, `landed` | repeated: once per PR. Later than the offer: a new offer is needed (K3) | sound |
| `stack.abandoned` | `close` | frees the tickets | sound |
| The stack's own verdicts | its reviewers | same stack, new attempt: still count or go stale. **After `close`, the next stack with the unchanged ticket is not told of the refusal** (probed) | **CR3** |
| **The PRs: draft, changes requested, closed, a foreign commit** | **a person, on GitHub** | readiness refuses while the base stands. **A `rebuild` replaces the PR and the "no" is gone** (probed) | **CR2** |
| GitHub's stack | a person | unstacked: readiness refuses; `rebuild` links again without a word (probed) | low: it says no "no" |
| Member branch and worktree | anyone | moved or gone: refused (probed) | sound |
| Stack branch and worktree | anyone | off the top or dirty: refused (R6-R8, V1-V10) | sound |
| Remote stack branches | anyone | moved: refused, or left with a NOTE | sound, apart from CR2 |
| Review directory | reviewers | a report that is gone: its gate fails (probed). `rebuild` keeps the reports and rewrites `stack.md` | sound |
| Module notes | `build`, `rebuild` | missing: reinstalled | sound |
| Lease | readiness `--audit` | released by the auditor's verdict; `rebuild` ignores it (probed), as a base update does on the single path | sound |
| Config: `stacks`, method, `protectedPaths`, check lists | the owner | read again at each use; changed after the build: refused (probed) | sound |
| Stack numbers | `build` | reused only when run, local and remote branches are all gone; an old merged PR of that name makes `open` refuse | loud; low |

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests

CR1-CR3 are one patch for the merge scripts, at the end of this section. CR4 is text and tests, which the executor can do.

1. **`core/scripts/stack.sh`, `cmd_offer`: a reservation is lost when the ticket's run is restarted.** (medium) See "The main question". `offer` must read the last offer of the current *delivery*, not of the current run.

2. **`core/scripts/stack.sh`, `dissolve_attempt`: `rebuild` throws away a person's "no" on a PR.** (medium; the most likely one in practice)
   The owner sets a stack PR to draft, requests changes, or closes it. Then the base moves. Readiness checks the base first, so it exits 6 and never mentions the PR. Step 5 of the role text answers exit 6 with `rebuild`, which closes the PRs and opens clean new ones. The content is the same, so the reviews still count.
   Reproduced for all three: `rebuild` exit 0, `open` exit 0, `MERGED`. A commit that a person pushed to a stack branch is dropped in the same way, with only a `NOTE left ...`.
   The single path keeps its one PR through a base update. `merge-pr.sh` refuses a draft and a closed PR, and the role text says to ask the human about a closed one.
   In the patch, `rebuild` stops and names the PR, unless the stack is a human's. `close` still works, and turns a draft, a requested change or a closed PR into a reservation, so a new build cannot forget it either. PRs that the script closes itself are noted in the record first.
   Not known: whether GitHub reports `CHANGES_REQUESTED` in a repository that does not require reviews. Draft and closed do not depend on that.

3. **`core/scripts/stack.sh`, `write_attempt`, and `lib/stack.cjs`: a refusal is not passed on.** (low to medium)
   (a) A stack's skeptic or evaluator refuses, and the ticket leaves. Step 3 describes this ("a ticket that cannot be fixed now leaves"). Its offer still stands, so the next stack takes the unchanged ticket, and its new reviewers hear nothing. (b) A ticket's own final REFUTE from before a restart is not shown either.
   New reviews do take place, so nothing unreviewed merges. But this is what the first final review refused for a member's own verdict. In the patch, `stack.md` names both, "must be answered".

4. **Text and tests.**
   - `core/roles/orchestrator.md`, "A member of a stack". Old: `A first offer passes "$AGENT_MERGE".` New: `The first offer of a delivery passes "$AGENT_MERGE"; a restarted run is not a new delivery.`
   - The same file, step 3. Old: `build again without it.` New: `build again without it, and with --human again if the closed stack had it.` Add: `rebuild stops when a person set a PR to draft, requested changes, closed it or pushed to it. That is a person's decision: ask, and never close the stack to get around it.`
   - `core/roles/skeptic.md`, "Final gate of a stack": the sentence on a ticket's own final verdict also covers `Refused in an earlier stack`.
   - design.md: the `AGENT_MERGE` row still calls the restarted run a weakness; add the PR hold to both tables. Docs and spec delta: one paragraph and one scenario each for CR1-CR3.
   - Tests: restart, then `true` (refused), `released`, and `true` after `run.end` delivered; for draft, changes requested and closed: `rebuild` refuses, attempt 1 stands, `close` reserves, a normal build refuses, `build --human` works; undone on GitHub, `rebuild` goes on; a foreign commit; our own half-finished close is not taken for a person's; a human's stack rebuilds; a plain `close` and a `close` after `PARTIAL` reserve nothing; the refusal lines, and none after good reviews.

**The patch for CR1-CR3.** Save it to a file. It applies from the repository root with `git apply <file>`, and to the rendered copies with `git apply -p3 --directory=scripts/concertino <file>`. I checked both with `--check` on this head.

```diff
diff --git a/core/scripts/lib/stack.cjs b/core/scripts/lib/stack.cjs
index 45cd590..ce47990 100644
--- a/core/scripts/lib/stack.cjs
+++ b/core/scripts/lib/stack.cjs
@@ -5,6 +5,9 @@
 //
 //   stack.cjs run <root> <id>          the last run.start, as JSON
 //   stack.cjs offer <root> <ticket>    the last stack.offer of its current run
+//   stack.cjs last-offer <root> <ticket>  the same, of its current delivery: a
+//                                      restarted run is still that delivery
+//   stack.cjs refused-in <root> <ticket> <stack>  what an earlier stack refused
 //   stack.cjs member-of <root> <ticket>  `holds STACK-n` and/or
 //                                      `unknown STACK-n` (cannot tell)
 //   stack.cjs built <root> <stack>     the last stack.built, as JSON
@@ -20,7 +23,7 @@
 
 const fs = require('fs');
 const path = require('path');
-const { lastReport, lastFinal, lateRefusal, recordDirs } = require('./gate-verdicts.cjs');
+const { judge, lastReport, lastFinal, lateRefusal, recordDirs, GATES } = require('./gate-verdicts.cjs');
 
 const runsDir = (root) => path.join(root, '.concertino', 'runs');
 
@@ -44,6 +47,15 @@ function current(root, id) {
   return start === -1 ? [] : all.slice(start);
 }
 
+// The events of the ticket's current delivery: those after its last run.end
+// with status=delivered. A new run.start alone (a restarted run) does not end
+// it, so what the owner or a reviewer decided before the restart still stands.
+function delivery(root, id) {
+  const all = events(root, id);
+  const end = all.map((e) => e.kind === 'run.end' && e.status === 'delivered').lastIndexOf(true);
+  return all.slice(end + 1);
+}
+
 const last = (list, kind) => list.filter((e) => e.kind === kind).pop() || null;
 
 // A member's stack.landed has no `complete`; the stack's own says true or
@@ -101,12 +113,41 @@ function memberOf(root, ticket) {
   return answer;
 }
 
+// What the newest earlier stack that held the ticket refused, in this delivery:
+// one line per gate whose last verdict there is a refusal that no owner's answer
+// cleared. A new stack begins with new reviews, and they must be told.
+function refusedIn(root, ticket, except) {
+  const want = ticket.toUpperCase();
+  let names = [];
+  try {
+    names = fs.readdirSync(runsDir(root));
+  } catch (e) {
+    if (!e || e.code !== 'ENOENT') throw e;
+  }
+  const held = names.filter((n) => /^STACK-[0-9]+$/.test(n) && n !== except.toUpperCase())
+    .sort((a, b) => Number(b.slice(6)) - Number(a.slice(6)))
+    .find((n) => String((last(events(root, n), 'run.start') || {}).stack || '').toUpperCase().split(',').includes(want));
+  if (!held) return '';
+  const evs = current(root, held);
+  const from = delivery(root, ticket)[0];
+  if (from && evs.length && evs[evs.length - 1].t < from.t) return '';
+  const dirs = recordDirs(runsDir(root), held);
+  return GATES.filter((g) => g.id !== 'design').map((g) => {
+    const [, , status, verdict] = judge(evs, dirs, g).split('|');
+    if (status !== 'fail' || verdict === 'MISSING') return '';
+    const ref = g.id === 'final' ? lastFinal(evs, dirs).split(' ').slice(1).join(' ') : lastReport(evs, g.role);
+    return held + ' ' + g.id + ' gate: ' + verdict + ', report ' + (ref || 'none');
+  }).filter(Boolean).join('\n');
+}
+
 function main(argv) {
   const [cmd, root, id, ...rest] = argv;
   const print = (v) => { if (v !== null && v !== undefined && v !== '') process.stdout.write(v + '\n'); };
   const json = (v) => print(v ? JSON.stringify(v) : '');
   if (cmd === 'run') json(last(events(root, id), 'run.start'));
   else if (cmd === 'offer') json(last(current(root, id), 'stack.offer'));
+  else if (cmd === 'last-offer') json(last(delivery(root, id), 'stack.offer'));
+  else if (cmd === 'refused-in') print(refusedIn(root, id, rest[0] || ''));
   else if (cmd === 'member-of') {
     const m = memberOf(root, id);
     print(m.holds ? 'holds ' + m.holds : '');
@@ -115,7 +156,7 @@ function main(argv) {
   else if (cmd === 'built') json(last(current(root, id), 'stack.built'));
   else if (cmd === 'state') print(stackState(root, id));
   else if (cmd === 'ref') print(lastReport(current(root, id), rest[0]));
-  else if (cmd === 'final') print(lastFinal(current(root, id), recordDirs(runsDir(root), id)));
+  else if (cmd === 'final') print(lastFinal(delivery(root, id), recordDirs(runsDir(root), id)));
   else if (cmd === 'late-refusal') {
     const built = last(current(root, rest[0]), 'stack.built');
     print(lateRefusal(current(root, id), recordDirs(runsDir(root), id), built ? built.t : null, rest[1]));
diff --git a/core/scripts/stack.sh b/core/scripts/stack.sh
index 8132445..956fa97 100755
--- a/core/scripts/stack.sh
+++ b/core/scripts/stack.sh
@@ -62,8 +62,9 @@ cmd_offer() {
   wt="$(printf '%s' "$run" | jq -r '.worktree // ""' 2>/dev/null)"
   branch="$(printf '%s' "$run" | jq -r '.branch // ""' 2>/dev/null)"
   [ -n "$wt" ] && [ -n "$branch" ] || stack_die "no run.start with a worktree and branch for ${t}"
-  # A reservation outlives a fix: only `released` lifts it, never a plain `true`.
-  prev="$(stack_cjs offer "$ROOT" "$t")" || stack_die "could not read the event log of ${t}"
+  # A reservation outlives a fix and a restarted run: only `released` lifts it,
+  # never a plain `true`.
+  prev="$(stack_cjs last-offer "$ROOT" "$t")" || stack_die "could not read the event log of ${t}"
   if [ "$agent" = true ] && [ -n "$prev" ] && [ "$(printf '%s' "$prev" | jq -r '.agent_merge == true' 2>/dev/null)" != true ]; then
     stack_die "${t} is reserved: its last offer says no agent may merge it. Offer it with false, or with released if the owner lifted the reservation"
   fi
@@ -206,7 +207,7 @@ check_protected() {
 # write_attempt <stack> <k> <human>: the record, the stack.md of the review
 # directory and the stack.built event.
 write_attempt() {
-  local id="$1" k="$2" human="$3" i members="[]" below="$B_BASE" review dirs report final
+  local id="$1" k="$2" human="$3" i members="[]" below="$B_BASE" review dirs report final refused
   REC="${RUNS}/${id}/attempt-${k}.json"
   for ((i = 0; i < ${#B_TICKET[@]}; i++)); do
     members="$(printf '%s' "$members" | jq --arg ticket "${B_TICKET[$i]}" --arg head "${B_HEAD[$i]}" \
@@ -248,6 +249,9 @@ write_attempt() {
       if [ -n "$final" ] && [ "${final%% *}" != CONFIRM ]; then
         echo "- Its own final gate: ${final%% *}, report ${final#* } (must be answered)"
       fi
+      # The same for an earlier stack that held it and was refused.
+      refused="$(stack_cjs refused-in "$ROOT" "${B_TICKET[$i]}" "$id")" || stack_die "could not read the earlier stacks of ${B_TICKET[$i]}"
+      [ -z "$refused" ] || printf '%s\n' "$refused" | sed 's/^/- Refused in an earlier stack: /; s/$/ (must be answered)/'
       below="${B_COMMIT[$i]}"
     done
   } > "${review}/stack.md" || stack_die "could not write ${review}/stack.md"
@@ -452,6 +456,43 @@ keep_merged() {
   fi
   stack_die "PR #${M_PR[$i]} (${M_TICKET[$i]}) is merged: run stack.sh landed ${STACK_ID}, then stack.sh close ${STACK_ID}"
 }
+
+# held <i> <any|recorded>, with PRV holding PR i: what a person did to it that
+# says "not this" or "not yet", or nothing. A PR that `rebuild` or `close` closes
+# is noted in the record first (`closed`), so it is never taken for a person's.
+held() {
+  case "$(prv '.state // ""')" in
+    CLOSED) [ "$(jq -r --argjson i "$1" '.members[$i].closed == true' "$REC" 2>/dev/null)" = true ] || echo "closed" ;;
+    OPEN)
+      if [ "$(prv '.isDraft')" = true ]; then echo "set to draft"
+      elif [ "$(prv '.reviewDecision // ""')" = CHANGES_REQUESTED ]; then echo "reviewed with changes requested"
+      elif [ "$2" = any ] && [ "$(prv '.headRefOid // ""')" != "${M_COMMIT[$1]}" ]; then echo "given another commit"
+      fi ;;
+  esac
+}
+
+# keep_hold <i> <any|recorded>, with PRV holding PR i: a person's hold is not
+# lost with the PR it sits on. `rebuild` (any) stops on it, unless a human merges
+# this stack anyway. `close` (recorded) reserves the ticket, which only the
+# owner's `released` lifts. After a merge by hand in parts GitHub changes the
+# other PRs itself, so nothing is concluded from them then.
+keep_hold() {
+  local i="$1" t="${M_TICKET[$1]}" why offer
+  why="$(held "$i" "$2")"
+  [ -n "$why" ] || return 0
+  if [ "$2" = any ]; then
+    if [ "$REC_HUMAN" = true ] || [ "$RUN_HUMAN" = true ]; then return 0; fi
+    stack_die "PR #${M_PR[$i]} (${t}) was ${why} by a person, and a rebuild would replace it. Ask them. Once that is undone on GitHub, run this again; or take the stack down with stack.sh close ${STACK_ID}"
+  fi
+  [ "$STATE" = open ] || return 0
+  offer="$(stack_cjs last-offer "$ROOT" "$t")" || stack_die "could not read the event log of ${t}"
+  [ -n "$offer" ] || return 0
+  [ "$(printf '%s' "$offer" | jq -r '.agent_merge == true')" = true ] || return 0
+  stack_emit stack.offer "ticket=${t}" "head=$(printf '%s' "$offer" | jq -r '.head // ""')" \
+    "title=$(printf '%s' "$offer" | jq -r '.title // "" | tostring')" "body=$(printf '%s' "$offer" | jq -r '.body // ""')" \
+    "agent_merge=false" "held=PR ${M_PR[$i]} ${why}" || stack_die "${t} could not be reserved, and PR #${M_PR[$i]} was ${why} by a person"
+  echo "NOTE PR #${M_PR[$i]} (${t}) was ${why} by a person: the ticket is now reserved. Offer it with released only if the owner frees it"
+}
 read_pr() { stack_pr_view "${M_PR[$1]}" || stack_die "could not query PR #${M_PR[$1]} via gh: ${PRV}"; }
 keep_all_merged() { # <any|recorded>
   local i
@@ -459,6 +500,7 @@ keep_all_merged() { # <any|recorded>
     [ -n "${M_PR[$i]}" ] || continue
     read_pr "$i"
     keep_merged "$i" "$1"
+    keep_hold "$i" "$1"
   done
 }
 
@@ -490,7 +532,9 @@ dissolve_attempt() {
     [ -n "${M_PR[$i]}" ] || continue
     read_pr "$i"
     keep_merged "$i" "$merged"
+    keep_hold "$i" "$merged"
     [ "$(prv '.state // ""')" = OPEN ] || continue
+    stack_record_update --argjson i "$i" '.members[$i].closed = true'
     if ! out="$(cd "$ROOT" && gh_json pr close "${M_PR[$i]}")"; then
       read_pr "$i"
       keep_merged "$i" "$merged"
```

**Tried in a scratch copy.** `stack.test.sh` 145/0, `merge-stack.test.sh` 216/0, `stack-review.test.sh` 602/0, with no test changed. Every reproduction above is then refused or shown, and all the controls named under "Tests" passed as probes. Not tried: the rendered copies in use, and anything against GitHub.

### Non-blocking Suggestions

- `rebuild` could also say so when a person dissolved GitHub's stack or pointed a PR at another base. Today it links and points them again silently. Neither says "no" clearly, so I left them out of the patch.
- When the attempt record is lost, no command helps. One sentence in the docs: close the PRs by hand and move the stack's run folder away.

**Two refused calls.** The agent guard refused one probe script, because its inline Python wrote files. It names the Write tool and `git apply` as the way, and I used those.

Correction to the last heading: it was one refused call, not two.
