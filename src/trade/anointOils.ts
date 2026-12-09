import { en, type Messages } from "../core/i18n";
import { anointOf } from "../core/items/anoint";
import { formatEquivalent, oilsValue, type Rates } from "../core/pricing";
import type { CaptureState } from "./captureFeed";
import { type RowScope, resultRows } from "./resultRows";
import { SELECTORS } from "./selectors";

export const ANOINT_ATTR = "data-exile-ledger-anoint";

/**
 * Adds "Oils: Amber, Amber, Silver ≈ 76.4 c" under a PoE1 item's anoint. The
 * site already lists what the notable does; the oils say what anointing a
 * plain item yourself would cost, to set against the listing's price.
 */
export function annotateAnoints(
	scope: RowScope,
	capture: CaptureState,
	rates: Rates | null,
	enabled: boolean,
	t: Messages = en,
): number {
	const poe1 = capture.search?.game === "poe1";
	let added = 0;
	for (const row of resultRows(scope)) {
		const item = row.dataset.id
			? capture.results.get(row.dataset.id)
			: undefined;
		const anoint = enabled && poe1 && item ? anointOf(item.mods) : null;
		const line = anoint
			? row
					.querySelector(`[data-field="stat.${anoint.statId}"]`)
					?.closest(SELECTORS.itemMod)
			: null;
		// Looked up across the row: the site reuses rows for other listings.
		const existing = row.querySelector<HTMLElement>(`[${ANOINT_ATTR}]`);
		if (!anoint || !line) {
			existing?.remove();
			continue;
		}
		const cost = rates
			? oilsValue(anoint.oils, rates).map((part) => formatEquivalent(part, t))
			: [];
		const text = t.trade.anointOils(anoint.oils, cost);
		const el = existing ?? line.ownerDocument.createElement("div");
		el.setAttribute(ANOINT_ATTR, "");
		// Unchanged text is left alone, so a pass over settled rows writes nothing.
		if (el.textContent !== text) el.textContent = text;
		if (el.title !== t.trade.anointOilsTitle)
			el.title = t.trade.anointOilsTitle;
		if (el.previousElementSibling !== line) line.after(el);
		added++;
	}
	return added;
}
