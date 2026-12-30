# Workflow state — CON-274

TICKET_ID: CON-274
CHANGE_NAME: finish-failed-worktree-removal
BRANCH: bug/finish-failed-worktree-removal/CON-274
WORKTREE_PATH: .concertino/worktrees/bug/finish-failed-worktree-removal/CON-274 (relative to the main checkout)
DEV_PORT: 5521
BACKEND_PORT: 8428
PHASE: Delivery
REVIEW_BASE_BRANCH: main
REVIEW_BASE_REMOTE: origin
AGENT_MERGE: false (fleet driver: do not merge tonight, do not spawn the auditor)
TICKET_TYPE: feature
DESIGN_QUESTIONS: null
EXECUTOR_RUNS: 3
EVAL_CYCLES: 1
SPEED: default
EXECUTION_CYCLES: 3
SKEPTIC_DESIGN_ROUNDS: 3
SKEPTIC_FINAL_ROUNDS: 2
DEBUG_ATTEMPTS: 2
MODELS: {"orchestrator":"sonnet","executor":"sonnet","evaluator":"sonnet","skeptic":"sonnet","auditor":"sonnet"}
SECOND_FINAL_GATE_SKEPTIC: false
EVALUATOR_CLEAN_WORKTREE: false
SKEPTIC_CYCLE: 1
SKEPTIC_VERDICTS_TOTAL: 4
CONSTRAINTS: []
CONSTRAINT_REVIEWS: [{"verdict_seq":1,"gate":"design","round":1,"verdict":"REFUTE","promoted":[]},{"verdict_seq":2,"gate":"design","round":2,"verdict":"REFUTE","promoted":[]},{"verdict_seq":3,"gate":"design","round":3,"verdict":"CONFIRM","promoted":[]},{"verdict_seq":4,"gate":"final","round":1,"verdict":"CONFIRM","promoted":[]}]
