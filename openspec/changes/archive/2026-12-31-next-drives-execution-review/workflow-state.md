# Workflow State — CON-341

TICKET_ID: CON-341
CHANGE_NAME: next-drives-execution-review
WORKTREE_PATH: .concertino/worktrees/feature/next-drives-execution-review/CON-341
BRANCH: feature/next-drives-execution-review/CON-341
REVIEW_BASE_BRANCH: main
REVIEW_BASE_REMOTE: origin
PHASE: Delivery
SKEPTIC_CYCLE: 1
EXECUTOR_RUNS: 6
EVAL_CYCLES: 2
DEV_PORT: 5588
BACKEND_PORT: 8495
AGENT_MERGE: true
TICKET_TYPE: feature
DESIGN_QUESTIONS: null
SPEED: default
EXECUTION_CYCLES: 3
# The merged default is 2 (CON-328); the stale render resolved 3. The stricter one is used.
SKEPTIC_DESIGN_ROUNDS: 2
SKEPTIC_FINAL_ROUNDS: 2
DEBUG_ATTEMPTS: 2
MODELS: {"orchestrator":"sonnet","executor":"sonnet","evaluator":"sonnet","skeptic":"sonnet","auditor":"sonnet"}
SECOND_FINAL_GATE_SKEPTIC: false
EVALUATOR_CLEAN_WORKTREE: false
SKEPTIC_CYCLE: 0
CONSTRAINTS: [{"id":"C1","text":"The round-4 findings are built as R4.1 to R4.3 state them, each with a test that fails first","agreed_at":"planning","retired":false},{"id":"C2","text":"A recorded halt, an open question and an agent that has not returned come before the list step","agreed_at":"planning","retired":false}]
CONSTRAINT_REVIEWS: [{"gate":"planning","round":1,"verdict":"n/a","promoted":["C1","C2"]},{"verdict_seq":1,"gate":"design","round":1,"verdict":"REFUTE","promoted":[]},{"verdict_seq":2,"gate":"design","round":2,"verdict":"REFUTE","promoted":[]},{"verdict_seq":3,"gate":"design","round":3,"verdict":"REFUTE","promoted":[]},{"verdict_seq":4,"gate":"design","round":4,"verdict":"REFUTE","promoted":[]},{"verdict_seq":5,"gate":"final","round":1,"verdict":"REFUTE","promoted":[]},{"verdict_seq":6,"gate":"final","round":2,"verdict":"CONFIRM","promoted":[]}]
SKEPTIC_VERDICTS_TOTAL: 6
PENDING_ESCALATION: null
# verify exit 12 count: 1, design gate (CON-341-1798741727042-27aec8: the form's input was replaced before it ran)
