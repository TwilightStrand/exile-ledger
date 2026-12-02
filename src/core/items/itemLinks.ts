import type { ModKind } from "../tradeApi";
import type { Game } from "../tradeUrl";
import {
	CRAFT_OF_EXILE_BASES,
	type CraftOfExileBase,
} from "./craftOfExileBases";

interface LinkItem {
	rarity: string | null;
	name: string;
	baseType: string;
	ilvl: number | null;
	mods: readonly { kind: ModKind; text: string }[];
}

/** The page an item's wiki and PoEDB links open: the unique's own, otherwise its base. */
export function pageTitleOf(item: {
	rarity: string | null;
	name: string;
	baseType: string;
}): string | null {
	const title =
		item.rarity === "Unique" && item.name ? item.name : item.baseType;
	return title || null;
}

/** The wiki page for an item: the unique's own page, otherwise its base type. */
export function wikiUrl(
	game: Game,
	item: { rarity: string | null; name: string; baseType: string },
): string | null {
	const title = pageTitleOf(item);
	if (!title) return null;
	const host = game === "poe2" ? "www.poe2wiki.net" : "www.poewiki.net";
	return `https://${host}/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`;
}

/** PoEDB drops apostrophes and commas from its page names: "Kaom's Heart" is /us/Kaoms_Heart. */
export function poedbUrl(game: Game, item: LinkItem): string | null {
	const title = pageTitleOf(item);
	if (!title) return null;
	const host = game === "poe2" ? "poe2db.tw" : "poedb.tw";
	const slug = title.replace(/[',]/g, "").replaceAll(" ", "_");
	return `https://${host}/us/${encodeURIComponent(slug)}`;
}

let bases: ReadonlyMap<string, readonly CraftOfExileBase[]> | null = null;

/** Same reduction the generator applies to Craft of Exile's implicits. */
const implicitKey = (text: string) =>
	text
		.replace(/[^A-Za-z ]/g, "")
		.replace(/\s+/g, " ")
		.trim();

/**
 * Craft of Exile opened on the item's base at its item level. PoE1 only: its
 * PoE2 calculator uses other ids. Uniques are left out since they cannot be
 * crafted. Two-Toned Boots and a few rings share one name across variants
 * that differ only by implicit, so the implicit picks the variant; when an
 * eldritch or corrupted implicit has replaced it, there is no link rather
 * than one to a guessed variant, except where the variants share a base and
 * that alone can be opened.
 */
export function craftOfExileUrl(game: Game, item: LinkItem): string | null {
	if (game !== "poe1" || item.rarity === "Unique") return null;
	bases ??= new Map(CRAFT_OF_EXILE_BASES);
	const variants = bases.get(item.baseType);
	const first = variants?.[0];
	if (!variants || !first) return null;
	const implicits = new Set(
		item.mods
			.filter((m) => m.kind === "implicit")
			.map((m) => implicitKey(m.text)),
	);
	const match =
		variants.length === 1
			? first
			: variants.find(([, , key]) => key !== undefined && implicits.has(key));
	const sharedBase = variants.every(([base]) => base === first[0]);
	if (!match && !sharedBase) return null;
	const url = new URL("https://www.craftofexile.com/");
	url.searchParams.set("b", String(match?.[0] ?? first[0]));
	if (match) url.searchParams.set("bi", String(match[1]));
	if (item.ilvl !== null) url.searchParams.set("lv", String(item.ilvl));
	return url.href;
}

/**
 * Timeless jewels by name, with the jewel number and conquerors the seed
 * viewer at vilsol.github.io/timeless-jewels uses (its data/jewels.go).
 */
const TIMELESS_JEWELS: ReadonlyMap<
	string,
	{ id: number; conquerors: readonly string[] }
> = new Map([
	[
		"Glorious Vanity",
		{ id: 1, conquerors: ["Xibaqua", "Zerphi", "Ahuana", "Doryani"] },
	],
	[
		"Lethal Pride",
		{ id: 2, conquerors: ["Kaom", "Rakiata", "Kiloava", "Akoya"] },
	],
	[
		"Brutal Restraint",
		{ id: 3, conquerors: ["Deshret", "Balbala", "Asenath", "Nasima"] },
	],
	[
		"Militant Faith",
		{ id: 4, conquerors: ["Venarius", "Maxarius", "Dominus", "Avarius"] },
	],
	[
		"Elegant Hubris",
		{ id: 5, conquerors: ["Cadiro", "Victario", "Chitus", "Caspiro"] },
	],
	["Heroic Tragedy", { id: 6, conquerors: ["Vorana", "Uhtred", "Medved"] }],
]);

/**
 * The seed viewer opened on a timeless jewel's seed and conqueror. Both are in
 * the jewel's first explicit line, worded per jewel ("Bathed in the blood of
 * 8000 sacrificed in the name of Xibaqua"), always with the conqueror last.
 */
export function timelessJewelUrl(game: Game, item: LinkItem): string | null {
	if (game !== "poe1" || item.rarity !== "Unique") return null;
	const jewel = TIMELESS_JEWELS.get(item.name);
	if (!jewel) return null;
	for (const mod of item.mods) {
		if (mod.kind !== "explicit") continue;
		const conqueror = jewel.conquerors.find((c) => mod.text.endsWith(` ${c}`));
		const seed = /\d+/.exec(mod.text)?.[0];
		if (!conqueror || !seed) continue;
		const url = new URL("https://vilsol.github.io/timeless-jewels/tree");
		url.searchParams.set("jewel", String(jewel.id));
		url.searchParams.set("conqueror", conqueror);
		url.searchParams.set("seed", seed);
		url.searchParams.set("mode", "seed");
		return url.href;
	}
	return null;
}
