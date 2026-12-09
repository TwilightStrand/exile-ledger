import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { anointOf, oilsForStat } from "../../src/core/items/anoint";
import { ANOINT_OILS, OILS } from "../../src/core/items/anointOils";
import { parseOverview, type Rates } from "../../src/core/pricing";
import { parseFetchResponse } from "../../src/core/tradeApi";
import { ANOINT_ATTR, annotateAnoints } from "../../src/trade/anointOils";
import type { CaptureState } from "../../src/trade/captureFeed";
import poe1 from "../fixtures/poe-ninja/poe1-currency-standard.json";
import anointed from "../fixtures/trade/poe1-fetch-anointed.json";

const ROW = readFileSync(
	join(__dirname, "../fixtures/trade-dom/poe1-anointed-row.html"),
	"utf8",
);
const items = parseFetchResponse(anointed) ?? [];

const captureFor = (game: "poe1" | "poe2"): CaptureState => ({
	search: {
		kind: "search",
		game,
		realm: null,
		league: "Covens",
		search: { searchId: "abc", query: { query: {} }, total: 1, resultIds: [] },
	},
	results: new Map(items.map((item) => [item.id, item])),
});

const base = parseOverview(poe1, "poe1", "Standard", 0);
if (!base) throw new Error("fixture");
const rates: Rates = {
	...base,
	oils: { "Amber Oil": 0.12, "Silver Oil": 76.17 },
};

const note = () => document.querySelector<HTMLElement>(`[${ANOINT_ATTR}]`);

afterEach(() => {
	document.body.innerHTML = "";
});

describe("anointOf", () => {
	it("finds the oils for the anoint the trade API sends", () => {
		const [item] = items;
		expect(item && anointOf(item.mods)).toEqual({
			statId: "enchant.stat_2954116742|27163",
			oils: ["Amber", "Amber", "Silver"],
		});
	});

	it("ignores other enchants and unknown nodes", () => {
		expect(
			anointOf([
				{ kind: "enchant", text: "x", statIds: ["enchant.stat_1"] },
				{
					kind: "explicit",
					text: "Allocates Arcane Will",
					statIds: ["enchant.stat_2954116742|27163"],
				},
				{
					kind: "enchant",
					text: "Allocates Nothing",
					statIds: ["enchant.stat_2954116742|1"],
				},
			]),
		).toBeNull();
	});

	it("has three known oils for every anointable notable", () => {
		const recipes = Object.values(ANOINT_OILS);
		expect(recipes.length).toBeGreaterThan(400);
		for (const recipe of recipes) {
			expect(recipe).toHaveLength(3);
			for (const oil of recipe) expect(OILS).toContain(oil);
		}
	});
});

describe("annotateAnoints", () => {
	it("puts the oils and their cost right under the anoint line", () => {
		document.body.innerHTML = ROW;
		expect(annotateAnoints(document, captureFor("poe1"), rates, true)).toBe(1);
		const el = note();
		expect(el?.textContent).toBe(
			"Oils: Amber, Amber, Silver ≈ 76.4 c · 0.09 div",
		);
		expect(el?.previousElementSibling?.className).toBe(
			"item-mod item-mod--enchant",
		);
	});

	it("names the oils without a cost when prices are off or one is missing", () => {
		document.body.innerHTML = ROW;
		annotateAnoints(document, captureFor("poe1"), null, true);
		expect(note()?.textContent).toBe("Oils: Amber, Amber, Silver");
		annotateAnoints(
			document,
			captureFor("poe1"),
			{ ...rates, oils: { "Silver Oil": 76.17 } },
			true,
		);
		expect(note()?.textContent).toBe("Oils: Amber, Amber, Silver");
	});

	it("leaves the row alone when the next pass finds the same text", () => {
		document.body.innerHTML = ROW;
		annotateAnoints(document, captureFor("poe1"), rates, true);
		const first = note();
		annotateAnoints(document, captureFor("poe1"), rates, true);
		expect(note()).toBe(first);
		expect(document.querySelectorAll(`[${ANOINT_ATTR}]`)).toHaveLength(1);
	});

	it("removes the line when the site reuses the row for a listing without an anoint", () => {
		document.body.innerHTML = ROW;
		annotateAnoints(document, captureFor("poe1"), rates, true);
		const row = document.querySelector<HTMLElement>(".row");
		if (!row) throw new Error("fixture");
		row.dataset.id = "other";
		annotateAnoints(document, captureFor("poe1"), rates, true);
		expect(note()).toBeNull();
	});

	it("moves the line under the anoint when the site rebuilds the mod line", () => {
		document.body.innerHTML = ROW;
		annotateAnoints(document, captureFor("poe1"), rates, true);
		const line = document.querySelector(".item-mod--enchant");
		const rebuilt = document.createElement("div");
		rebuilt.className = "item-mod item-mod--enchant";
		rebuilt.innerHTML = line?.innerHTML ?? "";
		line?.replaceWith(rebuilt);
		annotateAnoints(document, captureFor("poe1"), rates, true);
		expect(document.querySelectorAll(`[${ANOINT_ATTR}]`)).toHaveLength(1);
		expect(note()?.previousElementSibling).toBe(rebuilt);
	});

	it("removes the line when turned off, and adds none on PoE2", () => {
		document.body.innerHTML = ROW;
		annotateAnoints(document, captureFor("poe1"), rates, true);
		annotateAnoints(document, captureFor("poe1"), rates, false);
		expect(note()).toBeNull();
		expect(annotateAnoints(document, captureFor("poe2"), rates, true)).toBe(0);
		expect(note()).toBeNull();
	});
});

describe("oilsForStat", () => {
	it.each([
		["enchant.stat_2954116742|58218", ["Clear", "Black", "Silver"]],
		["enchant.stat_2954116742|1", null],
		["enchant.stat_2954116742|constructor", null],
		["enchant.stat_2954116742", null],
		["explicit.stat_2954116742|58218", null],
	])("reads %s", (statId, oils) => {
		expect(oilsForStat(statId)).toEqual(oils);
	});
});
