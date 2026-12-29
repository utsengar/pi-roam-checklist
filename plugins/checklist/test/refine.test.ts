// Re-planning: a drop within a request is refused unless the call says `refine: true`, and then the steps left out are
// reported back in `dropped`.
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

const set = (...steps: [text: string, status: string][]) =>
	fauxToolCall("checklist__plan__update", { steps: steps.map(([text, status]) => ({ text, status })) });
const refine = (steps: [text: string, status: string][]) =>
	fauxToolCall("checklist__plan__update", {
		steps: steps.map(([text, status]) => ({ text, status })),
		refine: true,
	});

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

it(
	"refuses a drop without refine, then replaces the list with refine and reports what it dropped",
	{ timeout: 60_000 },
	async () => {
		const [first, refused, refined, after] = await request(
			set(["Fix it", "active"], ["Add tests", "pending"]),
			set(["Fix it", "done"]),
			refine([
				["Fix it", "done"],
				["Re-plan the rest", "active"],
			]),
			set(["Fix it", "done"]),
		);
		assert.match(first!, /"revision": ?1/);
		assert.match(refused!, /not updated: "Add tests" would disappear/);
		assert.match(refused!, /refine: true/, "the refusal points at the way out");
		assert.match(refined!, /"dropped": ?\["Add tests"\]/);
		assert.match(refined!, /"revision": ?2/);
		assert.match(refined!, /"done":1,"total":2/);
		assert.match(after!, /"Re-plan the rest" would disappear/, "after the refine, the new list is the one to keep");
	},
);

it("reports nothing dropped when the list leaves no step out", { timeout: 60_000 }, async () => {
	const [, answer] = await request(
		set(["Fix it", "active"], ["Add tests", "pending"]),
		refine([
			["Fix it", "done"],
			["Add tests", "active"],
			["Write docs", "pending"],
		]),
	);
	assert.doesNotMatch(answer!, /"dropped"/);
	assert.match(answer!, /"revision": ?2/);
	assert.match(answer!, /"done":1,"total":3/);
});

it("refines from a script", { timeout: 60_000 }, async () => {
	const [, answer] = await request(
		set(["Fix it", "active"], ["Add tests", "pending"]),
		fauxToolCall("codemode", {
			code:
				"const out = await tools.checklist__plan__update({ steps: " +
				'[{ text: "Fix it", status: "done" }], refine: true }); return out;',
		}),
	);
	assert.match(answer!, /"dropped": ?\["Add tests"\]/);
});

it("takes a first list as it is, refine or not", { timeout: 60_000 }, async () => {
	const [answer] = await request(refine([["Fix it", "active"]]));
	assert.match(answer!, /"revision": ?1/);
	assert.doesNotMatch(answer!, /"dropped"/);
});
