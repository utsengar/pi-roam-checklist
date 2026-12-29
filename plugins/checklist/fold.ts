// How a long list folds on the card: the first few rows, the active step when it lies further down, and the rest behind
// a button that shows the list whole.
import type { Step } from "./contract.ts";

/** A list this long or shorter shows every row; a longer one folds to `FOLD_KEEP` rows and a button. */
export const FOLD_AFTER = 6;

/** How many leading rows a folded list shows; the active step joins them when it lies further down. */
export const FOLD_KEEP = 5;

/** The rows a long list shows while folded, by index: the first `FOLD_KEEP` ones, and the active one when further down. */
export function folded(steps: readonly Step[]): number[] {
	const shown = steps.slice(0, FOLD_KEEP).map((_, at) => at);
	const active = steps.findIndex((step) => step.status === "active");
	if (active >= FOLD_KEEP) shown.push(active);
	return shown;
}

/** The rows a list shows: every row when `open` or short, else `folded`. */
export function rows(steps: readonly Step[], open: boolean): number[] {
	if (open || steps.length <= FOLD_AFTER) return steps.map((_, at) => at);
	return folded(steps);
}

/** How many rows a folded list leaves behind its button (`0` when every row shows). */
export function hidden(steps: readonly Step[], open: boolean): number {
	return steps.length - rows(steps, open).length;
}
