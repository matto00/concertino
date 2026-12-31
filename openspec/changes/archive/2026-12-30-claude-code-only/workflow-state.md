# Workflow State — CON-330

TICKET_ID: CON-330
CHANGE_NAME: claude-code-only
WORKTREE_PATH: .concertino/worktrees/task/remove-codex-opencode-ollama/CON-330
BRANCH: task/remove-codex-opencode-ollama/CON-330
REVIEW_BASE_BRANCH: main
REVIEW_BASE_REMOTE: origin
PHASE: Delivery
EXECUTOR_RUNS: 8
SKEPTIC_CYCLE: 1
EVAL_CYCLES: 2
DEV_PORT: 5577
BACKEND_PORT: 8484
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
MODELS: {"orchestrator":"sonnet","executor":"sonnet","evaluator":"sonnet","skeptic":"sonnet","auditor":"sonnet"}
SECOND_FINAL_GATE_SKEPTIC: false
EVALUATOR_CLEAN_WORKTREE: false
SKEPTIC_VERDICTS_TOTAL: 7
CONSTRAINT_REVIEWS: [{"verdict_seq":1,"gate":"design","round":1,"verdict":"REFUTE","promoted":[]},{"verdict_seq":2,"gate":"design","round":2,"verdict":"REFUTE","promoted":[]},{"verdict_seq":3,"gate":"design","round":3,"verdict":"REFUTE","promoted":[]},{"verdict_seq":4,"gate":"design","round":4,"verdict":"CONFIRM","promoted":[]},{"verdict_seq":5,"gate":"final","round":1,"verdict":"REFUTE","promoted":[]},{"verdict_seq":6,"gate":"final","round":2,"verdict":"CONFIRM","promoted":[]},{"verdict_seq":7,"gate":"final","round":3,"verdict":"CONFIRM","promoted":[]}]
PENDING_ESCALATION: null (design budget escalation resolved: extend-design-gate, driver ruling, round 4 CONFIRMED)
CONSTRAINTS: []

# Where the run stands: CON-328 (origin/main 292b6dd7) is merged in; evaluator PASS (evaluation-5.md) and final
# CONFIRM (skeptic-final-3.md) on 7edd56a. Next: the auditor, at the fleet driver's merge turn. The plan below is done.

## Plan for merging CON-328 (trial merge against 19f49030, not committed)

Merge origin/main once CON-328 has landed there. One text conflict is expected:

- config/examples/opencode-ollama.json (deleted here, changed there): keep it deleted (`git rm`). Its only change is
  the design budget default 3 -> 2, which the three surviving examples get by automatic merge.

Everything else they share auto-merges (orchestrator.md, emit-event.sh, config schema and examples, lib/config.js,
lib/cli files). CON-328's added lines name no removed harness and no removed signature. Then:

1. Re-render scripts/concertino/ with this branch's bin/concertino (scratch config); no diff expected.
2. Fix the comment in test/ticket-provider.test.js (near line 62) that names the deleted example.
3. One full suite (CON-328's tests of the design budget default run against this branch's config code for the first time).
4. Update changed-files.md and removed-tests.md (new base).
5. Push, evaluator, final skeptic on that head, update the PR body (base, test counts, gate table), check CI, then
   hand back for the merge turn.
