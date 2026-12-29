# Checklist

A [Pi Roam](https://pi.dev) plugin: a short todo list the agent keeps current while it works, drawn **inline in the
conversation** — the step under way spinning, finished steps checked, what is left still to do.

Inspired by [Claude Code's task-tracking tools](https://code.claude.com/docs/en/agent-sdk/todo-tracking), which keep a
live todo list as Claude works.

![A finished checklist with three steps checked and one skipped step struck through](docs/checklist-skipped.png)

The agent sets the list with its `checklist__plan__update` tool when it starts work of several steps, and calls it
again as each step starts or finishes. The newest call's card is the full list, live; an older update folds to its line
on the run and draws no second copy.

## Install

On your Pi's **Plugins** page choose **Add plugin**, or run:

```sh
pi-roam plugin install git:github.com/utsengar/pi-roam-checklist
```

Needs Pi Roam 1.10 or newer, with the built-in transcript plugin (`pi.transcript`, on by default).

## How it works

- **Whole-list updates** use `checklist__plan__update({ steps: [{ text, status, activeForm? }] })`, where `status` is
  `pending`, `active` (the step being worked on now), `done` or `skipped`. Every call replaces the whole list, so it
  always says where every step stands.
- **No step disappears unseen.** A step the agent won't do stays, struck through, and is counted apart
  (`2 of 2 done · 1 skipped`). An update that leaves out any step, done ones too, is refused. Steps are matched by
  their text, so a reworded step counts as left out. The rule holds within one request; after your next message the
  agent may start a fresh list.
- **The list is the main agent's.** Subagents can read it, not write it.
- **Active wording** follows Claude Code's `activeForm`: an optional present-tense label such as `Reading the code`
  appears only while the step is active; pending and done steps show `text`.
- **Readback** uses `checklist__plan__list()` to return the current steps, revision, and progress. Before the first
  update it returns an empty list at revision 0.
- **The checklist lives in the session** as a thing of kind `checklist.plan` (steps and a revision), so it survives a
  reload and opens as its own read-only view. Each update bumps its revision.
- **The inline card** draws the checklist as it is now, for the call that set the latest revision. While the plan is
  gone (or not readable) it falls back to the steps the call itself kept.
- **The active step** ticks with Pi's working mark (`WorkingMark`), the same sign the transcript uses for an agent at
  work.
- **A quiet reminder keeps the list current.** When the list still has an active or pending step and 6 tool calls have
  passed since the newest update (and after each further 6, at most 2 per request), the next tool result ends with a
  short diagnostic: `checklist: the list has not been updated for 6 tool calls — "Read the code" is still active.`
  It names the step under way (or the pending steps and that none is active) and asks for
  `checklist__plan__update` with the whole list. It is a diagnostic, never a block — the call still succeeds — and it
  stays quiet when every step is done or skipped, on the update call itself, and in a request with no update.

## Claude Code parity

The plugin mirrors the core task-list experience rather than the full task-management API:

| Claude Code | Checklist |
| --- | --- |
| `pending`, `in_progress`, `completed`, `deleted` | `pending`, `active`, `done`, `skipped`; no deleting within a request |
| `subject` and `activeForm` | `text` and optional `activeForm` |
| `TaskList` readback | `checklist__plan__list` |
| `TaskCreate` and `TaskUpdate` | `checklist__plan__update` creates and replaces the session list |
| Tasks persist across resume and compaction | The session thing persists across reloads and can be read back |
| Live progress display | The newest inline card renders the latest revision live |

Stable per-task IDs and patching, descriptions, dependencies, owners, metadata, and named cross-session lists are
intentionally out of scope. The checklist is a short, session-local progress display.

## Related

- [To do](https://github.com/damtzi/pi-roam-todo): a sidebar list for quick notes, grouped by day, that can start new
  sessions.
- [Tasks](https://github.com/monk3yd/pi-roam-tasks): persistent task lists beside the conversation, with notes,
  filters, and one-click agent delegation.

Both use a separate sidebar or pane. Checklist is for live agent progress **inside the conversation**.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
```

The plugin lives in `plugins/checklist/`; the repository root holds the dev tooling and scripts.

## License

[MIT](LICENSE)
