## 1. Ask

- [x] 1.1 `lib/ask/policy.json`, `lib/ask/register.js`, `lib/cli/ask.js`; dispatcher, help, shell completions if they enumerate commands
- [x] 1.2 Tests: omitted/unknown/duplicate option refused; `--means` on a gate token refused; sub-questions (ok, >4 refused); answered id refused; printed JSON exact; distinct text across tickets

## 2. Hook

- [x] 2.1 `lib/ask/record.js`, `hooks/ask-record/hook.cjs`, `hooks/hooks.json`; plugin version 0.1.2
- [x] 2.2 Tests driving the hook script with synthetic payloads in temp repos: terminal shape, desktop shape (metadata only in PreToolUse), afk timeout (empty and partial answers), no answers, PreToolUse answers ignored, altered question/description, free text, notes, two tickets in one form, repeat firing, oversized text, hostile source path holding its own emit-event.sh is not executed, unrelated form is silent

## 3. No gate relies on it

- [x] 3.1 `gate-verdicts.cjs`, `lib/ui/reducer.js`, `lib/ui/escalations.js`, `lib/ui/screens/fleet/metrics.js`, `emit-event.sh` (`log_state`, and the `CONCERTINO_NO_PROJECT_ENV` switch) per design decision 1; refresh the rendered copies of the changed core files only (never run `concertino sync`)
- [x] 3.2 Tests after a hook record: gate check still failing for each gate token; escalation still shown, answerable and not reapable; `concertino answer` succeeds; history entry unresolved; killed `--await` still writes its timeout or takes a stored answer; `ask` refuses a stale rendered copy. List every reader checked

## 4. Doctor and docs

- [x] 4.1 `lib/cli/ask-doctor.js`, one call in `doctor.js`; tests for fail (missing, disabled, old version) and warn (other hook); fix doctor fixtures
- [x] 4.2 README or docs note: the command, what the record is and is not, how to update the plugin
- [x] 4.3 Add new shell tests to `package.json` if any (`test/*.test.js` is picked up already)
