## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed head: 270c7a254d2cef3e23292f24a1779c50461a7d27 against base a2d8fd895f8a87b005abd4d72cce31c24ddd36a6.

The code holds. Two texts do not: the fleet-driver skill, which an agent acts on, and the AC4 table, which the PR description will carry. Both fixes are text only.

### What I verified (with evidence)

- **Full `npm test` chain at this head.** Node tests: 4204 pass, 0 fail. The 57 shell tests, one at a time: 57 of 57 exit 0.
- **AC1, met.** Five mutations of my own on a scratch copy, all red: `none` dropped from the parked priorities, 3 and 4 swapped in the number mapping, the never-park line removed, the parked check in `dispatch` disabled, the cut-off list check disabled.
- **AC2, met.** Scratch consumer repo, invented key, stubbed `https`:
  - Parked: `setup-worktree.sh` exits 1 with `FAIL REFUSED CON-5 carries the label "parked"`, and there is no branch or worktree.
  - Label gone: setup succeeds, and the lane gets the policy file and the manifest. `dispatch` from the lane copy also refuses a ticket that is parked later.
  - Another ticket's answer, a null label list, an unknown priority, a path as the id, no key, `PARKED`, extra arguments and `--force` all refuse.
- **AC3, met for what sync renders.** `generic`, `helio`, `concertino` and `opencode-ollama`, each with and without `followUpLabel`, rendered by base and by this head. Only copies of `core/scripts/` and the manifest differ.
- **AC4, not met yet:** change request 2. **AC5:** not judgeable, there is no PR.
- **Guard, rendered hook, 12 payloads.** Ordinary creates, a Bug with a parent, a scope addition with a parent and an ordinary update pass. Wrong labels, a missing policy label and `removeLabels: ["parked"]` are refused, and the named labels are right.
- **Rendered orchestrator text** for linear, github and local, read as a diff of policy on against off, and the surrounding steps in the role file. It is clear and agrees with the steps around it. The order "fetch, check, then status" is stated where it matters.
- **Tracked copies** in `scripts/concertino/` match `core/scripts/`.
- **Size.** Large, but each part maps to a scope item. I found nothing to cut.

### Verdict: REFUTE

### Change Requests

1. **`skills/concertino-fleet-driver/SKILL.md:351-376`: the new section splits an older argument, and the skill now reads as giving an exception to the parked rule.**
   The paragraph "The exception is scale, not preference: a run of small mechanical tickets ... do it yourself directly and say so" (line 372) belongs to "one orchestrator per ticket". The new section "Check the ticket before every dispatch" was put just before it. An agent now reads "There is no override ... Do not remove it yourself" and then, under the same heading, "The exception is scale ... For a genuinely mechanical ... change, do it yourself directly".
   Small, low-priority work is just what gets parked, so this points the driver at doing parked tickets itself, in the one path that does not run `setup-worktree.sh`. That is against the ticket's rule and scope item 3.
   Required:
   - Move the new section below that paragraph, so it sits directly before `## 12`, or put it elsewhere without splitting §11's argument.
   - Say in the new section that the check also applies to a ticket the driver works itself, without dispatching a lane.

2. **`docs/config-reference.md:299-317`, and D7 in `design.md`: the table leaves out a wrong `neverParkLabels` or `followUpLabel` name.**
   The row "A wrong parked label name in the config on GitHub or local" covers only `parkedLabel`. A wrong name in the other two keys is caught on no provider, Linear included, where `dispatch` looks up only the parked label.
   Reproduced with `neverParkLabels: ["Bugs"]`: the guard refuses a correct Low bug labelled `Follow-up` and `Bug`, and tells the agent to add `parked`. `dispatch` for an unparked ticket still prints `PASS`. So code then enforces the wrong rule, and bugs get parked. The field description warns of this ("would park bugs without a sound"), but AC4 asks for every part, and the table is what goes into the PR.
   Required: add a row for a wrong `neverParkLabels` or `followUpLabel` name, on any provider. Say why (nothing checks that these names exist in the tracker) and what there is (`report parked` shows each ticket's priority and title, but no note for such a bug). Make the same change in D7.

### Non-blocking notes

- **An unsynced checkout with the policy unset.** With no policy file and no manifest (a fresh clone with tracked scripts), and the guard in a project-owned group with a wide matcher such as `*`, every `save_issue` call is refused. I reproduced the guard's refusal of a plain create. Lanes are not affected, because the manifest is copied. `docs/agent-guard.md` says "With the policy unset, the matcher and every verdict are as before"; add "in a synced checkout".
- **`check` can ask for something an agent may not do.** When a ticket wrongly carries the parked label, `check` says its labels should be exactly the follow-up label. The guard refuses `removeLabels: ["parked"]`, and the filing text says only the owner takes it off. One sentence in the filing text would settle it: report that case to the human.
- **Two more rows would help the table.** The order "check before *In Progress*" is text only: an agent that skips it touches a parked ticket before setup refuses. On GitHub, `check` does not read a parent; that is said above the table but not in it.
- **`report parked` does not print labels.** The table says it "shows priority and labels to the owner". The output has id, priority, age, title and link, and names a label only in the never-park note. Correct that cell when you edit the table.
