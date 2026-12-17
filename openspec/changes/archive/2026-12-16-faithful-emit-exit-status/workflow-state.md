# Workflow State — CON-215

TICKET_ID: CON-215
CHANGE_NAME: faithful-emit-exit-status
WORKTREE_PATH: /home/matt/Development/concertino/.concertino/worktrees/bug/emit-event-faithful-exit-status/CON-215
BRANCH: bug/emit-event-faithful-exit-status/CON-215
REVIEW_BASE_BRANCH: main
REVIEW_BASE_REMOTE: origin
PHASE: Delivery
CYCLE: 2
DEV_PORT: 5462
BACKEND_PORT: 8369
EXECUTOR_AGENT_ID: aa0dd5c40dc3cf034
EVALUATOR_AGENT_ID: a3ce1dc08789f2a0d
LAST_EVAL_VERDICT: PASS
LAST_EVAL_REPORT: /home/matt/Development/concertino/.concertino/runs/CON-215/evidence/openspec/changes/faithful-emit-exit-status/evaluation-2.md
SKEPTIC_CYCLE: 1
LAST_SKEPTIC_VERDICT: CONFIRM
AGENT_MERGE: true
BASE_UPDATES: 0
TICKET_TYPE: feature
DESIGN_QUESTIONS: null
SPEED: default
EXECUTION_CYCLES: 3
SKEPTIC_DESIGN_ROUNDS: 3
SKEPTIC_FINAL_ROUNDS: 2
DEBUG_ATTEMPTS: 2
MODELS: {"orchestrator":"opus","executor":"sonnet","evaluator":"opus","skeptic":"opus","auditor":"sonnet"}
# MODELS overridden by the driver's brief (opus evaluator/skeptic, sonnet executor/auditor); setup resolved all sonnet.
SECOND_FINAL_GATE_SKEPTIC: false
EVALUATOR_CLEAN_WORKTREE: false
PENDING_ESCALATION: null
# Resolved: CON-215-1797416199410-26444d -> proceed-with-restated-scope (recorded in events.jsonl 1797444099885)
CONSTRAINTS: [{"id":"C1","text":"Red first: raw failing output committed before the fix","agreed_at":"planning","retired":false},{"id":"C2","text":"Every new behaviour has a mutation that turns its test red","agreed_at":"planning","retired":false},{"id":"C3","text":"nice -n 19, one test process at a time, TMPDIR outside any checkout","agreed_at":"planning","retired":false},{"id":"C4","text":"Rendered copies byte-identical; files listed by path; never git add -A","agreed_at":"planning","retired":false},{"id":"C5","text":"Procedure scripts keep their stdout byte-identical: every script call site sends the emitter stdout to /dev/null; never fix by editing PASS/READY assertions","agreed_at":"design-gate","retired":false}]
CONSTRAINT_REVIEWS: [{"gate":"planning","round":1,"verdict":"n/a","promoted":["C1","C2","C3","C4"]},{"verdict_seq":1,"gate":"design","round":1,"verdict":"REFUTE","promoted":["C5"]},{"verdict_seq":2,"gate":"design","round":2,"verdict":"REFUTE","promoted":[]},{"verdict_seq":3,"gate":"design","round":3,"verdict":"CONFIRM","promoted":[]},{"verdict_seq":4,"gate":"final","round":1,"verdict":"CONFIRM","promoted":[]}]
SKEPTIC_VERDICTS_TOTAL: 4
