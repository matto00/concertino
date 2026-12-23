# Workflow State — CON-219

TICKET_ID: CON-219
CHANGE_NAME: derive-vacuity-doc-counts
WORKTREE_PATH: /home/matt/Development/concertino/.concertino/worktrees/task/derive-vacuity-doc-counts/CON-219
BRANCH: task/derive-vacuity-doc-counts/CON-219
REVIEW_BASE_BRANCH: main
REVIEW_BASE_REMOTE: origin
PHASE: Delivery
EXECUTOR_RUNS: 2
EVAL_CYCLES: 0
DEV_PORT: 5466
BACKEND_PORT: 8373
EXECUTOR_AGENT_ID: —
EVALUATOR_AGENT_ID: —
LAST_EVAL_VERDICT: —
LAST_EVAL_REPORT: —
SKEPTIC_CYCLE: 1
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
CONSTRAINTS: [{"id":"C1","text":"nice -n 19, max 2 test workers, watch load/memory","agreed_at":"planning","retired":false},{"id":"C2","text":"File edits via Write/Edit only; figures script --write only on temp copies","agreed_at":"planning","retired":false},{"id":"C3","text":"Never kill processes or look up parents/children","agreed_at":"planning","retired":false},{"id":"C4","text":"Never touch secret files or dump environment","agreed_at":"planning","retired":false},{"id":"C5","text":"Stay in this worktree; no helio, tessera, CON-157, Linear writes; refused calls are parked","agreed_at":"planning","retired":false}]
CONSTRAINT_REVIEWS: [{"verdict_seq":0,"gate":"planning","round":1,"verdict":"n/a","promoted":["C1","C2","C3","C4","C5"]},{"verdict_seq":1,"gate":"design","round":1,"verdict":"REFUTE","promoted":[]},{"verdict_seq":2,"gate":"design","round":2,"verdict":"CONFIRM","promoted":[]},{"verdict_seq":3,"gate":"final","round":1,"verdict":"REFUTE","promoted":[]},{"verdict_seq":4,"gate":"final","round":2,"verdict":"CONFIRM","promoted":[]}]
SKEPTIC_VERDICTS_TOTAL: 4
