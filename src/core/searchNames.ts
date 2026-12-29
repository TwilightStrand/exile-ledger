import * as v from "valibot";
import type { StatFilter, TradeQuery } from "./query";
import { apiRoot } from "./tradeApiUrls";
import type { Game } from "./tradeUrl";

/** Stat id to the trade site's text for it, e.g. "explicit.stat_328541901" to "+# to Intelligence". */
export type StatLabels = ReadonlyMap<string, string>;

const StatOptionsSchema = v.looseObject({
	options: v.array(
		v.looseObject({
			id: v.union([v.string(), v.number()]),
			text: v.string(),
		}),
	),
});

const StatListSchema = v.object({
	result: v.array(
		v.looseObject({
			entries: v.array(
				v.looseObject({
					id: v.string(),
					text: v.string(),
					option: v.fallback(v.optional(StatOptionsSchema), undefined),
				}),
			),
		}),
	),
});

export function statOptionId(statId: string, option: string | number): string {
	return `${statId}|${option}`;
}

const oneLine = (text: string) => text.replace(/\s*\n\s*/g, " ");

export function parseStatLabels(raw: unknown): StatLabels | null {
	const parsed = v.safeParse(StatListSchema, raw);
	if (!parsed.success) return null;
	const labels = new Map<string, string>();
	// Some ids are listed twice; the second text is the map-device
	// wording ("... in your Maps"), the first is what items show.
	// Long texts carry line breaks from the item tooltip; names are one line.
	for (const group of parsed.output.result)
		for (const entry of group.entries) {
			if (labels.has(entry.id)) continue;
			labels.set(entry.id, oneLine(entry.text));
			for (const option of entry.option?.options ?? [])
				labels.set(statOptionId(entry.id, option.id), oneLine(option.text));
		}
	return labels;
}

/** The site's stat list for a game; the same path on every host and language. */
export function statListPath(game: Game): string {
	return `/api/${apiRoot(game)}/data/stats`;
}

export const VARIANT_KEYS = ["energyShield", "crusaderIntelligence"] as const;
type VariantKey = (typeof VARIANT_KEYS)[number];

/**
 * Uniques whose searches are about one variant: the item name plus the
 * variant's stat says everything, so the name shows the variant instead of
 * the mod text, which is long for these.
 */
const VARIANTS: readonly { item: string; stat: string; label: VariantKey }[] = [
	{
		item: "the light of meaning",
		stat: "explicit.stat_4215928287",
		label: "energyShield",
	},
	{
		item: "bound by destiny",
		stat: "explicit.stat_2531873276",
		label: "crusaderIntelligence",
	},
];

/** Mods named before the rest are counted; more would not fit a tab title. */
const MODS_SHOWN = 2;

/**
 * What a name says beyond the item: mod texts in the site's language, and a
 * variant key the extension's language turns into words when shown.
 */
export const ModPartsSchema = v.object({
	variant: v.nullable(v.picklist(VARIANT_KEYS)),
	mods: v.array(v.string()),
	more: v.number(),
});
export type ModParts = v.InferOutput<typeof ModPartsSchema>;

/**
 * Filters the item must match. A "not" group lists mods it must not have,
 * and an "if" group only checks mods the item happens to have.
 */
function requiredFilters(query: TradeQuery): StatFilter[] {
	const seen = new Set<string>();
	// A mod required by two groups is still one mod of the item.
	return (query.query.stats ?? [])
		.flatMap((group) =>
			group.disabled || group.type === "not" || group.type === "if"
				? []
				: group.filters.filter((f) => !f.disabled),
		)
		.filter((f) => !seen.has(f.id) && seen.add(f.id));
}

/** "+# to Intelligence" with min 15 reads "+15 to Intelligence"; text with several numbers keeps its "#". */
export function modText(filter: StatFilter, labels: StatLabels): string | null {
	const text = labels.get(filter.id);
	if (text === undefined) return null;
	const min = filter.value?.min;
	const placeholders = text.split("#").length - 1;
	if (min === undefined || placeholders !== 1) return shorten(text);
	// "+#" with a negative minimum would read "+-5".
	return shorten(
		min < 0 && text.includes("+#")
			? text.replace("+#", String(min))
			: text.replace("#", String(min)),
	);
}

/**
 * Some stat texts run to 375 characters, and names end up in synced
 * bookmarks. Measured on the PoE1 list: cutting at 60 from the end left 486
 * names shared by different mods; keeping both ends at 100 leaves 23.
 */
const MOD_MAX = 100;
const HEAD = MOD_MAX / 2 - 2;
const TAIL = MOD_MAX - HEAD - 3;

/** Keeps the start and the end, where similar mods differ, cut at words. */
function shorten(text: string): string {
	if (text.length <= MOD_MAX) return text;
	const headCut = text.slice(0, HEAD + 1);
	const headSpace = headCut.lastIndexOf(" ");
	const head =
		headSpace > 0 ? headCut.slice(0, headSpace) : text.slice(0, HEAD);
	const tailCut = text.slice(-(TAIL + 1));
	const tailSpace = tailCut.indexOf(" ");
	const tail =
		tailSpace >= 0 ? tailCut.slice(tailSpace + 1) : text.slice(-TAIL);
	return `${head.trimEnd()} … ${tail.trimStart()}`;
}

export function modParts(
	query: TradeQuery,
	itemName: string | null,
	labels: StatLabels,
): ModParts {
	const filters = requiredFilters(query);
	const item = itemName?.toLowerCase();
	// Only a search for the variant alone; with other mods it names them all.
	const only = filters.length === 1 ? filters[0]?.id : undefined;
	const variant = VARIANTS.find(
		(entry) => entry.item === item && entry.stat === only,
	);
	if (variant) return { variant: variant.label, mods: [], more: 0 };
	const mods = filters
		.flatMap((f) => modText(f, labels) ?? [])
		.slice(0, MODS_SHOWN);
	// Mods the list does not know yet are still part of the search.
	return { variant: null, mods, more: filters.length - mods.length };
}

/** Whether the list knows every mod the search requires, so its name is final. */
export function knowsEveryMod(query: TradeQuery, labels: StatLabels): boolean {
	return requiredFilters(query).every((f) => labels.has(f.id));
}

export type StatLabelsByGame = Partial<Record<Game, StatLabels>>;

/** Whether naming the search needs the stat list at all. */
export function hasStatFilters(query: TradeQuery): boolean {
	return requiredFilters(query).length > 0;
}
