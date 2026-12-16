# Workflow State: CON-185

TICKET_ID: CON-185
CHANGE_NAME: gate-verdict-assertion
WORKTREE_PATH: /home/matt/Development/concertino/.concertino/worktrees/feature/gate-verdict-assertion/CON-185
BRANCH: feature/gate-verdict-assertion/CON-185
REVIEW_BASE_BRANCH: main
REVIEW_BASE_REMOTE: origin
PHASE: Delivery
CYCLE: 2
BASE_UPDATES: 0
DEV_PORT: 5432
BACKEND_PORT: 8339
EXECUTOR_AGENT_ID: a1718417f113a53af
EVALUATOR_AGENT_ID: a24fea6c53b356aeb
SKEPTIC_CYCLE: 1
AGENT_MERGE: true
TICKET_TYPE: feature
DESIGN_QUESTIONS: null
SPEED: default
EXECUTION_CYCLES: 3
SKEPTIC_DESIGN_ROUNDS: 3
SKEPTIC_FINAL_ROUNDS: 2
DEBUG_ATTEMPTS: 2
MODELS: {"orchestrator":"opus","executor":"sonnet","evaluator":"opus","skeptic":"opus","auditor":"sonnet"}
SECOND_FINAL_GATE_SKEPTIC: false
EVALUATOR_CLEAN_WORKTREE: false
PENDING_ESCALATION: null
CONSTRAINTS: [{"id":"C1","text":"Red first: each new refusal is shown failing before the fix (raw output committed), and has a mutation that makes its test fail.","agreed_at":"planning","retired":false},{"id":"C2","text":"Tests stub gh; no real PR is touched. Git is real, in scratch repos. One test process at a time, under nice -n 19.","agreed_at":"planning","retired":false},{"id":"C3","text":"Never read or print an env file, .concertino.env or an environment dump. No pkill, pgrep or killall. Quoted heredocs only.","agreed_at":"planning","retired":false},{"id":"C4","text":"Nothing is written outside the worktree and the scratch directory. The recorded runs of both repos are read only.","agreed_at":"planning","retired":false}]
CONSTRAINT_REVIEWS: [{"gate":"planning","round":1,"verdict":"n/a","promoted":["C1","C2","C3","C4"]},{"verdict_seq":1,"gate":"design","round":1,"verdict":"REFUTE","promoted":[]},{"verdict_seq":2,"gate":"design","round":2,"verdict":"CONFIRM","promoted":[]},{"verdict_seq":3,"gate":"final","round":1,"verdict":"CONFIRM","promoted":[]}]
SKEPTIC_VERDICTS_TOTAL: 3
