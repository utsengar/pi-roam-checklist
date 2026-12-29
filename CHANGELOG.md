# Changelog

## [Unreleased]

### Added

- A soft reminder that keeps the list current: 6 tool calls after the newest update (and after each further 6, at most 2 per request) the next tool result ends with an `[info]` diagnostic naming the active step (`"Read the code" is still active`) or the pending steps (`1 step is still pending and none is active`), and asking for `checklist__plan__update` with the whole list. It only fires while steps are active or pending, never on the update call or a script that set the list, never on a nested call or an error, and never blocks: the call still succeeds. State for it (active step label, pending count) is kept in a conversation document written by the update call; counts come from the conversation's entries (`tally` in `reminder.ts`).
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
