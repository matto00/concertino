## ADDED Requirements

### Requirement: A root file without a slash or extension is declared only by its whole name
A backtick-quoted span that has no `/` and no dotted extension (after a trailing
line annotation is stripped) SHALL count as a declaration only when it stands in a
position where a bare name with an extension would be accepted AND the whole
span, with or without its line annotation, is exactly a path in the prospective
staged file set. Such a span SHALL NOT inherit a directory from an earlier path.

#### Scenario: A declared root file without an extension
- **WHEN** a root `Dockerfile`, `Makefile`, `LICENSE` or `Justfile` is changed or
  deleted and the declaration names it in a declaration position
- **THEN** the guard counts it as declared

#### Scenario: A renamed file
- **WHEN** a file is renamed to an extensionless root name
- **THEN** the new name is checked like any other staged path

#### Scenario: A flag or type name that is not a changed file
- **WHEN** a declaration position holds an inline-code flag or type name that is
  not the whole path of a staged file
- **THEN** it declares nothing

#### Scenario: A bare name after a directory
- **WHEN** an extensionless bare name follows a full path in a comma chain and
  the staged file of that name is inside that path's directory
- **THEN** it does not declare that file

#### Scenario: An undeclared root file
- **WHEN** a changed root file is not named in the declaration, or is named only
  in prose that is not a declaration position, or only inside a longer span
- **THEN** the script refuses and commits nothing

### Requirement: A refusal says why a name in the declaration was not counted
When the guard refuses, it SHALL state for an unexpected file why a matching name
in the declaration did not count, and SHALL name any brace form or glob it found
in the declaration as unsupported. It SHALL NOT expand a brace form or a glob.

#### Scenario: A bare extensionless name for a file in a directory
- **WHEN** `docker/Dockerfile` is unexpected and the declaration names only
  `Dockerfile`
- **THEN** the refusal says such a name counts only as a whole path and asks for
  the full path

#### Scenario: A name inside a longer span
- **WHEN** an unexpected extensionless root file appears only as a word inside a
  longer span
- **THEN** the refusal says the name must stand alone in its backticks

#### Scenario: A brace form or a glob
- **WHEN** the guard refuses and the declaration holds a brace form or a glob
- **THEN** the refusal names that span and says it is not expanded

#### Scenario: No usable declaration
- **WHEN** the guard refuses because the declaration yields no path
- **THEN** it gives the same per-file reasons and brace or glob notice
