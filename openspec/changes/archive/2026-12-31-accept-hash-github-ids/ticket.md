# CON-308: On GitHub projects, setup refuses the ticket id form that the example config shows

## Description

A run on a GitHub project starts with the ticket id form that the example config shows, `#12`.

**Why:** `setup-worktree.sh` refuses `#12` and accepts `GH-12`, while the GitHub example config shows `#12`. A new GitHub project that follows the example can't start a run. Read from code again at 53434824: still so.

**Done when**

* `#12` works for setup, for dispatch and for `follow-up-policy.cjs check`. (fails today)
* The docs and examples name one form, `#12`, and every script that takes a GitHub ticket id accepts it.
* An id that clearly belongs to another tracker, such as `HEL-12`, is refused. It is never read as issue 12.
* Runs and worktrees that already exist under `GH-12` still work.

**Must not**

* Change how Linear or local ticket ids are read.

**Decide:** none
**Surfaces:** none
