# AC1 exercise: a commit that outlives the tool call (task 3.3)

Run by the CON-225 **executor, a sub-agent**, through the Claude Code `Bash`
tool. Not run by an orchestrator. Scratch repos in the session scratchpad, each
with a `pre-commit` that sleeps 20 s; the launch call's `timeout` was 5000 ms.

Differences from the literal Delivery text: the script was called by its
absolute path in this worktree (a scratch repo carries no
`scripts/concertino/`), the launch line began with `cd <scratch repo> &&`, and
the launch timeout was deliberately short.

## Passing hook

`await-commit.sh start <scratch>/ac1-pass`:

```
READY state=/tmp/await-commit.6SOoIz
```

Launch: `git commit -m slow > <state>/log 2>&1; echo $? > <state>/status`. The
harness backgrounded it:

```
Command did not complete within its 5s timeout and was moved to the background (ID: blgld60im).
```

`await-commit.sh wait <state> 540; echo "exit=$?"`, issued while it was running:

```
READY HEAD moved 5782a2560c99344b052ae0f686b57fe5d6742655 -> 9968721db61d707e2b6b7375212bb39344d8dc58
log: /tmp/await-commit.6SOoIz/log (last 40 lines)
slow hook start
slow hook passed
[main 9968721] slow
 1 file changed, 1 insertion(+)
 create mode 100644 a.txt
exit=0
```

Completion notification, delivered after `wait` returned: task `blgld60im`,
`completed (exit code 0)`.

## Failing hook

`start <scratch>/ac1-fail` printed `READY state=/tmp/await-commit.13h2p7`. Same
launch line:

```
Command did not complete within its 5s timeout and was moved to the background (ID: bq8rvtp0p).
```

`wait`, then `git log --oneline` in the scratch repo:

```
FAIL the commit command exited with status 1
log: /tmp/await-commit.13h2p7/log (last 40 lines)
slow hook start
slow hook FAILED
Do not run the commit again as a recovery: report this as a BLOCKER.
exit=1
5782a25 base
```

Completion notification: task `bq8rvtp0p`, `completed (exit code 0)`. That is
the exit code of the launch line (its last command is `echo`), not of the
commit, which failed: the notification alone would have read as success.

## What stays unproven

- A full orchestrator Delivery in a consumer repo with a slow hook, completing
  with no driver nudge. AC1 is demonstrated for the wait mechanics only, not
  met end to end.
- That an orchestrator follows the instruction: nothing enforces it.
- Behaviour on codex and opencode (their timeout and backgrounding handling).
