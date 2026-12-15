# CON-261: Agents must never read or print .env files: add a PreToolUse guard and brief rule

## Description

Live secrets reached 14 local agent transcripts on helio (2026-09-25 to 2026-10-21), all through sub-agents printing a worktree's env file. The rule against it lives only in briefs; nothing enforces it. Build ONE guard that also covers two overlapping tickets, CON-286 (enforce, not just instruct) and CON-247 (prompt wording), and deliver it under CON-261.

## Acceptance criteria

CON-261
- A1. A rendered PreToolUse hook for Bash/Read/Grep refuses any command or path reading `.env` or `.env.*` (including `.env.deploy`), except `*.example`. Count/list greps are refused outright.
- A2. The rule is in the evaluator, skeptic and executor prompts: to check a DB URL, use the running app's health or config endpoint or ask the orchestrator; never read secrets files.
- A3. A redaction pass in Concertino's evidence copying masks secret-shaped strings. (Concertino copies no transcripts; see design D9.)
- A4. Mutation test: the hook blocks `cat backend/.env`, `Read backend/.env`, `grep DATABASE_URL backend/.env`, and allows `.env.example`.

CON-286
- B1. `cat /proc/$PID/environ | grep X` gets a refusal naming the rule. Bare `env`, `printenv`, `set`, `export -p` are refused. Reads of `scripts/concertino/.concertino.env` are refused.
- B2. For executor and evaluator, `sed -i` or a python in-place rewrite gets a refusal with the Write/Edit hint, unless the project config opts out.
- B3. `start-servers.sh` and the other scripts that source `.concertino.env` still run unchanged.
- B4. Works in each supported harness, or the gap is documented per harness.
- B5. The refusal says park and report; do not retry in another shape.
- B6. Tests for each blocked pattern, plus a negative test for the sanctioned script paths.

CON-247
- C1. The standing rule is in each rendered role prompt after `concertino sync` (executor, evaluator, skeptic, auditor, and the orchestrator).
- C2. The rule is in the fleet-driver skill's lane-brief guidance.
- C3. `sbt "show <scope>/envVars"` and `source .env` are covered. Inspect by key names only; prove absence by key name or hash.
- C4. State whether detection is enforced or instruction only.

Driver requirements
- D-1. `env VAR=x cmd` keeps working, and is tested.
- D-2. Docs say plainly what a pattern guard cannot catch and do not claim completeness.
- D-3. Malformed payload: fail closed or open is decided, justified and tested.
- D-4. The render merges with existing hooks, never overwrites them, is idempotent across syncs, and is removable.
- D-5. Tests use invented values only. No real env file is read. The hook is not installed into any live settings, including this repo's own tracked `.claude/settings.json`.
- D-6. Each guard rule has a mutation showing its test can fail; red output is committed before the fix.
