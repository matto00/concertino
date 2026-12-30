## MODIFIED Requirements

### Requirement: Doctor checks the hook

`concertino doctor` SHALL check the copy of the plugin that Claude Code uses. It SHALL fail when the hook is missing from
that copy and SHALL warn about any other hook on the same tool. When it cannot tell which copy is used it
SHALL say so and name both. In that case it SHALL report the hook as registered only if both copies register it, SHALL
fail only if both lack it, and otherwise, including when the folder copy cannot be located, SHALL warn.

#### Scenario: Plugin without the hook
- **WHEN** the plugin is read from the installed copy and that copy lacks the hook
- **THEN** doctor exits non-zero, even if a marketplace folder has the hook

#### Scenario: Plugin read from a folder
- **WHEN** `claude plugin list --json` reports `readFromFolder` and that folder registers the hook
- **THEN** doctor reports the hook as registered, whatever the installed copy holds

#### Scenario: Cannot tell
- **WHEN** the marketplace is a local path, `claude` cannot settle which copy is used, and only one copy has the hook
- **THEN** doctor warns, names both directories and does not report the hook as registered

#### Scenario: Cannot tell, both copies have the hook
- **WHEN** doctor cannot tell which copy is used and both register the hook
- **THEN** doctor reports the hook as registered and also says it cannot tell, naming both directories

#### Scenario: Folder copy cannot be located
- **WHEN** doctor cannot tell which copy is used and cannot locate the folder copy
- **THEN** doctor warns and neither reports the hook as registered nor as missing
