# Changelog

## [Unreleased]

### Added

- Re-planning with `refine: true` on `checklist__plan__update`: replaces the list even when it leaves steps out (the plan changed, or the list grew too long) and answers the steps left out in `dropped` (`"dropped":["Add tests"]`). Without the flag a drop within a request is still refused, and the refusal now names `refine: true` as the way out. The tool description and instructions mention the flag.
- Long lists fold on the card: more than 6 steps show the first 5 rows plus the active step when it lies further down, with a `+N more steps` button that shows every row and `Show fewer` that folds it back (`fold.ts`, `fold.test.ts`).
- Optional `activeForm` wording for the step under way, matching Claude Code's task-list behavior.
- The `checklist__plan__list` tool for reading the current checklist after a reload or when resuming work.
- A Claude Code parity matrix that distinguishes the core checklist experience from intentionally omitted task-management features.

## [0.1.0]

### Added

- The `checklist.plan` kind: a session's todo list of steps (`pending`, `active`, `done`) and a revision.
- The agent tool `checklist__plan__update`: sets the session's whole checklist; the second call updates the same one.
- The inline card in the conversation: the newest update's checklist, live, with the active step spinning and done
  steps checked; older updates stay a line on the run.
- The checklist's own view.
