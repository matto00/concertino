# Workflow State — CON-320
TICKET_ID: CON-320
CHANGE_NAME: fix-flaky-escalation-wait-tests
WORKTREE_PATH: /home/matt/Development/concertino/.concertino/worktrees/bug/flaky-escalation-wait-tests/CON-320
BRANCH: bug/flaky-escalation-wait-tests/CON-320
REVIEW_BASE_BRANCH: main
REVIEW_BASE_REMOTE: origin
PHASE: Delivery
CYCLE: 1
DEV_PORT: 5567
BACKEND_PORT: 8474
SKEPTIC_CYCLE: 1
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
CONSTRAINTS: [{"id":"C1","text":"uptime/free check, nice -n 19, max 2 workers, wait if load>10 or mem<8GB; never kill others' processes or touch helio/tessera","agreed_at":"planning","retired":false},{"id":"C2","text":"no owner questions overnight; return BLOCKER","agreed_at":"planning","retired":false},{"id":"C3","text":"no secrets reads or env dumps; no session links; git identity unchanged","agreed_at":"planning","retired":false},{"id":"C4","text":"no permission/settings/agent-guard behaviour change","agreed_at":"planning","retired":false}]
CONSTRAINT_REVIEWS: [{"gate":"planning","round":1,"verdict":"n/a","promoted":["C1","C2","C3","C4"]},{"verdict_seq":1,"gate":"design","round":1,"verdict":"REFUTE","promoted":[]},{"verdict_seq":2,"gate":"design","round":2,"verdict":"CONFIRM","promoted":[]},{"verdict_seq":3,"gate":"final","round":1,"verdict":"CONFIRM","promoted":[]}]
SKEPTIC_VERDICTS_TOTAL: 3
