import type { StatFilter, TradeQuery } from "./query";
import { searchesUniques, yesNo } from "./searchChecks";
import type { StatLabels } from "./searchNames";

const EXPLICIT = "explicit.";
const FRACTURED = "fractured.";

/** A stat filter that can switch between its normal and fractured form. */
export interface FractureToggle {
	group: number;
	filter: number;
	stat: StatFilter;
	fractured: boolean;
	/** The same query with only this filter switched; min, max and the rest kept. */
	switched: TradeQuery;
}

/** The id's other form, when it is an explicit or fractured stat. */
function otherForm(id: string): string | null {
	if (id.startsWith(EXPLICIT)) return FRACTURED + id.slice(EXPLICIT.length);
	if (id.startsWith(FRACTURED)) return EXPLICIT + id.slice(FRACTURED.length);
	return null;
}

interface Candidate {
	group: number;
	filter: number;
	stat: StatFilter;
	other: string;
}

/**
 * Filters in plain "and" groups, which the item must all have; switching one
 * in a "not", "if", "count" or weight group would look like the same choice
 * but change something else. A stat searched more than once is left out,
 * since switching one copy would leave the search half switched.
 */
function candidates(query: TradeQuery): Candidate[] {
	const found = (query.query.stats ?? []).flatMap((group, g) =>
		group.type !== "and" || group.disabled
			? []
			: group.filters.flatMap((stat, f) => {
					const other = otherForm(stat.id);
					return stat.disabled || other === null
						? []
						: [{ group: g, filter: f, stat, other }];
				}),
	);
	const suffix = (id: string) => id.slice(id.indexOf("."));
	const excluded = new Set(
		(query.query.stats ?? []).flatMap((group) =>
			group.type === "not" && !group.disabled
				? group.filters.filter((f) => !f.disabled).map((f) => f.id)
				: [],
		),
	);
	// Uniques never have fractured mods, and the search may rule them out
	// itself; a link to fractured would only find nothing there.
	const noFractured =
		query.query.name !== undefined ||
		searchesUniques(query) ||
		yesNo(query, "misc_filters", "fractured_item") === "false";
	const canSwitch = (c: Candidate) =>
		!excluded.has(c.other) && (c.stat.id.startsWith(FRACTURED) || !noFractured);
	const counts = new Map<string, number>();
	for (const c of found)
		counts.set(suffix(c.stat.id), (counts.get(suffix(c.stat.id)) ?? 0) + 1);
	return found.filter(
		(c) => counts.get(suffix(c.stat.id)) === 1 && canSwitch(c),
	);
}

/** Whether the search has filters the toggle could apply to, before the stat list is known. */
export function hasFracturableFilters(query: TradeQuery): boolean {
	return candidates(query).length > 0;
}

/**
 * Filters whose other form exists in the site's stat list. Only about a
 * quarter of explicit mods can be fractured, and the site rejects an id it
 * does not list. Switching on the site itself clears min and max; this keeps
 * them, since the two forms of a mod roll the same values.
 */
export function fractureToggles(
	query: TradeQuery,
	labels: StatLabels,
): FractureToggle[] {
	const stats = query.query.stats ?? [];
	return candidates(query).flatMap(({ group, filter, stat, other }) => {
		if (!labels.has(other)) return [];
		const switched: TradeQuery = {
			...query,
			query: {
				...query.query,
				stats: stats.map((sg, i) =>
					i === group
						? {
								...sg,
								filters: sg.filters.map((sf, j) =>
									j === filter ? { ...sf, id: other } : sf,
								),
							}
						: sg,
				),
			},
		};
		return [
			{
				group,
				filter,
				stat,
				fractured: stat.id.startsWith(FRACTURED),
				switched,
			},
		];
	});
}
