import * as v from "valibot";
import { CATEGORY_LABELS } from "./categories";
import { en, type Messages } from "./i18n/en";
import type { TradeQuery } from "./query";
import { type ModParts, modParts, type StatLabels } from "./searchNames";

const CategoryFilter = v.object({
	type_filters: v.object({
		disabled: v.optional(v.boolean()),
		filters: v.object({ category: v.object({ option: v.string() }) }),
	}),
});

function nameOf(value: TradeQuery["query"]["type"]): string | undefined {
	return typeof value === "string" ? value : value?.option;
}

/** What the search is for, before any mods: item, free text or category. */
function baseOf(query: TradeQuery): {
	base: string | null;
	itemName: string | null;
} {
	const { name, type, term, filters } = query.query;
	const itemName = nameOf(name) ?? null;
	const item = [itemName, nameOf(type)].filter(Boolean).join(" ");
	if (item) return { base: item, itemName };
	if (term) return { base: term, itemName };
	const category = v.safeParse(CategoryFilter, filters);
	// The site keeps a switched-off group's values but does not search on them.
	if (category.success && !category.output.type_filters.disabled) {
		const id = category.output.type_filters.filters.category.option;
		return { base: CATEGORY_LABELS[id] ?? id, itemName };
	}
	return { base: null, itemName };
}

function format(
	query: TradeQuery,
	t: Messages,
	parts: ModParts | null,
	withVariant: (item: string, variant: string) => string,
): string {
	const { base } = baseOf(query);
	if (base && parts?.variant)
		return withVariant(base, t.searchNames.variants[parts.variant]);
	if (parts && parts.mods.length > 0)
		return t.searchNames.withMods(base, parts.mods, parts.more);
	return base ?? t.common.anyItem;
}

const MODS_OR_VARIANT_AFTER_ITEM = /^(?:: .| \(.+\)$)/;

/**
 * Splits a name into the item it is for and the rest, when it starts with the
 * item part worked out from the query. A name the user typed gets no split.
 */
export function splitTitle(
	title: string,
	query: TradeQuery | undefined,
): { lead: string; rest: string } | null {
	const base = query ? baseOf(query).base : null;
	if (!base || !title.startsWith(base)) return null;
	const rest = title.slice(base.length);
	return MODS_OR_VARIANT_AFTER_ITEM.test(rest) ? { lead: base, rest } : null;
}

/** The mod part of a search's name; null without labels (still loading, off, or failed). */
export function modPartsOf(
	query: TradeQuery,
	labels: StatLabels | null,
): ModParts | null {
	return labels ? modParts(query, baseOf(query).itemName, labels) : null;
}

/**
 * A short title for a search, in the order a player would describe it. With
 * stat labels, the searched mods (or a known unique variant) are added.
 */
export function titleOfQuery(
	query: TradeQuery,
	t: Messages = en,
	labels: StatLabels | null = null,
): string {
	return titleOfParts(query, t, modPartsOf(query, labels));
}

/** The same, from parts worked out earlier, such as those history stores. */
export function titleOfParts(
	query: TradeQuery,
	t: Messages,
	parts: ModParts | null,
): string {
	return format(query, t, parts, t.searchNames.withVariant);
}

/** The same, for the tab title, which already ends in "(league)". */
export function tabTitleOfQuery(
	query: TradeQuery,
	t: Messages = en,
	labels: StatLabels | null = null,
): string {
	return format(
		query,
		t,
		modPartsOf(query, labels),
		t.searchNames.withVariantTab,
	);
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function formatAgo(
	then: number,
	now: number,
	t: Messages["time"] = en.time,
): string {
	const elapsed = now - then;
	if (elapsed < MINUTE) return t.justNow;
	if (elapsed < HOUR) return t.minutesAgo(Math.floor(elapsed / MINUTE));
	if (elapsed < DAY) return t.hoursAgo(Math.floor(elapsed / HOUR));
	if (elapsed < 2 * DAY) return t.yesterday;
	if (elapsed < 7 * DAY) return t.daysAgo(Math.floor(elapsed / DAY));
	return t.date(then);
}
