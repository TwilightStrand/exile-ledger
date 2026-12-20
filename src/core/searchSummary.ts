import * as v from "valibot";
import type { FilterLabels } from "./filterLabels";
import type { StatGroup, TradeQuery } from "./query";
import type { StatLabels } from "./searchNames";

export const MOD_KINDS = [
	"enchant",
	"implicit",
	"fractured",
	"crafted",
	"rune",
] as const;
export type ModKind = (typeof MOD_KINDS)[number];

export interface SummaryLine {
	label: string;
	value: string | null;
	/** Where the mod sits on the item, when it is not an ordinary explicit. */
	kind: ModKind | null;
	off: boolean;
}

export type SummaryGroup =
	| {
			kind: "filters";
			id: string;
			title: string | null;
			off: boolean;
			lines: SummaryLine[];
	  }
	| {
			kind: "stats";
			type: string;
			range: string | null;
			off: boolean;
			lines: SummaryLine[];
	  };

export function rangeText(min?: number, max?: number): string | null {
	if (min !== undefined && max !== undefined)
		return min === max ? `${min}` : `${min}–${max}`;
	if (min !== undefined) return `≥ ${min}`;
	if (max !== undefined) return `≤ ${max}`;
	return null;
}

const FilterValue = v.looseObject({
	option: v.optional(v.nullable(v.union([v.string(), v.number()]))),
	min: v.optional(v.number()),
	max: v.optional(v.number()),
	input: v.optional(v.string()),
});

const FilterGroupValue = v.looseObject({
	disabled: v.optional(v.boolean()),
	filters: v.optional(v.record(v.string(), v.unknown())),
});

function humanize(id: string): string {
	const words = id.replace(/_filters$/, "").replace(/_/g, " ");
	return words.charAt(0).toUpperCase() + words.slice(1);
}

function filterGroups(
	query: TradeQuery,
	labels: FilterLabels | null,
): SummaryGroup[] {
	const raw = query.query.filters ?? {};
	const known = labels ? [...labels.keys()] : [];
	const order = [
		...known.filter((id) => id in raw),
		...Object.keys(raw).filter((id) => !known.includes(id)),
	];
	return order.flatMap((groupId): SummaryGroup[] => {
		const group = v.safeParse(FilterGroupValue, raw[groupId]);
		if (!group.success) return [];
		const groupLabel = labels?.get(groupId);
		const lines = Object.entries(group.output.filters ?? {}).flatMap(
			([filterId, value]): SummaryLine[] => {
				const parsed = v.safeParse(FilterValue, value);
				if (!parsed.success) return [];
				const label = groupLabel?.filters.get(filterId);
				const { option, min, max, input } = parsed.output;
				const optionText =
					option === undefined || option === null
						? null
						: (label?.options.get(String(option)) ?? String(option));
				const parts = [optionText, rangeText(min, max), input ?? null].filter(
					(part): part is string => part !== null && part !== "",
				);
				if (parts.length === 0) return [];
				return [
					{
						label: label?.text ?? humanize(filterId),
						value: parts.join(" "),
						kind: null,
						off: false,
					},
				];
			},
		);
		if (lines.length === 0) return [];
		return [
			{
				kind: "filters",
				id: groupId,
				title: groupLabel?.title ?? humanize(groupId),
				off: group.output.disabled ?? false,
				lines,
			},
		];
	});
}

function modKindOf(id: string): ModKind | null {
	const prefix = id.slice(0, id.indexOf("."));
	return MOD_KINDS.find((kind) => kind === prefix) ?? null;
}

function statGroup(group: StatGroup, labels: StatLabels | null): SummaryGroup {
	return {
		kind: "stats",
		type: group.type,
		range: rangeText(group.value?.min, group.value?.max),
		off: group.disabled ?? false,
		lines: group.filters.map((filter) => {
			const range = rangeText(filter.value?.min, filter.value?.max);
			const weight = filter.value?.weight;
			return {
				label: labels?.get(filter.id) ?? filter.id,
				value:
					[range, weight === undefined ? null : `×${weight}`]
						.filter((part): part is string => part !== null)
						.join(" ") || null,
				kind: modKindOf(filter.id),
				off: filter.disabled ?? false,
			};
		}),
	};
}

/** Every filter of a search in the site's words: stat groups first, then the filter groups in the site's order. */
export function summarizeQuery(
	query: TradeQuery,
	stats: StatLabels | null,
	filters: FilterLabels | null,
): SummaryGroup[] {
	return [
		...(query.query.stats ?? [])
			.filter((group) => group.filters.length > 0)
			.map((group) => statGroup(group, stats)),
		...filterGroups(query, filters),
	];
}
