// The soft reminder: a list that stays un-updated while work runs on gets a quiet diagnostic on a tool's result now and
// then — never a block — and stops once the list has nothing underway.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import {
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { due, MAX_REMINDERS, REMIND_AFTER, REMINDER_START, standing } from "../reminder.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let t: TestServer;
let h: TestHarness;
beforeEach(async () => {
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	h = await testHarness(t, { plugins: [ROOT] }, context);
});
afterEach(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
	}
});

const work = () => fauxToolCall("codemode", { code: 'return "worked";' });
const works = (count: number) => Array.from({ length: count }, work);
const set = (...steps: [text: string, status: string][]) =>
	fauxToolCall("checklist__plan__update", { steps: steps.map(([text, status]) => ({ text, status })) });

/** One request making `calls` one at a time; its results, as the model read them. */
async function request(...calls: ReturnType<typeof fauxToolCall>[]): Promise<string[]> {
	const before = h.results().length;
	h.respond([
		...calls.map((call) => fauxAssistantMessage([call], { stopReason: "toolUse" })),
		fauxAssistantMessage([fauxText("Done.")]),
	]);
	await h.ask("Do the work.", context);
	return h
		.results()
		.slice(before)
		.map((result) => result.text);
}

const reminders = (answers: readonly string[]) => answers.filter((each) => each.includes(REMINDER_START)).length;
const where = (answers: readonly string[]) =>
	answers.flatMap((each, at) => (each.includes(REMINDER_START) ? [at] : []));

it("reads where the list stands: the active label, and the pending count", () => {
	assert.deepEqual(
		standing([
			{ text: "Read the code", status: "done" },
			{ text: "Change it", status: "active", activeForm: "Changing it" },
			{ text: "Add tests", status: "pending" },
		]),
		{ active: "Changing it", pending: 1 },
	);
	assert.deepEqual(
		standing([
			{ text: "Read the code", status: "done" },
			{ text: "Old", status: "skipped" },
		]),
		{
			active: null,
			pending: 0,
		},
	);
});

it("waits a few calls, repeats after a cooldown, and caps the reminders", () => {
	assert.equal(due({ calls: REMIND_AFTER - 1, reminders: 0 }), false);
	assert.equal(due({ calls: REMIND_AFTER, reminders: 0 }), true);
	assert.equal(due({ calls: REMIND_AFTER + 5, reminders: 1 }), false);
	assert.equal(due({ calls: REMIND_AFTER * 2, reminders: 1 }), true);
	assert.equal(due({ calls: 100, reminders: MAX_REMINDERS }), false);
});

it(
	"leaves short work, a request without a list, and a list with nothing underway alone",
	{ timeout: 120_000 },
	async () => {
		assert.equal(reminders(await request(...works(REMIND_AFTER - 1))), 0, "no list, short work");
		assert.equal(reminders(await request(...works(REMIND_AFTER + 2))), 0, "no list at all");
		assert.equal(reminders(await request(set(["Fix it", "done"]), ...works(REMIND_AFTER + 2))), 0, "a list all done");
		assert.equal(
			reminders(await request(set(["Fix it", "done"], ["Old", "skipped"]), ...works(REMIND_AFTER + 2))),
			0,
			"a list done and skipped",
		);
	},
);

it("reminds after a few calls past the update, and names the active step", { timeout: 120_000 }, async () => {
	const answers = await request(set(["Read the code", "active"], ["Change it", "pending"]), ...works(REMIND_AFTER));
	assert.equal(answers[0]!.includes(REMINDER_START), false, "the update's own result says nothing");
	assert.deepEqual(where(answers), [REMIND_AFTER], "one reminder, on the last call");
	assert.match(answers[REMIND_AFTER]!, /\[info\] checklist: the list has not been updated for 6 tool calls/);
	assert.match(answers[REMIND_AFTER]!, /"Read the code" is still active/);
	assert.match(answers[REMIND_AFTER]!, /checklist__plan__update/);
});

it("reminds about a pending-only list", { timeout: 120_000 }, async () => {
	const answers = await request(set(["Fix it", "pending"]), ...works(REMIND_AFTER));
	assert.deepEqual(where(answers), [REMIND_AFTER]);
	assert.match(answers[REMIND_AFTER]!, /1 step is still pending and none is active/);
});

it("repeats after a cooldown and stops at the cap", { timeout: 180_000 }, async () => {
	const answers = await request(set(["Fix it", "active"]), ...works(REMIND_AFTER * 3 + 2));
	assert.equal(reminders(answers), MAX_REMINDERS);
	assert.deepEqual(where(answers), [REMIND_AFTER, REMIND_AFTER * 2]);
});

it(
	"restarts its count at the newest update, and does not carry it into a new request",
	{ timeout: 120_000 },
	async () => {
		const reset = await request(
			set(["Fix it", "active"]),
			...works(REMIND_AFTER - 2),
			set(["Fix it", "active"], ["Next", "pending"]),
			...works(REMIND_AFTER - 2),
		);
		assert.equal(reminders(reset), 0, "the count starts at the newest update");
		const fresh = await request(...works(REMIND_AFTER + 2));
		assert.equal(reminders(fresh), 0, "a request with no update gets no reminder");
	},
);

it("reminds a list a script set, and says nothing on the script that set it", { timeout: 120_000 }, async () => {
	const script = fauxToolCall("codemode", {
		code: 'return await tools.checklist__plan__update({ steps: [{ text: "Fix it", status: "active" }] });',
	});
	const answers = await request(script, ...works(REMIND_AFTER));
	assert.deepEqual(where(answers), [REMIND_AFTER]);
	assert.match(answers[REMIND_AFTER]!, /"Fix it" is still active/);
});
