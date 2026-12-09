import type { ModKind, Rarity } from "../tradeApi";
import {
	type BuildItem,
	type BuildMod,
	linksOf,
	localKindsOf,
} from "./buildItem";

/**
 * Far above any real build (large ones decode to about 1 MB), and low enough
 * that a code crafted to inflate without end cannot exhaust memory.
 */
const MAX_DECODED_BYTES = 16 * 1024 * 1024;

/**
 * Path of Building codes are zlib-compressed XML in URL-safe base64. Returns
 * null for anything that does not decode, so a damaged code leaves the panel
 * empty instead of throwing.
 */
export async function decodePobCode(
	code: string,
	maxBytes: number = MAX_DECODED_BYTES,
): Promise<string | null> {
	try {
		const base64 = code.trim().replace(/-/g, "+").replace(/_/g, "/");
		const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
		const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
		const reader = new Blob([bytes])
			.stream()
			.pipeThrough(new DecompressionStream("deflate"))
			.getReader();
		const decoder = new TextDecoder();
		let text = "";
		let size = 0;
		for (;;) {
			const { done, value } = await reader.read();
			if (done) return text + decoder.decode();
			size += value.byteLength;
			if (size > maxBytes) {
				await reader.cancel();
				return null;
			}
			text += decoder.decode(value, { stream: true });
		}
	} catch {
		return null;
	}
}

const ENTITIES: Record<string, string> = {
	amp: "&",
	lt: "<",
	gt: ">",
	quot: '"',
	apos: "'",
};

/** The highest Unicode code point; String.fromCodePoint throws above it. */
const MAX_CODE_POINT = 0x10ffff;

function unescapeXml(text: string): string {
	return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, code: string) => {
		if (!code.startsWith("#")) return ENTITIES[code] ?? whole;
		const point = /^#x/i.test(code)
			? Number.parseInt(code.slice(2), 16)
			: Number.parseInt(code.slice(1), 10);
		return point <= MAX_CODE_POINT ? String.fromCodePoint(point) : whole;
	});
}

/**
 * Each `<name ...>body</name>` in order, as [attributes, body]. Walked with
 * indexOf rather than a lazy regex: on an element left unclosed, the regex
 * rescans to the end for every start tag, and a small crafted code would
 * hang the tab.
 */
function* elements(
	xml: string,
	name: string,
): Generator<[attrs: string, body: string]> {
	const open = new RegExp(`<${name}\\b`, "g");
	const close = `</${name}>`;
	for (let match = open.exec(xml); match; match = open.exec(xml)) {
		const tagEnd = xml.indexOf(">", match.index);
		if (tagEnd === -1) return;
		const end = xml.indexOf(close, tagEnd);
		if (end === -1) return;
		yield [
			xml.slice(match.index + name.length + 1, tagEnd),
			xml.slice(tagEnd + 1, end),
		];
		open.lastIndex = end + close.length;
	}
}

function attr(tag: string, name: string): string | null {
	const match = new RegExp(`\\b${name}="([^"]*)"`).exec(tag);
	return match?.[1] === undefined ? null : unescapeXml(match[1]);
}

const RARITIES: Record<string, Rarity> = {
	NORMAL: "Normal",
	MAGIC: "Magic",
	RARE: "Rare",
	UNIQUE: "Unique",
	// Foil uniques; the trade site files them under unique rarity.
	RELIC: "Unique",
};

/** Kind tokens Path of Building puts in front of a mod line. */
const KIND_TOKENS: Record<string, ModKind> = {
	crafted: "crafted",
	fractured: "fractured",
	enchant: "enchant",
	// Searing Exarch and Eater of Worlds mods are implicits on the trade site.
	exarch: "implicit",
	eater: "implicit",
};

/** Item lines that describe state rather than a mod. */
const STATE_LINES = new Set([
	"Corrupted",
	"Historic",
	"Mirrored",
	"Split",
	"Unidentified",
	"Fractured Item",
	"Synthesised Item",
]);

const BODY_PART_SLOT = /^(Head|Body|Arm|Leg)$/;

/** Path of Building's default roll when a line has a range but no {range:} token. */
const DEFAULT_RANGE = 0.5;

function rolled(min: number, max: number, range: number): string {
	const value = min + (max - min) * range;
	const integral = Number.isInteger(min) && Number.isInteger(max);
	return String(integral ? Math.round(value) : Math.round(value * 100) / 100);
}

interface ModLine {
	text: string;
	kind: ModKind | null;
	variants: number[] | null;
}

function parseModLine(line: string): ModLine {
	let rest = line;
	let kind: ModKind | null = null;
	let variants: number[] | null = null;
	let range = DEFAULT_RANGE;
	for (;;) {
		const token = /^\{([a-z_]+)(?::([^}]*))?\}/.exec(rest);
		if (!token) break;
		const [whole, name = "", value = ""] = token;
		rest = rest.slice(whole.length);
		if (name === "variant")
			variants = value.split(",").map((n) => Number.parseInt(n, 10));
		else if (name === "range") {
			const parsed = Number.parseFloat(value);
			if (Number.isFinite(parsed)) range = parsed;
		} else {
			const next = KIND_TOKENS[name];
			// "{enchant}{crafted}" is an enchant; the crafted mark is how
			// Path of Building flags lines the user added by hand.
			if (next && kind !== "enchant") kind = next;
		}
	}
	const text = rest.replace(
		/\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g,
		(_, min: string, max: string) =>
			rolled(Number.parseFloat(min), Number.parseFloat(max), range),
	);
	return { text: text.trim(), kind, variants };
}

/**
 * Path of Building counts enchants among an item's implicits and marks them
 * "{crafted}" (anoints, cluster jewel enchants, lab enchants), so a crafted
 * line inside the implicit block is an enchant.
 */
function kindOf(token: ModKind | null, implicit: boolean): ModKind {
	if (implicit) return token === "crafted" ? "enchant" : (token ?? "implicit");
	return token ?? "explicit";
}

/** One item's text as Path of Building stores it, for the slot it is equipped in. */
export function parsePobItem(raw: string, slot: string): BuildItem | null {
	const lines = unescapeXml(raw.replace(/<ModRange\b[^>]*\/>/g, ""))
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter(Boolean);
	const rarity = RARITIES[/^Rarity: (\w+)/.exec(lines[0] ?? "")?.[1] ?? ""];
	if (!rarity) return null;
	const named = rarity === "Rare" || rarity === "Unique";
	const name = named ? (lines[1] ?? "") : "";
	const written =
		rarity === "Magic" ? null : ((named ? lines[2] : lines[1]) ?? null);
	// Covens body parts carry their tier in front of the base ("Greater
	// Charred Leg"); the trade site knows only the base.
	const baseType =
		written && BODY_PART_SLOT.test(slot)
			? written.replace(/^(Greater|Lesser) /, "")
			: written;

	let selected: number | null = null;
	// Watcher's Eye, Megalomaniac and the like show one line per selected
	// alt variant as well as the main one.
	const alts = new Set<number>();
	let variantCount = 0;
	let links = 0;
	let corrupted = false;
	let implicitsLeft: number | null = null;
	const mods: BuildMod[] = [];
	for (const line of lines.slice(named ? 3 : 2)) {
		if (implicitsLeft === null) {
			const variant = /^Selected Variant: (\d+)/.exec(line);
			if (variant?.[1]) selected = Number.parseInt(variant[1], 10);
			const alt = /^Selected Alt Variant(?: \w+)?: (\d+)/.exec(line);
			if (alt?.[1]) alts.add(Number.parseInt(alt[1], 10));
			if (/^Variant: /.test(line)) variantCount++;
			const sockets = /^Sockets: (.+)/.exec(line);
			if (sockets?.[1]) links = linksOf(sockets[1]);
			const implicits = /^Implicits: (\d+)/.exec(line);
			if (implicits?.[1]) implicitsLeft = Number.parseInt(implicits[1], 10);
			continue;
		}
		if (STATE_LINES.has(line)) {
			if (line === "Corrupted") corrupted = true;
			continue;
		}
		const mod = parseModLine(line);
		const implicit = implicitsLeft > 0;
		if (implicit) implicitsLeft--;
		// Path of Building shows the newest variant when none is selected.
		const shown = selected ?? (variantCount > 0 ? variantCount : null);
		if (
			mod.variants &&
			shown !== null &&
			!mod.variants.some((v) => v === shown || alts.has(v))
		)
			continue;
		if (!mod.text) continue;
		mods.push({ kind: kindOf(mod.kind, implicit), text: mod.text });
	}
	return {
		slot,
		rarity,
		name,
		baseType,
		mods,
		links,
		corrupted,
		local: localKindsOf(slot, baseType),
	};
}

/** Slots worth searching for; weapon swap sets are left out unless the build uses them. */
function equippedSlots(xml: string): [slot: string, itemId: string][] {
	const items = /<Items\b([^>]*)>/.exec(xml)?.[1] ?? "";
	const active = attr(items, "activeItemSet");
	const sets = [...elements(xml, "ItemSet")];
	const set = sets.find(([tag]) => attr(tag, "id") === active) ?? sets[0];
	const scope = set?.[1] ?? xml;
	const swaps = set ? attr(set[0], "useSecondWeaponSet") === "true" : false;
	return [...scope.matchAll(/<Slot\b([^>]*)\/>/g)].flatMap(([, tag = ""]) => {
		const name = attr(tag, "name");
		const itemId = attr(tag, "itemId");
		if (!name || !itemId || itemId === "0") return [];
		if (/Swap/.test(name) && !swaps) return [];
		return [[name, itemId]];
	});
}

/** Jewels socketed in the active passive tree. */
function treeJewels(xml: string): [slot: string, itemId: string][] {
	const [tree] = elements(xml, "Tree");
	if (!tree) return [];
	const specs = [...elements(tree[1], "Spec")];
	const index = Number.parseInt(attr(tree[0], "activeSpec") ?? "1", 10);
	const spec = specs[index - 1] ?? specs[0];
	return [...(spec?.[1] ?? "").matchAll(/<Socket\b([^>]*)\/>/g)].flatMap(
		([, tag = ""]) => {
			const itemId = attr(tag, "itemId");
			return itemId && itemId !== "0" ? [["Jewel", itemId]] : [];
		},
	);
}

/** The root of a PoE1 build; PoE2 builds use <PathOfBuilding2>, which the PoE1 stat list cannot search. */
const POE1_ROOT = /^(?:\s*<\?xml[^>]*\?>)?\s*<PathOfBuilding[\s>]/;

/** Every equipped item and tree jewel in a decoded Path of Building build; none for a PoE2 build. */
export function parsePobBuild(xml: string): BuildItem[] {
	if (!POE1_ROOT.test(xml)) return [];
	const texts = new Map<string, string>();
	for (const [tag, body] of elements(xml, "Item")) {
		const id = attr(tag, "id");
		if (id) texts.set(id, body);
	}
	return [...equippedSlots(xml), ...treeJewels(xml)].flatMap(
		([slot, itemId]) => {
			const text = texts.get(itemId);
			const item = text === undefined ? null : parsePobItem(text, slot);
			return item ? [item] : [];
		},
	);
}

/**
 * The build's path on pobb.in, which its code is served under with "/raw"
 * added: "uAAxQhuzsKah" for an anonymous build, "u/<name>/<id>" for one saved
 * to an account. pobb.in allows any account name without "/" or ":", and
 * writes one with a "#1234" tag as "%23", which the fetch passes on as is. Anonymous ids are 12 characters; asking for at least 10
 * keeps the site's own pages, such as "/privacy", from fetching a build that
 * is not there.
 */
export function pobbBuildPath(pathname: string): string | null {
	const match = /^\/([A-Za-z0-9_-]{10,}|u\/[^/:]+\/[A-Za-z0-9_-]+)\/?$/.exec(
		pathname,
	);
	return match?.[1] ?? null;
}
