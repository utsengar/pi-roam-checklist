// The checklist kind on the server: its steps and revision, one stored value per checklist that the base keeps,
// versions and retires with it, and what a checklist is for one caller (the things layer admits; nothing here checks a
// caller).
import { defineFacet, int, str } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { PlanKind, Steps } from "./contract.ts";
import { checklistPlugin } from "./plugin.ts";
import { dropped } from "./progress.ts";

/** A checklist's steps: none until made. */
const PlanSteps = checklistPlugin.thingValue(PlanKind, "steps", {
	version: 3,
	schema: Steps,
	empty: [],
	// Version 2 added an optional `activeForm` and version 3 the `skipped` status: an older list is a list as it is.
	migrate: (old) => old as Steps,
});

/** A checklist's revision: 0 until made, one more on every `set`. */
const PlanRevision = checklistPlugin.thingValue(PlanKind, "revision", { version: 1, schema: int(), empty: 0 });

/** The request the steps were last set in: empty for a list made or set before this was kept. */
const PlanRequest = checklistPlugin.thingValue(PlanKind, "request", { version: 1, schema: str(), empty: "" });

/** One `set` at a time, so none checks a list another is replacing. */
let turn: Promise<unknown> = Promise.resolve();
const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
	const next = turn.then(work, work);
	turn = next;
	return next;
};

export default defineFacet((host) => {
	thingServer(host, PlanKind, {
		values: [PlanSteps, PlanRevision, PlanRequest],
		making: async ({ thing, input }, ctx) => {
			await PlanSteps.start(thing, input.steps, ctx);
			await PlanRequest.start(thing, input.request ?? "", ctx);
			await PlanRevision.start(thing, 1, ctx);
		},
		implement: ({ thing, self }) => {
			const steps = PlanSteps.at(self, thing);
			const revision = PlanRevision.at(self, thing);
			const request = PlanRequest.at(self, thing);
			return {
				steps: () => steps.value,
				revision: () => revision.value,
				request: () => request.value,
				set: ({ steps: next, request: under, refine }, ctx) =>
					inTurn(async () => {
						const same = under !== undefined && under !== "" && request.value.value === under;
						const left = same ? dropped(steps.value.value, next) : [];
						const missing = refine === true ? [] : left;
						if (missing.length === 0) {
							await request.update(() => under ?? "", ctx);
							await steps.update(() => next, ctx);
							await revision.update((current) => current + 1, ctx);
						}
						return { revision: revision.value.value, missing, dropped: left };
					}),
			};
		},
	});
});
