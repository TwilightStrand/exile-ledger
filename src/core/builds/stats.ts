import * as v from "valibot";
import type { ModKind } from "../tradeApi";
import type { BuildMod, LocalKinds } from "./buildItem";

/** The stat groups a build item's mods can land in; pseudo, league and map groups are left out. */
export const STAT_GROUPS = [
	"explicit",
	"implicit",
	"crafted",
	"fractured",
	"enchant",
] as const;
export type StatGroup = (typeof STAT_GROUPS)[number];

/** One searchable stat, as kept between visits: [group, id, text]. */
export type StatEntry = [group: StatGroup, id: string, text: string];

const StatsResponseSchema = v.object({
	result: v.array(
		v.looseObject({
			id: v.string(),
			entries: v.array(v.looseObject({ id: v.string(), text: v.string() })),
		}),
	),
});

/**
 * GGG's /api/trade/data/stats list, cut down to the groups and fields the
 * matcher reads. The full response is about 2 MB; this keeps about two thirds.
 */
export function compactStats(raw: unknown): StatEntry[] | null {
	const parsed = v.safeParse(StatsResponseSchema, raw);
	if (!parsed.success) return null;
	return parsed.output.result.flatMap((group) => {
		const id = STAT_GROUPS.find((g) => g === group.id);
		return id
			? group.entries.map((entry): StatEntry => [id, entry.id, entry.text])
			: [];
	});
}

export const StatEntriesSchema = v.array(
	v.tuple([v.picklist(STAT_GROUPS), v.string(), v.string()]),
);

export interface StatMatch {
	id: string;
	/** The number to filter on; null for mods without one. */
	value: number | null;
}

interface Candidate {
	id: string;
	local: boolean;
	/** As the trade site writes it, less any local suffix; breaks ties between stats that differ only in case. */
	text: string;
}

export type StatIndex = Map<string, Candidate[]>;

/**
 * Suffixes the trade site adds to tell an item's own stat from the global
 * one: "(Local)" on weapons, armour and flasks, "(Shields)" for block.
 */
const LOCAL_SUFFIX = / \((Local|Shields)\)$/;
const NUMBER = /\d+(?:\.\d+)?/g;

/** Case is ignored: the game and the trade site disagree on it now and then ("Chance To Bleed"). */
function keyOf(group: StatGroup, text: string): string {
	return `${group}\n${text.toLowerCase()}`;
}

export function buildStatIndex(entries: readonly StatEntry[]): StatIndex {
	const index: StatIndex = new Map();
	for (const [group, id, text] of entries) {
		const local = LOCAL_SUFFIX.test(text);
		const plain = text.replace(LOCAL_SUFFIX, "");
		const key = keyOf(group, plain);
		const list = index.get(key) ?? [];
		list.push({ id, local, text: plain });
		index.set(key, list);
	}
	return index;
}

interface Template {
	text: string;
	value: number | null;
}

/**
 * The mod line with its numbers swapped for "#", as the trade site writes
 * stats. "Adds 5 to 10" searches on the average, which is what the trade
 * site filters "# to #" stats by.
 */
function templateOf(line: string): Template {
	const numbers = (line.match(NUMBER) ?? []).map(Number);
	const text = line.replace(NUMBER, "#");
	const value =
		numbers.length === 0
			? null
			: /# to #/.test(text) && numbers.length >= 2
				? ((numbers[0] ?? 0) + (numbers[1] ?? 0)) / 2
				: (numbers[0] ?? null);
	return { text, value };
}

/**
 * Other spellings of the same stat. The trade site lists many stats once,
 * as "increased" or with a "+", and a line that reads "reduced" or "-"
 * searches as the negative of it.
 */
function variantsOf({ text, value }: Template): Template[] {
	const negated = value === null ? null : -value;
	const out: Template[] = [{ text, value }];
	// "-#" may open a line or follow a subject, as in "Non-Channelling
	// Skills have -# to Total Mana Cost".
	const minus = /(^|[ \n])-#/.exec(text);
	if (minus)
		out.push({
			text: `${text.slice(0, minus.index)}${minus[1]}+#${text.slice(minus.index + minus[0].length)}`,
			value: negated,
		});
	if (text.includes(" reduced "))
		out.push({
			text: text.replace(" reduced ", " increased "),
			value: negated,
		});
	if (text.includes(" increased "))
		out.push({
			text: text.replace(" increased ", " reduced "),
			value: negated,
		});
	if (text.includes(" less "))
		out.push({ text: text.replace(" less ", " more "), value: negated });
	if (text.includes(" more "))
		out.push({ text: text.replace(" more ", " less "), value: negated });
	// The trade site lists abyssal sockets in the plural only.
	if (text.endsWith(" Abyssal Socket")) out.push({ text: `${text}s`, value });
	// Path of Building ends granted skills with "Skill"; the trade site does not.
	if (text.endsWith(" Skill")) out.push({ text: text.slice(0, -6), value });
	return out;
}

/** Where the trade site files a mod of each kind, best guess first. */
const GROUPS_FOR: Record<ModKind, readonly StatGroup[]> = {
	explicit: ["explicit"],
	implicit: ["implicit"],
	crafted: ["crafted", "explicit"],
	fractured: ["fractured", "explicit"],
	enchant: ["enchant"],
	rune: ["explicit"],
};

/** Local defence stats; every other "(Local)" stat is a weapon's. */
const DEFENCE = /\b(Armour|Evasion|Energy Shield|Ward|Block)\b/i;

/**
 * The trade stat for one mod line. A stat that exists both plain and
 * "(Local)" is the local one when the item rolls that kind of local mod
 * (defences on armour and shields, attack stats on weapons), otherwise the
 * plain one. Among stats that differ only in case, the exact spelling wins.
 */
export function matchMod(
	index: StatIndex,
	mod: BuildMod,
	local: LocalKinds,
): StatMatch | null {
	// Some stats keep their number in the text, as "1 Added Passive Skill is
	// Fuel the Fight" does, so the line as written is tried first.
	const spellings = [
		{ text: mod.text, value: null },
		...variantsOf(templateOf(mod.text)),
	];
	for (const group of GROUPS_FOR[mod.kind]) {
		for (const variant of spellings) {
			const candidates = index.get(keyOf(group, variant.text));
			if (!candidates?.length) continue;
			const wantLocal = DEFENCE.test(variant.text)
				? local.armour
				: local.weapon;
			const fits = candidates.filter((c) => c.local === wantLocal);
			const pool = fits.length > 0 ? fits : candidates;
			const pick = pool.find((c) => c.text === variant.text) ?? pool[0];
			if (pick) return { id: pick.id, value: variant.value };
		}
	}
	return null;
}

export interface MatchedMod {
	mod: BuildMod;
	match: StatMatch | null;
}

/**
 * Matches an item's mod lines, joining two lines of the same kind where the
 * trade site has them as one stat: Path of Building writes each line of a
 * stat such as a flask's bleeding and corrupted blood immunity on its own,
 * while the trade site keeps the two together. The joined stat is tried
 * first, as its first line alone may also be a stat of its own.
 */
export function matchMods(
	index: StatIndex,
	mods: readonly BuildMod[],
	local: LocalKinds,
): MatchedMod[] {
	const out: MatchedMod[] = [];
	for (let i = 0; i < mods.length; i++) {
		const mod = mods[i];
		if (!mod) continue;
		const next = mods[i + 1];
		if (next && next.kind === mod.kind) {
			const joined = { kind: mod.kind, text: `${mod.text}\n${next.text}` };
			const match = matchMod(index, joined, local);
			if (match) {
				out.push({ mod: joined, match });
				i++;
				continue;
			}
		}
		out.push({ mod, match: matchMod(index, mod, local) });
	}
	return out;
}
