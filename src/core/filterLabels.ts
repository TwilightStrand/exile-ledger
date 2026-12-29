import * as v from "valibot";
import { apiRoot } from "./tradeApiUrls";
import type { Game } from "./tradeUrl";

export interface FilterLabel {
	text: string;
	/** Option id to its text, e.g. "true" to "Yes". */
	options: ReadonlyMap<string, string>;
}

export interface FilterGroupLabel {
	title: string | null;
	filters: ReadonlyMap<string, FilterLabel>;
}

/** The trade site's filter groups in its own order and language. */
export type FilterLabels = ReadonlyMap<string, FilterGroupLabel>;
export type FilterLabelsByGame = Partial<Record<Game, FilterLabels>>;

const FilterListSchema = v.object({
	result: v.array(
		v.looseObject({
			id: v.string(),
			title: v.optional(v.nullable(v.string())),
			filters: v.array(
				v.looseObject({
					id: v.string(),
					text: v.optional(v.string()),
					option: v.optional(
						v.looseObject({
							options: v.optional(
								v.array(
									v.looseObject({
										id: v.nullable(v.union([v.string(), v.number()])),
										text: v.string(),
									}),
								),
							),
						}),
					),
				}),
			),
		}),
	),
});

export function parseFilterLabels(raw: unknown): FilterLabels | null {
	const parsed = v.safeParse(FilterListSchema, raw);
	if (!parsed.success) return null;
	return new Map(
		parsed.output.result.map((group) => [
			group.id,
			{
				title: group.title ?? null,
				filters: new Map(
					group.filters.map((filter) => [
						filter.id,
						{
							text: filter.text ?? filter.id,
							options: new Map(
								(filter.option?.options ?? []).flatMap((o) =>
									o.id === null ? [] : [[String(o.id), o.text] as const],
								),
							),
						},
					]),
				),
			},
		]),
	);
}

/** The site's filter list for a game; the same path on every host and language. */
export function filterListPath(game: Game): string {
	return `/api/${apiRoot(game)}/data/filters`;
}
