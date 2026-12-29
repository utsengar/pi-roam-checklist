// The plugin's texts people read: the kind's and its ticks' labels, and the words of the inline checklist card.

import { checklistPlugin } from "./plugin.ts";

export const messages = checklistPlugin.messages({
	en: {
		kindTitle: "Checklist",
		view: "Checklist",
		tickRead: "Read",
		tickEdit: "Edit",
		cardTitle: "Checklist",
		cardUpdated: "Updated the checklist",
		cardUpdating: "Updating the checklist",
		cardUpdatedTimes: (count: number, place: "first" | "later") =>
			`${place === "first" ? "Updated" : "updated"} the checklist ${count === 1 ? "once" : `${String(count)} times`}`,
		doneOf: (done: number, total: number) => `${String(done)} of ${String(total)} done`,
		skipped: (count: number) => `${String(count)} skipped`,
		moreSteps: (count: number) => `+${String(count)} more ${count === 1 ? "step" : "steps"}`,
		showFewer: "Show fewer",
	},
	de: {
		kindTitle: "Checkliste",
		view: "Checkliste",
		tickRead: "Lesen",
		tickEdit: "Bearbeiten",
		cardTitle: "Checkliste",
		cardUpdated: "Checkliste aktualisiert",
		cardUpdating: "Checkliste wird aktualisiert",
		cardUpdatedTimes: (count: number) => `Checkliste ${count === 1 ? "einmal" : `${String(count)} Mal`} aktualisiert`,
		doneOf: (done: number, total: number) => `${String(done)} von ${String(total)} erledigt`,
		skipped: (count: number) => `${String(count)} übersprungen`,
		moreSteps: (count: number) => `+${String(count)} weitere ${count === 1 ? "Schritt" : "Schritte"}`,
		showFewer: "Weniger anzeigen",
	},
});
