# Workflow State — CON-323

TICKET_ID: CON-323
CHANGE_NAME: merge-ticket-stacks
WORKTREE_PATH: /home/matt/Development/concertino/.concertino/worktrees/feature/merge-ticket-stacks/CON-323
BRANCH: feature/merge-ticket-stacks/CON-323
REVIEW_BASE_BRANCH: main
REVIEW_BASE_REMOTE: origin
PHASE: Delivery
EXECUTOR_RUNS: 15
EVAL_CYCLES: 2
DEV_PORT: 5570
BACKEND_PORT: 8477
EXECUTOR_AGENT_ID: a42c92381e5bb0241
EVALUATOR_AGENT_ID: a817230fd3a731652
LAST_EVAL_VERDICT: PASS
LAST_EVAL_REPORT: evaluation-10.md
SKEPTIC_CYCLE: 5
LAST_SKEPTIC_VERDICT: CONFIRM
# Owner, 2026-12-27 19:00 PST, by form (relayed by the driver): this PR may be merged by the auditor after green CI and a passed final review. The earlier brief said to leave it open.
AGENT_MERGE: true
BASE_UPDATES: 0
TICKET_TYPE: feature
DESIGN_QUESTIONS: null
SPEED: default
EXECUTION_CYCLES: 3
SKEPTIC_DESIGN_ROUNDS: 3
# Raised from 2 to 3 by the driver (extend-final-gate, self-approved, 2026-12-27). Raised to 4, 5 and 6 (one more round each time, relayed owner answers).
SKEPTIC_FINAL_ROUNDS: 6
DEBUG_ATTEMPTS: 2
MODELS: {"orchestrator":"opus","executor":"sonnet","evaluator":"opus","skeptic":"opus","auditor":"sonnet"}
SECOND_FINAL_GATE_SKEPTIC: false
EVALUATOR_CLEAN_WORKTREE: false
# The two parkings of 2026-12-27/28 are settled by commits 3571107 (the four fixes) and 8fe23bf (rendered copies).
# The driver says the owner made and approved them in their own session; no owner answer was seen or recorded here.
# From now on: no agent edits the merge scripts or their rendered copies. A wanted change goes to the driver as text.
# Final review round 3 of 3 is the last one.
# Third REFUTE settled: the clean-worktree check is commit 56858bc (driver: applied and committed by the owner).
# extend-final-gate relayed by the driver: exactly one more round. Agents never edit the merge scripts or their
# rendered copies. A refusal in this round goes back to the owner; there is no further round.
# Fourth REFUTE settled: the reservation check is commit ff74da0 (driver: applied and committed by the owner).
# Owner's form answer of 2026-12-28 to that escalation, quoted by the driver: "Apply it, one more round (Recommended)".
# Exactly one more round. Agents never edit the merge scripts or their rendered copies. A refusal parks again.
# Evaluation 6 settled in code by commit bb5ca3d (driver: applied and committed by the owner). Owner's form answer of
# 2026-12-29, quoted by the driver: "Finish it now (Recommended)". One final review is left. If it refuses, or another
# merge-script change is needed: stop and hand back, no further round.
# Fifth REFUTE settled in code by commit 9ee7e49 (driver: made by the owner). Owner's form answer of 2026-12-29, quoted
# by the driver: "Fix it, one more round (Recommended)". One final review; if it refuses, stop. Any further need to change
# stack.sh, lib/stack.cjs or check-merge-readiness.sh: stop and tell the driver BEFORE the review.
# The one-rule change is commit 6376a1a (driver: applied and committed by the owner). Owner's form answer, quoted by the
# driver: "Apply it, then review (Recommended)". One final review. If it refuses, or any further script change is needed:
# stop, no patch, no further round.
PENDING_ESCALATION: null
CONSTRAINTS: [{"id":"C1","text":"The merge scripts do not change what they do for an ordinary run; existing suites pass with no assertion edited. Approved exceptions, each only towards refusing more: the stale comparison (quoted names), protected paths when jq fails, and a ticket whose last stack offer reserves it (bb5ca3d).","agreed_at":"planning","retired":false},{"id":"C2","text":"Tests use a gh stub and scratch repos only.","agreed_at":"planning","retired":false},{"id":"C3","text":"Every refusal asserts no merge request and has a control.","agreed_at":"planning","retired":false},{"id":"C4","text":"Rendered files are never edited by hand; sync is not run in any checkout.","agreed_at":"planning","retired":false},{"id":"C5","text":"One full npm test per version of the code, after the commit.","agreed_at":"planning","retired":false}]
CONSTRAINT_REVIEWS: [{"gate":"planning","round":1,"verdict":"n/a","promoted":["C1","C2","C3","C4","C5"]},{"verdict_seq":1,"gate":"design","round":1,"verdict":"REFUTE","promoted":[]},{"verdict_seq":2,"gate":"design","round":2,"verdict":"REFUTE","promoted":[]},{"verdict_seq":3,"gate":"design","round":3,"verdict":"CONFIRM","promoted":[]},{"verdict_seq":4,"gate":"final","round":1,"verdict":"REFUTE","promoted":[]},{"verdict_seq":5,"gate":"final","round":2,"verdict":"REFUTE","promoted":[]},{"verdict_seq":6,"gate":"final","round":3,"verdict":"REFUTE","promoted":[]},{"verdict_seq":7,"gate":"final","round":4,"verdict":"REFUTE","promoted":[]},{"verdict_seq":8,"gate":"final","round":5,"verdict":"REFUTE","promoted":[]},{"verdict_seq":9,"gate":"final","round":6,"verdict":"CONFIRM","promoted":[]}]
SKEPTIC_VERDICTS_TOTAL: 9
