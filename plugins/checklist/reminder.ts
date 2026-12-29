// The soft reminder: a checklist that goes un-updated while work runs on gets a quiet note on a tool's result now and
// then — a diagnostic, never a block, so the work goes on. The count is read from the conversation's entries: the tool
// calls since the request's newest update, and the reminders already given.

import { inputAuthor } from "@earendil-works/pi-roam/v1/harness";
import { type Step, UPDATE_TOOL } from "./contract.ts";
import { beginsRequest } from "./request.ts";
import { stepLabel } from "./step-label.ts";

/** How many tool calls after the newest update before the first reminder. */
export const REMIND_AFTER = 6;

/** How many more tool calls before another reminder. */
export const REMIND_EVERY = 6;

/** How many reminders one request gets at most. */
export const MAX_REMINDERS = 2;

/** What every reminder's words start with: how a reminder already in the history is told apart. */
export const REMINDER_START = "checklist: the list has not been updated";

/** Where the list stands, as the reminder reads it: the step under way (its label), and how many steps are pending. */
export type Standing = { readonly active: string | null; readonly pending: number };

/** How far the request got since its newest update: tool calls made, and reminders already given. */
export type Progress = { readonly calls: number; readonly reminders: number };

/** Where a checklist stands: its active step's label (the present-tense one when it has `activeForm`), and its pending count. */
export function standing(steps: readonly Step[]): Standing {
	const active = steps.find((step) => step.status === "active");
	return {
		active: active === undefined ? null : stepLabel(active),
		pending: steps.filter((step) => step.status === "pending").length,
	};
}

/** Whether the list still has something under way to remind about. */
export function underway(state: Standing): boolean {
	return state.active !== null || state.pending > 0;
}

/** Whether a reminder is due at `progress`: `calls` past the newest update, after a cooldown, within the cap. */
export function due(progress: Progress): boolean {
	return progress.reminders < MAX_REMINDERS && progress.calls >= REMIND_AFTER + progress.reminders * REMIND_EVERY;
}

/** A reminder's words: `undefined` when the list has nothing left underway. */
export function reminderText(state: Standing, calls: number): string | undefined {
	if (!underway(state)) return undefined;
	const call = `Call ${UPDATE_TOOL} with the whole list.`;
	if (state.active !== null)
		return (
			`${REMINDER_START} for ${calls} tool calls — "${state.active}" is still active. ` +
			`If it is done, mark it done and the next step active; if you moved on, say so. ${call}`
		);
	const steps = state.pending === 1 ? "1 step is" : `${String(state.pending)} steps are`;
	return `${REMINDER_START} for ${calls} tool calls — ${steps} still pending and none is active. Mark the step you are on active. ${call}`;
}

/** Whether `call` set the checklist: the update tool itself, or a script whose text calls it. */
export function setsChecklist(call: { readonly name?: string; readonly arguments?: unknown }): boolean {
	return call.name === UPDATE_TOOL || JSON.stringify(call.arguments ?? "").includes(UPDATE_TOOL);
}

type Entry = Parameters<typeof inputAuthor>[0] & {
	readonly model?: readonly { readonly role: string; readonly content?: unknown }[];
};
type Page = { readonly items: readonly Entry[]; readonly next?: unknown };
type Block = {
	readonly type: string;
	readonly id?: string;
	readonly name?: string;
	readonly arguments?: unknown;
	readonly text?: string;
};

const blocks = (entry: Entry): readonly Block[] => {
	const content = entry.model?.[0]?.content;
	return Array.isArray(content) ? (content as Block[]) : [];
};

/**
 * Tool calls and reminders since the request's newest checklist update, counting `callId`'s call too: `undefined` when
 * the request has no update, or `callId` is not the last call of its round (so one round reminds once).
 */
export async function tally(callId: string, read: (cursor: never) => Promise<Page>): Promise<Progress | undefined> {
	let cursor: unknown;
	let calls = 0;
	let reminders = 0;
	let round = false;
	for (let page = 0; page < 20; page++) {
		const found = await read(cursor as never);
		for (const entry of found.items) {
			const author = inputAuthor(entry);
			if (author !== undefined && beginsRequest(entry)) return undefined;
			const role = entry.model?.[0]?.role;
			const parts = blocks(entry);
			if (role === "assistant" && !round) {
				const ids = parts.filter((part) => part.type === "toolCall").map((part) => part.id);
				if (ids.includes(callId)) {
					round = true;
					if (ids.at(-1) !== callId) return undefined;
				}
			}
			if (role === "toolResult") {
				if (parts.some((part) => part.text?.includes(REMINDER_START))) reminders++;
				continue;
			}
			if (role !== "assistant") continue;
			for (const part of parts) {
				if (part.type !== "toolCall") continue;
				if (setsChecklist(part)) return { calls, reminders };
				calls++;
			}
		}
		cursor = found.next;
		if (cursor === undefined) break;
	}
	return undefined;
}
