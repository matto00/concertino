# Can a hook record the owner's form answers? (CON-327)

Tested 2026-12-29 in a throwaway project, with Claude Code 2.1.358 in the terminal and 2.1.355 in the desktop app.

**Result: go.** Every case below can be told apart from a real answer. It takes the hook payload **and** the transcript:
neither is enough alone.

## What each case leaves behind

"Decision" is `permissionDecision` on the transcript entry that holds the tool result.

| Case | `PostToolUse` fires | Decision | What tells it apart |
| ---- | ------------------- | -------- | ------------------- |
| Owner answers in the terminal: one choice, several, free text | yes | `accept`, `user_temporary` | This is the real answer |
| Owner answers in the desktop app | yes | `accept`, `user_temporary` | Same |
| Owner answers from a phone over Remote Control | yes | `accept`, `user_temporary` | Same. Nothing records that it came from a phone |
| Form closes itself, nothing chosen | yes, `answers` is `{}` | `accept`, `user_temporary` | `afkTimeoutMs` in the response |
| Form closes itself, first of two questions answered | yes, with that one answer | `accept`, `user_temporary` | `afkTimeoutMs` in the response |
| Owner dismisses the form | no | none | `toolDenialKind: user-rejected` |
| A `PreToolUse` hook supplies the answer | yes | `accept`, `hook` | Decision source is `hook` |
| A `PermissionRequest` hook supplies the answer | yes | `accept`, `hook` | Decision source is `hook` |
| The model passes `answers` in its own call | yes, `answers` is `{}` | `accept`, `user_temporary` | The form was still shown and closed itself, so `afkTimeoutMs`. The passed answer was gone |
| A sub-agent tries to ask | not possible | none | Sub-agents do not have the tool |

## What this changes in the design

1. **`accept, user_temporary` does not prove an answer.** A form that closed itself carries it too. `verify` must also
   refuse any result with `afkTimeoutMs`, whatever answers it holds.
2. **The hook cannot rely on `metadata.source`.** In the desktop app, `PostToolUse` arrives without `metadata`. It is
   present in `PreToolUse` with the same `tool_use_id`, and in the transcript. Match a registered ask on the question
   text, and take the source from the `PreToolUse` call with the same id.
3. **The payload alone cannot tell a hook's answer from the owner's.** In the desktop app the two have the same shape.
   Only the transcript names the source.
4. **`PreToolUse` input can hold answers the model made up.** Never record from it.

## Limits

- The self-closing form was tested in the terminal only. The documentation says a session connected to Remote Control waits
  until it is answered, so a form there should not close itself. That was not tested.
- Transcripts were read after the fact. Whether the entry is already written when `PostToolUse` runs was not tested, so the
  hook should not depend on it. `verify` runs later and can.
- An answer sent to the terminal by another program looks the same as typing. The design already accepts that it does not
  stop deliberate forgery.
- `afkTimeoutMs`, `permissionDecision` and `toolDenialKind` are not documented. A Claude Code update can change them, so
  `verify` has to refuse when they are missing, and `doctor` has to check a sample.
- No transcript kept on the test machine from before this test contains `afkTimeoutMs`.
