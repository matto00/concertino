# Workflow State — CON-331

TICKET_ID: CON-331
CHANGE_NAME: next-and-done
# Relative to the main checkout: no local path goes into this public repository.
WORKTREE_PATH: .concertino/worktrees/feature/next-and-done/CON-331
BRANCH: feature/next-and-done/CON-331
REVIEW_BASE_BRANCH: main
REVIEW_BASE_REMOTE: origin
PHASE: Delivery
# Owner decision (form, 2026-12-29, "Record first, then small"): the decision function and the replay are written and
# run in Planning, BEFORE the design gate. The design points at the code. Run-specific: the role otherwise forbids it.
EXECUTOR_RUNS: 2
EVAL_CYCLES: 1
DEV_PORT: 5578
BACKEND_PORT: 8485
LAST_EVAL_VERDICT: —
LAST_EVAL_REPORT: —
SKEPTIC_CYCLE: 0
LAST_SKEPTIC_VERDICT: —
AGENT_MERGE: true
BASE_UPDATES: 0
TICKET_TYPE: feature
DESIGN_QUESTIONS: null
SPEED: default
EXECUTION_CYCLES: 3
SKEPTIC_DESIGN_ROUNDS: 3
SKEPTIC_FINAL_ROUNDS: 2
DEBUG_ATTEMPTS: 2
MODELS: {"orchestrator":"sonnet","executor":"sonnet","evaluator":"sonnet","skeptic":"sonnet","auditor":"sonnet"}
SECOND_FINAL_GATE_SKEPTIC: false
EVALUATOR_CLEAN_WORKTREE: false
PENDING_ESCALATION: null
# Round 3 was the owner's extension of the first question. The owner then answered proceed-to-execution by form ("Build,
# with a sweep"). The run's scratch folder is deleted at the end.
CONSTRAINTS: [{"id":"C1","text":"Before anything else, write a test that tries every short sequence of events and checks that the review order holds and nothing loops for ever; show it red on two old defects.","agreed_at":"planning","retired":false}]
CONSTRAINT_REVIEWS: [{"verdict_seq":1,"gate":"design","round":1,"verdict":"REFUTE","promoted":[]},{"verdict_seq":2,"gate":"design","round":2,"verdict":"REFUTE","promoted":[]},{"verdict_seq":3,"gate":"design","round":3,"verdict":"REFUTE","promoted":[]},{"gate":"planning","round":1,"verdict":"n/a","promoted":["C1"]}]
SKEPTIC_VERDICTS_TOTAL: 3
