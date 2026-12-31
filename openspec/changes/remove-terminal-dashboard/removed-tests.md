# Removed and rewritten tests (CON-345)

Every test case name that a run at the merge base (`05b67540`) printed for a file, and that a run at the branch head
(`452ae5fd`) did not print for that file: 2561 names in 89 files. A case listed here was removed,
renamed, rewritten or moved; the line above each block names the feature and says which.

The base of the branch is now `b151e2b0` (main with CON-365, merged in). Between `05b67540` and `b151e2b0` the only
change under `test/` and `hooks/` is the new file `test/away.test.js`, and resolving the merge changed no test file.
So no test file that existed at `05b67540` was touched, and the names below, compared against `05b67540`, stand.

## Method

- Both commits were exported with `git archive` into empty scratch folders, and `node test/run.js` and
  `claude plugin test` were run in each, one tree at a time (CON-330's method). Names are TAP `ok` lines (with
  parent subtest names), shell `ok` lines and `(pass)` lines.
- Some tests read git history or the index, which an export lacks. Each export was then made a git repository
  with the one old commit fetched. At the base, `emit-event.test.sh` and `rendered-scripts-drift.test.sh` failed in
  the full run for that reason; they were run again and passed, and their names are from that second run.
- Base: 227 files, 12427 case results. Head: 165 files, 9957.
- After those runs, `test/escalations.test.js` and `test/ticket.test.js` changed. Both were run again with
  `node --test` on the base export and on an export of `66a5c121`; `ticket.test.js` prints the same names as before.
- Export paths, `/tmp` paths, 40-character hashes, long ticket numbers of another project, pids and millisecond
  timings were replaced with placeholders before comparing.
- `test/scripts/plugin-mod.test.sh` prints no case names in either tree; it passed in both.

## `hooks/fleet-pane/lanes.test.ts` (4)

Fleet pane answer drafting: the draft helpers. Removed.

```text
draftFor: an empty draft when none is stored; a stored one padded or cut to the questions
answeredCount: blank and null picks do not count
draftMessage: one question, picks, note and the instruction to the driver
draftMessage: sub-questions are numbered; a missing pick says so; no role and no id read cleanly
```

## `hooks/fleet-pane/refresh.test.ts` (6)

Fleet pane "Draft answer" button. Removed.

```text
Draft answer fills the prompt box with the draft message, replacing it, then toasts (terminal)
Draft answer says so when the prompt box refuses (terminal)
Draft answer is not offered until every question is answered (terminal)
Draft answer fills the prompt box with the draft message, replacing it, then toasts (desktop)
Draft answer says so when the prompt box refuses (desktop)
Draft answer is not offered until every question is answered (desktop)
```

## `hooks/fleet-pane/render.test.ts` (16)

Fleet pane question card with option buttons, inputs and drafts. Rewritten: the card is text only.

```text
escalation: title, age, context, numbered questions and stripped options as buttons (terminal)
escalation: pressing an option picks it; pressing it again clears it (terminal)
escalation: a draft for an escalation no lane carries is dropped on the next pick (terminal)
escalation: the note Input writes the draft's note (terminal)
escalation: a free-text question gets an Input whose text is its answer (terminal)
escalation: once every question is answered the Draft answer button replaces the count (terminal)
escalation: a pending answer hides the options, note and draft and says it is answered (terminal)
up next: below the selected lane's detail, its open question and its draft button (terminal)
escalation: title, age, context, numbered questions and stripped options as buttons (desktop)
escalation: pressing an option picks it; pressing it again clears it (desktop)
escalation: a draft for an escalation no lane carries is dropped on the next pick (desktop)
escalation: the note Input writes the draft's note (desktop)
escalation: a free-text question gets an Input whose text is its answer (desktop)
escalation: once every question is answered the Draft answer button replaces the count (desktop)
escalation: a pending answer hides the options, note and draft and says it is answered (desktop)
up next: below the selected lane's detail, its open question and its draft button (desktop)
```

## `test/answer-targets-old-render.test.js` (7), file deleted

`concertino answer` against an older rendered emit-event.sh. Removed with the command.

```text
the frozen script is the one of commit a82d670
old script: one escalation answered
old script: one escalation after another
old script: two open, answered by id; no id is refused
old script: multi-part answered by id on an older raise
old script: --wait-only on the latest raise keeps waiting while an older one is answered by id
old script: an answer.json already on disk is still read
```

## `test/answer-targets.test.js` (40), file deleted

Which question `concertino answer` answers. Removed with the command.

```text
two open escalations are each answered by id (xy), each answered event carries its own id
two open escalations are each answered by id (yx), each answered event carries its own id
an answer to the older escalation does not create or change answer.json
escalations raised and answered one after another keep working
several open and no id: refused, nothing written, each printed command works as printed
the latest raise is the only open one: answered as before, with its id
two open, no id, from a lower-case ticket: refused, nothing recorded anywhere, gate still refused
one open, from a lower-case ticket: recorded with its id in the main checkout
two open, no id, from a call from inside a linked worktree: refused, nothing recorded anywhere, gate still refused
one open, from a call from inside a linked worktree: recorded with its id in the main checkout
two open, no id, from --out at a linked worktree: refused, nothing recorded anywhere, gate still refused
one open, from --out at a linked worktree: recorded with its id in the main checkout
no git repository: refused, nothing recorded
a ticket id emit-event.sh would drop: refused, nothing recorded
no emit-event.sh anywhere: refused, nothing recorded
the latest raise already answered, an older one open: exit 2, files identical, older one listed, gate still refused
an unknown id is refused with exit 1 and the open escalations listed
an id that is already answered is refused with exit 2
an id that the log shows as answered is refused even when no answer file exists
with one escalation open, an empty id and an option without its value are still refused
an empty id, given either way, is refused and the open escalations are listed
an id for a ticket with no raise at all is refused
a misspelled escalation option is refused, whichever way it is misspelled
an unknown option names itself in the message
an option without its value, and an option given twice, are refused
a third positional argument is refused and says to quote the value
a value that starts with -- and holds spaces is still recorded
an answer.json written by an older run stays readable and still refuses a second answer
an answer too long for one event line is refused before any write
multi-part: the parts already stored count toward the size limit
--channel=dashboard by id on an older raise is recorded with that channel
--channel=cli by id on an older raise is recorded with that channel
--channel=chat by id on an older raise is recorded with that channel
multi-part by id on an older raise: the shape checks use that escalation, not the latest
the list has one command per sub-question of a multi-part escalation, none for --total
a caller who gave --sub gets one command, with that --sub, for a multi-part escalation
a --sub that does not fit the escalation lists its sub-questions as without --sub
control characters are removed and a long question is clipped; a raise without an id cannot be named
the list quotes a value with quotes and spaces, and an --out with a space, so each command runs as printed
once the older one is answered, the latest is the only open one and a call without id answers it
```

## `test/answer.test.js` (27), file deleted

`concertino answer`. Removed.

```text
a fresh single-question answer succeeds, matches the dashboard writer's shape, and records escalation.answered
a second answer to an already-answered escalation is refused and reported, records no event
--sub/--total writes through writeSubAnswer, including its own already-answered-at-this-index refusal
a completing multi-part sub-answer records escalation.answered with the full sub_answers array
a partial (non-completing) multi-part sub-answer succeeds but records no event
accepts the --sub=<n> --total=<n> equals form too
--sub 1 (first sub-question, 1-based) writes to subAnswers[0] and confirms "sub 1/N"
--sub <total> (last sub-question, 1-based) writes to the last slot and completes the escalation
--sub 0 is out of range (1-based) and is rejected before writing anything
--sub <total+1> is out of range (1-based) and is rejected before writing anything
reproduced: `concertino answer T "..."` with no --sub on a REAL multi-part escalation is refused, not silently recorded
--sub/--total on a REAL single-question escalation is refused
a --total mismatched against the REAL sub-question count is refused, not silently resized
--sub with no --total on a REAL multi-part escalation derives --total automatically
CON-179 cycle-3: a provenance-mismatch discard is reported to the CLI caller, not silent
a --total matching the REAL sub-question count is still accepted (no behaviour change for a correct caller)
with no escalation.raised event at all, --sub/--total still requires an explicit, internally-consistent pair (unchanged legacy behaviour)
reads the LATEST escalation.raised: multi-part then single-question — --sub/--total is refused against the CURRENT (single-question) shape
reads the LATEST escalation.raised: single-question then multi-part — no --sub is refused against the CURRENT (multi-part) shape
default channel is cli: escalation.answered carries resolution_channel=cli and no answer_source
--channel=chat: escalation.answered carries resolution_channel=chat and no answer_source, and the escalation_id matches the raise
--channel=self-approved is refused, records nothing and names concertino rule
a bogus --channel is refused BEFORE any write: no answer.json, no event, non-zero exit
multi-part completion: escalation.answered carries the SAME escalation_id as the raise, plus the channel/source
with no escalation.raised event at all, a resolved answer still writes with no escalation_id field
a lost escalation.answered write is reported: answer stored, nothing says recorded, exit 3
a lost escalation.answered write on a completing sub-answer is reported the same way
```

## `test/archive.test.js` (39), file deleted

Dashboard run archive screen. Removed.

```text
an empty/whitespace-only query matches every run (the explicit bypass, not rowMatches' own empty-matches-nothing default)
a non-empty query narrows by ticket id or title, case-insensitively, via the reused rowMatches
with neither date bound set, a run with no startedAt is still included
with either date bound set, a run with no startedAt is excluded
a run whose startedAt falls outside the [from, to] bound is excluded
filters combine — a run matching the substring but not the date bound is excluded
a run beyond the fleet view's own DONE/FAILED display cap (MAX_FINISHED = 5) is still listed here
formatDateBound: null is null (renders as "any")
formatDateBound/parseDateBoundValue: round-trip a local calendar date for dateFrom (start of day)
parseDateBoundValue: dateTo resolves to the end of that local day
parseDateBoundValue: an empty/whitespace value is ok with ms=null (the "clear this bound" case)
parseDateBoundValue: an unparseable value is rejected, not thrown
the substring input holds focus by default
typing a substring narrows the rendered list live
an empty substring filter shows every run
render shows "no runs match" when the filtered list is empty
render shows the open date prompt's error notice
Tab moves focus to the next zone, in FOCUS_ORDER
Shift-Tab moves focus backward
query focus: typing produces archive-query-type
query focus: backspace produces archive-query-backspace
query focus: Enter is a no-op (filtering is already live)
date-from focus: Enter opens the date prompt for dateFrom
date-to focus: Enter opens the date prompt for dateTo
list focus: j/k move the cursor
list focus: Enter on a selected row opens its drill-down via the existing action, unmodified
list focus: Enter with no matching runs is a no-op
esc (no prompt open, any focus) returns back
while the date prompt is open, typing/backspace mutate the prompt, never archiveQuery
while the date prompt is open, Enter submits it
while the date prompt is open, esc cancels the PROMPT only — never the generic "back"
while the date prompt is open, Tab does nothing to focus (the prompt owns every key)
render/routeHandleKey are the uniform (state, opts) / (key, state) seam
render shows the marked-for-comparison indicator on a run in compareSelection
list focus: space dispatches toggle-compare-select for the run under the cursor
list focus: space with no matching runs is a no-op
list focus: c dispatches open-compare once exactly two runs are marked
list focus: c is a no-op with fewer than two runs marked
space/c outside list focus do not fire archive's own list-zone handling
```

## `test/ask-record-readers.test.js` (7)

How readers treat a form record. Rewritten onto staying paths; the `concertino answer`, METRICS and `--await` cases are removed.

```text
gate-verdicts: proceed-to-execution recorded by the hook does not pass the gate without a transcript, nor after concertino answer
gate-verdicts: proceed-to-delivery recorded by the hook does not pass the gate without a transcript, nor after concertino answer
escalations.js: the question stays open for concertino answer
reducer: the escalation is still shown and the run is not reapable
metrics: the history entry stays unresolved
emit-event: a killed --await still writes its timeout
emit-event: a killed --await still takes a stored answer
```

## `test/banner.test.js` (24), file deleted

Dashboard escalation banner. Removed.

```text
nothing is live: no banner
a live escalation renders a banner naming its ticket and question
names who raised it and how long ago
advertises the reserved reply key
multiple live escalations: names the oldest, counts the rest
a single live escalation states no "+N more"
disappears once resolved: an empty live set renders nothing
an open reply box renders the typed value
a reply-write error is shown on the banner
shown on the fleet screen
shown on a different run's escalation screen
shown on the drilldown, launch pad, ticket view, and launch plan screens
suppressed on its own escalation's dedicated screen
never suppressed when nothing is live (moot, but must not throw)
suppressed on a historical detail view, even with a DIFFERENT run's live escalation
suppressed on a historical detail view even with no live escalations at all
not suppressed on a historical detail view outside escalation mode
a live escalation screen (historicalItem null/absent) is unaffected by the new 4th argument
no reply box open: every key is a no-op (routing "g" happens in watch.js)
typing builds up the reply value
backspace removes a character
escape cancels without writing anything
enter on a non-empty reply submits it for the targeted ticket
enter on an empty reply cancels instead of submitting blank
```

## `test/cache.test.js` (38), file deleted

Launch-pad ticket cache. Removed.

```text
the cache lives at .concertino/cache/tickets.json
a stale linear.json is ignored entirely — the rename is the migration
a row written at the previous schema version reads as empty
a missing cache reads as empty, not an error
malformed JSON reads as empty, exactly like a malformed event log
a truncated write reads as empty
an empty file reads as empty
a JSON array instead of an object reads as empty
JSON null reads as empty
a cache with no tickets array reads as empty
a non-numeric fetchedAt degrades to null rather than rendering NaN
a missing epics array degrades to empty without losing the tickets
the empty value is a fresh object each time, not shared state
a cache file with no schemaVersion field reads as empty (stale-shape, not partially-priority-less)
a cache file with an older schemaVersion reads as empty
a cache file with the current schemaVersion reads normally
write then read round-trips the model
write stamps the current schemaVersion, and read round-trips priority unaltered
write stamps fetchedAt itself
write creates the cache directory
write leaves no temp files behind
a second write replaces the first
write of an empty result is legal — a team can have no open tickets
write then read round-trips truncated: true
write then read round-trips truncated: false
a pre-existing cache file with no truncated field reads as false
write then read round-trips teamFound: true
write then read round-trips teamFound: false — must never collapse to null via a falsy default
write without teamFound defaults to null (unknown), not true or false
a non-boolean teamFound on disk degrades to null rather than passing through
a cache file at the previous schemaVersion (pre-teamFound) reads as empty, not teamFound: null on stale data
age is milliseconds since the fetch
age of a never-fetched cache is null, not zero
a clock that went backwards clamps to zero rather than a negative age
a never-fetched cache is cold
a fetched cache with tickets is not cold
a fetched but empty cache is cold — same hint, one predicate
clear removes the cache and clearing twice is fine
```

## `test/cli-help-flags.test.js` (7)

Help of `watch` and `answer`. Removed or rewritten onto staying commands.

```text
answer --help prints answer's own usage instead of the ticket/value validation error, exits 0, records no escalation
answer -h behaves identically to --help
concertino help still lists all 14 subcommands, in the original order, with the Docs footer last
explicit `concertino watch --help` prints watch's own usage, not the aggregate help listing
explicit `concertino watch -h` behaves identically
cmdWatch with no --help/-h flag still dispatches into the real dashboard (lib/ui/watch)
cmdWatch with --help does NOT dispatch into lib/ui/watch
```

## `test/cli-watch.test.js` (5), file deleted

`concertino watch`. Removed; its removal message is tested in test/agent-only-cli.test.js.

```text
a config with the deprecated "manual" kind and a project object is normalised before reaching watch()
other withDefaults() defaults are applied before reaching watch()
no config file at all: watch() still starts, receiving config: {}
config file is not valid JSON: watch() still starts, receiving config: {}
config file is valid JSON but missing project/ticketProvider: watch() still starts, receiving the raw parsed object
```

## `test/compare-selection.test.js` (10), file deleted

Dashboard run comparison. Removed.

```text
toggling an unmarked DONE ticket appends it
toggling a second unmarked DONE ticket appends it, preserving insertion order
toggling an already-marked ticket removes it
unmarking frees a slot for a third run to be marked
marking a third, unmarked run while two are already marked is a no-op — neither existing selection is evicted
toggling a non-DONE run is a no-op
toggling with no resolvable run at all is a no-op (never throws)
unmarking an already-marked ticket succeeds even when the run argument is absent/non-DONE
never mutates the input selection array
a selection toggled from one call site is visible to a later call regardless of "which screen" toggled it
```

## `test/compare.test.js` (18), file deleted

Dashboard compare screen. Removed.

```text
compareTimelineLines renders one line per event, with a compact role abbreviation
compareTimelineLines degrades to a fallback message when there are no events
compareTimelineLines truncates each line to the given width
compareGatesLines renders one line per gate, with icon/name/duration
compareGatesLines degrades to a fallback message when there are no gates
a failing gate's first error renders indented beneath its gate line
a passing gate with no firstError renders no error line
both marked runs' ticket ids appear in the render (each in its own column)
both runs' TIMELINE and GATES content render simultaneously, no panel switch needed
each run's total duration is shown, along with the difference between them
with one run's duration unknown, no delta is shown (never a NaN/undefined leak)
a marked run pruned from state.runs renders a safe fallback, not a throw
esc dispatches back-to-origin-from-compare, never the generic back
Tab flips focus between columns
left/right arrows set focus directly
j/k and up/down arrows scroll the currently focused column
scrolling one column never names the other
render/routeHandleKey are the uniform (state, opts) / (key, state) seam
```

## `test/completion.test.js` (6)

Completion of `watch` and `answer`. Removed.

```text
fish completion: answer offers --sub and --total
fish completion: watch needs no new -n scoped block (already global)
zsh completion: answer offers --sub and --total
zsh completion: watch gets a dedicated args_map entry (zsh has no global mechanism)
bash completion: --role and --sub/--total are in the flag-name catch-all
bash completion: --sub/--total take no suggested value
```

## `test/config.test.js` (9)

Validation of `dashboard.*` keys nothing reads now, and the settings screen's schema helpers. Removed; a case checks that the old keys are accepted.

```text
dashboard.maxConcurrent below its schema minimum (1) is rejected
dashboard.escalationTimeoutMinutes at its schema minimum (0) is accepted
a non-string dashboard.tmuxSession is rejected
a non-boolean dashboard.launchPad.enabled is rejected
a below-minimum dashboard value keeps the config otherwise valid — only that one field fails
schemaSectionOrder matches config/concertino.schema.json's own top-level declaration order
flattenSchema resolves $ref for models/modelTiers/devServers
flattenSchema carries description/type/enum/default through for a representative field
getAtPath reads a nested value and returns undefined for a missing path
```

## `test/control.test.js` (6), file deleted

Dashboard kill/attach control. Removed.

```text
restart on a window whose name is not ticket-shaped is refused, and nothing is killed
restart on a spawnable ticket kills THEN spawns, in that order
kill is refused once the run has gone stale (finished) since the confirm opened
kill is refused once the run has vanished entirely since the confirm opened
restart is refused once the run has gone stale (finished) since the confirm opened
a refused restart (invalid ticket) leaves the original window untouched — the exact Important-1 reproduction
```

## `test/controllers-archive.test.js` (26), file deleted

Dashboard archive controller. Removed.

```text
open-archive resets every archive* field to its default and sets mode
archive-focus-next cycles forward through the fixed order, wrapping at the end
archive-focus-prev cycles backward, wrapping from the first back to the last
archive-query-type appends to archiveQuery
archive-query-backspace trims the last character
query typing/backspace clamps archiveSelected back into range of the newly-filtered list
open-archive-date-prompt seeds archiveDatePrompt from the currently-committed bound
open-archive-date-prompt seeds an empty value when the bound is unset
archive-date-prompt-type appends to the prompt's own uncommitted value and clears any prior error
archive-date-prompt-backspace trims the prompt's own uncommitted value
cancel-archive-date-prompt clears the prompt without touching archiveFocus or any committed filter
submit-archive-date-prompt commits a valid date and clears the prompt
submit-archive-date-prompt on the dateTo bound commits to end-of-day
submit-archive-date-prompt on an empty value clears the bound and the prompt
submit-archive-date-prompt on an unparseable value leaves the bound unchanged and sets an error, prompt stays open
a successful date-prompt commit clamps archiveSelected back into range of the newly-filtered list
move-archive-selection clamps within [0, filtered length - 1]
move-archive-selection on an empty filtered list is a no-op
an action this controller does not own returns false
toggle-compare-select marks a DONE run
toggle-compare-select is a no-op on a non-DONE run
toggle-compare-select unmarks an already-marked run
toggle-compare-select marking a third run while two are already marked is a no-op
open-compare sets mode to compare and records the origin as archive
open-compare resets each column's scroll offset and focus on entry
open-compare with fewer than two marked is a no-op (defensive re-check)
```

## `test/controllers-compare.test.js` (10), file deleted

Dashboard compare controller. Removed.

```text
back-to-origin-from-compare routes to archive when compareReturnMode is archive
back-to-origin-from-compare routes to fleet when compareReturnMode is fleet
back-to-origin-from-compare defaults to fleet when compareReturnMode is null (defensive fallback)
back-to-origin-from-compare resets compareReturnMode and each column's scroll offset
back-to-origin-from-compare leaves compareSelection intact
switch-compare-focus sets which column scroll actions target
compare-scroll moves the named column's own offset, never the other
compare-scroll never goes negative
compare-scroll on the right column moves compareRightScroll only
an action this controller does not own returns false
```

## `test/controllers-drilldown.test.js` (11), file deleted

Dashboard drill-down controller. Removed.

```text
open-evidence-doc: S.docTitle uses action.label when present
open-evidence-doc: S.docTitle falls back to action.ref when label is absent
open-evidence-doc: S.docTitle falls back to "(untitled)" when both label and ref are absent
move-drill-changes: clamps S.drillChangesIndex against the current diffStat's own file list length
move-drill-changes: clamps to 0 when the diffStat has no files (worktree gone, or an empty diff)
open-diff-doc: transitions to docview with the file's real diff as S.docBody, and an icons.changes-prefixed title
open-diff-doc: S.docTitle falls back to action.file, then "(untitled)", the same way open-evidence-doc falls back
open-diff-doc: a failing git call degrades to a visible "diff unavailable" body, still transitioning to docview
back-to-drilldown-from-doc: drillFocus/drillChangesIndex survive the round trip through open-diff-doc, unlike docTitle/docBody/docScroll
restart-confirmed: a recorded speed containing a shell character starts the plain command
restart-confirmed: a run recorded at fast restarts at fast
```

## `test/controllers-fleet.test.js` (62), file deleted

Dashboard fleet controller. Removed.

```text
address-failure on a failed run spawns via submitTicket with the address-failure command
address-failure is offered for a new run, which records no harness
address-failure re-resolves the run fresh from S.runs — a stale/vanished ticket is a no-op
address-failure surfaces a failed spawn as the notice, rather than swallowing it
open-mark-done-confirm sets S.markDoneConfirm to the given ticket
cancel-mark-done clears S.markDoneConfirm without writing anything
confirm-mark-done writes a run.override event for the resolved run and clears the confirm
confirm-mark-done re-resolves the run fresh from S.runs — a vanished run writes nothing but still clears the confirm
open-search sets S.search to an empty value, touching nothing else
search-type appends the typed character, touching nothing else
search-backspace trims the last character, touching nothing else
cancel-search clears S.search and touches nothing else
submit-search with a match in QUEUED sets focus/queueFocus without touching selected/scrollOffset
submit-search with a match in QUICK START sets focus/quickStartFocus
submit-search with a match in a runs-backed section (FAILED) sets selected/focus=runs and closes the prompt
submit-search with a match in NEEDS YOU sets selected/focus=runs and closes the prompt
submit-search with a match in RUNNING sets selected/focus=runs and closes the prompt
submit-search with a match in DONE sets selected/focus=runs and closes the prompt
submit-search with a match resolves against a title (changeName), not just the ticket id
submit-search with no match is a no-op — the prompt stays open, unchanged
submit-search with an empty query is a no-op (matchesQuery treats empty as matching nothing)
submit-search with S.search already null is a defensive no-op
submit-search resolves a QUEUED match's title via ctx.queuedTitles()
toggle-multi-select adds the ticket to the section's Set when absent
toggle-multi-select removes the ticket from the section's Set when already present
toggle-multi-select keeps FAILED and QUEUED sets fully independent
open-bulk-address-confirm sets S.bulkConfirm with section/kind/tickets
open-bulk-mark-done-confirm sets S.bulkConfirm with section/kind/tickets
open-bulk-force-start-confirm sets S.bulkConfirm with section/kind/tickets
cancel-bulk-confirm clears S.bulkConfirm AND the corresponding multi-select set, without acting on any ticket
cancel-bulk-confirm clears the QUEUED multi-select set for a force-start bulkConfirm
confirm-bulk-mark-done: full success writes a run.override for every ticket and reports all ok:true
confirm-bulk-mark-done: a ticket no longer in S.runs is reported ok:false, not silently dropped
confirm-bulk-mark-done with no S.bulkConfirm is a defensive no-op
confirm-bulk-address: partial failure (a spawn error) is reported per-row, not swallowed into one summary
confirm-bulk-address clears bulkConfirm and multiSelect.failed
confirm-bulk-force-start: full success admits every ticket from pending to inFlight and reports all ok:true
confirm-bulk-force-start: a ticket already admitted mid-batch (no longer pending) is reported, not double-started
confirm-bulk-force-start: admits tickets IN LIST ORDER, each reflected in inFlight/maxConcurrent bookkeeping before the next is attempted
confirm-bulk-force-start: no active queue reports every ticket ok:false without throwing
focus-queue clears S.multiSelect.failed (leaving FAILED focus for QUEUED)
focus-quickstart clears S.multiSelect.failed (leaving FAILED focus for QUICK START)
exit-queue-focus clears S.multiSelect.queued
jump clears S.multiSelect.queued when leaving 'queue' focus (digit-jump/mouse-click path, not just Escape)
jump leaving 'runs' focus (the ordinary case) does not touch S.multiSelect.queued — nothing to clear
jump clears S.multiSelect.queued but leaves S.multiSelect.failed alone — the two sets stay independent even mid-transition
focus-quickstart clears S.multiSelect.queued when leaving 'queue' focus for QUICK START
focus-quickstart still clears S.multiSelect.failed when leaving 'runs' focus for QUICK START (pre-existing behavior, unregressed)
focus-quickstart from 'queue' focus clears BOTH sets: multiSelect.failed unconditionally, multiSelect.queued because it is the one actually being left
focus-metrics sets S.focus/S.metricsEscalationFocus and clears S.multiSelect.failed
move-metrics-focus moves the cursor, clamped to the freshly re-derived history length
move-metrics-focus with an empty history is a no-op (draw()'s own re-clamp keeps the cursor at 0)
exit-metrics-focus returns focus to 'runs' without hiding the panel
open-historical-escalation on a still-live entry dispatches through the exact same open-escalation handling
open-historical-escalation on a resolved entry opens the read-only historical view, never reusing escalationTicket
open-historical-escalation with a stale/out-of-range index is a no-op
toggle-compare-select marks a DONE run
toggle-compare-select is a no-op on a non-DONE run
toggle-compare-select unmarks an already-marked run
open-compare sets mode to compare and records the origin as fleet
open-compare resets each column's scroll offset and focus on entry
open-compare with fewer than two marked is a no-op (defensive re-check)
```

## `test/controllers-launchpad.test.js` (10), file deleted

Dashboard launch-pad controller. Removed.

```text
open-launchplan seeds plan.presets from the on-disk store and plan.presetIndex to null
open-launchplan seeds plan.presets as [] when nothing is saved
apply-preset sets every dimension at once
a preset saved with the old harness and provider fields still loads, and they are ignored
under a dashboard.launchCommand override only the speed applies
repeated presses cycle through every saved preset, wrapping
apply-preset is a no-op when no presets exist
cycle-agent-merge still toggles and re-applies the flag onto the existing command
cycle-speed still cycles default -> fast -> slow -> default
confirm-launch bakes a spec only for a row whose speed differs from the batch
```

## `test/controllers-presets.test.js` (19), file deleted

Dashboard launch-presets controller. Removed.

```text
open-presets reads the on-disk list into a staged working copy and sets mode
open-presets's staged copy is independent of the on-disk snapshot (edits do not mutate it)
handle does not own "open-presets" — that belongs to controllers/settings.js
through the real applyAction dispatch, settings.js's case is the one that opens PRESETS
presets-move-row clamps within [0, length - 1]
n (presets-new) opens an empty prompt; committing a name appends a preset with project defaults
committing an empty (or whitespace-only) name cancels rather than creating a preset
presets-cancel-prompt discards the in-progress prompt without creating anything
presets-prompt-backspace removes the last typed character
r (presets-rename) opens the prompt seeded with the current name; committing updates it
d (presets-open-delete-confirm) captures the selected row; y removes it, anything else cancels
deleting does not touch the on-disk file until presets-save
s cycles the selected row's speed default -> fast -> slow -> default
m toggles the selected row's agentMerge
presets-save writes a valid staged list to disk and returns to settings
presets-save rejects a duplicate name and writes nothing
presets-save rejects an empty name and writes nothing
back-to-settings-from-presets discards every staged change and returns to settings
handle returns false for an action it does not own
```

## `test/controllers-sessions.test.js` (18), file deleted

Dashboard sessions controller. Removed.

```text
open-sessions runs discovery, resets the cursor/confirm/error, and sets mode
open-sessions passes ctx.config and the dashboard's own tmux session name to discover()
open-sessions never throws even if discovery itself throws (defence in depth)
refresh-sessions re-runs discovery and clamps a stale selection to the new length
move-sessions clamps within [0, length - 1]
move-sessions on an empty list is a no-op
open-managed-kill-confirm sets the boolean gate (drillConfirm) AND captures the target ticket
cancel-managed-kill-confirm clears both the gate and the captured target
kill-session-managed calls the SAME control.killConfirmed the drill-down uses
a refresh between open-managed-kill-confirm and the eventual kill never changes what gets killed
a delegated kill failure is surfaced as S.sessionsError, not silently dropped
kill-session-confirm captures the target at the moment k was pressed
cancel-session-kill-confirm clears the confirm without acting
kill-session-confirmed with a tmux target calls killSessionTarget (not a bare SIGTERM)
kill-session-confirmed with no tmux target sends SIGTERM to the pid directly
a freelance kill failure (e.g. ESRCH — already exited) is surfaced, not silently dropped
kill-session-confirmed with no confirm captured is a safe no-op
an action this controller does not own returns false
```

## `test/discovery.test.js` (17), file deleted

Harness session discovery for the sessions view. Removed.

```text
RECOGNISED_EXTRA_BINARIES matches the ticket's own examples
a freelance claude session is discovered with its pid and cwd
an unreadable cwd never drops the session — it appears with cwd: null
a process not matching any configured harness or recognised extra is not discovered
a recognised extra binary (hermes) is discovered even with no configured harnesses matching it
a session inside an unrelated tmux window is labelled with the real session/window
a session started outside tmux entirely has no tmux location
tmux ancestry is walked through an intermediate shell (2 hops)
a Concertino-launched window with no telemetry is still classified as managed
a freelance session is never mistaken for a managed one regardless of its cwd
a window name that does not look like a ticket is not managed even inside Concertino's own session
version is shown for a successfully probed binary, and a second session on the same path reuses it
a failed probe is cached as unknown, and never retried for the same binary path
discover() never throws when /proc is unavailable
discover() never throws when tmux is not installed, and still returns the sessions it could find
configuredBinaries is claude plus the extras
nearTicketHint reads the trailing worktree path segment as the ticket id
```

## `test/docview.test.js` (37), file deleted

Dashboard document reader. Removed.

```text
clampScroll bounds to [0, bodyLineCount - viewportRows]
scrolling down is clamped at the end of the document
scrolling up is clamped at the start of the document
clampScroll never goes negative even when the document fits entirely
scrollDelta recognises up/down arrows and j/k as single-line moves
scrollDelta recognises page up/down as one viewport of lines
scrollDelta returns null for any other key
windowBody is exported and windows content to viewportRows, reserving one row for the position indicator
content that fits the viewport renders in full, unscrolled
content shorter than a finite viewport grows the box to fill it
an unbounded viewport (Infinity) does not grow the box — natural height, unchanged
content exactly filling the viewport is unaffected by growth
content taller than the viewport still windows, never grows past the viewport budget
content taller than the viewport is windowed, not truncated silently
scrolling into the middle of a long document shows the current position, not silently dropped content
scrolled past the end clamps to the document's true last line, not one short of it
a windowed bodyBox never exceeds its own viewport row budget
renderDocView shows the title, an esc back footer, and the body
the full-screen composition is windowed exactly like the shared core
renderDocView with no rows given renders the whole document unbounded (test/omitted-dimension convention)
renderDocView grows the box to fill the terminal, footer as the last line
the footer shows a position indicator only once the document is windowed
no rendered line exceeds opts.cols
an icon-prefixed title (as the evidence reader's caller supplies it) renders with the icon and the label both, verbatim
an icon-prefixed title that overflows is truncated with the icon still inside the existing f.truncate budget
computeViewportRows is unbounded when rows is absent/0
computeViewportRows reserves the doc reader's own chrome from the terminal row count
the top bar's reserved row shrinks the evidence-reader viewport by exactly one row
esc returns the generic back action, opaque to this module
a scroll key returns a clamped scroll action
a scroll key already at the max clamps rather than exceeding it
an unbound key is a no-op
render(state, opts) reads docTitle/docBody/docScroll from app state
routeHandleKey translates the generic back action into back-to-drilldown-from-doc
routeHandleKey returns a doc-scroll action with the clamped offset
routeHandleKey is a no-op for an unbound key
bodyBox and renderDocView never mention ticket/evidence concepts in their own source
```

## `test/draft.test.js` (12), file deleted

Dashboard ticket drafting. Removed.

```text
draftPrompt embeds the free-text seed and asks for the three-field JSON shape
parseDraftOutput parses a --output-format json envelope whose result is a JSON string
parseDraftOutput also accepts the draft shape unwrapped (no result envelope)
parseDraftOutput rejects non-JSON stdout
parseDraftOutput rejects a JSON body missing a required field
parseDraftOutput rejects a result string that is itself not JSON
draftTicket resolves with the parsed draft on success
draftTicket rejects on a non-zero exit — the harness process error
draftTicket rejects on malformed JSON output
draftTicket rejects when a required field is missing
draftTicket cancellation kills the in-flight child process and the promise rejects rather than hangs
calling cancel after the draft already settled is a harmless no-op
```

## `test/drilldown.test.js` (125), file deleted

Dashboard drill-down screen. Removed.

```text
CON-221: header, gates title and timeline show the two counters by name
renders the header: ticket, change name, branch, worktree, ports, model
renders the resolved speed and per-role models when present
a run predating this feature (no speed/models) renders absence gracefully, not as malformed
renders the accumulated cost and token count when the run has reported cost data
a run with token counts and no dollars shows the four kinds and no $ figure
a run with no cost data shows a "not reported" notice
renders the phase pipeline with the current phase marked
phasePipeline returns null when the phase is unrecognised or absent
renders TIMELINE, GATES and EVIDENCE section headers
the branch row is prefixed with the branch icon, and the branch text is unchanged
a run with no branch still renders its "(no branch yet)" fallback, prefixed with the branch icon
the TICKET/TIMELINE/GATES/EVIDENCE panel titles are each prefixed with their own icon
no rendered line exceeds cols even with the new icon prefixes
the gate-status and phase-pipeline markers stay untouched — no new icon added to them
a run with malformed events surfaces its own count near the timeline
a run with no malformed events shows no malformed marker at all
the role gutter colours each event's agent name per role
a failed run's drill-down header status is coloured the same red the fleet view's FAILED heading uses
CON-264: a reused gate is labelled in the timeline, unlike a run one
gates render their duration
a failing gate renders its first_error on a nested line
a gate with no first_error shows no nested line, rather than inventing one
CON-7: a sub-second gate reports <ms> honestly rather than hiding it
fmtGateDuration keeps sub-minute precision above 60s
no timeline: says so, distinctly, rather than an empty panel
no gates: says so
no evidence: says so (this is also the common case today — nothing emits evidence yet)
evidence events render as evidence lines when present
no telemetry at all: the header says so and the pipeline refuses to guess
a live, spawned-but-not-started run's header reads "starting…", not "no telemetry"
a run predating this feature (no spawnedAt) still renders today's "no telemetry" wording
a dead run that never emitted run.start reads "failed to start", not "window exited"
a missing run renders safely rather than throwing
isLive is true for anything but done/failed
k on a live run opens the kill confirmation
r on a live run opens the restart confirmation
k/r stay reachable regardless of TICKET/TIMELINE/GATES focus — only EVIDENCE focus blocks them
k on a finished run is refused outright, not just unadvertised
r on a finished run is refused outright
the footer omits k/r hints for a finished run — the other half of the refusal
the footer offers k/r on a live run
y confirms a pending kill
y confirms a pending restart
any other key cancels a pending confirmation, including esc
y on a confirmation whose run has since finished is refused — treated like any other key
a pending confirmation is rendered with its warning
a restart-failure notice is surfaced on screen
enter attaches regardless of live/finished
escape backs out to the fleet
an unbound key is a no-op
render(state, opts) picks the run out by ticket
no rendered line exceeds opts.cols, including the coloured role gutter
a wide (CJK) character in the change name and an evidence label stays inside the terminal width
at 84 cols, the model on run started is no longer truncated away
at 84 cols, a verdict's report reference is no longer truncated away
the gates column is sized to its content, not a fixed 45% fraction, at 70/90/130 cols
header shows the resolved ticket title
header shows the "ticket text unavailable" fallback when opts.ticketText is absent
the TICKET panel renders markdown-stripped plain text
a description longer than the viewport scrolls (docview windowing) instead of hard-truncating
scrolling the TICKET panel (drillTicketScroll/opts.ticketScroll) reveals later lines
scrolling the TIMELINE panel (drillTimelineScroll/opts.timelineScroll) reaches earlier events, no longer an unreachable "… N earlier events" dead end
a GATES panel with many gates scrolls (capped at GATES_VIEWPORT_ROWS) rather than growing the box to fit every gate
scrolling GATES (drillGatesScroll/opts.gatesScroll) reaches later gates
with vertical space to spare, TIMELINE/GATES/EVIDENCE grow to push the footer to the last row
with no rows budget given, TIMELINE/GATES/EVIDENCE stay tight to content exactly as before this change
a short description renders in full with no truncation row
a run with no ticket text shows the fallback in the TICKET panel too
TIMELINE/GATES/EVIDENCE panel dimensions are unchanged whether or not there is a long ticket description
a pathologically long first_error still caps the gates column rather than crushing the timeline
evidenceItems returns only evidence-kind events
drillFocus defaults to ticket, the first panel, not evidence
digit 1-5 jump directly to each panel
tab cycles ticket -> timeline -> gates -> evidence -> changes -> ticket
tab cycles through an empty EVIDENCE panel too — every panel is a legitimate focus target now
default focus (no EVIDENCE focus): ↵ attach / k kill / r restart are advertised, evidence keys are not
EVIDENCE focused: selection/open keys are advertised, attach/kill/restart are not
j/k move the evidence selection while focused, clamped to the list's bounds
r is inert (not "restart") while EVIDENCE is focused — only j/k/↵ are bound there
↵ opens the selected entry rather than attaching while EVIDENCE is focused
↵ while EVIDENCE is focused with a selected entry opens it via open-evidence-doc
↵ while EVIDENCE is focused with no entries (defensive) is a no-op
evidenceItems includes both evidence-kind and pr-kind events, in event order
evidenceItems shows only file-based evidence when no pr event has been emitted
evidenceLines prefixes a pr-kind entry with the pr icon, not the plain selection marker
evidenceLines: a pr entry is visibly distinguishable from a file entry
describeEvent has a friendly case for pr events (TIMELINE rendering)
↵ on a selected pr entry dispatches open-external-url, not open-evidence-doc
↵ on a selected file-based entry is unaffected by a pr entry also being present
an EVIDENCE list within the cap needs no windowing
an unfocused, over-cap EVIDENCE list shows only the leading entries plus a truncation count
moving the selection past the visible window scrolls it into view while focused
the selected entry is visually marked while EVIDENCE is focused
the EVIDENCE panel renders with the focused border style when drillFocus is evidence, and only EVIDENCE
each of the four panels renders with the heavy border only when it individually holds focus
arrow up/down emit drill-panel-scroll for whichever of TICKET/TIMELINE/GATES holds focus
page up/down emit a 5-line drill-panel-scroll jump
bare j/k are inert (not scroll) on TICKET/TIMELINE/GATES — reserved for kill/restart
render(state, opts) threads drillFocus/drillEvidenceIndex through to renderDrillDown
the CHANGES panel title is prefixed with its own icon, alongside the other four
CHANGES renders with the focused border style when drillFocus is changes, and only CHANGES
changesItems returns [] for a null diffStat (no worktree) and for a missing stat array
changesItems returns the diffStat's own file list when present
changesLines: a null diffStat (no worktree, or worktree removed) shows the exact worktree-removed message
changesLines: a diffStat with a git error shows "diff unavailable"
changesLines: a successful diff with no changed files shows "no changes"
changesLines: a non-empty stat list renders one line per file
changesLines: the selected entry is visually marked while focused
changesLines: unfocused, an over-cap list shows only the leading entries plus a truncation count
changesLines: moving the selection past the visible window scrolls it into view while focused
renderDrillDown shows the worktree-removed message in CHANGES when opts.diffStat is absent
renderDrillDown shows the diff-stat file list in CHANGES when opts.diffStat is present
no rendered line exceeds cols with a long diff-stat path in CHANGES
CHANGES focused with files present: selection/open keys are advertised
CHANGES focused with an empty stat list: no selection/open hints, but the focus switch and esc still work
default (non-CHANGES) focus advertises no CHANGES-specific hint, and 1-5 jump replaces the old 1-4
EVIDENCE focused footer also now reads "1-5 jump", not the stale "1-4 jump"
digit 5 / tab still moves focus to CHANGES even with an empty diff-stat list (defensive; focus switch is never content-gated)
j/k move the CHANGES selection while focused
r/k are inert (not restart/kill) while CHANGES is focused — only j/k(-select)/↵ are bound there
↵ while CHANGES is focused with a selected file dispatches open-diff-doc, carrying the file path and the run's worktree
↵ while CHANGES is focused with no files (defensive) is a no-op
the diff-stat list is unaffected by an EVIDENCE selection existing at the same time — the two panels' indices are independent
render(state, opts) threads state.drillDiffStat/drillChangesIndex through to renderDrillDown as opts.diffStat/drillChangesIndex
```

## `test/escalation-targets.test.js` (7), file deleted

Which question the escalation screen answers. Removed.

```text
open-reply stores the target of the escalation on screen
a raise that lands while the human types: Enter records nothing, the text stays, the message says so
a raise that lands before the keypress: the option key records nothing and says so
the answer to the shown escalation is still written
the banner reply box keeps its target too
a wizard step after a new raise starts again from the new escalation's own recorded answers
a wizard reply box keeps its target too: a raise that lands while the human types is not answered
```

## `test/escalation.test.js` (88), file deleted

Dashboard escalation screen. Removed.

```text
renders the question and its options
renders where it came from and how long ago
renders the keys that answer it, in the [x] idiom
the footer only advertises the keys actually bound
names who raised it and mentions where the answer goes
with vertical space to spare, the content box grows to push the footer to the last row
with no rows budget given (0/absent), rendering is unaffected by this change
a tight budget below the content's natural height still shrinks the box exactly as before
a stale escalation (fewer trailing rows) still grows to fill the budget, footer last
an open reply (extra trailing rows) still grows to fill the budget, footer last
a reply with a validation error (one more trailing row) still grows to fill the budget
a notice (extra trailing rows) still grows to fill the budget
a malformed answer.json reason is shown as a warning
no malformedReason renders no such warning
a malformedReason (extra trailing rows) still grows to fill the budget
a stale escalation is visibly stale
a stale escalation offers no answer keys
a stale escalation still offers attach and back, nothing else
pressing an option key on a stale escalation does nothing
pressing the reply key on a stale escalation does nothing
a long question wraps across multiple lines instead of being hard-truncated with an ellipsis
a short question (fits on one line) renders identically to before this change
an escalation with context renders it above the options
a multi-line context renders every line, not squashed together
a truncated context's screen note points at the full-text ref
a long context line wraps across multiple rows instead of being hard-truncated with an ellipsis
context longer than the viewport scrolls (docview windowing) instead of overflowing the box
scrolling the context (opts.contextScroll) reveals later lines
j/k/page keys scroll the context via scroll-escalation-context
an escalation with no context degrades honestly — no block, label, or empty frame
a missing run renders safely rather than throwing
a run with no live escalation (cleared since the screen opened) says so
an option letter answers with that option
the other option letter answers with that option
t opens the reply prompt
escape backs out to the fleet
enter attaches, live or stale
an unbound letter is a no-op
typing builds up the reply value
backspace on a reply removes a character
escape cancels the reply, not the whole screen
enter on a non-empty reply submits it
enter on an empty reply cancels instead of submitting blank
the typed reply is rendered on screen
derives one letter per option from its first character
an option starting with the reserved reply letter gets no key
a later option colliding with an earlier one gets no key
render(state, opts) picks the run out by ticket
the wizard shows only the first sub-question, none of the others
a later subIndex renders that step only, not the ones before or after it
the wizard shows a step indicator
a single-question escalation renders with no wizard step indicator at all
answering the current step by option key returns answer-sub (not answer)
a key that only belongs to a LATER step is a no-op from an earlier one (no jump-ahead)
answering the final step also answers via answer-sub — watch.js decides completion from the write result
t opens the reply prompt on a wizard step exactly like the single-question path
confirming a free-text reply on a wizard step answers via answer-sub, for the CURRENT step
an empty free-text reply on a wizard step still cancels rather than submitting blank
render(state, opts) threads escalationSubIndex through to the wizard render
routeHandleKey threads escalationSubIndex through to handleKey
writeSubAnswer starts from `total` nulls and stays complete:false until every slot is filled
writeSubAnswer marks complete:true only once every slot is non-null
writeSubAnswer refuses to overwrite an already-answered slot ("already answered" race)
writeSubAnswer discards a provenance-mismatched file and starts fresh, instead of refusing forever
writeSubAnswer reports how many entries a discard destroyed, including a legacy entry taken as collateral
writeSubAnswer does NOT discard a file with no provenance mismatch, even when subQuestions is supplied
writeSubAnswer never treats a legacy (no-question) entry as a provenance mismatch
controllers/escalation.js answerEscalationSub surfaces a discard as a notice, not silently
writeSubAnswer refuses an out-of-range index rather than corrupting the file
readSubAnswers returns null when no answer.json exists yet
readSubAnswers returns null on the single-question shape (no subAnswers/total)
readSubAnswers reflects an incrementally-written multi-part answer, 2 of 3 filled
readSubAnswers reflects complete:true once every slot is filled
resumeSubIndex starts at step 0 when nothing has been recorded yet
resumeSubIndex resumes at the first unanswered step
resumeSubIndex lands on the last step once every slot is already answered
reopening after backing out resumes at the correct step, read back from disk
a resolved historical entry renders the full question, options, and decision
a resolved historical entry offers no option-key bindings
a resolved historical entry's footer is "esc back" only
a timed-out historical entry shows "no answer recorded" in place of a decision
a historical entry's meta shows who raised it and a resolvedAt-relative time
a timed-out historical entry's meta says "timed out", not "answered"
a multi-part historical entry shows the LAST sub-question, never the first
a single-question historical entry (or a 1-step multi-part) shows no sub-question count note
opts.historical takes precedence over a live run, even when one is passed
render(state, opts) threads escalationHistoryItem through as opts.historical
routeHandleKey on a historical view: only Escape is handled, mirroring a null run
```

## `test/escalations.test.js` (2)

The `concertino answer` command lines `formatOpenList` printed. Removed: rewritten to say how a question is raised again.

```text
formatOpenList: one command per open raise, quoted, with the caller options
formatOpenList: control characters removed, question clipped to 200, no id means no command
```

## `test/fleet-search.test.js` (16), file deleted

Dashboard fleet search. Removed.

```text
matchesQuery: empty query never matches anything
matchesQuery: null/undefined text never matches
matchesQuery: case-insensitive substring match
matchesQuery: no match
rowMatches: matches on ticket id alone
rowMatches: matches on title alone, not just id
rowMatches: neither id nor title matches
rowMatches: null title never breaks the id-only match
searchTargets: render order across NEEDS YOU, FAILED, RUNNING, QUICK START, QUEUED, DONE
searchTargets: jump shape per section kind
searchTargets: includes every row in a bucket, even beyond MAX_FINISHED/current scroll
searchTargets: an empty queue/no quick-start-eligible tickets produce no QUEUED/QUICK START targets beyond an empty/omitted list
firstMatch: returns the first render-order match
firstMatch: returns undefined when nothing matches
firstMatch: an empty query matches nothing, even with targets present
CON-113: loading the archive screen does not modify this module's own matchesQuery/rowMatches exports
```

## `test/fleet.test.js` (362), file deleted

Dashboard fleet screen. Removed (the `concertino fleet` command is tested in test/cli-fleet.test.js, unchanged).

```text
renders a header with the project and counts
groups escalated runs under NEEDS YOU
shows phase and cycle for fully instrumented runs
CON-221: a row shows both counters, preferred over an old cycle in the same log
a partially instrumented run says so instead of inventing a phase
a live, spawned-but-not-started run reads "starting" with elapsed time, not "no telemetry"
an uninstrumented run reports no telemetry and its idle time
a dead, spawn-only run reads "failed to start", not "window exited"
a stale escalation on a dead run renders safely — its question no longer surfaces on the dense FAILED row
malformed events are surfaced in the footer
a queued-launch failure is surfaced in the footer — otherwise invisible, since nothing else watches the launch-pad queue
an active queue is shown persistently in the footer, not only on a failure
an idle/empty queue (nothing pending, nothing in flight) shows no queue line
no queueState at all renders exactly as before
a non-empty queue renders a QUEUED section, titled with the pending count and maxConcurrent
QUEUED never renders when queueState is absent or pending is empty
a queued row shows position, ticket id, and the cached title when present in queuedTitles
a queued row with no cached title falls back to id-only — no fabricated status, phase, elapsed, or bar
QUEUED trims under a height budget identically to FAILED/DONE, and is never treated as pinned
a queued row is never rendered with the ▸ selection marker, for any valid selected value
a restored, unconfirmed queue renders the resume affordance naming the confirm key
a normal, same-session (confirmed) queue never shows the resume affordance
a queueState with no `confirmed` field at all (pre-CON-29 shape) never shows the resume affordance
a deliberately held queue (confirmed: false, no restoredFrom) says "held", not "resumed from a previous session"
the confirm key starts a held (not restored) queue exactly like a restored one
an inFlight-only restored queue (pending already fully drained) still shows the resume affordance
a restoreNotice renders even when queueState is null — nothing left to restore, but something finished during the downtime
a restoreNotice too long for the available width is truncated, same as queueNotice already is
a normal restored queue with no restoreNotice shows the resume affordance but no completed-during-downtime line
a restoreNotice and the resume affordance both render together when a queue partially restores
no restoreNotice at all renders exactly as before — no completed-during-downtime line
pressing the confirm key with a restored unconfirmed queue on screen emits confirm-restored-queue
the confirm key does nothing when there is no restored-unconfirmed queue on screen
inserting a non-empty QUEUED section never perturbs which run a FAILED/DONE row below it resolves to
q with tickets still queued asks for confirmation via handleKey, not an immediate quit
q with an empty/idle queue still quits immediately — nothing would be lost
q with no queue at all quits immediately, unchanged from before this fix
the quit-confirmation warning renders the remaining count and the two ways out
while the quit-confirmation is up, a repeated q actually quits
while the quit-confirmation is up, any other key cancels rather than acting normally
an empty fleet renders a hint rather than a blank screen
a delivered run and a failed run render under different headings
buildSections lists FAILED right after NEEDS YOU, ahead of RUNNING — the canonical order every grid-mode task depends on
a delivered run slower than the repo average gets a red up arrow
a delivered run faster than the repo average gets a green down arrow
a single delivered run has no average to compare against, so no arrow renders
a failed run never shows a delivery-time arrow, even alongside delivered history
a DONE row renders as exactly one line
a FAILED row renders as exactly one line
a DONE row names the ticket, branch, end status and elapsed time on its single line
NEEDS YOU and RUNNING rows are unaffected — still two lines
with vertical space to spare, the last section grows to push the footer to the last row
with no rows budget given (0/absent), rendering is unbounded exactly as before this change
metricsFor computes the average delivery time across done runs with elapsedMs
metricsFor.avgMs is null with no done runs at all
metricsFor counts deliveries within today's UTC calendar day
metricsFor counts deliveries within the rolling 7-day window for "this week"
metricsFor counts escalation.raised events across every run's own event log, today only
metricsFor.successRate.today is the done/(done+failed) ratio for terminal runs ending today
metricsFor.successRate.today.rate is null with no terminal runs today
metricsFor.successRate.week uses the same rolling 7-day window as deliveredWeek
metricsFor.spend.today: full coverage sums run.cost events with t inside today, no coverage caveat
metricsFor.spend.today: partial coverage — one terminal run today never reported
metricsFor.spend.today: no terminal runs today -> usd null, total 0 (n/a convention)
metricsFor.spend never fabricates a value: a non-reporting run contributes 0, never averaged/diluted
metricsFor.spend.week uses the same rolling 7-day window as deliveredWeek
metricsFor.spend: a malformed cost_usd on the raw event is not reporting, never NaN or $0
metricsFor.throughput buckets done runs into the last 7 UTC days, oldest first
metricsFor.throughput is seven zeroes with no delivery history
metricsFor.throughput30d buckets done runs into the last 30 UTC days, oldest first
metricsFor.throughput30d is thirty zeroes with no delivery history
metricsFor.durationBuckets counts done runs with a known elapsedMs into three ranges
metricsFor.durationBuckets is all zero with no done-run history
metricsFor.recentEscalations collects every escalation.raised event across all runs, newest first
metricsFor.recentEscalations is empty with no escalation history
metricsFor.recentEscalations pairs a resolved single-question escalation with its decision
metricsFor.recentEscalations records a timed-out escalation with no decision
metricsFor.recentEscalations leaves a still-live escalation unresolved
metricsFor.recentEscalations joins a multi-part escalation's sub_answers into one decision string
metricsFor.recentEscalations ignores an orphaned resolution with no currently-open raise to close
metricsFor.recentEscalations pairs by escalation_id: an interleaved answer to X does not close a later-raised Y
metricsFor.recentEscalations id-less events still pair positionally (pre-CON-188 fallback)
metricsFor.recentEscalations ignores a resolution whose escalation_id matches no raise
metricsFor.recentEscalations: a timeout followed by a late answer on the SAME escalation_id reports the answer, timedOut: false (AC3)
metricsFor.recentEscalations: a timeout written after the answer on the SAME escalation_id does not overwrite it (CON-201)
metricsFor.recentEscalations: a genuinely unanswered timeout stays timedOut: true with resolutionChannel null
metricsFor.verdictRates computes each role's pass-rate from verdict events across all runs
metricsFor.gateRates computes each gate's pass-rate from the latest per-run result, omitting gates no run has ever reported
metricsFor.modelBreakdown has one entry for a single-model fleet
metricsFor.modelBreakdown has one entry per distinct model, each scoped to its own runs
metricsFor.modelBreakdown excludes runs with no recorded model
metricsColumnLines returns the same 5 compact lines buildSections used to build inline
metricsColumnLines line 1 shows full-coverage spend with no coverage caveat
metricsColumnLines line 1 shows the coverage fraction when spend is partial
metricsColumnLines line 1 shows n/a for spend with no terminal runs in the window
metricsColumnLines stays compact when the column is narrower than 80 cols, even with plenty of rows
metricsColumnLines stays compact when contentRows is too small, even with a wide column
metricsColumnLines expands when both cols>=80 and contentRows>=11: 30-day throughput, duration line, escalations
metricsColumnLines renders the throughput chart across 3 stacked rows at contentRows >= 14, with the label/stats on the bottom row only
metricsColumnLines' multi-row throughput columns stay aligned across all 3 rows
metricsColumnLines stays single-row for the throughput chart at contentRows just below the multi-row threshold (13)
metricsColumnLines' compact tier never renders the multi-row throughput chart, regardless of contentRows
metricsColumnLines' multi-row throughput block still leaves "recent escalations" at least 1 row at the documented worst case (contentRows: 14, the breakdown line present)
metricsColumnLines' expanded tier shows only as many escalation rows as contentRows allows
metricsColumnLines' expanded tier says "no escalations yet" when the list is empty but there is room
metricsColumnLines' expanded-tier duration line says "no data yet" with no duration history
metricsColumnLines' expanded tier renders no breakdown line for no more than one model
metricsColumnLines' expanded tier renders a "by model" line when more than one model is present
metricsColumnLines' compact tier never renders a breakdown line, regardless of breakdown contents
metricsColumnLines unfocused rendering is unaffected by focused/selectedIndex opts
metricsColumnLines, focused, marks the selected row with a bold ▸ marker
metricsColumnLines, focused, scrolls the window to keep a selection past the initially visible rows in view
metricsColumnLines, focused, with an empty history, still renders "no escalations yet"
the fleet view shows a METRICS section after DONE with real numbers
escalations today renders on line 1 (with avg delivery/delivered today/this week), always visible at a default 80-column terminal width — not packed into line 2's fitSegments, where it would be the first thing dropped
the METRICS box renders five content lines with real numbers
the METRICS verdicts and gates lines say "no data yet" with no verdict/gate history
the METRICS gates line drops trailing segments (with an ellipsis) instead of corrupting the box at a narrow width
the METRICS gates line uses the real gate-name vocabulary (phase:setup/servers/delivery/cleanup, server:backend/frontend) — not PHASE_ORDER's phase.enter vocabulary
pressing the METRICS section's own digit focuses it
an escalated run says so — the circuit breaker giving up is not a crash
a dead window does not render a growing elapsed time as its signal
a long history renders a bounded number of rows plus a "more" line
NEEDS YOU survives when finished runs would otherwise fill the screen
a tiny terminal still keeps every NEEDS YOU run
the total-height cap holds with all four sections populated (plus the always-on METRICS and QUICK START panels)
the total-height cap holds with all five sections (including a populated QUEUED) populated, plus METRICS and QUICK START
NEEDS YOU is never trimmed even when it alone overflows
an unrecognised phase.enter value renders as phase unknown with zero progress, not a phantom label
a real event log reduces and renders end to end
the selection marker points at reduce()'s run for every index
the selection marker still points at the correct run when a non-empty QUEUED section renders between RUNNING and DONE
the selection marker points at the correct run for every reachable scroll offset
scrolling back to a zero offset renders byte-for-byte identically to no scroll offset at all
a short RUNNING section scrolled entirely past NEEDS YOU is correctly reported as NOT visible, not folded into NEEDS YOU's always-visible range
NEEDS YOU renders in full at every scroll offset, even scrolled deep into FAILED/DONE
visibleWindow reports firstVisibleIndex/lastVisibleIndex/maxScrollOffset correctly at the boundaries
a scroll offset that lands mid-group survives a whole-frame height-budget trim without evicting the selected row
a small terminal at a non-zero scroll offset still renders the header + NEEDS YOU in full, collapsing what does not fit
computeWindow produces the identical result visibleWindow already returns, given the same buildSections output
computeWindow with includeHeadTail:false does not subtract the page header/footer row count from the budget
the empty state does not advertise an unbound key
escalation options avoid the keybinding idiom until something binds them
no rendered line exceeds the terminal width
a long escalation question wraps onto additional lines instead of being clipped with an ellipsis
a wrapped escalation question keeps the stale marker/options on its last line, and box borders stay intact
a short escalation question (fits on one line) renders identically to before this change
at 60/80/100/120 cols, a bordered, coloured, wide-character (CJK) fleet render stays in budget
when layout.degrade() reports true, fleet sections render without any frame at all
the prompt line renders what has been typed so far
an empty prompt still renders, so `n` visibly did something
a failed launch is shown on the prompt, not swallowed
a value that does not look like a ticket id is shown on the prompt as a validation error
the footer advertises n and N only in fleet mode
a long typed value and a long error stay inside the terminal width
j/k move the selection without touching state directly
q and Ctrl-C quit
n opens the prompt
N opens the launch pad
while prompting, N types an "N" rather than opening the launch pad
A opens the run-archive screen
while prompting, A types an "A" into the prompt rather than opening the archive screen
enter on a plain run attaches
enter on a run with a live escalation opens the escalation screen instead of attaching
enter on a run with a STALE escalation attaches, not opens the screen — nobody is waiting on it
enter with no runs is a no-op
an unbound key is a no-op
l opens the drill-down on the selected run
l with no runs is a no-op
t opens the ticket detail view for the selected run (RUNNING)
t opens the ticket detail view for the selected run (DONE)
t with no runs is a no-op
l on RUNNING/DONE is unaffected by t's addition
a on a FAILED selected row (focus: runs) resolves to address-failure
d on a FAILED selected row (focus: runs) opens the mark-done confirm
a/d are no-ops on a non-FAILED selected row
a/d are no-ops while QUEUED is locally focused, even if the (off-screen) selected row is FAILED
a/d never resolve to address-failure/open-mark-done-confirm while QUICK START is locally focused, even if the (off-screen) selected row is FAILED
a/d default to focus: runs when `focus` is entirely absent from state (matches existing default)
a/d with no runs selected is a no-op
space on a FAILED selected row toggles it into the FAILED multi-select set
space is a no-op on a non-FAILED selected row
space is a no-op while QUICK START is locally focused, even if the (off-screen) selected row is FAILED
space on a DONE selected row toggles it into the run-comparison selection
space is a no-op while QUICK START is locally focused, even if the (off-screen) selected row is DONE
space is still a no-op on a QUEUED/RUNNING/NEEDS-YOU row — only FAILED and DONE bind it
c opens the compare screen once exactly two DONE runs are marked
c is a no-op with fewer than two marked, and falls through to the pre-existing no-op behavior
c defers to a pending restored-queue confirmation, even with exactly two marked
a with a non-empty FAILED multi-select set opens the bulk address confirm, not single-row address-failure
d with a non-empty FAILED multi-select set opens the bulk mark-done confirm
a/d bulk dispatch fires even while the cursor sits on a non-FAILED row, as long as the FAILED multi-select set is non-empty
a/d with an EMPTY FAILED multi-select set behave byte-for-byte exactly as before this change (tasks.md 3.3)
bulkConfirm: y resolves to the confirm action matching bulkConfirm.kind
bulkConfirm: any other key cancels via the one shared cancel-bulk-confirm type
markDoneConfirm: y confirms
markDoneConfirm: any other key cancels
markDoneConfirm intercepts every key, even ones ordinarily bound elsewhere (j/k/l)
k still means move-up, not kill — the fleet footer must never claim otherwise
typing appends to the prompt value
backspace removes a character
escape cancels the prompt
enter on a non-empty value submits it, trimmed
enter on "CON-21 fast" still submits — parseTicketInput accepts the trailing speed token
enter on "CON-21 --agent-merge" still submits — parseTicketInput accepts the trailing flag
enter on free text opens the ticket-draft flow with the raw text as the seed
enter on a ticket-adjacent-but-invalid value falls through to open-ticket-draft like any other rejected input
while drafting, every key except escape is a no-op
enter on an empty (or whitespace-only) value cancels rather than submits blank
while prompting, n types an "n" rather than being treated as the open-prompt key
while prompting, q types a "q" rather than quitting
an arrow key while prompting is ignored, not typed literally
the fleet screen renders status-coloured progress bars for RUNNING, and a status-coloured end label for DONE
digit jump lands on the first row of the target section when NEEDS YOU/RUNNING/FAILED are all present
numbering skips empty sections — digit 3 reaches DONE when NEEDS YOU/FAILED are empty
an out-of-range digit is a no-op, leaving selection/focus unchanged
QUEUED participates in the digit numbering but jumps via focus-queue, never perturbing selected
a digit that resolves to a runs-backed section while already focused on QUEUED exits queue-focus and jumps normally
pressing QUEUED's own digit again while already focused on it re-emits focus-queue at index 0 (a no-op-equivalent)
j/k (and arrow aliases) move the QUEUED-local cursor while focus is queue, never the ordinary move action
bare Escape exits queue focus
Enter/l/n/N are suppressed (no-ops) while focus is queue
q/Ctrl-C keep behaving exactly as today, independent of queue focus
f on a focused pending ticket opens the force-start confirmation, naming that exact ticket
f is a no-op when nothing is validly focused (queueFocus null or out of range)
f outside queue focus is unbound, same as any other unclaimed key
space on a focused QUEUED row toggles it into the QUEUED multi-select set
space is a no-op in QUEUED focus when nothing is validly focused (queueFocus null or out of range)
f with a non-empty QUEUED multi-select set opens the bulk force-start confirm, not the single-ticket one
f with an EMPTY QUEUED multi-select set behaves byte-for-byte exactly as before this change (tasks.md 3.3)
t on a focused pending ticket opens the ticket detail view, naming that exact ticket
t is a no-op when nothing is validly focused in QUEUED (queueFocus null or out of range)
y confirms force-start, naming the ticket the confirmation was opened for
any other key cancels force-start without starting anything
forceStartConfirm is checked before quitConfirm — the two gates never both claim a keypress
the force-start confirmation names the resulting concurrent count against maxConcurrent
C opens the clear-queue confirmation when the QUEUED section has pending tickets
C is a no-op with no queue, or a queue with nothing pending
y confirms clear-queue
any other key cancels clear-queue without dropping anything
clearQueueConfirm is checked before forceStartConfirm and quitConfirm — the newest gate wins
the clear-queue confirmation names the exact pending count, and leaves inFlight unmentioned as at risk
y confirms mark-done, naming the ticket the confirmation was opened for
any other key cancels mark-done without writing anything
markDoneConfirm is checked before quitConfirm — the two gates never both claim a keypress
the mark-done confirmation banner is visible on screen while markDoneConfirm is set, naming the ticket
no mark-done banner when markDoneConfirm is unset
the footer advertises C clear queue only when a QUEUED section is actually present this frame
the footer advertises a address / d done only when a FAILED section is actually rendered this frame
addressFailureNotice renders inline on the fleet screen, following queueNotice's own precedent
no addressFailureNotice line when unset
a multi-selected FAILED row shows the dedicated ✓ marker, whether or not it is the cursor row
a non-multi-selected FAILED row shows no ✓ marker
a FAILED row can show both the multi-select ✓ marker AND the ordinary ▸ cursor marker at once
a multi-selected QUEUED row shows the dedicated ✓ marker, independent of the » focus marker
no multi-select marker on any row when multiSelect is entirely absent from opts
a DONE run marked for comparison shows the dedicated ✓ marker
a DONE run not in compareSelection shows no ✓ marker
no compare marker on any row when compareSelection is entirely absent from opts
a FAILED run's ticket appearing (coincidentally) in compareSelection is never marked — only a DONE row consults compareSelection
the bulk address confirmation banner names the row count
the bulk mark-done confirmation banner names the row count, not any single ticket
the bulk force-start confirmation banner names both the count and the resulting concurrency overage
bulkConfirm is checked in the same gate-precedence chain as markDoneConfirm — never rendered alongside quitConfirm's own banner
no bulk confirmation banner when bulkConfirm is unset
bulkResult renders one line per ticket with a ✓/✗ marker, error text on failure
a fully-successful bulkResult still renders — every row explicitly ✓, not silently hidden
no bulkResult lines when bulkResult is unset
the footer advertises space select when a FAILED, QUEUED, or DONE section is on screen, never when none is
the footer advertises c compare once exactly two runs are marked, never with fewer
c compare is never advertised when compareSelection is entirely absent from opts
mergeRenderOpts threads bulkConfirm/bulkResult through to renderFleet — the banner/result list actually reach the screen
the focused queued row renders a marker distinct from the ordinary ▸ run-selection marker
no queued row carries the focus marker when focus is not on queue
a queued row shows speed and agent-merge when both are present in launchCommand
a queued row omits the agent-merge field when launchCommand carries no flag token
every row in a QUEUED section shows the same batch-level speed/agent-merge, not re-derived per ticket
a queued row with a cached title still shows position/ticket/title, now alongside speed/agent-merge
the footer always advertises the digit-jump hint
the footer advertises f force-start only when a QUEUED section is actually present this frame
a rendered section title is prefixed with its digit-jump number
section numbering skips sections that are not on screen this frame, matching sectionJumpTargets
the [N] shown in a title always equals the digit that actually jumps to it
the QUICK START section always appears — CON-56, no toggle/opt required
QUICK START renders between RUNNING and QUEUED
a cold cache shows the fetch hint, distinct from the fully-filtered hint
a populated QUICK START list never shows either empty hint
buildSections always includes a QUICK START entry, even with no opts at all
a forceRender-empty QUICK START section is flagged correctly by buildSections
sectionHeight costs a forceRender-empty QUICK START exactly 3 rows
a populated QUICK START section carries cap: QUICK_START_COUNT, not undefined/NaN
sectionJumpTargets always includes a forceRender-empty QUICK START
sectionJumpTargets never throws when metricsVisible passes the bare {} stand-in buildSections only checks for truthiness
a populated QUICK START row renders via the ticket-object row renderer, with the correct row focused
a QUEUED row in the same frame still renders via the unchanged renderQueuedRow path
renderFleet's own returned string actually contains a rendered QUICK START box/hint
a visible QUICK START section never perturbs the run row-index space
no QUICK START row is ever marked with the ordinary run-row ▸ selection marker
height-budget trimming accounts for QUICK START like any other non-pinned section
digit-jump resolves to focus-quickstart when the target section is QUICK START
digit-jump resolves to focus-queue (not focus-quickstart) when both QUICK START and QUEUED are on screen
digit-jump resolves to focus-metrics when the target section is METRICS
j/k (and arrow aliases) move the QUICK START-local cursor while focused, never the ordinary move action
a emits quickstart-add unconditionally while focused, even with no ticket data in state
t emits view-ticket-quickstart unconditionally while focused, even with no ticket data in state
bare Escape exits QUICK START focus
Enter/l/n/N are suppressed (no-ops) while focus is quickstart
forceStartConfirm/quitConfirm still short-circuit before quickstart-focus handling
j/k (and arrow aliases) move the METRICS-local cursor while focused, never the ordinary move action
↵ emits open-historical-escalation with the unresolved local cursor index
bare Escape exits METRICS focus
l/n/N are suppressed (no-ops) while focus is metrics
forceStartConfirm/quitConfirm still short-circuit before metrics-focus handling
the footer no longer advertises a Q quick start hint — CON-56 removes the toggle
a run.end-then-live-escalation run lands in NEEDS YOU, not DONE
QUICK START, QUEUED, and METRICS section titles are each prefixed with their own icon
NEEDS YOU, RUNNING, FAILED, and DONE section headings carry no new icon — STATUS_COLOUR already governs them
renderStackedSection renders a non-empty section as a bordered box at its natural height, with the given jump number
renderStackedSection renders a forceRender-empty section (e.g. METRICS-shaped) from its emptyLines
renderStackedSection renders nothing for an ordinary empty, non-forceRender section
renderStackedSection never grows past its natural height, even when told about a larger box budget elsewhere on the page
visibleWindowGrid shows NEEDS YOU in full, exactly like visibleWindow's pinned treatment
visibleWindowGrid caps FAILED at MAX_FINISHED and never scroll-adjusts it
visibleWindowGrid windows DONE against the column area's own height, not the full terminal
visibleWindowGrid's maxScrollOffset reflects only RUNNING/QUICK START/QUEUED/DONE, not FAILED
visibleWindowGrid with rows:0 returns an unbounded (untrimmed) window, matching visibleWindow's own structural-query contract
visibleWindowGrid translates the global `selected` into column 1's re-based index space and back out again
visibleWindowGrid's selected-row trim protection keeps the actually-selected RUNNING row visible, even though its global index is offset by NEEDS YOU/FAILED
renderFleet stays single-column below GRID_MIN_COLS, byte-identical to before this task
renderFleet: cols one below GRID_MIN_COLS stays single-column, cols at GRID_MIN_COLS switches to grid
renderFleet switches to the two-column grid at GRID_MIN_COLS
grid mode: METRICS column fills the full column-area height regardless of column 1's actual content height
grid mode: NEEDS YOU and FAILED render as full-width banners above the two columns
grid mode: digit-jump numbers still match sectionJumpTargets' numbering (no drift introduced by grid rendering)
grid mode: selecting a run inside DONE (rendered in column 1) still highlights the correct row
grid mode: columnAreaHeight accounting stays scroll-by-one-safe across rows where grid mode engages (this fixture never exceeds the row budget)
grid mode: METRICS renders its expanded tier when the terminal is wide enough (>= COLUMN_ONE_WIDTH + 1 + 80)
grid mode: METRICS never silently drops compact-tier lines on a wide-but-short terminal
gridModeEligible matches renderFleet's own grid-mode decision, including the Finding 1 height gate
grid mode: METRICS stays compact when the terminal is grid-eligible but METRICS' own column is still narrow
grid mode: every rendered line fits within cols at exactly cols === GRID_MIN_COLS (110) — metricsWidth must never overflow the composed row
grid mode: shrinking the terminal into columnAreaHeight === 0 must never grow the rendered frame past columnAreaHeight === 1's size
the fleet footer advertises s settings and t ticket (bound in handleKey, previously unadvertised)
at 80 cols the footer wraps instead of truncating — q quit and s settings survive
with a populated queue the full hint set (f force-start, x clear queue) still survives 80 cols
CON-112: the row-index map points a run's own rendered rows (both lines of its 2-line block) at its runs[] index
CON-112: the row-index map only covers rendered content rows, never a section's title/border/blank lines
CON-112: a scrolled window maps terminal rows to the correct (scrolled-into-view) runs[] indices
CON-112: QUEUED/QUICK START rows and a collapsed "…and N more" summary line contribute no map entries
CON-112: grid mode (renderFleetGrid) contributes an empty row map — clicking there is a no-op this pass
'/' opens the search prompt, unconditionally, regardless of focus
'/' does nothing while the n prompt is open — it types the character '/' into the prompt instead
'/' does not open search while a confirmation gate is already open — the gate's own key handling claims it first
while search is open, an open search box intercepts every other key — a digit types, not section-jumps
searchKey: typing appends via search-type
searchKey: backspace trims via search-backspace
searchKey: bare escape / Ctrl-C cancels
searchKey: enter submits, even on an empty value (resolution happens in the controller)
searchKey: a multi-byte escape sequence (arrow key) is ignored, not typed literally
an open search prompt renders the input line and its own footer hint
while search is open, n/N/↵ attach are not advertised — same discipline as the n prompt
typing against a matching RUNNING row leaves every row's plain text (colour stripped) unaffected
```

## `test/format-colour.test.js` (17), file deleted

Dashboard colour formatting. Removed.

```text
the fixture really is emitting colour
truncating a coloured string keeps escapes whole and closes the colour
truncate never emits a lone surrogate, at any cut point
an emoji escalation question survives the real coloured render path
visibleLength counts terminal columns, not code units
the width guard holds for wide characters through the render path
SUPPORTS_256 determines whether colours emit 256-colour codes or 3-bit codes
a matching RUNNING row's ticket id is wrapped in yellow; a non-matching row carries no yellow at all
a query matching only a title (changeName), not the ticket id, still wraps that token in yellow
an empty query highlights nothing at all — no yellow anywhere on screen
a matching QUEUED row is highlighted (ticket id or looked-up title)
a matching QUICK START row is highlighted (ticket id or its own title)
grid mode highlights a match identically to single-column mode
STATUS_COLOUR.running is different from STATUS_COLOUR.done
bgFill wraps content with background fill and handles embedded resets
bgFill is a no-op under !isTTY
256-colour tier: f.cyan and f.bgFill emit 256-colour escapes when TERM/COLORTERM indicate support
```

## `test/format.test.js` (32)

Terminal formatting helpers only the dashboard used. Removed.

```text
dur renders seconds, minutes, and hours
truncate uses an ellipsis and never exceeds the width
truncate counts visible columns, not escape bytes
truncate never leaves an unterminated colour
padTo pads and truncates to an exact width
padTo pads coloured strings to their visible width
stripUnsafeControls removes an OSC (window-title) sequence entirely
stripUnsafeControls removes a non-colour CSI (cursor movement / erase)
stripUnsafeControls removes a bare/lone ESC with nothing legible following
stripUnsafeControls removes raw C0 controls — BEL, CR, a literal newline
stripUnsafeControls removes C1 controls (8-bit escape equivalents)
stripUnsafeControls leaves this project's own SGR colour codes untouched
stripUnsafeControls leaves ordinary text, including wide/emoji glyphs, untouched
truncate strips an OSC sequence embedded in a ticket title rather than emitting it
truncate strips a cursor-movement CSI so it cannot reach the terminal via a coloured line
visibleLength no longer overcounts (or is corrupted by) a non-colour escape
padTo pads to the correct width even when the input carries a hostile escape
bar renders a proportional progress bar
sparkline maps each value to a block character scaled against the max
sparkline renders an all-minimum line for an all-zero array, without dividing by zero
sparkline's output length always equals the input length
multiRowSparkline(values, 1) is equivalent to sparkline(values)
multiRowSparkline distinguishes values sparkline collapses to the same glyph
multiRowSparkline renders a zero value as SPARK_LEVELS[0] at the bottom row only, blank above
multiRowSparkline renders an all-zero series as SPARK_LEVELS[0] at the bottom row and blanks above, for any row count
multiRowSparkline returns exactly `rows` strings, each `values.length` long
multiRowSparkline handles an empty values array
hintLines packs everything onto one line when it fits
hintLines wraps at cols instead of overflowing — no hint is ever lost
hintLines never breaks a hint internally — items are the wrap unit
hintLines with unknown cols (0/absent) degrades to the old single line
hintLines returns [] for an empty list and skips falsy items
```

## `test/git-diff.test.js` (10), file deleted

Drill-down changes panel. Removed.

```text
parseStatLines extracts the leading path from each per-file line, dropping the trailing summary line
parseStatLines returns an empty array for empty/blank input
diffStat returns the changed files for a worktree with real, uncommitted changes
diffStat returns an empty (not null) stat array for a real repo with no changes
diffStat degrades to { stat: null, error } rather than throwing, for a non-repo directory
diffStat degrades rather than throwing for a worktree path that does not exist at all
fileDiff returns the full unified diff for a single file
fileDiff truncates a diff exceeding MAX_DIFF_LINES, appending an explicit marker line
fileDiff on a binary file returns git's own short summary, with no truncation marker
fileDiff degrades to { lines: null, error } rather than throwing, for a non-repo directory
```

## `test/harness.test.js` (12), file deleted

Dashboard launch harness choice. Removed.

```text
the launch commands start claude with the prompt as a positional argument
launchSpecForChoices builds the batch-shaped command for explicit choices
resolveModelsForPlan passes the speed, and nothing else, to resolve-speed.sh
sessionNameFor combines the ticket id and title
sessionNameFor falls back to the bare id when no title is known
sessionNameFor strips what would break a quoted shell word, keeping ordinary punctuation
sessionNameFor flattens control characters and collapses whitespace
sessionNameFor truncates long titles with an ellipsis
withSessionName inserts -n immediately after the claude binary
withSessionName leaves the {{TICKET}} placeholder intact for submitTicket
withSessionName defers to a name the operator already set
withSessionName is a no-op with no name, and on an unrecognised binary
```

## `test/icons.test.js` (2), file deleted

Dashboard icons. Removed.

```text
every exported icon glyph measures as exactly one visible column
every exported icon glyph is a bare string with no colour/SGR escape
```

## `test/launchpad.test.js` (99), file deleted

Dashboard launch pad. Removed.

```text
a disabled gate shows the reason, not an empty screen
each gate-failure reason renders its own distinct message
no key bound while the gate is off, other than esc
the refreshing line never names Linear, regardless of provider
a cold cache renders "press r to fetch" rather than an empty list
r is the only bound key against a cold cache
a zero-ticket cache WITH an error shows the error, not "press r to fetch"
keys are not locked to r-only when a zero-ticket cache carries an error
a genuinely cold cache (no error) is unaffected by the error gate
a ticket unstarted in Linear with no live run reads its Linear state name
a ticket already started in Linear reads "In Progress"
a ticket backed by a live run reads "▲ running", overriding Linear's own state
a finished run (done/failed) does not shadow the ticket's Linear state
all three states render inline in the tickets pane
isSelectable is false for a ticket already showing "▲ running"
isSelectable is true for a ticket with no live run, regardless of its Linear state
selectableIdentifiers drops only the tickets that are live, keeping the rest
space does not select a ticket already running — toggle-select is refused at the launch pad, not just the queue
a ticket present in queueState.pending (no live run) reads "⏳ queued"
a ticket present in queueState.inFlight but with no matching entry in runs yet still reads "⏳ queued"
a ticket with a live run AND present in queueState.inFlight reads "▲ running" — a live run always wins
a ticket absent from the queue is computed exactly as before — live run, then Linear state
ticketRow renders "⏳ queued" using STATUS_COLOUR.queued (dim), distinct from "▲ running"'s cyan
isSelectable is false for a ticket already present in queueState.pending
isSelectable is false for a ticket already present in queueState.inFlight
isSelectable ignores queueState entirely when the third argument is omitted — every pre-CON-41 two-arg call site is unaffected
selectableIdentifiers drops an already-queued ticket, exactly as it already drops an already-running one
q on the tickets pane returns the add-to-queue action
q is not bound while the epics pane has focus
the hints line shows "q add to queue" when the highlighted ticket is eligible
the hints line omits "q add to queue" when the highlighted ticket is already "▲ running"
the hints line omits "q add to queue" when the highlighted ticket is already "⏳ queued"
a ticket title carrying an OSC (window-title) sequence is neutralised in the tickets pane
the unassigned epic bucket renders distinctly, not as "null"
ticketsForEpic filters to the epic at epicIndex, including the unassigned bucket
the header shows total open count and cache age
a real team with zero open tickets says so by name in the header
a real, confirmed-empty team does NOT also show "press r to fetch" under its header
keys are not locked to r-only for a real, confirmed-empty team — only a genuinely never-fetched cache locks the keymap
a team-not-found error keeps the header's default count — the error line explains it
a non-empty fetch always shows the numeric count, never the team message
a checked ticket renders [x], an unchecked one [ ]
the footer omits "L launch" until something is selected
L does nothing (and is not advertised) with nothing selected
L opens the launch plan once something is selected
C opens the clear-queue confirmation when a queue with pending tickets exists
C is a no-op with no queue, or a queue with nothing pending
y confirms clear-queue, even with lp absent
any other key cancels clear-queue without navigating back
the clear-queue confirmation names the exact pending count
the footer advertises C clear queue only when a queue with pending tickets exists
render(state, opts) forwards queueState/clearQueueConfirm off the full state object
space toggles selection only in the tickets pane
enter opens the ticket viewer only in the tickets pane
s and p set the mode
j/k move within the focused pane
left/right arrows switch panes
esc backs out to the fleet
an unbound key is a no-op
refreshing ignores further keys except the escape hatch
windowStart does not scroll when everything already fits
windowStart clamps at the top
windowStart clamps at the bottom
the tickets pane is drawn with the heavier border set when it has focus
the epics pane is drawn with the heavier border set when it has focus, tickets plain
focus distinction survives a colourless terminal — different characters, not just colour
the EPICS pane title is prefixed with the epics icon
the right (tickets) pane title carries no new icon — it renders the current epic's name, not a static "tickets" label
the epic selection marker survives when focus moves to tickets, but recedes (dim, not bold)
the ticket selection marker survives when focus moves to epics, rather than disappearing outright
the focused pane's own selection gets fill (background highlight), not dim
at 60/80/100/120 cols, a bordered, coloured, wide-character (CJK) launch-pad render stays in budget
render(state, opts) reads launchPad off the full state object
no rendered line exceeds opts.cols
each priority value renders a distinct label, and unknown is distinct from None
priority renders in the tickets pane, and unknown is visibly distinct from None
the status column is not truncated by the new fixed-width priority budget
priorityRank ranks Urgent < High < Medium < Low < None < unknown
sortByPriority ranks priority 1 (Urgent) ahead of priority 0 (None), not by raw integer
P returns a toggle-ticket-sort action
renderLaunchPad sorts priority-1 ahead of priority-0 when lp.ticketSort is "priority"
ticketsForEpic defaults to identifier order when lp.ticketSort is unset
the detail pane shows the selected ticket's title and description
the detail pane content changes when lp.ticketIndex moves
an empty description in the detail pane says so explicitly, not blank
a truncated comment thread stays visible in the inline detail pane
an empty ticket list renders "no ticket selected", not a blank or stale pane
currentTicket resolves the tickets pane's current selection, null when the epic has no tickets
the detail pane renders at full content height when opts.rows is unbounded (0 or absent)
the detail pane is omitted on a short opts.rows, and the epics/tickets pane still renders at its normal budget
the detail pane renders at full height when the terminal is generously sized
with vertical space to spare, the detail pane grows to push the footer to the last row
with no rows budget given, the detail pane stays tight to content exactly as before this change
epicRow selected+focused row is NOT wrapped in outer bold (Decision 4)
ticketRow selected+focused row is NOT wrapped in outer bold (Decision 4)
the focused pane's selected row has background fill spanning all inner columns, even past inner resets (▲ running case)
the focused pane's selected row has background fill spanning all inner columns (unknown priority case)
the unfocused pane's selected row uses dim, not bold+fill (contrasts with focused pane)
ticketRow's "▲ running" status uses STATUS_COLOUR.running (not hardcoded yellow)
```

## `test/launchplan.test.js` (71), file deleted

Dashboard launch plan. Removed.

```text
derivePorts mirrors setup-worktree.sh: base + team-prefix hash offset + ticket number
derivePorts defaults the bases when portsCfg is absent
derivePorts separates same-numbered tickets from different teams (CON-67)
derivePorts is stable across calls for the same ticket id — reruns reuse ports
derivePorts returns null for a ticket with no trailing number, same as setup-worktree.sh would FAIL
deriveTicketNum reads the number after the final hyphen
the plan renders each ticket's ports with no run started and no network
cycleConcurrency increments and wraps between 1 and 8
the plan shows the concurrency cap, not just "parallel"
c cycles the concurrency
sequential (concurrency 1): only the first ticket starts now, the rest are queued
parallel with cap 2: the first two start now, the third is queued — the exact mockup numbers
startNow: false labels every ticket "held", not "start now"/"queued"
startNow: false shows "held until confirmed" on the summary line
startNow (default, unset) never shows "held until confirmed" — unchanged pre-existing behaviour
startNow: false suppresses the already-active warning — nothing becomes concurrent until the later confirm
startNow: false changes the confirm hint to name the hold, not "& launch"
n toggles start-now, and is always advertised regardless of harness/agent-merge editability
a batch larger than the terminal scrolls the ticket list instead of overflowing it
scrolling the ticket list (opts.ticketListScroll) reveals later tickets
a small batch that fits is unaffected — no scroll indicator, every ticket shown
j/k emit move-launchplan-row; page keys keep scrolling
a small batch grows the ticket-list box to fill available height, footer last
a small batch with the already-active warning (extra trailing rows) still grows to fill the budget
a large batch still windows/scrolls exactly as before growth was added — same lines visible
with no rows budget given (0/absent), the ticket-list box is unaffected by growth
no warning when nothing else is active
warns using the WHOLE FLEET's active count, not this batch's own tickets
render(state, opts) derives activeCount from the live fleet, not a snapshot on the plan
shows the base branch @ commit, and no harness or provider row
withAgentMergeFlag inserts --agent-merge immediately after {{TICKET}}, inside the quotes
withAgentMergeFlag inserts --no-agent-merge when disabled
withAgentMergeFlag replaces a previously-set flag rather than appending a second one
the plan shows the resolved agent-merge value pre-flight
m is not advertised (or bound) when a custom launchCommand override disables editing
m cycles agent-merge when editable
withSpeedFlag inserts a speed token immediately after {{TICKET}}, inside the quotes
withSpeedFlag with "default" removes any existing speed token rather than writing the literal word
withSpeedFlag replaces a previously-set speed rather than appending a second one
withSpeedFlag and withAgentMergeFlag compose without disturbing each other, agent-merge slot immediately after {{TICKET}}, speed after that
the plan shows the resolved speed pre-flight, defaulting to "default"
the plan shows the resolved per-role models when resolvedModels is present
a null resolvedModels renders "models unknown" rather than throwing
s is always advertised and bound, unlike m
enter confirms and launches
esc cancels back to the launch pad
an unbound key is a no-op
a missing plan renders "nothing selected" rather than throwing
no rendered line exceeds opts.cols across widths
parseLaunchCommand parses a command with both an agent-merge flag and a speed token
parseLaunchCommand parses --no-agent-merge as agentMerge: false
parseLaunchCommand parses a command with only a speed token — agentMerge is null, not false
parseLaunchCommand parses a command with only an agent-merge token — speed is "default"
parseLaunchCommand on a bare {{TICKET}} command returns agentMerge: null, speed: "default"
parseLaunchCommand on a custom override with no {{TICKET}} placeholder at all returns agentMerge: null, speed: "default"
parseLaunchCommand handles null/undefined/empty launchCommand the same as a placeholder-less custom override
parseLaunchCommand agrees with withAgentMergeFlag/withSpeedFlag round-tripped through every combination
a plan with no row override renders no marker
the row cursor renders ▸ on the focused row only
a plan without rowIndex renders no cursor (legacy fixtures unchanged)
a row override note names its dimension
a row speed override matching the batch speed shows no speed note
S emits its cycle action only when per-row editing is enabled
the per-row hint is advertised exactly when its key is live
the viewport follows the row cursor past the fold
the title column grows with the terminal instead of a fixed 30-col budget
rows stay column-aligned whether or not they carry an override marker
a long models line wraps instead of being clipped at narrow widths
with no presets saved, the preset row explains why and w is neither bound nor hinted
with presets saved but none applied yet, the preset row says so and w is bound/hinted
once applied, the preset row names the applied preset
```

## `test/layout-colour.test.js` (10), file deleted

Dashboard layout colours. Removed.

```text
the fixture really is emitting colour
a focused box's border carries the bold/cyan colour under isTTY
an unfocused box's border carries f.dim colour even under isTTY
the border colour never bleeds into the content — content keeps its own colour untouched
a coloured, focused title is truncated the same way an overlong content line would be, and stays in budget
hsplit() composed of one focused and one unfocused box preserves each border's own colouring
box() with fillRow: (a) fills the full padded width including padding columns
box() with fillRow: (b) non-fillRow rows contain no fill escape at all
box() with fillRow: (c) truncated row closes fill immediately before border
box() with fillRow: (d) survives downstream re-truncation with correct width
```

## `test/layout.test.js` (40), file deleted

Dashboard layout. Removed.

```text
box() with an explicit height returns exactly height lines
box() with no height is exactly contentLines.length + 2 lines tall
every line of box() is exactly `width` visible columns, at several widths
padding never changes the row count, only the horizontal indentation
content rows are exactly height - 2 regardless of padding
short content is blank-padded, long content is ellipsis-truncated, same as f.truncate/f.padTo
a title that fits renders verbatim in the top border
an overlong title is truncated with the same ellipsis convention as content, and the border still equals the requested width
an overlong coloured title is truncated the same way — the border visible length still equals width
wide CJK content is truncated/padded by visible columns, not code units
emoji content stays within the visible-column budget
a wide CJK title is truncated to the border width
an icon-prefixed title narrower than its own icon+label still truncates to the border width
an icon-prefixed title that fits renders the icon and the label both, verbatim
an unfocused box uses the plain border character set
a focused box uses the heavier border character set
focused vs unfocused differ in character set even with isTTY false (no colour emitted)
degrade() is false comfortably above both thresholds
degrade() trips at or below MIN_BOX_WIDTH
degrade() trips at or below MIN_BOX_HEIGHT
degrade() trips when both width and height are below their floors
hsplit() zips two equal-height panes line by line with a one-column gap
hsplit() pads a shorter pane out to match the taller one
no hsplit() output line exceeds the sum of its panes' widths plus the gap
box() and hsplit() are pure: identical arguments produce identical output
selectionWindow shows everything when total fits within maxVisible
selectionWindow keeps offset 0 while the selection is still within the first window
selectionWindow scrolls forward the minimum amount to keep a selection past the window visible
selectionWindow scrolls backward when the selection moves above the current window
selectionWindow clamps offset so the window never runs past the end of the list
selectionWindow with a stale offset still resolves to a window containing the selection
selectionWindow with zero total returns an empty window
selectionWindow floors maxVisible at 1 to avoid a zero-row window with a non-empty list
fitSegments joins every segment when they all fit
fitSegments drops trailing segments and appends an ellipsis when they do not all fit
fitSegments never returns a partial segment — a segment that cannot fit at all becomes a bare ellipsis
fitSegments respects a custom separator
fitSegments returns an empty string for a non-positive max width
fitSegments returns an empty string for an empty segments array
fitSegments degrades to the empty-array behaviour for null/undefined segments, instead of throwing
```

## `test/linear.test.js` (25)

Launch-pad status, team lookup and ticket creation in lib/ui/linear.js. Removed.

```text
stateTypesFromConfig includes backlog by default
stateTypesFromConfig excludes backlog when set to exactly false
stateTypesFromConfig preserves the default for any value other than exactly false
the launch pad needs all three conditions
a disabled launch pad says so by name
a non-linear ticket provider says which provider is configured
a missing key is reported rather than silently hiding the feature
an empty-string key counts as absent
enabled must be exactly true, not merely truthy
an absent config does not throw
resolveTeam reports found: true for a canned response with a matching team node
resolveTeam reports found: false for an empty nodes array
resolveTeam defaults to httpsTransport when none is given
resolveTeam propagates a rejected key the same way fetchTickets does
resolveTeam propagates an HTTP error the same way fetchTickets does
resolveTeam propagates a GraphQL errors array the same way fetchTickets does
resolveTeam propagates a transport error identically to fetchTickets
the team query filters on key, independent of the issues query
createTicket resolves the team key then issues the creation mutation, returning the new issue
createTicket never calls issueCreate when the team key does not resolve
createTicket propagates a GraphQL error from the issueCreate mutation itself
createTicket propagates a network/transport error the same way fetchTickets does
createTicket treats a non-success issueCreate response as a failure
createTicket requires teamKey, apiKey and title before ever calling the transport
createTicket defaults description to an empty string rather than sending undefined
```

## `test/markdown.test.js` (13), file deleted

Dashboard Markdown rendering. Removed.

```text
strips heading markers
strips blockquote markers
converts bullet markers to a plain bullet glyph
strips ordered-list numbering
strips inline code backticks, keeping the code text
strips bold markers (** and __)
strips italic markers (* and _)
strips link syntax, keeping the link text and dropping the url
strips fenced code block fences, keeping the code text unmodified
a fenced code block's content is not further stripped for emphasis-like syntax
a mix of several markdown constructs strips cleanly in one pass
plain text with no markdown syntax passes through unchanged
null/undefined/empty input degrades to an empty string, never throws
```

## `test/presets-cache.test.js` (18), file deleted

Launch presets. Removed.

```text
the presets cache lives at .concertino/cache/presets.json
write then read round-trips the list
write creates the cache directory and leaves no temp files behind
a second write replaces the first
an entry saved without harness and provider fields loads
an old entry is kept whatever its harness and provider fields say
a missing file reads as an empty preset list, not an error
malformed JSON reads as an empty preset list
an empty file reads as an empty preset list
a JSON array instead of an object reads as an empty preset list
JSON null reads as an empty preset list
a non-array `presets` field reads as an empty preset list
one malformed entry among valid ones is dropped, not the whole list
an entry with an invalid speed is dropped
an entry with a non-boolean agentMerge is dropped
an entry missing id/name is dropped
an entry with non-numeric createdAt/updatedAt is dropped
a truncated write reads as an empty preset list
```

## `test/presets-screen.test.js` (19), file deleted

Launch presets screen. Removed.

```text
renders an empty-state message when no presets are staged
renders one row per staged preset, with the row cursor on the selected one
renders "unavailable" and an esc-back footer when state is absent
a row shows name, speed and agent-merge, and no harness or provider column
with no presets, the footer hints only j/k, n, S, esc — not r/d/h/s/p/m
with a preset staged, the footer hints r/d/s/m and S/esc
the delete confirmation names the target preset
an open prompt shows its typed value and the commit/cancel footer
a save error is shown inline
delete confirm: y confirms, anything else cancels
prompt: types, backspaces, commits, cancels
prompt: an escape sequence (multi-byte) is ignored, not typed literally
j/k move the row cursor; n opens the new-preset prompt; S saves; esc discards
r/d/s/m only fire when a preset is selected; h and p are not bound
handleKey with no presets session at all: only bare escape does anything
render(state, opts) reads state.presets
routeHandleKey translates Escape into back-to-settings-from-presets, not back
routeHandleKey passes every other action through unchanged
routeHandleKey returns null for an unrecognised key
```

## `test/prompt.test.js` (25), file deleted

Dashboard launch prompt. Removed.

```text
rejects a non-ticket-shaped value and never calls spawn
regression: a ticket of $(touch <path>) is rejected and the path is never created
regression: a ticket of "; cmd" is rejected
accepts a ticket-shaped value and spawns exactly once with the substituted command
CONCERTINO_TICKET is injected when no prior env is supplied at all
CONCERTINO_TICKET is injected alongside a caller-supplied env, with neither overwriting the other
a caller-supplied env value wins over CONCERTINO_TICKET on a key collision
a failed spawn on a valid ticket is reported as an error, not thrown
parseTicketInput accepts a bare ticket with no flag
parseTicketInput accepts a trailing --agent-merge flag
parseTicketInput accepts a trailing --no-agent-merge flag
parseTicketInput rejects a flag that only looks like one of the two allowed strings
parseTicketInput rejects extra tokens beyond ticket + flag
parseTicketInput rejects a non-ticket-shaped first token even with a valid flag
submitTicket substitutes "<ticket> --agent-merge" inside the quoted argument
submitTicket substitutes "<ticket> --no-agent-merge" the same way
an invalid flag never reaches session.spawn
parseTicketInput accepts a trailing fast token
parseTicketInput accepts a trailing slow token
parseTicketInput rejects an unrecognized trailing token (not fast/slow, not an agent-merge flag)
parseTicketInput rejects extra tokens beyond ticket + speed
submitTicket substitutes "<ticket> fast" inside the quoted argument, same insert-after-{{TICKET}} placement as --agent-merge
submitTicket substitutes "<ticket> slow" the same way
the default launch command reaches spawn with only the ticket substituted
an operator override with no {{TICKET}} placeholder at all is left untouched
```

## `test/queue-cache.test.js` (22), file deleted

Dashboard queue runner persistence. Removed (`concertino queue` is unchanged).

```text
the queue cache lives at .concertino/cache/queue.json
write then read round-trips the record
write creates the cache directory and leaves no temp files behind
a second write replaces the first
a missing file reads as no queue (null), not an error
malformed JSON reads as no queue
a truncated write reads as no queue
an empty file reads as no queue
a JSON array instead of an object reads as no queue
JSON null reads as no queue
a record missing `pending` reads as no queue
a record whose `pending` is not an array of strings reads as no queue
a record missing `maxConcurrent` reads as no queue
a record missing `writtenAt` reads as no queue
a record with a malformed `inFlight` degrades to an empty array without losing `pending`
a fresh record is not stale
a record older than the default 24h bound is stale
a record exactly at the bound is not yet stale, one ms past it is
a custom staleness bound is respected
a missing/null record is always stale
clear removes the file and clearing twice is fine
a written record contains only ticket ids and queue metadata — no titles or descriptions
```

## `test/queue.test.js` (66), file deleted

Dashboard queue runner. Removed (`concertino queue` is unchanged).

```text
a fresh queue launches up to the cap on its first tick
sequential is maxConcurrent 1 — the same function, not a second code path
a queue at the cap launches nothing more this tick
a delivered run frees its slot and the next pending ticket starts
a failed run.end also frees its slot, exactly like a delivered one
a ticket missing from `runs` entirely (window gone, nothing tracked it) frees its slot
a run still reported as unknown or needs-you stays counted against the cap
the queue carries its launchCommand through every tick unchanged
a speed token baked into launchCommand (via withSpeedFlag) rides through the queue unchanged for the whole batch
a queue with nothing pending and nothing in flight is idle
isIdle is true for null/undefined — a dropped queue needs no special-casing at the call site
an empty queue is idle immediately
maxConcurrent below 1 is floored to 1, never zero
a pending ticket already live in `runs` (started by hand, or by another batch) is never launched
a live pending ticket is reported as dropped, not silently discarded
a ticket that goes live WHILE queued (not live on an earlier tick) is dropped the moment it is noticed
a dropped ticket is gone for good, not held to relaunch once the external run finishes
a needs-you or unknown status also counts as live for admission — only done/failed frees the ticket to be considered
createQueue always sets confirmed: true explicitly
createQueue defaults confirmed to true when the 4th arg is omitted — every pre-existing call site
createQueue with confirmed:false (the launch plan's "start now: no" toggle) builds a paused queue, refused by shouldTick
createQueue with confirmed:true explicitly behaves identically to the default
tick() carries confirmed: true forward on every returned queue
shouldTick is true for a normal, same-session confirmed queue
shouldTick is false for a restored, not-yet-confirmed queue
shouldTick is false for null/undefined — no queue at all never ticks
a pending id already live in the fleet snapshot is dropped on restore
a pending id not live survives reconciliation
reconciliation that drops every pending id is correctly reported as empty
a still-running in-flight id keeps occupying its concurrency slot after restore
a finished in-flight id frees its slot on restore
an in-flight id missing from the fleet snapshot entirely also frees its slot
a pending id terminal with endedAt after writtenAt is dropped from pending and reported as completed during downtime
a pending id terminal with endedAt at or before writtenAt survives into pending, not reported as completed during downtime
a pending id with no run object at all survives into pending — unaffected, still indistinguishable from never-started
a pending id with a terminal status but no endedAt (a dead window, no run.end) survives into pending
createRestoredQueue returns null when every pending id is dropped via completedDuringDowntime and no in-flight id survives
createRestoredQueue accepts a pre-computed reconciled result (the single-reconciliation-pass path watch.js uses) and agrees with the two-arg form
createRestoredQueue builds a paused, unconfirmed queue with reconciled pending and reconstructed inFlight
a maxConcurrent:1 restored queue with its one ticket still live never lets confirm launch a second one
reconciliation leaving both pending and inFlight empty restores nothing (null), not an empty confirmable queue
createRestoredQueue of a null/missing record is null
inFlight-only restore (every pending id already claimed, but a slot is legitimately occupied) still restores
confirming a restored queue (flipping `confirmed`) never touches pending or inFlight contents
forceStart moves a pending ticket straight to inFlight and returns it in toLaunch
a force-started ticket is never re-admitted by a subsequent tick() call
tick() correctly withholds admission of other pending tickets once a force-started ticket fills maxConcurrent
forceStart on a ticket not in pending is a no-op that changes nothing
forceStart on an already-inFlight ticket (stale caller-held reference) is a no-op, not a double-admission
force-starting one ticket out of a queue with confirmed: false returns a queue whose confirmed is still false, and shouldTick stays false
force-starting a ticket out of an already-confirmed: true queue returns confirmed: true unchanged
forceStart carries launchCommand and restoredFrom through unchanged, same as tick()
enqueueOne appends a new ticket to a plain queue's pending list
enqueueOne is a no-op (returns the same queue) when the ticket is already pending
enqueueOne is a no-op when the ticket is already inFlight
enqueueOne returns null for a null/undefined queue — the caller creates one fresh instead
enqueueOne preserves maxConcurrent/launchCommand/confirmed unchanged on the returned queue
clearPending empties pending and leaves inFlight untouched
clearPending on an already-empty pending list is a no-op shape-wise
clearPending leaves a cleared, all-inFlight queue non-idle — inFlight runs are still tracked
clearPending on a queue with nothing ever admitted (all pending, none inFlight) leaves it idle
clearPending carries confirmed through unchanged, same as forceStart
clearPending carries launchCommand and restoredFrom through unchanged, same as forceStart
perTicket survives tick, forceStart and clearPending rebuilds
a uniform batch keeps perTicket null end to end
queue-cache round-trips perTicket and drops malformed entries
```

## `test/reap.test.js` (22), file deleted

Reaping tmux windows. Removed.

```text
selectReapable: terminal + dead window is selected
selectReapable: terminal + alive window is NOT selected
selectReapable: dead window with no run.end is NEVER selected — the ticket's required guarantee
selectReapable: no window at all is not selected, even for a terminal run
a dead window with no run.end is never reaped, and still resolves to status failed
a run.spawn-only run is never reaped, alive window
a run.spawn-only run is never reaped, dead window
reapFinished writes the scrollback file to disk before session.kill is called
a captureFull that throws does not prevent kill from being called
a scrollback write failure does not prevent kill from being called
reapFinished only acts on reapable tickets, and returns [] when nothing is reapable
reapFinished closes a dead, terminal run's real tmux window and writes its scrollback to disk
selectReapable: a delivered run whose window is still alive IS reaped once the grace has passed
selectReapable: it is left alone until the grace has passed
selectReapable: a delivered run with a LIVE escalation is never idle-reaped
selectReapable: a STALE escalation does not protect it — nobody is waiting
selectReapable: an ALIVE window whose run never emitted run.end is never idle-reaped
selectReapable: without a clock, only already-dead windows are reaped (unchanged legacy behaviour)
selectReapable: a zero grace disables the idle path rather than reaping instantly
HEL-<n> replay through reduce(): a live, resumed orchestrator is never idle-reaped
HEL-<n> replay through reduce(): still never reaped even with no window liveness info at all
reapFinished captures scrollback before killing an idle delivered window
```

## `test/removed-launch.test.js` (7), file deleted

Launching a removed CLI from the dashboard. Removed with the launcher.

```text
refusedLaunch: the removed CLI by basename, or a provider env; anything else passes
a restored queue whose batch launchCommand starts codex spawns nothing and says why
a restored queue row that starts opencode spawns nothing
a restored queue row with a provider env spawns nothing
a configured codex launchCommand confirmed in the launch plan spawns nothing on the queue tick
a refused restart does not kill the live session
a claude launch command still launches
```

## `test/router.test.js` (16), file deleted

Dashboard screen router. Removed.

```text
the fleet screen renders through the router
the escalation screen renders through the router
the drill-down screen renders through the router
handleKey dispatches to the drill-down screen
an unknown mode degrades safely instead of throwing or rendering the fleet
handleKey dispatches to the current screen
handleKey on an unknown mode is a no-op, not a throw
the launch pad renders through the router
handleKey dispatches to the launch pad screen
the ticket viewer renders through the router
the launch plan renders through the router
the sessions screen renders through the router
handleKey dispatches to the sessions screen
the archive screen renders through the router
handleKey dispatches to the archive screen
a run whose escalation cleared still renders through the escalation screen honestly
```

## `test/rule.test.js` (5)

`concertino rule` against a blocking waiter and the dashboard history. Removed or rewritten: nothing waits now.

```text
an owner answer between a live ruling's file and its event overwrites and records nothing
a running waiter returns the ruling and logs no second event
a killed blocking waiter records a timeout over an unlogged ruling
the deadline records a timeout over an unlogged ruling
the dashboard history labels a driver ruling
```

## `test/scripts/assert-helpers.test.sh` (36)

Helpers of the deleted escalation suites. Removed with them.

```text
esc_count counts occurrences
esc_count: missing file
esc_count: broken grep
escalation-kill-window.test.sh count: fixture directory does not exist
escalation-kill-window.test.sh count: nothing written yet
escalation-kill-window.test.sh count: counts what is there
escalation-kill-window.test.sh count: broken command
escalation-waiter-target.test.sh COUNT_KIND: fixture directory does not exist
escalation-waiter-target.test.sh COUNT_KIND: nothing written yet
escalation-waiter-target.test.sh COUNT_KIND: counts what is there
escalation-waiter-target.test.sh COUNT_KIND: broken command
lib/wait-bounded.sh poll_count: fixture directory does not exist
lib/wait-bounded.sh poll_count: nothing written yet
lib/wait-bounded.sh poll_count: counts what is there
lib/wait-bounded.sh poll_count: broken command
poll_count: REPO unset
tally composes three counts
tally: nothing written yet
tally: fixture directory does not exist
tally: broken grep
valid_lines: complete lines
valid_lines: nothing written yet
valid_lines: fixture directory does not exist
valid_lines: broken node
ids_of finds the id
ids_of: no match is empty
ids_of: missing file
ids_of: broken grep
anchor finds the line
anchor: missing file
anchor: broken grep
capture_children: broken pgrep
assert_children_dead: children not captured
escalation-waiter-target.test.sh:ALIVE: a running pid
escalation-waiter-target.test.sh:ALIVE: empty pid
escalation-waiter-target.test.sh:ALIVE: not a pid
```

## `test/scripts/cleanup.test.sh` (67)

The fast-forward question (ask, retry, skip, attached dashboard). Removed or rewritten: cleanup warns and never asks.

```text
no RECORDED line on stdout (CON-215)
no RECORDED line on stdout (CON-215)
no RECORDED line on stdout (CON-215)
no RECORDED line on stdout (CON-215)
no RECORDED line on stdout (CON-215)
dirty tree raises an escalation
exits 0 after a dirty-tree escalation is skipped
prints READY despite a dirty-tree escalation
the answered escalation is logged
no gate.warning on a skip (no retry attempted)
a diverged base raises an escalation
exits 0 after a diverged-base escalation is skipped
prints READY despite a diverged-base escalation
no gate.warning on a diverged-base skip (no retry attempted)
retry scenario: the first attempt raises an escalation
exits 0 after a successful retry
local main fast-forwarded on the retried attempt
prints READY after a successful retry
no 'remains behind' note after a successful retry
no gate.warning after a successful retry
still-dirty retry: the first attempt raises an escalation
exits 0 after a still-dirty retry exhaustion
local main is untouched (still-dirty retry)
prints READY despite a still-dirty retry exhaustion
'remains behind' note after a still-dirty retry
no 'could not determine' note after a still-dirty retry
gate.warning event emitted after a still-dirty retry exhaustion
gate.warning gate=phase:cleanup (still-dirty retry)
gate.warning resolved=false (still-dirty retry)
gate.warning reason names main as still behind (still-dirty retry)
gate.warning ticket tagged (still-dirty retry)
run.end still status=delivered alongside the gate.warning (still-dirty retry)
fetch-failed retry: the first attempt raises an escalation
exits 0 after a fetch-failed retry exhaustion
prints READY despite a fetch-failed retry exhaustion
'could not determine' note after a fetch-failed retry
no 'remains behind' note after a fetch-failed retry
gate.warning event emitted after a fetch-failed retry exhaustion
gate.warning gate=phase:cleanup (fetch-failed retry)
gate.warning resolved=false (fetch-failed retry)
gate.warning reason names the base state as unknown, not behind (fetch-failed retry)
gate.warning ticket tagged (fetch-failed retry)
run.end still status=delivered alongside the gate.warning (fetch-failed retry)
exits 0 with no TUI attached (dirty tree)
local main is untouched (no TUI, dirty tree)
the uncommitted edit itself is untouched (no TUI)
prints READY with no TUI attached (dirty tree)
no escalation.raised with no TUI attached
gate.warning event emitted with no TUI attached (dirty tree)
exactly one gate.warning with no TUI attached (dirty tree)
gate.warning gate=phase:cleanup (no TUI, dirty tree)
gate.warning resolved=false (no TUI, dirty tree)
gate.warning reason names no TUI attached (no TUI, dirty tree)
gate.warning reason names the underlying dirty state (no TUI, dirty tree)
exits 0 with no TUI attached (diverged)
local main is untouched (no TUI, diverged)
prints READY with no TUI attached (diverged)
no escalation.raised with no TUI attached (diverged)
gate.warning event emitted with no TUI attached (diverged)
gate.warning reason names no TUI attached (no TUI, diverged)
exits 0 with no TUI attached (timing run)
no-TUI path resolves in well under a second-scale escalation timeout (<ms>)
TUI attached: the --await call is reached
NO_ASK: exits 0 with a TUI attached
NO_ASK: a gate.warning names the switch and the reason
NO_ASK: no escalation is raised
diverged base + real branch deletion: escalation still raised
```

## `test/scripts/emit-event.test.sh` (54)

`--await`, `--wait-only`, the poll loop and the escalation timeout. Removed or rewritten onto `--raise-only`.

```text
self-test: leaky parent has a live child to capture
self-test: the OLD vacuous check (pgrep -P the now-dead parent) finds nothing, proving it cannot fail
self-test: the FIXED check (captured child pid, by PID) correctly reports it alive
self-test: after cleanup, assert_children_dead reports it gone
--await exit 0 when answered
--await prints the answer
--await raised an event
--await exit 1 on timeout
--await logged a timeout
answered line <= 4000 bytes
answered line is valid JSON
--await exit 1 when it cannot log
--await bailed fast, did not poll
killed --await responded to SIGTERM within 10s (no SIGKILL fallback)
killed --await exits non-zero
killed --await still logged escalation.timeout
killed --await leaves no orphan child
INT-killed --await responded to SIGINT within 10s (no SIGKILL fallback)
INT-killed --await exits non-zero
INT-killed --await still logged escalation.timeout
INT-killed --await leaves no orphan child
stale-answer run still times out (answer not consumed)
timeout was also recorded
immediate answer: --await exit 0
immediate answer: --await prints it
answer during the build: does not resolve the new escalation
answer during the build: nothing printed
second boundary before the first poll: exit 0
second boundary before the first poll: the answer is printed
second boundary: the stepping date was used
local .concertino.env applies (immediate timeout, exit 1)
local .concertino.env: timeout was recorded
worktree case: timeout recorded in the main checkout's log
sourced .concertino.env overrides an exported timeout
no .concertino.env: default deadline still governs (still waiting)
no .concertino.env: raised but not timed out
--await: escalation_id matches <TICKET>-<epoch_ms>-<hex>
--wait-only real-deadline timeout: escalation_id matches the raise
--wait-only real-deadline timeout: NO resolution_channel key
on_kill (TERM) timeout: escalation_id matches the raise
on_kill (TERM) timeout: NO resolution_channel key
--await bottom-of-script timeout: escalation_id matches the raise
--await bottom-of-script timeout: NO resolution_channel key
cross-process read_raised_field: --wait-only resolves the SAME escalation_id --raise-only wrote
cross-process read_raised_field: also resolved sub_questions correctly (total=2, not 0)
no prior raise: no escalation_id key (empty read_raised_field, not an error)
--await with ticket=CON-X: exits non-zero
--await with ticket=CON-X: stdout empty
--await with ticket=CON-X: stderr gives a reason
--await with ticket=CON-X: lines added
--wait-only with ticket=CON-X: exits non-zero
--wait-only with ticket=CON-X: stdout empty
--wait-only with ticket=CON-X: stderr gives a reason
--wait-only with ticket=CON-X: lines added
```

## `test/scripts/escalation-kill-window.test.sh` (182), file deleted

Killing a waiting `--await`. Removed with the wait.

```text
anchor: the poll loop ends with its sleep
anchor: the poll step is the try_resolve call
held gap single: one raise, one timeout, no answer (per question)
held gap single: the last event is the timeout of this question
held gap single: exit status 1
held gap single: every log line is complete JSON
held gap single: the timeout carries the id of the raise
held gap int: one raise, one timeout, no answer (per question)
held gap int: the last event is the timeout of this question
held gap int: exit status 1
held gap int: every log line is complete JSON
held gap int: the timeout carries the id of the raise
held gap big: one raise, one timeout, no answer (per question)
held gap big: the last event is the timeout of this question
held gap big: exit status 1
held gap big: every log line is complete JSON
held gap big: the timeout carries no id (the raise had none)
held gap sub: one raise, one timeout, no answer (per question)
held gap sub: the last event is the timeout of this question
held gap sub: exit status 1
held gap sub: every log line is complete JSON
held gap sub: the timeout carries the id of the raise
held gap prior-script: the earlier question is closed
held gap prior-script: one raise, one timeout, no answer (per question)
held gap prior-script: the last event is the timeout of this question
held gap prior-script: exit status 1
held gap prior-script: every log line is complete JSON
held gap prior-script: the timeout carries no id (the raise had none)
held gap prior-left: the earlier question is closed
held gap prior-left: one raise, one timeout, no answer (per question)
held gap prior-left: the last event is the timeout of this question
held gap prior-left: exit status 1
held gap prior-left: every log line is complete JSON
held gap prior-left: the timeout carries no id (the raise had none)
held gap prior-group: the earlier question is closed
held gap prior-group: one raise, one timeout, no answer (per question)
held gap prior-group: the last event is the timeout of this question
held gap prior-group: exit status 1
held gap prior-group: every log line is complete JSON
held gap prior-group: the timeout carries no id (the raise had none)
held gap prior-gint: the earlier question is closed
held gap prior-gint: one raise, one timeout, no answer (per question)
held gap prior-gint: the last event is the timeout of this question
held gap prior-gint: exit status 1
held gap prior-gint: every log line is complete JSON
held gap prior-gint: the timeout carries no id (the raise had none)
sweep single-term: the recording holds the start line
sweep single-term: 43 points, every one as expected (1/1/0)
sweep single-term: it had points with the handler installed and before the append, and points from the append on
sweep stored-term: the recording holds the start line
sweep stored-term: 45 points, every one as expected (1/0/1)
int at line 1576: tally
int at line 1576: no event at all
int at line 1576: every log line is complete JSON
int at line 1590: tally
int at line 1590: exit status 1
int at line 1590: no event at all
int at line 1590: every log line is complete JSON
int at line 789: tally
int at line 789: every log line is complete JSON
int at line 758: tally
int at line 758: every log line is complete JSON
int at line 1597: tally
int at line 1597: every log line is complete JSON
int at line 1613: tally
int at line 1613: every log line is complete JSON
int at line 1646: tally
int at line 1646: every log line is complete JSON
big at line 1576: tally
big at line 1576: no event at all
big at line 1576: every log line is complete JSON
big at line 1590: tally
big at line 1590: exit status 1
big at line 1590: no event at all
big at line 1590: every log line is complete JSON
big at line 789: tally
big at line 789: every log line is complete JSON
big at line 758: tally
big at line 758: every log line is complete JSON
big at line 1597: tally
big at line 1597: every log line is complete JSON
big at line 1613: tally
big at line 1613: every log line is complete JSON
big at line 1646: tally
big at line 1646: every log line is complete JSON
sub at line 1576: tally
sub at line 1576: no event at all
sub at line 1576: every log line is complete JSON
sub at line 1590: tally
sub at line 1590: exit status 1
sub at line 1590: no event at all
sub at line 1590: every log line is complete JSON
sub at line 789: tally
sub at line 789: every log line is complete JSON
sub at line 758: tally
sub at line 758: every log line is complete JSON
sub at line 1597: tally
sub at line 1597: every log line is complete JSON
sub at line 1613: tally
sub at line 1613: every log line is complete JSON
sub at line 1646: tally
sub at line 1646: every log line is complete JSON
leftover answer, kill at line 751: the signal was sent
leftover answer, kill at line 751: raised once, timed out once, never answered
leftover answer, kill at line 751: its content was not printed
leftover answer, kill at line 751: recorded as discarded, not left behind
leftover answer, kill at line 789: the signal was sent
leftover answer, kill at line 789: raised once, timed out once, never answered
leftover answer, kill at line 789: its content was not printed
leftover answer, kill at line 789: recorded as discarded, not left behind
leftover answer, kill at line 758: the signal was sent
leftover answer, kill at line 758: raised once, timed out once, never answered
leftover answer, kill at line 758: its content was not printed
leftover answer, kill at line 758: recorded as discarded, not left behind
leftover answer, kill at line 1597: the signal was sent
leftover answer, kill at line 1597: raised once, timed out once, never answered
leftover answer, kill at line 1597: its content was not printed
leftover answer, kill at line 1597: recorded as discarded, not left behind
leftover answer, kill at line 1613: the signal was sent
leftover answer, kill at line 1613: raised once, timed out once, never answered
leftover answer, kill at line 1613: its content was not printed
leftover answer, kill at line 1613: recorded as discarded, not left behind
leftover answer, kill at line 1646: the signal was sent
leftover answer, kill at line 1646: raised once, timed out once, never answered
leftover answer, kill at line 1646: its content was not printed
leftover answer, kill at line 1646: recorded as discarded, not left behind
sub-questions, complete answer stored, kill at the first poll: answered once, no timeout
sub-questions, complete answer stored: exit 0
sub-questions, complete answer stored: both answers printed, one per line
INT with an answer stored, at the first poll: answered once, no timeout
INT with an answer stored: exit 0 and the answer printed
answer recorded before the kill: the signal was sent
answer recorded before the kill: no timeout
answer recorded before the kill: raised once, answered at least once
an earlier closed oversized question, kill at line 789: the signal was sent
an earlier closed oversized question, kill at line 789: both questions end in a timeout
an earlier closed oversized question, kill at line 789: exit 1
an earlier closed oversized question, kill at line 758: the signal was sent
an earlier closed oversized question, kill at line 758: both questions end in a timeout
an earlier closed oversized question, kill at line 758: exit 1
an earlier closed oversized question, kill at line 1597: the signal was sent
an earlier closed oversized question, kill at line 1597: both questions end in a timeout
an earlier closed oversized question, kill at line 1597: exit 1
an earlier closed oversized question, kill at line 1613: the signal was sent
an earlier closed oversized question, kill at line 1613: both questions end in a timeout
an earlier closed oversized question, kill at line 1613: exit 1
an earlier closed oversized question, kill at line 1646: the signal was sent
an earlier closed oversized question, kill at line 1646: both questions end in a timeout
an earlier closed oversized question, kill at line 1646: exit 1
a later oversized raise exists: the signal was sent
a later oversized raise exists: this question still gets its timeout
a later oversized raise exists: the last event is a timeout and the log is complete
held handler cli-pid: tally
held handler cli-pid: no event is a torn line
held handler cli-group: tally
held handler cli-group: no event is a torn line
held handler cli-group: the held check survived the signal to its group
held handler cli-awk2: tally
held handler cli-awk2: no event is a torn line
held handler cli-awk2: the held check survived the signal to its group
held handler store-group: tally
held handler store-group: no event is a torn line
held handler store-group: the signal really killed the held node
held handler store-group: exit 0 and the answer printed
held handler store-group2: tally
held handler store-group2: no event is a torn line
held handler store-group2: the signal really killed the held node
held handler store-group2: exit 0 and the answer printed
held handler store-pid: tally
held handler store-pid: no event is a torn line
held handler store-pid: exit 0 and the answer printed
held handler sub-print: tally
held handler sub-print: no event is a torn line
held handler sub-print: the signal really killed the held node
held handler sub-print: the failed print is not reported as success (exit 1, nothing printed)
two signals while the first is handled: one timeout
deadline reached with the answer already in the log: no timeout
deadline reached with the answer already in the log: exit 1
deadline without an answer: one timeout
--raise-only writes the raise and no timeout
--wait-only that runs out of its own budget exits 2
--wait-only writes nothing
```

## `test/scripts/escalation-loop.test.sh` (75), file deleted

The answer poll loop. Removed with the wait.

```text
escalation.raised landed before the answer
writer reports success
--await exits 0
--await prints the decision on stdout
log carries exactly one escalation.answered
the logged answer is what was written
raise carried a non-empty escalation_id
dashboard-resolved answer carries the SAME NON-EMPTY escalation_id as the raise
dashboard-resolved answer carries resolution_channel=dashboard
dashboard-resolved answer carries no answer_source (CON-342)
first writer wins
second writer is refused
second writer is told why
--await still exits 0 (picked up the first writer's file)
the winning answer is the one --await returned
still exactly one escalation.answered despite two writers
multi-part: escalation.raised landed
multi-part: first sub-answer write ok
multi-part: first sub-answer write is not yet complete
multi-part: incomplete file does not resolve — --await is still running
multi-part: no escalation.answered yet
multi-part: second sub-answer write completes the file
multi-part: --await exits 0 once complete
multi-part: stdout carries each sub-answer on its own line, in order
multi-part: log carries exactly one escalation.answered
multi-part: escalation.answered carries sub_answers, in order
multi-part raise carried a non-empty escalation_id
multi-part completion's escalation.answered carries the SAME NON-EMPTY parent escalation_id
CON-180 repro: the mutant recorded its first read of A before B was written
CON-180 repro: the old two-read shape logs a malformed event
CON-180 repro: its reason describes the STALE content (A, missing subAnswers)
CON-180 repro: its content_hash is the FRESH content's hash (B), not A's -- the inconsistency itself
CON-180 fix: a malformed event was logged
CON-180 fix: reason and content_hash are mutually consistent (both A, or both B -- never split)
CON-179 matching provenance: --await exits 0
CON-179 matching provenance: stdout carries both answers
CON-179 matching provenance: escalation.answered carries plain values, not {question,value} objects
CON-179 mismatch: --await is still running (malformed is non-terminal)
CON-179 mismatch: never printed a decision
CON-179 mismatch: no escalation.answered was recorded
CON-179 mismatch: escalation.malformed was recorded
CON-179 mismatch: escalation.malformed names the index
CON-179 legacy shape: --await still exits 0 (old files still resolve)
CON-179 legacy shape: stdout carries both answers
single-sub-question multi-part: --await exits 0
single-sub-question multi-part: stdout is the one sub-answer
oversized sub_questions, no context: raise fails outright (non-zero exit)
oversized sub_questions, no context: no escalation.raised line written
oversized sub_questions with small context: raise still fails outright
oversized sub_questions with small context: no escalation.raised line written
CON-156: escalation.raised landed
CON-156: malformed file does not resolve — --await is still running
CON-156: no escalation.answered was recorded for the malformed file
CON-156: a diagnostic naming the problem was printed
CON-156: the diagnostic names the expected sub-question count
CON-156: an escalation.malformed event was recorded
CON-156: escalation.malformed carries the same reason
CON-156: --await exits 0 once a well-formed file replaces the malformed one
CON-156: exactly one escalation.answered, from the well-formed write
CON-156: recorded sub_answers are the real ones, not empty
CON-156 arity: mismatched-arity file does not resolve — --await still running
CON-156 arity: no escalation.answered was recorded
CON-156 arity: an escalation.malformed event names the arity mismatch
CON-156 null-entry: right-length-but-null file does not resolve — --await still running
CON-156 null-entry: no escalation.answered was recorded
CON-156 null-entry: an escalation.malformed event names the null slot
CON-156 null-entry: --await exits 0 once the null slot is genuinely filled
CON-156 empty-string entry: does not resolve
CON-156 marker: first escalation logs one escalation.malformed
CON-156 marker: malformed-warned marker file exists after the first escalation
CON-156 marker: cleared by the second escalation's raise
CON-156 marker: the second escalation ALSO logs its own escalation.malformed
CON-156 regression: single-question writer still reports success
CON-156 regression: single-question --await still exits 0
CON-156 regression: single-question --await still prints the answer
```

## `test/scripts/escalation-raise-wait.test.sh` (31), file deleted

Raise then `--wait-only`. Removed with the wait.

```text
--raise-only exits 0
--raise-only returned without polling
--raise-only wrote escalation.raised
--raise-only printed nothing to wait on
dashboard write succeeded
--wait-only resolves exit 0
--wait-only prints the answer
--wait-only recorded escalation.answered
--wait-only exits 2 when still open
--wait-only recorded no escalation.timeout
--wait-only recorded no escalation.answered
--wait-only did not remove/discard anything
--wait-only exits 1 once the real deadline is reached
--wait-only recorded escalation.timeout
--wait-only returned at its first poll, not at max_wait_sec
first --wait-only call exits 2 (nothing answered yet)
second --wait-only call resolves exit 0
second call returns the answer, not discarded
no escalation.answer_discarded was ever recorded
the --wait-only call was ended by the TERM
killed --wait-only wrote no escalation.timeout
killed --wait-only wrote no event at all
subsequent --wait-only call resolves normally after the kill
subsequent call returns the real answer
the --wait-only call was ended by the INT
INT-killed --wait-only wrote no escalation.timeout
INT-killed --wait-only wrote no event at all
multi-part --wait-only: incomplete sub-answers still exit 2
multi-part --wait-only: completing exits 0
multi-part --wait-only: stdout carries both sub-answers, in order
multi-part --wait-only: escalation.answered carries sub_answers
```

## `test/scripts/escalation-waiter-target.test.sh` (30), file deleted

Which answer a blocked waiter takes. Removed with the wait.

```text
W1 the waiter for X ignores the answer to the newer Y
W1.1 it printed nothing
W2 the waiter for X resolves with its own answer
W2.1 exit 0
W2.2 exactly one answered event for X
W2.3 exactly two answered events in all
W2.4 no .answer-snap file is left behind
W3 half answered: the multi-part waiter keeps waiting
W3.1 both sub-answers printed in order
W3.2 exit 0
W3.3 exactly one answered event
W4 a malformed own file is reported with the waiter's own id
W4.1 and never against Y
W4.2 the waiter keeps waiting
W4.3 the malformed marker sits next to the waiter's own file
W4.4 and not next to answer.json
W5 the only waiter resolves from answer.json (written by the dashboard)
W5.1 exit 0
W5.2 one answered event
W5.3 no .answer-snap file is left behind
W6 --wait-only on the latest is not resolved by an older answer: exit 2
W6.1 it resolves with the latest answer
W7 the cut raise line has no id
W7.1 an oversized question still resolves from answer.json
W7.2 exit 0
W7.3 the answered event carries no id (the raise had none)
W7.4 its timeout is written without an id, so the dashboard can clear it
W7.5 and it is written
W7.6 a waiter without an id keeps waiting once a later raise exists
W7.7 it did not take the other question's answer
```

## `test/scripts/setup-worktree-args.test.sh` (2)

Ports were compared with the launch plan's copy of the arithmetic. Rewritten: the expected ports are pinned.

```text
e.1 setup-worktree.sh agrees with derivePorts() for CON-55
e.1 setup-worktree.sh agrees with derivePorts() for HEL-55
```

## `test/scripts/tui-attached.test.sh` (10), file deleted

`tui-attached.sh`. Removed.

```text
1.1 live owned pid: exits zero (attached)
2.1 missing lockfile: fails (not attached)
3.1 dead pid: fails (not attached)
4.1 torn JSON: fails (not attached)
5.1 no pid field: fails (not attached)
5.2 pid field not a number: fails (not attached)
6.1 EPERM-owned live pid <n>: exits zero (attached)
7.1 not a git repo: fails (not attached)
8.1 checked from a worktree, main checkout's live lock: attached
9.1 mutation check: liveness-skipping mutant flips dead-pid case to attached (test 3.1 would catch it)
```

## `test/scripts/watch-smoke.test.sh` (57), file deleted

`concertino watch` in a real terminal. Removed.

```text
concertino help still prints help text
concertino --version still prints the version
exits 0 on q (printf, no newline)
renders the live window
reports missing telemetry
no \x1b[2J anywhere in the session (q)
alternate buffer entered exactly once (q)
alternate buffer exited exactly once (q)
no full-rewrite cursor-home (\x1b[H) in the session (q)
redraws position each written row individually (differential path)
bare concertino (no subcommand) exits 0 on q
bare concertino renders the live window (same as concertino watch)
exits 0 on q (echo, trailing newline)
no \x1b[2J anywhere in the session (echo q)
alternate buffer entered exactly once (echo q)
alternate buffer exited exactly once (echo q)
exits 0 on immediate EOF (< /dev/null)
no \x1b[2J anywhere in the session (EOF)
alternate buffer entered exactly once (EOF)
alternate buffer exited exactly once (EOF)
exits 0 after enter (attach attempt) + q
no \x1b[2J anywhere in the session (attach)
alternate buffer entered twice (startup + post-attach)
alternate buffer exited twice (pre-attach + quit)
exits 0 after l + esc + q
l opens the drill-down
the drill-down reports the uninstrumented run honestly
esc returns to the fleet (SMOKE-1 renders again)
exits 0 after N + esc + q (no key)
the gate failure explains itself (LINEAR_API_KEY) rather than showing nothing
exits 0 after N + esc + q (cold cache, key present)
a cold cache renders 'press r to fetch' with no network and no prior fetch
exits 0 after N + attempted select + select-all + esc + q
the already-running ticket shows ▲ running in the launch pad
refuses to select a ticket already showing ▲ running (space and 'a' both no-op)
exits 0 after launching a 2-ticket sequential batch and confirming quit
the active queue is shown persistently in the fleet footer (1 running, 1 queued)
q with a live queue warns before quitting, rather than discarding it silently
the confirmed quit still reports what was abandoned, not silent
exits 0 after N + Tab + P + esc + q
P actually reorders the tickets pane — Urgent (CON-42) renders ahead of None (CON-41) after the real keypress
exits 0 after n + ticket + enter
n spawned a tmux window named for the ticket
survives a failed launch
reports the failed launch on the prompt
exits 0 after a shell-injection payload as the ticket
rejects the $(touch ...) payload without executing it
reports the ticket-draft provider gate on the prompt
exits 0 after l+k+y+q (confirmed kill)
k+y kills the confirmed window
exits 0 after l+r+y+q (refused restart)
restart on a non-ticket-shaped window leaves it alive rather than destroying it
the refusal is reported on screen, not swallowed
dashboard exits 0 after the failed submit
typed reply text survives a failed (non-answered) write
the write error is surfaced on screen
no escalation.answered was logged (write never succeeded)
```

## `test/session.test.js` (27), file deleted

Dashboard tmux sessions. Removed.

```text
ensure is idempotent
the placeholder window is hidden from listWindows
spawn creates a live window named for the ticket
listWindows reports tmux's own last-activity timestamp
capture returns the pane contents
captureFull returns the full pane history for a live window
captureFull of an unknown/unaddressable ticket is empty, not an error
a finished window stays listed but not alive
kill removes the window
kill of an absent window does not throw
capture of an unknown window is empty, not an error
listWindows on a nonexistent session is empty
spawn refuses a dotted ticket before any window is created
capture, kill and attach also refuse a ticket containing `:` or `.`
spawn cleans up a pre-existing orphaned window under the same name
spawn injects env into the window process
spawn quotes env values with spaces and single quotes intact
spawn refuses an unsafe env NAME outright
spawn with an empty env map behaves exactly like no env
spawn writes a run.spawn event to <root>/.concertino/runs/<ticket>/events.jsonl
killTarget kills the given window by session:window_id
killTarget of an absent window:id does not throw
attachTarget spawns tmux attach against the given session:window_id
writeOverrideEvent appends a run.override event to events.jsonl
writeOverrideEvent appends to an existing log without touching prior lines
writeOverrideEvent never throws — an unwritable root is swallowed
a session created without a root writes nothing on spawn
```

## `test/sessions.test.js` (31), file deleted

Dashboard sessions screen. Removed.

```text
renderSessions shows "discovering..." before the first discovery pass
renderSessions shows an explicit empty state when discovery found nothing
a managed row shows its ticket id, not "freelance"
a freelance row shows "freelance", not a ticket id
a freelance row with a near-ticket hint shows it as display-only context
a freelance row with no tmux location is shown as not attachable
a freelance row with a known tmux location offers attach in the footer hints
a managed row always offers attach in the footer hints
every row (managed or freelance) offers the kill hint
a managed row's kill confirmation reads state.drillConfirm as the gate and state.sessionsConfirmTicket as the target
a managed confirm is NOT shown from drillConfirm alone — sessionsConfirmTicket must also be set
a managed row's confirm still shows the originally-confirmed ticket after a refresh reorders sessionsData
a freelance row's kill confirmation reads state.sessionsKillConfirm, not drillConfirm
a freelance row's confirm label reads the captured pid, not the currently-selected row's pid
a failed kill/attach notice is rendered
Escape backs out to the fleet
r triggers a manual refresh
arrow keys move the cursor; bare j/k do not (k is reserved for kill)
Enter on a managed row attaches via the existing generic "attach" action
Enter on a tmux-backed freelance row dispatches attach-session
Enter on a non-tmux freelance row is a no-op
k on a managed row opens the sessions-local open-managed-kill-confirm, carrying the ticket captured at k-press time
y while a managed row is confirming dispatches kill-session-managed with the CAPTURED ticket, not the drill-down's kill-confirmed
any other key while a managed row is confirming cancels via the sessions-local action
y still targets the originally-confirmed ticket after a refresh reorders sessionsData underneath the confirm
k on a DIFFERENT managed row while nothing is confirming still resolves from the currently-selected row (no confirm is open yet)
k on a freelance row opens the sessions-local kill-session-confirm, carrying its tmux target
y while a freelance row is confirming dispatches kill-session-confirmed
any other key while a freelance row is confirming cancels via the sessions-local action
handleKey on an empty session list is a no-op for row-scoped keys
render/routeHandleKey are the uniform (state, opts) / (key, state) seam
```

## `test/settings.test.js` (37), file deleted

Dashboard settings screen. Removed.

```text
buildFieldMeta resolves $ref-behind sections (models/modelTiers/devServers) to real leaf fields
buildFieldMeta enumerates speeds from the config instance, not the schema
buildFieldMeta synthesizes a single "default" speed when speeds is absent entirely
project/dashboard/budgets/agentMerge/commitTrailer leaf fields are editable
every scalar leaf is editable regardless of which section it lives in
arrays get an editor matched to their element type
only arrays of multi-field records stay read-only
an explicitly-set field is not flagged as defaulted
an unset field with a schema default shows that default, flagged as defaulted
formatValue renders arrays of scalars, objects, and array-of-object counts distinctly
renderSettings shows a description, current value, and type/enum for a representative field in every section
an enum field shows its allowed values
an unset field visibly shows "(default)"
a read-only field says WHY it has no editor, naming the file to edit
an editable field says when the edit will actually take effect
the footer always shows both esc discard and S save
the footer hints p presets
p (no prompt/chooser open) opens the PRESETS screen
Enter on a boolean field toggles it (settings-toggle-field), not a text prompt
Enter on an enum field cycles it (settings-cycle-field)
Enter on a free-text field opens a seeded prompt (settings-open-field-prompt)
Enter on a read-only field is a no-op
Escape with no prompt open discards and returns to the fleet
Escape while a field prompt is open only cancels the field edit
typing and Enter inside a field prompt produce prompt-type/commit actions
S triggers save (only when no prompt is open)
j/k move the section cursor while focus is sections; tab/l/Enter moves focus to fields
j/k move the field cursor while focus is fields; h/tab moves focus back to sections
Enter on an enum-list opens a chooser pre-ticked from the current value
space toggles membership and Enter writes it in SCHEMA order, not toggle order
the chooser can produce an empty list, and Escape discards it entirely
the chooser cursor is clamped to the option list
a scalar-list seeds as comma-separated text and commits back as an array
an integer scalar-list coerces its elements to numbers
a nested per-role model is editable like any other string
the chooser owns every keystroke while open, and advertises its own keys
open-presets delegates to controllers/presets.js's openPresets and sets mode = presets
```

## `test/store-targets.test.js` (2)

Multi-part answer files the dashboard wrote. Removed.

```text
sub-answers of an older raise go to answers/<id>.json and are read back from there
a sub-answer for a superseded raise is refused without allowOlder
```

## `test/store.test.js` (4)

The dashboard's cached log reading. Removed.

```text
readAll(root, cache): unchanged file returns the SAME events array on a second call (no re-parse)
readAll(root, cache): appended complete lines are picked up incrementally, in order, with correct malformed accounting
readAll(root, cache): a truncated/rewritten file is read fresh, without throwing
readAll(root, cache): a ticket removed from disk is absent from the next read and its cache entry is evicted
```

## `test/textwrap.test.js` (5), file deleted

Dashboard text wrapping. Removed.

```text
wrap keeps lines within budget
wrap preserves blank lines between paragraphs
wrap enforces a floor of 10 columns even for a narrower width
a single word longer than the width is still emitted whole, not split
empty or missing text wraps to a single blank line, not an error
```

## `test/ticket-provider.test.js` (17)

Launch-pad dispatch by provider. Removed; `kindFor` cases are rewritten.

```text
launchPadStatus dispatches to linear
launchPadStatus dispatches to local, which needs no api key
teamKeyFromConfig honours LINEAR_TEAM_KEY under linear but not under local
teamNotFoundMessage dispatches on kind
stateTypesFromConfig is shared — the backlog dial means the same thing
resolveTeam takes an object arg and reaches local
createTicket under local rejects rather than throwing a TypeError
an unknown kind fails loudly rather than silently behaving like linear
the unresolvable-kind message reads as a provider gate and names the configured kind
the gate message fits the launch pad's own truncation budget for a short kind, and is actually truncated for a long one
local.fetchTickets is what the resolver reaches for under local
kindFor and moduleFor treat prototype-chain kinds as unknown, never as inherited Object.prototype members
a raw, un-normalised "manual" config resolves to the local module
a raw "manual" config passes local's own launch pad gate
teamKey is required only where it is load-bearing
the resolver dispatches through the resolved module, never a hardcoded local.*
both fetchTickets branches are awaitable, including the synchronous local one
```

## `test/ticket-text.test.js` (9)

`resolve`, the drill-down's ticket text with its cache fallback. Removed; the parsing cases are rewritten.

```text
the persisted ticket.md is preferred over a matching cache entry
the cache is used when no persisted file exists
returns null when neither the persisted file nor the cache has the ticket
never throws even with a missing/empty cache argument
a first line that does not match the \# heading shape at all uses the raw line as title, not the cache
an unreadable/missing ticket.md falls back to the cache
an empty/whitespace-only persisted file falls back to the cache rather than an empty title
an empty persisted file with no cache entry either returns null
resolves a ticket.md persisted by the real persist-evidence.sh at its actual (nested) destination
```

## `test/ticketDetail.test.js` (12), file deleted

Dashboard ticket detail. Removed.

```text
empty description renders an explicit "(no description)" message, not a blank region
a whitespace-only description is treated as empty
a real description is wrapped into the content lines
no comments renders "(no comments)"
normal comments render author and body
a truncated comment thread stays visible, not silently shortened
an untruncated thread carries no "showing N of M" hint
a missing ticket does not throw
wrap keeps lines within budget
the DESCRIPTION header is prefixed with the description icon
the COMMENTS header, including its (N) count suffix, is prefixed with the comments icon
a zero-comment COMMENTS header (no count suffix) still carries the comments icon
```

## `test/ticketdraft.test.js` (22), file deleted

Dashboard ticket draft screen. Removed.

```text
renders all three fields
an empty field renders as (empty) rather than a blank line indistinguishable from a wrapped one
a null draft renders a safe fallback rather than throwing
the overview footer advertises edit/confirm/abandon
editing a field shows the active field marker and its own footer
editing a multi-line field advertises the newline hint; title (single-line) does not
an inline error is shown, and creating shows a busy indicator
t/d/a open the corresponding field for editing
c confirms the draft
escape abandons the draft from the overview
an unbound key at the overview is a no-op
no draft in state: escape still returns to the fleet, everything else is a no-op
nothing is bound while creating — the busy overview does not accept t/d/a/c/esc
typing appends to the field buffer
backspace removes a character from the field buffer
enter on the single-line title field commits it
enter on a multi-line field (description/acceptanceCriteria) inserts a newline instead of committing
escape while editing commits the field rather than discarding it — fields are persistent, not an ephemeral reply
a letter that would otherwise open a different field (t/d/a) types into the currently open field instead
an arrow key (multi-byte escape sequence) while editing is ignored, not typed literally
render(state, opts) reads state.ticketDraft
routeHandleKey(key, state) reads state.ticketDraft
```

## `test/tickets-local.test.js` (19)

The launch pad's local-ticket list and strict parser. Removed or rewritten onto the parser `fleet --tickets` uses, which shows an unknown state as written.

```text
an absent epic leaves epicId null so deriveEpics buckets it as unassigned
all five states parse
an unknown state is malformed
a filename stem that is not a canonical ticket id is rejected, not listed
a non-conforming stem counts as unreadable, so the launch pad reports it
a non-conforming stem never reaches fetchTickets' results
a missing tickets/ directory is not an error
an empty tickets/ directory is distinguishable from a missing one
one malformed file is skipped and counted; the rest still load
non-markdown files are ignored entirely, not counted as unreadable
fetchTickets filters to the open states and sorts numerically
fetchTickets derives epics, unassigned last
the launch pad needs only launchPad.enabled and kind local — no api key
the launch pad is off when launchPad.enabled is not true
teamKeyFromConfig ignores LINEAR_TEAM_KEY, which is meaningless here
teamKeyFromConfig falls back to the idExample prefix
resolveTeam reports whether tickets/ exists
the not-found message tells you to create a ticket, not to check a team key
createTicket rejects — TUI authoring is a later ticket
```

## `test/ticketview.test.js` (29), file deleted

Dashboard ticket view. Removed.

```text
renders identifier, title and meta line
renders the ticket url
renders the full description, wrapped
an empty description says so rather than an empty section
a ticket with no comments shows "(no comments)"
a ticket with comments renders each author and body
a truncated comment thread says how many are shown out of how many
an untruncated thread shows no "showing N of M" hint
a ticket title carrying an OSC (window-title) sequence is neutralised, not passed through
a ticket description carrying a cursor-movement CSI is neutralised
a comment body carrying a hostile escape is neutralised
a missing ticket renders safely rather than throwing
esc backs out to the launch pad
an unbound key is a no-op
render(state, opts) looks the ticket up by identifier in the cache
findTicket returns null for an identifier not in the cache
no rendered line exceeds opts.cols even with a long description and comments
a short ticket description with no rows budget (unbounded) is unaffected by this change
with a finite rows budget, a short ticket now grows the box to fill it, footer as the last line
growth never exceeds the reserved-last-row budget across a range of realistic terminal heights
computeViewportRows reserves the box border rows, not just the surrounding chrome
a description longer than one screen is now scrollable instead of overflowing off-screen
computeViewportRows is unbounded when rows is absent/0
computeViewportRows reserves one extra row when the ticket carries a URL, leaving one fewer for the box
the top bar's reserved row shrinks the ticket viewport by exactly one row
routeHandleKey still dispatches back-to-launchpad on esc, taking priority over scroll handling
routeHandleKey returns a clamped ticketview-scroll action for a scroll key
routeHandleKey clamps at the document's end rather than overscrolling
routeHandleKey is a no-op for an unbound key
```

## `test/token-metrics.test.js` (3)

Token figures in the METRICS panel. Removed; the `report tokens` half is rewritten.

```text
METRICS shows the rows in the expanded tier only, four kinds each
the token rows never take the escalation list's space or overflow the column
an unattributed role agent makes only the tickets it ran during unknown, in the report and METRICS
```

## `test/topbar.test.js` (6), file deleted

Dashboard top bar. Removed.

```text
names the project and screen
counts runs and needs-you separately
omits the needs-you clause entirely when nothing needs attention
names an active queue, omits the clause when there is none
an empty fleet still names the project and screen
stays within cols at a narrow width
```

## `test/validate.test.js` (4)

The launch-pad team-key warning. Removed.

```text
launch pad enabled, teamKey absent — validate warns and names ticketProvider.teamKey
launch pad enabled, teamKey present — validate does not warn
launch pad disabled (absent), teamKey absent — validate does not warn (the fetch path is unreachable)
launch pad explicitly disabled, teamKey absent — validate does not warn
```

## `test/verdict-repeats.test.js` (2)

Verdict rates in the METRICS panel. Removed.

```text
metrics: a repeat is not counted in the verdict rate
metrics: a verdict without a ref is still counted every time
```

## `test/verified-flow-roles.test.js` (1)

The cleanup switch in the orchestrator role. Rewritten: no teardown call sets it.

```text
a leftover suggestion is raised before cleanup, and cleanup asks nothing
```

## `test/verified-flow-strays.test.js` (1)

A ruling over a dashboard answer file. Rewritten.

```text
a ruling can follow a stray answer, over the answer file the dashboard left
```

## `test/verified-flow.test.js` (10)

`concertino answer`, dashboard answers and the waiting modes in the verified-answer flow. Removed or rewritten.

```text
a form holding both kinds points only the unstamped one to the current path
concertino answer refuses a form question and records nothing
with several open, a form question is listed with the form, not a command that refuses
a dashboard answer is logged with its channel and no source
an answer already in the log is picked up without a second event
a command answer waits for the command's event, for 30 seconds
a multi-part command answer waits the same way
the deadline takes a stored command answer and writes no timeout
the deadline writes no timeout over a logged answer
a killed waiter records a stored command answer, not a timeout
```

## `test/watch-lock.test.js` (7), file deleted

The watch lock. Removed.

```text
acquire on a clean repo succeeds and writes the lock
acquire against a LIVE holder refuses and names it
acquire over a DEAD holder takes the lock (crash recovery)
a torn lock file is treated as absent, never a wedge
heartbeat refreshes heartbeatAt but preserves startedAt
release removes only a lock we still own
re-acquire by the SAME pid is idempotent (restart within one process)
```

## `test/watch.test.js` (126), file deleted

The dashboard loop. Removed.

```text
buildFrame never emits a full-screen clear (\\x1b[2J)
buildFrame positions the cursor instead of clearing
buildFrame treats an omitted prevLines as an empty previous frame
buildFrame pads every line to the requested column width
buildFrame reports the lines it padded from
a coloured (ANSI-wrapped) line is padded by VISIBLE width, not raw length
an uncoloured line reaching the exact column width needs no padding
a shrinking frame blanks every leftover row from the taller previous frame
a frame that grows writes each new row via its own cursor placement
an entirely unchanged frame writes no bytes at all
a single changed row writes only that row, plus the cursor-park write
a frame taller than the terminal falls back to the full newline-flow rewrite
a back-within-bounds frame resumes per-row diffing against the truncated tail
a sentinel-invalidated cache repaints every row AND still blanks the shrunk tail
buildFrame does not write a phantom trailing blank row for a trailing-newline-terminated input
buildFrame strips exactly one trailing newline, preserving genuine blank content lines
the lines cached for the next tick carry no phantom trailing row
the alternate-screen constants are the standard enter/exit pair
the mouse-reporting constants are the standard SGR enable/disable pair
CON-112 task 2.2: splitKeys already yields a full SGR mouse sequence as a single token
CON-112 task 2.3: parseMouseClick recognizes a left-button press and returns its 1-based {row, col}
CON-112 task 2.3: parseMouseClick returns null for a release event (only press is handled this pass)
CON-112 task 2.3: parseMouseClick returns null for a non-mouse CSI sequence (falls through to keypress handling)
attachAndRestore runs restore() on a normal return, and returns fn()'s value
attachAndRestore runs restore() even when fn() throws, and rethrows
idleMsFromActivity reflects a later activity timestamp immediately, not only on the first call
idleMsFromActivity tracks activity, never pane content, since content is not and cannot be an input
idleMsFromActivity survives a restart: a fresh process's very first call returns the full elapsed time, not zero
idleMsFromActivity falls back to 0 when activity is null (no tmux timestamp yet)
a run with no escalation at all is excluded
a run with a stale escalation is excluded
a run with a live escalation is included
several live escalations sort oldest-raisedAt-first
an empty or missing runs list is handled safely
reap.reapFinished runs once per draw(), against the runs snapshot reduce() just produced
resolveModelsForPlan invokes resolve-speed.sh with the given speed and parses its stdout
resolveModelsForPlan returns null (never throws) when the script is missing
resolveModelsForPlan returns null (never throws) when the script exits non-zero
resolveModelsForPlan returns null (never throws) on malformed JSON output
sessionsAutoRefreshDue is false on every tick while mode is fleet
sessionsAutoRefreshDue is true only on every 3rd tick while mode is sessions
sessionsAutoRefreshDue is false for any other mode, even on a multiple-of-3 tick
v opens the sessions screen from the fleet, populated with a fresh discovery pass; Escape returns to the fleet
ticket-text.resolve runs once per draw() while mode is drilldown, and not otherwise
CHANGES: a worktree with real changes shows the diff-stat on screen; a removed worktree degrades honestly on the very next poll
repeated j past the visible window scrolls the fleet view and keeps the marker on the right run
scrolling back up with k brings a short RUNNING section back into view when the selection reaches it
a digit press jumps directly to a scrolled-past section and scrolls it back into view
'/' + typing + enter jumps directly to a scrolled-past section's matching row, like a digit press does
esc cancels the search prompt with no state change — selected/scrollOffset/focus are exactly as before `/` was pressed
enter with no match leaves the search prompt open, value unchanged — a no-op, not a cancel
jumping into QUEUED focus, moving the cursor, and exiting leaves the run selection completely unchanged
a mouse click on a run row while QUEUED-focused clears S.multiSelect.queued, not just S.focus
force-start: f opens a confirmation, any key cancels, y actually starts the ticket and persists the queue
Clear Queue: C opens a confirmation, any key cancels, y drops pending and persists (or removes) the queue
every frame begins with the persistent top bar naming the project and current screen
a rows-only resize repaints every row AND blanks the taller pre-resize frame's trailing rows
the first redraw after returning from attach repaints every row
CON-112: mouse reporting is entered once at startup and exited once at quit
CON-112: mouse reporting is suspended before an attach and restored after, paired with the alt-screen
CON-112: mouse reporting is restored even when the attach itself THROWS
CON-112: a left-click on a rendered run row selects that run, via the same jump action digit-jump uses
CON-112: a click outside any rendered run row is a no-op — selection and rendering are unchanged
CON-112: an unrecognized mouse sequence (a release event) falls through as a harmless no-op keypress
CON-112: a click is a no-op outside fleet mode (S.fleetRowMap is null)
CON-112 task 1.7: quit() removes the uncaughtException handler — no leaked listener across watch() calls
CON-112 task 1.5/1.7: an uncaught exception restores the FULL terminal state (raw mode, alt-screen, mouse mode, cursor) exactly once, surfaces the error, and exits — a second exception cannot double-write
the first redraw after an attach that THREW also repaints every row
CON-107: open a resolved historical entry, Escape, then open a still-live one — the live screen shows the live question, never the stale historical one; the historical view itself survives several polls
CON-216: a newer multi-part raise lands, one poll later the wizard shows its first step
quickstart-add with no active queue creates a single-ticket maxConcurrent:1 queue using the default launch command
a second quickstart-add onto an already-active queue appends via enqueueOne, preserving that queue's own maxConcurrent/launchCommand — and never re-adds the same ticket
an already-queued ticket never appears in the QUICK START list at all — the widget cannot even offer it for re-adding
an out-of-bounds quickstart-add index (empty eligible list) is a no-op that leaves queueState unchanged
t on the QUICK START-focused ticket opens the ticket detail view (view-ticket-quickstart), populating the cache even though the launch pad was never opened
t on a QUICK START focus whose eligible list shrank out from under it (focused index no longer resolves) is a no-op
t on a QUEUED-focused ticket opens the ticket detail view (view-ticket), and esc returns to the fleet view
the launch pad's own ↵ -> open-ticketview -> esc still returns to the launch pad, unaffected by the new fleet-originated entry points
alternating entry points each return correctly — launch pad, then fleet, in the same session
the eligible list excludes a ticket that already has a live run, not just an already-queued one
t on a RUNNING row opens the ticket detail view (view-ticket), and esc returns to the fleet view
t on a DONE row opens the ticket detail view (view-ticket), and esc returns to the fleet view
opening the launch pad with no ticketProvider configured at all renders a gate message, not a crash
a typo'd ticketProvider.kind renders its own message instead of throwing
ticketProvider.kind "github" — accepted by concertino validate, but with no resolver module — renders a message instead of crashing the dashboard
a persisted team-not-found cache row together with an unresolvable ticketProvider.kind renders a gate message, not a crash
add-to-queue (q) with no active queue creates a single-ticket maxConcurrent:1 queue, keyed by the ticket's identifier string
a second add-to-queue (q) onto an already-active queue appends via enqueueOne, preserving that queue's own maxConcurrent/launchCommand — and never re-adds the same ticket
add-to-queue (q) on an already-`▲ running` ticket is a no-op — the same refusal isSelectable already applies to selection
add-to-queue (q) on an already-`⏳ queued` ticket is a no-op — it is not appended a second time
a ticket that becomes queued (via q) before L is pressed is excluded from the launch plan, and confirming never duplicates it into a second queue entry
a local project opens the launch pad already refreshed, with no r keypress
an unreadable local ticket file is surfaced in lp.error, not silently dropped from the board
a minimal local config — kind only, no teamKey — lists its tickets with no error
a project still configured "manual" gets the local launch pad it was promised
a real team with zero open tickets resolves the team and writes an empty-but-real cache, no error
a team key that matches no team resolves found:false and never writes a stray success
a non-empty fetch never triggers a team-resolution lookup
a stale team-not-found cache renders the error on a fresh process, before any refresh
a stale confirmed-empty-team cache renders the header message, not an error, on a fresh process
a cold cache performs no ticket fetch and no team-resolution lookup until r is pressed
CON-21: free text opens the draft flow; confirming creates the ticket, composes the body, and launches it
CON-21: a non-Linear provider shows the gated message inline and never starts drafting
CON-44: the local provider gets its own drafting message, pointing at the markdown file
CON-93: a manual-configured project (the deprecated local alias) gets the same local-specific message as local
CON-21: a creation failure keeps the draft screen open with the edited content and shows an inline error — no run is launched
CON-21: abandoning the draft-review screen creates nothing and returns to the fleet
CON-21: cancelling while drafting kills the in-flight child process and returns to the fleet with no draft screen opened
the scrollOffset re-clamp forwards every tail-lengthening opt to gridModeEligible, keeping its grid-mode decision in sync with what renderFleet actually renders (final-fix 2 regression)
scrollToShow forwards every tail-lengthening opt (including forceStartConfirm/clearQueueConfirm/compareSelection) to gridModeEligible (final-fix 2 regression)
the scrollOffset re-clamp's heightOpts carries bulkConfirm/bulkResult (mirrors the markDoneConfirm/forceStartConfirm fields already there)
pressing j while S.bulkResult is set both clears the result list AND moves the cursor, in the same keypress (tasks.md 9.5)
CON-57: s opens the settings screen from the fleet
CON-57: toggling a boolean field and saving writes the change to concertino.config.json
CON-57: Escape with no save leaves concertino.config.json byte-unchanged
CON-57: an invalid edit (non-numeric budgets.executionCycles) is rejected on save and the file is left untouched
CON-57: a below-minimum dashboard value is rejected on save and the file is left untouched
CON-57: clearing a required field (project.name) is rejected on save, inline error shown, file untouched
openInBrowser succeeds silently when xdg-open exits 0
openInBrowser throws when xdg-open exits non-zero
openInBrowser throws when xdg-open is not on PATH at all
CON-55: Enter on the pr entry opens the browser and leaves the dashboard on the drill-down (not docview)
CON-55: Enter on the pr entry shows a visible notice (not a crash) when xdg-open fails
CON-55: Enter on the pr entry shows a visible notice when xdg-open is missing entirely
CON-55: Enter on a file-based evidence entry still opens docview, unaffected by the pr entry also being present
watch() refuses to start when a live dashboard already owns the repo
```

## `test/widgets/confirm.test.js` (4), file deleted

Dashboard widget. Removed.

```text
confirmLines returns exactly two lines
confirmLines indents the warning line by two spaces, unmodified otherwise
confirmLines wraps the confirm hint in f.dim with a two-space indent
confirmLines is pure: called twice with the same arguments returns the same two lines
```

## `test/widgets/empty.test.js` (4), file deleted

Dashboard widget. Removed.

```text
an empty-state message renders dim-styled
an empty-state message preserves its own leading indent verbatim
an empty-state message can carry an icon prefix
with no icon, the message text is unmodified other than the dim wrap
```

## `test/widgets/footer.test.js` (3), file deleted

Dashboard widget. Removed.

```text
rows equals the returned lines array length
rows equals the returned lines array length when hints wrap onto multiple lines
footer delegates to f.hintLines unchanged
```

## `test/widgets/header.test.js` (4), file deleted

Dashboard widget. Removed.

```text
sectionHeader composes an existing icon with its label
omitting the icon returns the label unchanged
a colour wraps the composed icon+label text
a colour still wraps the label when no icon is given
```

## `test/widgets/textinput.test.js` (6), file deleted

Dashboard widget. Removed.

```text
inputLines with no error renders exactly one line
inputLines with a truthy error renders exactly two lines
the input line matches the shared shape: two-space indent, bold label, dim separator, truncated value, cursor
the input line truncates the value to cols - 14 visible columns
the error line is two-space indented and red, truncated to cols - 4
a falsy error renders no error line
```

## Same case, only a number in the name changed (3)

```text
test/scripts/rendered-copy.test.sh: 1.2 sync created 97 files (sanity: a real render)  ->  1.2 sync created 96 files (sanity: a real render)
test/scripts/selftest.test.sh: helio example renders: rendered 97 files, 7 prompt files and 26 var uses checked  ->  helio example renders: rendered 96 files, 7 prompt files and 26 var uses checked
test/scripts/tmp-leak-guard.test.sh: no file under test/ (250 files) makes a folder around TMPDIR  ->  no file under test/ (187 files) makes a folder around TMPDIR
```
