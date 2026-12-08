import { en, type Messages } from "../core/i18n";
import {
	craftOfExileUrl,
	pageTitleOf,
	poedbUrl,
	timelessJewelUrl,
	wikiUrl,
} from "../core/items/itemLinks";
import { buildItemText, itemClassOf } from "../core/items/itemText";
import { socketShortfall } from "../core/items/sockets";
import type { ResultItem } from "../core/tradeApi";
import type { Game } from "../core/tradeUrl";
import type { CaptureState } from "./captureFeed";
import { type RowScope, resultRows } from "./resultRows";
import { SELECTORS } from "./selectors";

export const LISTED_ATTR = "data-exile-ledger-listed";
export const SOCKETS_ATTR = "data-exile-ledger-sockets";
export const TOOLS_ATTR = "data-exile-ledger-tools";
export const LINKS_ATTR = "data-exile-ledger-links";
export const AFFIXES_ATTR = "data-exile-ledger-affixes";

type Affixes = NonNullable<ResultItem["affixes"]>;

/** The affix count at the end of the item card's Item Level line. */
function placeAffixes(
	row: Element,
	line: Element | null,
	affixes: Affixes | null,
	t: Messages,
): boolean {
	// Looked up across the row: the site reuses rows for other listings, and
	// the old count may sit on a line that is no longer the Item Level.
	const found = row.querySelector<HTMLElement>(`[${AFFIXES_ATTR}]`);
	const existing = found?.parentElement === line ? found : null;
	if (found && !existing) found.remove();
	if (!line || !affixes) {
		existing?.remove();
		return false;
	}
	const text = ` · ${t.trade.affixes(affixes.prefixes, affixes.suffixes)}`;
	const title = t.trade.affixesTitle(affixes.prefixes, affixes.suffixes);
	const el = existing ?? line.ownerDocument.createElement("span");
	el.setAttribute(AFFIXES_ATTR, "");
	// Unchanged text is left alone so the results observer does not wake again.
	if (el.textContent !== text) el.textContent = text;
	if (el.title !== title) el.title = title;
	if (!existing) line.append(el);
	return true;
}

export interface ResultHelperOptions {
	listingTime: boolean;
	socketWarning: boolean;
	affixCount: boolean;
	itemTools: boolean;
}

/** Writes text to the clipboard; navigator.clipboard on the page, a spy in tests. */
export type CopyText = (text: string) => Promise<void>;

const defaultCopy: CopyText = (text) => navigator.clipboard.writeText(text);

/** PoE1 sends the game's own text; PoE2 does not, so it is built from the API fields. */
export function copyTextOf(item: ResultItem): string {
	return item.text ?? buildItemText(item);
}

interface ItemLink {
	href: string;
	label: string;
	title: string;
}

/** Wiki, PoEDB, Craft of Exile and the timeless seed viewer, as far as each applies. */
function linksFor(item: ResultItem, game: Game, t: Messages): ItemLink[] {
	const page = pageTitleOf(item) ?? "";
	const candidates: [string | null, string, string][] = [
		[wikiUrl(game, item), t.trade.wiki, t.trade.wikiTitle(page)],
		[poedbUrl(game, item), t.trade.poedb, t.trade.poedbTitle(page)],
		[
			craftOfExileUrl(game, item),
			t.trade.craftOfExile,
			t.trade.craftOfExileTitle(item.baseType),
		],
		[
			timelessJewelUrl(game, item),
			t.trade.timelessSeed,
			t.trade.timelessSeedTitle,
		],
	];
	return candidates.flatMap(([href, label, title]) =>
		href ? [{ href, label, title }] : [],
	);
}

function linkElement(doc: Document, { href, label, title }: ItemLink) {
	const link = doc.createElement("a");
	link.href = href;
	link.target = "_blank";
	link.rel = "noopener noreferrer";
	link.textContent = label;
	link.title = title;
	return link;
}

/**
 * The item links beside the site's own hover buttons in the item column.
 * Rebuilt only when they change, like the tools strip.
 */
function placeLinks(column: Element | null, links: ItemLink[]): boolean {
	const existing = column?.querySelector<HTMLElement>(
		`:scope > [${LINKS_ATTR}]`,
	);
	if (!column || links.length === 0) {
		existing?.remove();
		return false;
	}
	const key = JSON.stringify(links);
	if (existing?.dataset.key === key) return true;
	existing?.remove();
	const doc = column.ownerDocument;
	const el = doc.createElement("div");
	el.setAttribute(LINKS_ATTR, "");
	el.dataset.key = key;
	el.append(...links.map((link) => linkElement(doc, link)));
	column.append(el);
	return true;
}

/**
 * Affix count and, where the site has no button of its own, Copy item, in
 * one line by the price. Item links join it only on a row without an item
 * column. Rebuilt only when what it shows changes, so re-running on every
 * results mutation does not loop the observer; the copy handler is a
 * property, which the observer does not see.
 */
function placeTools(
	host: Element,
	before: Element | null,
	item: ResultItem | undefined,
	affixes: Affixes | null,
	links: ItemLink[],
	canCopy: boolean,
	t: Messages,
	copy: CopyText,
): boolean {
	const existing = host.querySelector<HTMLElement>(`:scope > [${TOOLS_ATTR}]`);
	if (!item || (!affixes && links.length === 0 && !canCopy)) {
		existing?.remove();
		return false;
	}
	// Labels are in the key so a language switch rebuilds the strip.
	const key = JSON.stringify([
		item.id,
		affixes,
		links,
		canCopy,
		t.trade.copyItem,
	]);
	const doc = host.ownerDocument;
	let el = existing;
	if (!el || el.dataset.key !== key) {
		el?.remove();
		el = doc.createElement("div");
		el.setAttribute(TOOLS_ATTR, "");
		el.dataset.key = key;
		if (affixes) {
			const count = doc.createElement("span");
			count.textContent = t.trade.affixes(affixes.prefixes, affixes.suffixes);
			count.title = t.trade.affixesTitle(affixes.prefixes, affixes.suffixes);
			el.append(count);
		}
		if (canCopy) {
			const button = doc.createElement("button");
			button.type = "button";
			button.textContent = t.trade.copyItem;
			button.title = t.trade.copyItemTitle;
			el.append(button);
		}
		el.append(...links.map((link) => linkElement(doc, link)));
		host.insertBefore(el, before);
	}
	const button = el.querySelector("button");
	if (button) {
		const text = copyTextOf(item);
		button.onclick = () => {
			copy(text).then(
				() => flash(button, t.trade.copied, t.trade.copyItem),
				() => flash(button, t.trade.copyFailed, t.trade.copyItem),
			);
		};
	}
	return true;
}

function flash(button: HTMLButtonElement, text: string, back: string): void {
	button.textContent = text;
	setTimeout(() => {
		button.textContent = back;
	}, 1500);
}

function socketNote(item: ResultItem, t: Messages): string | null {
	if (item.ilvl === null || !item.text) return null;
	const cap = socketShortfall({
		itemClass: itemClassOf(item.text),
		itemLevel: item.ilvl,
		rarity: item.rarity,
	});
	return cap === null ? null : t.trade.socketShortfall(item.ilvl, cap);
}

function listedNote(item: ResultItem, t: Messages): string | null {
	const at = item.indexed ? Date.parse(item.indexed) : Number.NaN;
	return Number.isFinite(at) ? t.trade.listedAt(at) : null;
}

/** Keeps one marker element per row in step with `text`; removes it when there is none. */
function place(
	host: Element,
	before: Element | null,
	attr: string,
	text: string | null,
): boolean {
	const existing = host.querySelector(`:scope > [${attr}]`);
	if (text === null) {
		existing?.remove();
		return false;
	}
	const el = existing ?? host.ownerDocument.createElement("div");
	el.setAttribute(attr, "");
	// Unchanged text is left alone so the results observer does not wake again.
	if (el.textContent !== text) el.textContent = text;
	if (!existing) host.insertBefore(el, before);
	return true;
}

/**
 * The exact listing time, for PoE1 a note when the item level keeps an item
 * below its base's socket count, the affix count, Copy item and the item
 * links. All come from the captured API data.
 */
export function annotateResults(
	scope: RowScope,
	capture: CaptureState,
	options: ResultHelperOptions,
	t: Messages = en,
	copy: CopyText = defaultCopy,
): number {
	const game = capture.search?.game ?? null;
	let added = 0;
	for (const row of resultRows(scope)) {
		const host = row.querySelector(SELECTORS.details);
		if (!host) continue;
		const item = row.dataset.id
			? capture.results.get(row.dataset.id)
			: undefined;
		const before = host.querySelector(`:scope > ${SELECTORS.buttons}`);
		const listed = item && options.listingTime ? listedNote(item, t) : null;
		const sockets = item && options.socketWarning ? socketNote(item, t) : null;
		if (place(host, before, LISTED_ATTR, listed)) added++;
		if (place(host, before, SOCKETS_ATTR, sockets)) added++;
		const tools = options.itemTools && item !== undefined;
		const links = tools && game ? linksFor(item, game, t) : [];
		const column = row.querySelector(SELECTORS.itemColumn);
		const siteCopies = row.querySelector(SELECTORS.siteCopy) !== null;
		if (placeLinks(column, links)) added++;
		// A unique's mods are fixed, so prefixes and suffixes tell a buyer nothing.
		const affixes =
			options.affixCount && item?.rarity !== "Unique"
				? (item?.affixes ?? null)
				: null;
		const levelLine =
			row.querySelector(SELECTORS.itemLevel)?.parentElement ?? null;
		if (placeAffixes(row, levelLine, affixes, t)) added++;
		if (
			placeTools(
				host,
				before,
				item,
				levelLine ? null : affixes,
				column ? [] : links,
				tools && !siteCopies,
				t,
				copy,
			)
		)
			added++;
	}
	return added;
}
