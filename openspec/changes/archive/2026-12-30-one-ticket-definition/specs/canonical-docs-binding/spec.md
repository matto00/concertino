## ADDED Requirements

### Requirement: A canonical doc can bind to the ticket definition
Besides the five roles, `canonicalDocs.bindTo` SHALL accept `ticket`: configuration validation and the published schema SHALL admit it, and `sync` SHALL render the entry into the ticket command. When `claude-code` is not a harness, `validate` SHALL warn that the binding renders nowhere.

#### Scenario: Ticket binding
- **WHEN** an entry has `bindTo: ["ticket"]` on a Claude Code project
- **THEN** validation passes and the ticket command names the document

#### Scenario: No Claude Code harness
- **WHEN** such an entry is validated on a project without `claude-code`
- **THEN** validate warns that it renders nowhere
