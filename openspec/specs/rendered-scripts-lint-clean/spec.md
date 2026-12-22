# rendered-scripts-lint-clean Specification

## Purpose
Keeps the JavaScript that concertino renders into a consuming repository from failing that repository's own recommended-rules lint.

## Requirements

### Requirement: Rendered JavaScript has no recommended-rule violations
Every `.js`, `.cjs` and `.mjs` file that `concertino sync` renders SHALL contain no unused binding, no control character in a regular expression literal and no useless escape that ESLint's recommended rules reject.

#### Scenario: A consuming repo lints after a sync
- **WHEN** a repository whose config applies ESLint recommended rules to `.js`/`.cjs` files runs `eslint . --max-warnings=0` after a sync
- **THEN** no finding is reported in a rendered file

#### Scenario: An unused binding is brought back
- **WHEN** a script that sync renders declares a binding it never uses, including a catch parameter whose name starts with `_`
- **THEN** `npm test` fails and names the rendered file, line and binding
