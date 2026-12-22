# rendered-file-markers Specification

## Purpose
Makes every file concertino sync owns say that it is rendered and name its source, so a local edit is not mistaken for a durable fix.

## Requirements

### Requirement: Files owned by sync carry a do-not-edit marker
Every file that `concertino sync` owns outright SHALL carry a marker saying it must not be edited by hand and naming the source it was rendered from, except files on a documented exception list.

#### Scenario: A full sync
- **WHEN** sync renders all supported harnesses into an empty project
- **THEN** every path in the render manifest carries the marker with a source path that exists in concertino, or is a documented exception

#### Scenario: The marker does not change how a file is read
- **WHEN** a marked script is executed or a marked agent or command file is loaded
- **THEN** its shebang is still the first line and its frontmatter still starts at the first byte

### Requirement: An unedited render reads as clean
`concertino doctor` and `concertino diff` SHALL compare rendered files against their marked form.

#### Scenario: Doctor after a sync
- **WHEN** `concertino doctor` runs right after a sync
- **THEN** no copied asset is reported as differing from core

#### Scenario: Doctor after a hand edit
- **WHEN** a rendered script has been edited
- **THEN** `concertino doctor` reports it as differing
