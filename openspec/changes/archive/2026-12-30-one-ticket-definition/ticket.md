# CON-332: One ticket definition in concertino, outcome first

## Description

Every project using concertino gets the same ticket definition, and agents file follow-ups in it.

**Why:** Of 82 helio tickets read, 57 carry facts that go stale and 37 leave a decision open. The goal is usually clear (68 of 82), so this adjusts the format and does not start over. The definition lives only in helio today.

## Done when

- The definition is in concertino core and `sync` renders it as a command. It covers the first line, Why, Done when, Must not, Decide, Surfaces, Check, and Agent notes, with one example for a feature, a bug and mechanical work.
- It keeps the duplicate check, no questions for a clear ticket, owner-confirmed epic breakdowns, origin rules, priority rules and the read-back.
- It says that a ruling which changes scope edits the body, and that the approach in the notes is never binding.
- The orchestrator's follow-up filing and section 17 of the fleet-driver skill point to it instead of restating it.
- The planning step treats Done when and Must not as binding, and nothing else.

## Must not

- Drop `origin_kind` and `origin_ticket`. Reports read them.
- Rewrite existing tickets.

**Decide:** none
**Surfaces:** none

## Agent notes (as of 8af5024, may be stale)

Design: `docs/superpowers/specs/2026-12-28-ticket-format-design.md`. Source: `.claude/commands/linear-create-ticket.md` in helio, which names Linear tools that no longer exist (CON-324). CON-326 and its children use the new format.

## Driver constraints (claims to verify)

- `concertino ticket check` is CON-336: write the definition so that a script can check it (fixed part names, `none` as a value); build no checker.
- The repository is public: no helio ticket text, feature names or people; invent the examples. Helio is read only; helio's placement and project rules stay in helio.
- The definition reads right for Linear, GitHub issues and local ticket files, with or without `followUpPolicy`, labels and parked rules.
- A project adds its own rules through the closest existing mechanism; no second one.
- `sync` must not silently overwrite a hand-written command of the same name.
- The follow-up rules scripts and the agent guard rely on are all kept; list each and where it lives.
- The orchestrator prompt does not get longer; report word count before and after.
- An older ticket with "Acceptance criteria" still has a defined reading.
- No render of the new command for Codex or OpenCode (CON-330 removes them).
