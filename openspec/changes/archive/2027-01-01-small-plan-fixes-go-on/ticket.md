# CON-370: Small named fixes no longer send a plan back to review

## Description

After a plan has been refused twice, small named fixes go into the plan and the run starts building; the code review checks them.

**Why:** Plans are refused again and again over one or two small points, and each time the owner is asked. The owner chose this rule; it is not reopened.

## Done when

- After the second refusal, a run whose open findings are all small and named goes on to building without another plan review and without asking the owner. (fails today)
- The reviewer says for each finding whether it is small and names the fix. Without that, a finding counts as not small.
- Each fix taken over this way is in the plan as a task with its own test, and the code review gets the list and answers each one.
- The merge check accepts such a run only when every one of those fixes is recorded as checked by the code review.
- The run log and the pull request show that the plan went on this way, and with which fixes.

## Must not

- Let a finding through that needs a choice, changes the scope, or touches security or data. Those still go back or to the owner.
- Let the orchestrator or the driver decide that a finding is small. Only the reviewer does.
- Change how the code review or the final review can refuse.

## Decide

none
