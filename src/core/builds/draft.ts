import type { TradeQuery } from "../query";
import type { ModKind } from "../tradeApi";
import type { BuildItem } from "./buildItem";
import { matchMods, type StatIndex } from "./stats";

export const MIN_PERCENT = { min: 0, max: 100, default: 80 } as const;

export interface DraftFilter {
	kind: ModKind;
	text: string;
	/** Null when no trade stat matches the line; such lines are shown but never searched. */
	id: string | null;
	/** The item's own roll, as the trade site counts it: negative for a line it lists the other way round. */
	value: number | null;
	/**
	 * The least the roll may be, as the line is written: for "-8 to Total
	 * Mana Cost" a minimum of 6 asks for at least 6 off the cost.
	 */
	min: number | null;
	enabled: boolean;
}

/** What the search will ask for; the editor changes it before the trade site opens. */
export interface Draft {
	useName: boolean;
	useBase: boolean;
	useLinks: boolean;
	filters: DraftFilter[];
}

/**
 * Rounded down so the item's own roll always passes its filter, but never to
 * 0 for a whole-number roll: "+1 to Maximum Endurance Charges" at 80% is
 * still 1, as a minimum of 0 would match items without the mod.
 */
export function minFor(value: number | null, percent: number): number | null {
	if (value === null || value <= 0 || percent <= 0) return null;
	const scaled = (value * percent) / 100;
	if (Number.isInteger(value)) return Math.max(1, Math.floor(scaled));
	// A decimal roll as small as 0.1 would floor to 0, which matches items
	// without the mod; such a filter is left without a minimum.
	const decimal = Math.floor(scaled * 10) / 10;
	return decimal > 0 ? decimal : null;
}

/** Kinds searched by default; implicits and enchants usually come with the base or get swapped. */
const SEARCHED_KINDS: readonly ModKind[] = ["explicit", "crafted", "fractured"];

/**
 * A loose first search: rares by base and their mods at a share of each
 * roll, uniques by name with every mod listed but unticked, since the name
 * already pins them down. Five and six links are kept, as they cost more
 * than the item.
 */
export function draftFor(
	item: BuildItem,
	index: StatIndex,
	percent: number = MIN_PERCENT.default,
): Draft {
	const unique = item.rarity === "Unique";
	return {
		useName: unique && item.name !== "",
		useBase: item.baseType !== null,
		useLinks: item.links >= 5,
		filters: matchMods(index, item.mods, item.local).map(({ mod, match }) => {
			const value = match?.value ?? null;
			const min = minFor(value === null ? null : Math.abs(value), percent);
			return {
				kind: mod.kind,
				text: mod.text,
				id: match?.id ?? null,
				value,
				min,
				// Without a minimum a reversed line would also find the opposite of what it says.
				enabled:
					match !== null &&
					!unique &&
					SEARCHED_KINDS.includes(mod.kind) &&
					!(value !== null && value < 0 && min === null),
			};
		}),
	};
}

/**
 * A line the trade site lists the other way round ("reduced", "-8 to") has a
 * negative roll there, so "at least 6 off" is a maximum of -6.
 */
function boundOf(f: DraftFilter): { value?: { min?: number; max?: number } } {
	if (f.min === null) return {};
	// The box reads as the line is written, so a "-10" typed there still means 10 off.
	return f.value !== null && f.value < 0
		? { value: { max: -Math.abs(f.min) } }
		: { value: { min: f.min } };
}

/**
 * The trade category for an item searched without a base: Path of Building
 * runs a magic item's base into its name, and a search by stats alone would
 * also find other kinds of item with the same stat.
 */
function categoryOf(item: BuildItem): string | null {
	if (item.baseType !== null) return null;
	if (/Abyssal Socket/i.test(item.slot)) return "jewel.abyss";
	if (/^Flask/i.test(item.slot)) return "flask";
	if (/^Jewel/i.test(item.slot)) return "jewel";
	return null;
}

/**
 * Ticked stats a rare may miss and still be listed: requiring every mod of
 * a crafted rare finds almost nothing on the live trade site, and two
 * missing out of six or more still leaves close matches.
 */
const COUNT_SLACK = 2;
/** Below five every ticked stat is required: two of four would match too loosely. */
const COUNT_FROM = 5;

/**
 * The trade query for a draft. Unticked stats go in disabled, so they show
 * on the trade site ready to tick instead of having to be found again.
 * Ticked stats go in a count group requiring all but a couple of them, which
 * the user can tighten on the trade site.
 */
export function queryFor(item: BuildItem, draft: Draft): TradeQuery {
	const filters = draft.filters.flatMap((f) =>
		f.id === null
			? []
			: [
					{
						id: f.id,
						...boundOf(f),
						disabled: !f.enabled,
					},
				],
	);
	const ticked = filters.filter((f) => !f.disabled).length;
	const queryFilters: Record<string, unknown> = {};
	const category = categoryOf(item);
	const typeFilters = {
		...(item.rarity === "Unique" ? { rarity: { option: "unique" } } : {}),
		...(category ? { category: { option: category } } : {}),
	};
	if (Object.keys(typeFilters).length > 0)
		queryFilters.type_filters = { filters: typeFilters };
	if (draft.useLinks && item.links > 0)
		queryFilters.socket_filters = {
			filters: { links: { min: item.links } },
		};
	return {
		query: {
			status: { option: "online" },
			...(draft.useName && item.name ? { name: item.name } : {}),
			...(draft.useBase && item.baseType ? { type: item.baseType } : {}),
			stats: [
				ticked >= COUNT_FROM
					? {
							type: "count",
							value: { min: ticked - COUNT_SLACK },
							filters,
						}
					: { type: "and", filters },
			],
			...(Object.keys(queryFilters).length > 0
				? { filters: queryFilters }
				: {}),
		},
		sort: { price: "asc" },
	};
}
