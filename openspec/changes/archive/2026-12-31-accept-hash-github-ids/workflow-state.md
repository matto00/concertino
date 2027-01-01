TICKET_ID: CON-308
CHANGE_NAME: accept-hash-github-ids
WORKTREE_PATH: .concertino/worktrees/bug/github-hash-ticket-ids/CON-308
BRANCH: bug/github-hash-ticket-ids/CON-308
PHASE: Delivery
REVIEW_BASE_BRANCH: main
REVIEW_BASE_REMOTE: origin
AGENT_MERGE: true
TICKET_TYPE: feature
DESIGN_QUESTIONS: null
EXECUTOR_RUNS: 3
EVAL_CYCLES: 1
DEV_PORT: 5555
BACKEND_PORT: 8462
SPEED: default
EXECUTION_CYCLES: 3
SKEPTIC_DESIGN_ROUNDS: 3
SKEPTIC_FINAL_ROUNDS: 2
DEBUG_ATTEMPTS: 2
MODELS: {"orchestrator":"sonnet","executor":"sonnet","evaluator":"sonnet","skeptic":"sonnet","auditor":"sonnet"}
SECOND_FINAL_GATE_SKEPTIC: false
EVALUATOR_CLEAN_WORKTREE: false
SKEPTIC_VERDICTS_TOTAL: 5
CONSTRAINTS: []
CONSTRAINT_REVIEWS: [{"verdict_seq":1,"gate":"design","round":1,"verdict":"REFUTE","promoted":[]},{"verdict_seq":2,"gate":"design","round":2,"verdict":"REFUTE","promoted":[]},{"verdict_seq":3,"gate":"design","round":3,"verdict":"REFUTE","promoted":[]},{"verdict_seq":4,"gate":"design","round":4,"verdict":"REFUTE","promoted":[]},{"verdict_seq":5,"gate":"final","round":1,"verdict":"CONFIRM","promoted":[]}]
PENDING_ESCALATION: null

DESIGN GATE: round 3 extended once (driver ruling), round 4 REFUTE, then the owner chose
proceed-to-execution by verified form (CON-308-1798723463312-308182, `concertino verify` exit 0).
The one named fix (spec: "The `gh-` prefix is read in any case.") is applied.

DRIVER RULES (day): taskset -c 3-5 nice -n 19, at most 3 workers; before a full suite check no
other lane runs one; a budget-using refusal is raised; no auditor, the owner merges the PR;
report in one line: ESCALATION <id>, DONE <pr> or BLOCKED <reason>.
