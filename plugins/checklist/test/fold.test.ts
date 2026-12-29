// A long checklist folds on the card: its first rows, the active step when it lies further down, and the rest behind a
// button that shows the list whole.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { Step } from "../contract.ts";
import { FOLD_AFTER, FOLD_KEEP, folded, hidden, rows } from "../fold.ts";

const list = (statuses: readonly Step["status"][]): Step[] =>
	statuses.map((status, at) => ({ text: `Step ${String(at + 1)}`, status }));

/** `count` steps, `active` (by index) under way when given, the rest pending. */
const many = (count: number, active = -1): Step[] =>
	list(Array.from({ length: count }, (_, at) => (at === active ? "active" : "pending")));

it("shows every row while the list is at the fold limit or shorter", () => {
	const steps = many(FOLD_AFTER);
	assert.deepEqual(rows(steps, false), [0, 1, 2, 3, 4, 5]);
	assert.equal(hidden(steps, false), 0);
});

it("folds a long list to its first rows, and the active step when it lies further down", () => {
	assert.deepEqual(rows(many(8, 0), false), [0, 1, 2, 3, 4], "the active step is among the first rows");
	assert.deepEqual(rows(many(8, FOLD_KEEP), false), [0, 1, 2, 3, 4, 5]);
	assert.deepEqual(rows(many(17, 12), false), [0, 1, 2, 3, 4, 12], "a list of 17 keeps its active step in view");
	assert.equal(hidden(many(17, 12), false), 11);
	assert.deepEqual(folded(many(8)), [0, 1, 2, 3, 4], "a list with no active step shows its first rows");
});

it("shows every row once opened, and counts none hidden", () => {
	const steps = many(17, 12);
	assert.deepEqual(
		rows(steps, true),
		Array.from({ length: 17 }, (_, at) => at),
	);
	assert.equal(hidden(steps, true), 0);
});
