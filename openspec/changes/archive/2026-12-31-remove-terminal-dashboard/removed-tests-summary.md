# Removed tests, one row per file (CON-345)

Generated from the same run output as `removed-tests.md`, which names every case. Main `343614a3` against the branch
at `a098e031`: 2557 names in 89 files.

| File | Count removed | Removed feature |
| --- | --- | --- |
| `hooks/fleet-pane/lanes.test.ts` | 4 | Fleet pane answer drafting: the draft helpers. Removed. |
| `hooks/fleet-pane/refresh.test.ts` | 6 | Fleet pane "Draft answer" button. Removed. |
| `hooks/fleet-pane/render.test.ts` | 16 | Fleet pane question card with option buttons, inputs and drafts. Rewritten: the card is text only. |
| `test/answer-targets-old-render.test.js` (deleted) | 7 | `concertino answer` against an older rendered emit-event.sh. Removed with the command. |
| `test/answer-targets.test.js` (deleted) | 40 | Which question `concertino answer` answers. Removed with the command. |
| `test/answer.test.js` (deleted) | 27 | `concertino answer`. Removed. |
| `test/archive.test.js` (deleted) | 39 | Dashboard run archive screen. Removed. |
| `test/ask-record-readers.test.js` | 7 | How readers treat a form record. Rewritten onto staying paths; the `concertino answer`, METRICS and `--await` cases are removed. |
| `test/banner.test.js` (deleted) | 24 | Dashboard escalation banner. Removed. |
| `test/cache.test.js` (deleted) | 38 | Launch-pad ticket cache. Removed. |
| `test/cli-help-flags.test.js` | 7 | Help of `watch` and `answer`. Removed or rewritten onto staying commands. |
| `test/cli-watch.test.js` (deleted) | 5 | `concertino watch`. Removed; its removal message is tested in test/agent-only-cli.test.js. |
| `test/compare-selection.test.js` (deleted) | 10 | Dashboard run comparison. Removed. |
| `test/compare.test.js` (deleted) | 18 | Dashboard compare screen. Removed. |
| `test/completion.test.js` | 6 | Completion of `watch` and `answer`. Removed. |
| `test/config.test.js` | 9 | Validation of `dashboard.*` keys nothing reads now, and the settings screen's schema helpers. Removed; a case checks that the old keys are accepted. |
| `test/control.test.js` (deleted) | 6 | Dashboard kill/attach control. Removed. |
| `test/controllers-archive.test.js` (deleted) | 26 | Dashboard archive controller. Removed. |
| `test/controllers-compare.test.js` (deleted) | 10 | Dashboard compare controller. Removed. |
| `test/controllers-drilldown.test.js` (deleted) | 11 | Dashboard drill-down controller. Removed. |
| `test/controllers-fleet.test.js` (deleted) | 62 | Dashboard fleet controller. Removed. |
| `test/controllers-launchpad.test.js` (deleted) | 10 | Dashboard launch-pad controller. Removed. |
| `test/controllers-presets.test.js` (deleted) | 19 | Dashboard launch-presets controller. Removed. |
| `test/controllers-sessions.test.js` (deleted) | 18 | Dashboard sessions controller. Removed. |
| `test/discovery.test.js` (deleted) | 17 | Harness session discovery for the sessions view. Removed. |
| `test/docview.test.js` (deleted) | 37 | Dashboard document reader. Removed. |
| `test/draft.test.js` (deleted) | 12 | Dashboard ticket drafting. Removed. |
| `test/drilldown.test.js` (deleted) | 125 | Dashboard drill-down screen. Removed. |
| `test/escalation-targets.test.js` (deleted) | 7 | Which question the escalation screen answers. Removed. |
| `test/escalation.test.js` (deleted) | 88 | Dashboard escalation screen. Removed. |
| `test/escalations.test.js` | 2 | The `concertino answer` command lines `formatOpenList` printed. Removed: rewritten to say how a question is raised again. |
| `test/fleet-search.test.js` (deleted) | 16 | Dashboard fleet search. Removed. |
| `test/fleet.test.js` (deleted) | 362 | Dashboard fleet screen. Removed (the `concertino fleet` command is tested in test/cli-fleet.test.js, unchanged). |
| `test/format-colour.test.js` (deleted) | 17 | Dashboard colour formatting. Removed. |
| `test/format.test.js` | 32 | Terminal formatting helpers only the dashboard used. Removed. |
| `test/git-diff.test.js` (deleted) | 10 | Drill-down changes panel. Removed. |
| `test/harness.test.js` (deleted) | 12 | Dashboard launch harness choice. Removed. |
| `test/icons.test.js` (deleted) | 2 | Dashboard icons. Removed. |
| `test/launchpad.test.js` (deleted) | 99 | Dashboard launch pad. Removed. |
| `test/launchplan.test.js` (deleted) | 72 | Dashboard launch plan. Removed. Its CON-230 case compared the launch plan's port preview with setup-worktree.sh; the port rule itself is still tested by test/blocked-ports.test.js. |
| `test/layout-colour.test.js` (deleted) | 10 | Dashboard layout colours. Removed. |
| `test/layout.test.js` (deleted) | 40 | Dashboard layout. Removed. |
| `test/linear.test.js` | 25 | Launch-pad status, team lookup and ticket creation in lib/ui/linear.js. Removed. |
| `test/markdown.test.js` (deleted) | 13 | Dashboard Markdown rendering. Removed. |
| `test/presets-cache.test.js` (deleted) | 18 | Launch presets. Removed. |
| `test/presets-screen.test.js` (deleted) | 19 | Launch presets screen. Removed. |
| `test/prompt.test.js` (deleted) | 25 | Dashboard launch prompt. Removed. |
| `test/queue-cache.test.js` (deleted) | 22 | Dashboard queue runner persistence. Removed (`concertino queue` is unchanged). |
| `test/queue.test.js` (deleted) | 66 | Dashboard queue runner. Removed (`concertino queue` is unchanged). |
| `test/reap.test.js` (deleted) | 22 | Reaping tmux windows. Removed. |
| `test/removed-launch.test.js` (deleted) | 7 | Launching a removed CLI from the dashboard. Removed with the launcher. |
| `test/router.test.js` (deleted) | 16 | Dashboard screen router. Removed. |
| `test/rule.test.js` | 5 | `concertino rule` against a blocking waiter and the dashboard history. Removed or rewritten: nothing waits now. |
| `test/scripts/assert-helpers.test.sh` | 36 | Helpers of the deleted escalation suites. Removed with them. |
| `test/scripts/cleanup.test.sh` | 62 | The fast-forward question (ask, retry, skip, attached dashboard). Removed or rewritten: cleanup warns and never asks. |
| `test/scripts/emit-event.test.sh` | 54 | `--await`, `--wait-only`, the poll loop and the escalation timeout. Removed or rewritten onto `--raise-only`. |
| `test/scripts/escalation-kill-window.test.sh` (deleted) | 182 | Killing a waiting `--await`. Removed with the wait. |
| `test/scripts/escalation-loop.test.sh` (deleted) | 75 | The answer poll loop. Removed with the wait. |
| `test/scripts/escalation-raise-wait.test.sh` (deleted) | 31 | Raise then `--wait-only`. Removed with the wait. |
| `test/scripts/escalation-waiter-target.test.sh` (deleted) | 30 | Which answer a blocked waiter takes. Removed with the wait. |
| `test/scripts/setup-worktree-args.test.sh` | 2 | Ports were compared with the launch plan's copy of the arithmetic. Rewritten: the expected ports are pinned. |
| `test/scripts/tui-attached.test.sh` (deleted) | 10 | `tui-attached.sh`. Removed. |
| `test/scripts/watch-smoke.test.sh` (deleted) | 57 | `concertino watch` in a real terminal. Removed. |
| `test/session.test.js` (deleted) | 27 | Dashboard tmux sessions. Removed. |
| `test/sessions.test.js` (deleted) | 31 | Dashboard sessions screen. Removed. |
| `test/settings.test.js` (deleted) | 37 | Dashboard settings screen. Removed. |
| `test/store-targets.test.js` | 2 | Multi-part answer files the dashboard wrote. Removed. |
| `test/store.test.js` | 4 | The dashboard's cached log reading. Removed. |
| `test/textwrap.test.js` (deleted) | 5 | Dashboard text wrapping. Removed. |
| `test/ticket-provider.test.js` | 17 | Launch-pad dispatch by provider. Removed; `kindFor` cases are rewritten. |
| `test/ticket-text.test.js` | 9 | `resolve`, the drill-down's ticket text with its cache fallback. Removed; the parsing cases are rewritten. |
| `test/ticketDetail.test.js` (deleted) | 12 | Dashboard ticket detail. Removed. |
| `test/ticketdraft.test.js` (deleted) | 22 | Dashboard ticket draft screen. Removed. |
| `test/tickets-local.test.js` | 19 | The launch pad's local-ticket list and strict parser. Removed or rewritten onto the parser `fleet --tickets` uses, which shows an unknown state as written. |
| `test/ticketview.test.js` (deleted) | 29 | Dashboard ticket view. Removed. |
| `test/token-metrics.test.js` | 3 | Token figures in the METRICS panel. Removed; the `report tokens` half is rewritten. |
| `test/topbar.test.js` (deleted) | 6 | Dashboard top bar. Removed. |
| `test/validate.test.js` | 4 | The launch-pad team-key warning. Removed. |
| `test/verdict-repeats.test.js` | 2 | Verdict rates in the METRICS panel. Removed. |
| `test/verified-flow-roles.test.js` | 1 | The cleanup switch in the orchestrator role. Rewritten: no teardown call sets it. |
| `test/verified-flow-strays.test.js` | 1 | A ruling over a dashboard answer file. Rewritten. |
| `test/verified-flow.test.js` | 10 | `concertino answer`, dashboard answers and the waiting modes in the verified-answer flow. Removed or rewritten. |
| `test/watch-lock.test.js` (deleted) | 7 | The watch lock. Removed. |
| `test/watch.test.js` (deleted) | 126 | The dashboard loop. Removed. |
| `test/widgets/confirm.test.js` (deleted) | 4 | Dashboard widget. Removed. |
| `test/widgets/empty.test.js` (deleted) | 4 | Dashboard widget. Removed. |
| `test/widgets/footer.test.js` (deleted) | 3 | Dashboard widget. Removed. |
| `test/widgets/header.test.js` (deleted) | 4 | Dashboard widget. Removed. |
| `test/widgets/textinput.test.js` (deleted) | 6 | Dashboard widget. Removed. |
