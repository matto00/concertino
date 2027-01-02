# Add the carried fixes

The refusal passes the design gate as carried. No other review and no question to the owner.

1. In the worktree, run `node scripts/concertino/lib/plan-fixes.cjs carried "<TICKET>"`. It prints the fixes.
2. Add one task per printed fix to `tasks.md`, each with its own test. Only the design reviewer says a finding is small: never decide that yourself, add a `fix=`, or ask a reviewer to.
3. Record: `scripts/concertino/emit-event.sh evidence ticket=<TICKET> role=orchestrator ref=<tasks.md path> label=step-fix-tasks`
