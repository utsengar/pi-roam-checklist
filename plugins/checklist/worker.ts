// The checklist kind on a session's worker: the agents' `update` tool, which sets the session's checklist.
import {
	type Ctx,
	checkValue,
	defineFacet,
	described,
	forbidden,
	idOf,
	obj,
	type PiRoamPrincipal,
	ThingsList,
	until,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { chord, defineDoc, defineExtension, hook, ToolTask } from "@earendil-works/pi-roam/v1/worker";
import {
	answered,
	defineTool,
	getThingWith,
	HarnessPlugins,
	makeAsAgents,
	type SessionObjects,
	thingTools,
} from "@earendil-works/pi-roam/v1/worker/harness";
import {
	LIST_TOOL,
	type Listed,
	Listed as ListedSchema,
	type PlanId,
	PlanKind,
	Steps,
	UPDATE_TOOL,
	type Updated,
	type UpdatedDetails,
	Updated as UpdatedSchema,
	type UpdatedSubject,
} from "./contract.ts";
import { ASK_FOR_LIST, needsList } from "./gate.ts";
import { checklistPlugin } from "./plugin.ts";
import { progress } from "./progress.ts";
import { due, reminderText, setsChecklist, standing, tally, underway } from "./reminder.ts";
import { beginsRequest } from "./request.ts";

const DESCRIPTION =
	"Checklists: a short todo list you keep current while you work, shown to the person in the conversation.";

const INSTRUCTIONS =
	`When a task takes several steps, call ${UPDATE_TOOL} with the whole list before you start on it: the steps in ` +
	"order, each `pending`, the one you begin on `active`, and any that are already `done`. Each step can have an " +
	"optional `activeForm`: a present-tense label shown only while it is active. Call the tool again each time a step " +
	"starts or finishes, not all at the end; every call replaces the whole list, so include every step still pending " +
	"and every step done. Never remove a step: keep it, with the same text, and mark one you will not do " +
	"`skipped`. That holds within one request. When the person asks for something new, send only the new " +
	"task's steps and don't carry old ones over. " +
	`Keep each step to a few words. Call ${LIST_TOOL} to ` +
	"read the current checklist when resuming work or when unsure of its state.";

/** The name a session's checklist gets when first made. */
const NAME = "Checklist";

/** Where a conversation's checklist stood when last set: the step under way and the pending count, for the reminder. */
const ReminderDoc = defineDoc<{ active: string | null; pending: number }>({
	kind: checklistPlugin.id("reminder"),
	version: 1,
	scope: "conversation",
	history: "latest",
	fork: "initial",
	initial: () => ({ active: null, pending: 0 }),
	checkpointWhen: () => true,
});

export default defineFacet((_host, self) => {
	self.contribute(HarnessPlugins, [defineExtension({ name: checklistPlugin.id("update"), tools: [update()] })]);
	thingTools(self, PlanKind, {
		description: DESCRIPTION,
		instructions: INSTRUCTIONS,
		tools: ({ here }) => [list(here)],
		hooks: HOOKS,
	});
});

/**
 * The hooks the list's work runs with: the gate that holds long work back until there is a list (`gate.ts`), and the
 * soft reminder that keeps the list current (a diagnostic on a tool's result, never a block).
 */
const HOOKS = [
	hook(ToolTask, {
		beforeTool: async (call, api, context) => {
			const read = (cursor: never) => api.entries({ order: "descending" }, 50, cursor, context);
			return (await needsList(call, read)) ? { block: ASK_FOR_LIST } : undefined;
		},
	}),
	hook(ToolTask, {
		afterTool: async (call, result, api, context) => {
			// A nested call (inside a script), an error, or the call that set the list itself says nothing.
			if (call.parent !== undefined || result.isError === true || setsChecklist(call)) return undefined;
			const state = await api.snapshot(ReminderDoc, api.conversationId, context);
			if (state === undefined || !underway(state)) return undefined;
			const read = (cursor: never) => api.entries({ order: "descending" }, 50, cursor, context);
			const counted = await tally(call.id, read);
			if (counted === undefined || !due(counted)) return undefined;
			const said = reminderText(state, counted.calls);
			if (said === undefined) return undefined;
			return {
				...result,
				diagnostics: [
					...(result.diagnostics ?? []),
					{ severity: "info" as const, code: "checklist_reminder", message: said },
				],
			};
		},
	}),
];

/** One update at a time, so two first calls can't each make a list. */
let turn: Promise<unknown> = Promise.resolve();
const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
	const next = turn.then(work, work);
	turn = next;
	return next;
};

/** The agents' tool: sets the session's checklist of steps and where each one stands. */
function update() {
	return defineTool({
		// Offered to the model itself, not only to scripts, so the rule in its description is read at every request. A
		// direct tool keeps the name it is given.
		name: UPDATE_TOOL,
		direct: true,
		// The list is the main agent's: a subagent may read it, never write it.
		scope: "main",
		description:
			"Sets the checklist the person watches to see what you are doing. Required for any work of three or more " +
			"steps or tool calls: call it first, before the work, and again as each step starts or finishes. Every call " +
			"replaces the whole list. Never leave out a step of the current request: keep done ones, and mark " +
			"one you will not do `skipped`; a new request gets a list of its own steps only. " +
			"Keep each step to a few plain words.",
		parameters: obj({
			steps: described(Steps, "Every step of the checklist, in order: the ones still to do and the ones done."),
		}),
		structuredOutputSchema: UpdatedSchema,
		subject: (_args, outcome) => {
			const said =
				outcome === undefined || checkValue(UpdatedSchema, outcome.structuredOutput) !== undefined
					? undefined
					: (outcome.structuredOutput as Updated);
			if (said === undefined) return {};
			const subject: UpdatedSubject = {
				plan: said.plan,
				revision: said.revision,
				done: said.done,
				total: said.total,
			};
			return { ...subject };
		},
		execute: async ({ steps }, api, context) => {
			// The entry id of the request under way, newest entries first.
			const request = await api.commit(async (tx) => {
				let cursor: Parameters<typeof tx.scanEntries>[2];
				do {
					const query = { conversationId: api.conversationId, order: "descending" as const };
					const page = await tx.scanEntries(query, 50, cursor);
					const found = page.items.find(beginsRequest);
					if (found !== undefined) return String(found.id);
					cursor = page.next;
				} while (cursor !== undefined);
				return "";
			}, context);
			const set = await inTurn(() =>
				chord(async (ctx) => {
					if (ctx.principal?.kind !== "worker") throw forbidden("checklist: a session's agents only");
					// A session's id is its workspace's.
					const session = ctx.principal.session as string as WorkspaceId;
					const here = await ctx.get(Workspace, { workspace: session });
					const found = await ownPlan(session, ctx);
					if (found === undefined) {
						const plan = await makeAsAgents(
							here,
							session,
							PlanKind,
							{ name: NAME, input: { steps, request } },
							ctx,
						);
						const ref = await getThingWith(PlanKind, plan, "edit", ctx);
						return { plan, revision: ref.revision.value, steps: ref.steps.value, missing: [] };
					}
					const ref = await getThingWith(PlanKind, found, "edit", ctx);
					const { revision, missing } = await ref.set({ steps, request }, ctx);
					return { plan: found, revision, steps: ref.steps.value, missing };
				}, context),
			);

			const details: UpdatedDetails = { plan: set.plan, revision: set.revision, steps: set.steps };
			if (set.missing.length > 0) {
				const named = set.missing.map((text) => JSON.stringify(text)).join(", ");
				throw new Error(
					`checklist not updated: ${named} would disappear. Send the list again with every step, ` +
						"keeping its text, and mark any unfinished one you will not do `skipped`.",
				);
			}
			const out: Updated = { plan: set.plan, revision: set.revision, ...progress(set.steps) };
			// Where the list stands now, for the soft reminder on later tool results.
			const state = standing(set.steps);
			await api.commit(async (tx) => {
				const doc = await tx.doc(ReminderDoc, api.conversationId);
				doc.active = state.active;
				doc.pending = state.pending;
			}, context);
			await api.details(details, context);
			return { ...answered(out), details };
		},
	});
}

/** The agents' readback tool: the current checklist, or an empty snapshot before the first update. */
function list(here: SessionObjects["here"]) {
	return defineTool({
		name: "list",
		description:
			"Reads the session's current checklist, including every step and its status. Before the first update, " +
			"answers an empty checklist at revision 0.",
		parameters: obj({}),
		structuredOutputSchema: ListedSchema,
		execute: async (_args, _api, context) => {
			const out: Listed = await chord(async (ctx) => {
				const session = here.info.value.workspace;
				const found = await ownPlan(session, ctx);
				if (found === undefined) return { revision: 0, steps: [], done: 0, total: 0, skipped: 0 };
				const ref = await getThingWith(PlanKind, found, "read", ctx);
				const steps = ref.steps.value;
				return {
					revision: ref.revision.value,
					steps,
					...progress(steps),
				};
			}, context);
			return answered(out);
		},
	});
}

/** The newest checklist that lives in `session` itself, if it has one. */
async function ownPlan(session: WorkspaceId, ctx: Ctx<PiRoamPrincipal>): Promise<PlanId | undefined> {
	const { list } = await ctx.get(ThingsList, { workspace: session, kind: PlanKind.name, from: "" });
	const { rows } = await until(list, () => true, ctx);
	const row = rows.at(-1);
	return row === undefined ? undefined : idOf(PlanKind, row);
}
