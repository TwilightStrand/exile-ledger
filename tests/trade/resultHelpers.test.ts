import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	parseFetchResponse,
	parseSearch,
	type ResultItem,
} from "../../src/core/tradeApi";
import type { CaptureState } from "../../src/trade/captureFeed";
import {
	AFFIXES_ATTR,
	annotateResults,
	LINKS_ATTR,
	LISTED_ATTR,
	SITE_BUTTON_ATTR,
	SOCKETS_ATTR,
	TOOLS_ATTR,
} from "../../src/trade/resultHelpers";
import poe1Fetch from "../fixtures/trade/poe1-fetch-response.json";
import poe1SearchRequest from "../fixtures/trade/poe1-search-request.json";
import poe1SearchResponse from "../fixtures/trade/poe1-search-response.json";

const items = parseFetchResponse(poe1Fetch) ?? [];
const OFF = {
	listingTime: false,
	socketWarning: false,
	affixCount: false,
	itemTools: false,
};
const byId = new Map(items.map((item) => [item.id, item]));
const capture: CaptureState = { search: null, results: byId };
const poe1Capture = (): CaptureState => {
	const search = parseSearch(poe1SearchRequest, poe1SearchResponse);
	if (!search) throw new Error("fixture");
	return {
		search: {
			kind: "search",
			game: "poe1",
			realm: null,
			league: "Standard",
			search,
		},
		results: byId,
	};
};

function rows() {
	document.body.innerHTML = `<div class="resultset">${items
		.map(
			(item) =>
				`<div class="row" data-id="${item.id}"><div class="details"><div class="btns"></div></div></div>`,
		)
		.join("")}</div>`;
}

const marks = (attr: string) =>
	[...document.querySelectorAll(`[${attr}]`)].map((el) => el.textContent);

afterEach(() => {
	document.body.innerHTML = "";
});

describe("annotateResults", () => {
	it("shows the exact listing time on every row, before the buttons", () => {
		rows();
		annotateResults(document, capture, {
			...OFF,
			listingTime: true,
			socketWarning: false,
		});
		expect(marks(LISTED_ATTR)).toHaveLength(items.length);
		const first = document.querySelector(`[${LISTED_ATTR}]`);
		expect(first?.textContent).toMatch(/^Listed .*2022/);
		expect(first?.nextElementSibling?.className).toBe("btns");
	});

	it("warns only where item level caps the sockets", () => {
		rows();
		annotateResults(document, capture, {
			...OFF,
			listingTime: false,
			socketWarning: true,
		});
		// Fixture levels 86, 35 and 75: only the level 35 body armour is capped (5).
		expect(marks(SOCKETS_ATTR)).toEqual(["Item level 35: at most 5 sockets"]);
	});

	it("removes its notes when switched off and does not duplicate them", () => {
		rows();
		const on = { ...OFF, listingTime: true, socketWarning: true };
		annotateResults(document, capture, on);
		annotateResults(document, capture, on);
		expect(marks(LISTED_ATTR)).toHaveLength(items.length);
		annotateResults(document, capture, {
			...OFF,
			listingTime: false,
			socketWarning: false,
		});
		expect(marks(LISTED_ATTR)).toEqual([]);
		expect(marks(SOCKETS_ATTR)).toEqual([]);
	});
});

describe("item tools", () => {
	it("shows the affix count from mod tiers", () => {
		rows();
		annotateResults(document, poe1Capture(), { ...OFF, affixCount: true });
		const tools = document.querySelector(`[${TOOLS_ATTR}]`);
		expect(tools?.textContent).toBe("2P · 3S");
		expect(tools?.querySelector("span")?.title).toBe("2 prefixes, 3 suffixes");
	});

	it("copies PoE1's own game text", async () => {
		rows();
		const copied: string[] = [];
		annotateResults(
			document,
			poe1Capture(),
			{ ...OFF, itemTools: true },
			undefined,
			async (text) => {
				copied.push(text);
			},
		);
		document
			.querySelector<HTMLButtonElement>(`[${TOOLS_ATTR}] button`)
			?.click();
		await Promise.resolve();
		expect(copied).toEqual([items[0]?.text]);
		expect(copied[0]).toMatch(/^Item Class: Body Armours/);
	});

	it("links the base type's wiki page in a new tab without an opener", () => {
		rows();
		annotateResults(document, poe1Capture(), { ...OFF, itemTools: true });
		const link = document.querySelector<HTMLAnchorElement>(`[${TOOLS_ATTR}] a`);
		expect(link?.href).toBe("https://www.poewiki.net/wiki/Astral_Plate");
		expect(link?.target).toBe("_blank");
		expect(link?.rel).toContain("noopener");
	});

	it("adds PoEDB and Craft of Exile after the wiki for a rare", () => {
		rows();
		annotateResults(document, poe1Capture(), { ...OFF, itemTools: true });
		const links = [
			...document.querySelectorAll<HTMLAnchorElement>(`[${TOOLS_ATTR}] a`),
		].slice(0, 3);
		expect(links.map((a) => [a.textContent, a.href])).toEqual([
			["Wiki", "https://www.poewiki.net/wiki/Astral_Plate"],
			["PoEDB", "https://poedb.tw/us/Astral_Plate"],
			["Craft of Exile", "https://www.craftofexile.com/?b=45&bi=7492&lv=86"],
		]);
		expect(links[2]?.title).toBe("Open this Astral Plate in Craft of Exile");
	});

	it("treats a foil unique as the unique, with no crafting link", () => {
		const [foil] =
			parseFetchResponse({
				result: [
					{
						...poe1Fetch.result[0],
						item: {
							...poe1Fetch.result[0]?.item,
							frameType: 9,
							name: "Mageblood",
							baseType: "Heavy Belt",
							typeLine: "Heavy Belt",
						},
					},
				],
			}) ?? [];
		expect(foil?.rarity).toBe("Unique");
		document.body.innerHTML = `<div class="resultset"><div class="row" data-id="${foil?.id}"><div class="details"><div class="btns"></div></div></div></div>`;
		annotateResults(
			document,
			{ ...poe1Capture(), results: new Map(foil ? [[foil.id, foil]] : []) },
			{ ...OFF, itemTools: true },
		);
		const links = [
			...document.querySelectorAll<HTMLAnchorElement>(`[${TOOLS_ATTR}] a`),
		];
		expect(links.map((a) => a.href)).toEqual([
			"https://www.poewiki.net/wiki/Mageblood",
			"https://poedb.tw/us/Mageblood",
		]);
		expect(links[0]?.title).toBe("Open Mageblood on the wiki");
	});

	it("does not rebuild unchanged tools", () => {
		rows();
		const options = { ...OFF, affixCount: true, itemTools: true };
		annotateResults(document, poe1Capture(), options);
		const first = document.querySelector(`[${TOOLS_ATTR}]`);
		annotateResults(document, poe1Capture(), options);
		expect(document.querySelector(`[${TOOLS_ATTR}]`)).toBe(first);
		annotateResults(document, poe1Capture(), OFF);
		expect(document.querySelector(`[${TOOLS_ATTR}]`)).toBe(null);
	});
});

/** The live row's markup, carrying the first fixture item's id. */
function liveRow() {
	document.body.innerHTML = readFileSync(
		join(process.cwd(), "tests/fixtures/trade-dom/poe1-result-row.html"),
		"utf8",
	).replace(/data-id="[^"]+"/, `data-id="${items[0]?.id}"`);
}

describe("item tools on the live row", () => {
	it("puts the links in the item column, beside the site's buttons", () => {
		liveRow();
		annotateResults(document, poe1Capture(), { ...OFF, itemTools: true });
		const links = document.querySelector(`.left > [${LINKS_ATTR}]`);
		expect(
			[...(links?.querySelectorAll("a") ?? [])].map((a) => a.textContent),
		).toEqual(["Wiki", "PoEDB", "Craft of Exile"]);
	});

	it("leaves copying to the site's own button", () => {
		liveRow();
		annotateResults(document, poe1Capture(), { ...OFF, itemTools: true });
		expect(document.querySelector(`[${TOOLS_ATTR}]`)).toBeNull();
	});

	it("puts the affix count on the Item Level line, outside the searchable field", () => {
		liveRow();
		const options = { ...OFF, itemTools: true, affixCount: true };
		annotateResults(document, poe1Capture(), options);
		const count = document.querySelector(`[${AFFIXES_ATTR}]`);
		expect(count?.parentElement?.textContent).toBe("Item Level: 87 · 2P · 3S");
		expect(count?.previousElementSibling?.getAttribute("data-field")).toBe(
			"ilvl",
		);
		expect(document.querySelector(`[${TOOLS_ATTR}]`)).toBeNull();
		annotateResults(document, poe1Capture(), OFF);
		expect(document.querySelector(`[${AFFIXES_ATTR}]`)).toBeNull();
	});

	it("copies itself where the site's copy button is hidden or missing", () => {
		const options = { ...OFF, itemTools: true };
		liveRow();
		document.querySelector(".left > button.copy")?.classList.add("hidden");
		annotateResults(document, poe1Capture(), options);
		expect(document.querySelector(`[${TOOLS_ATTR}] button`)).not.toBeNull();
		liveRow();
		document.querySelector(".left > button.copy")?.remove();
		annotateResults(document, poe1Capture(), options);
		expect(document.querySelector(`[${TOOLS_ATTR}] button`)).not.toBeNull();
		expect(document.querySelector(`.left > [${LINKS_ATTR}]`)).not.toBeNull();
		expect(document.querySelector(`[${TOOLS_ATTR}] a`)).toBeNull();
	});

	it("leaves the row alone when run again", () => {
		liveRow();
		const options = { ...OFF, itemTools: true, affixCount: true };
		annotateResults(document, poe1Capture(), options);
		const changes: MutationRecord[] = [];
		const observer = new MutationObserver((records) =>
			changes.push(...records),
		);
		observer.observe(document.body, {
			childList: true,
			subtree: true,
			characterData: true,
		});
		annotateResults(document, poe1Capture(), options);
		changes.push(...observer.takeRecords());
		observer.disconnect();
		expect(changes).toEqual([]);
	});

	it("shows no affix count on a unique", () => {
		liveRow();
		const [first] = items;
		if (!first) throw new Error("fixture");
		const unique: ResultItem = { ...first, rarity: "Unique" };
		annotateResults(
			document,
			{ ...poe1Capture(), results: new Map([[unique.id, unique]]) },
			{ ...OFF, affixCount: true },
		);
		expect(document.querySelector(`[${AFFIXES_ATTR}]`)).toBeNull();
		expect(document.querySelector(`[${TOOLS_ATTR}]`)).toBeNull();
	});

	it("drops the affix count when a reused row loses its Item Level line", () => {
		liveRow();
		const options = { ...OFF, affixCount: true };
		annotateResults(document, poe1Capture(), options);
		const level = document.querySelector('[data-field="ilvl"]');
		level?.removeAttribute("data-field");
		annotateResults(document, poe1Capture(), options);
		expect(document.querySelectorAll(`[${AFFIXES_ATTR}]`)).toHaveLength(0);
		expect(document.querySelector(`[${TOOLS_ATTR}]`)?.textContent).toBe(
			"2P · 3S",
		);
	});

	it("rebuilds the links for another item in the same row", () => {
		liveRow();
		annotateResults(document, poe1Capture(), { ...OFF, itemTools: true });
		const row = document.querySelector<HTMLElement>(".row");
		const other = items.find((i) => i.id !== items[0]?.id);
		if (!row || !other) throw new Error("fixture");
		row.dataset.id = other.id;
		annotateResults(document, poe1Capture(), { ...OFF, itemTools: true });
		const first = document.querySelector(`[${LINKS_ATTR}] a`);
		expect(first?.getAttribute("title")).toContain(other.baseType);
	});

	it("labels the site's own buttons, ahead of the links", () => {
		liveRow();
		annotateResults(document, poe1Capture(), { ...OFF, itemTools: true });
		const row = document.querySelector(`[${LINKS_ATTR}]`);
		expect(
			[...(row?.children ?? [])].map((el) => [
				el.getAttribute(SITE_BUTTON_ATTR),
				el.textContent,
			]),
		).toEqual([
			["refresh", "Refresh"],
			["copy", "Copy item"],
			["filter", "Filter by stats"],
			[null, "Wiki"],
			[null, "PoEDB"],
			[null, "Craft of Exile"],
		]);
	});

	it("clicks the site's own button", () => {
		liveRow();
		annotateResults(document, poe1Capture(), { ...OFF, itemTools: true });
		const clicked: string[] = [];
		for (const button of document.querySelectorAll(".left > button"))
			button.addEventListener("click", () => clicked.push(button.className));
		for (const kind of ["refresh", "copy", "filter"])
			document
				.querySelector<HTMLElement>(`[${SITE_BUTTON_ATTR}="${kind}"]`)
				?.click();
		expect(clicked).toEqual(["refresh", "copy", "searchBy"]);
	});

	it("labels only the site's buttons that are there", () => {
		liveRow();
		document.querySelector(".left > button.refresh")?.remove();
		annotateResults(document, poe1Capture(), { ...OFF, itemTools: true });
		expect(
			[...document.querySelectorAll(`[${SITE_BUTTON_ATTR}]`)].map((el) =>
				el.getAttribute(SITE_BUTTON_ATTR),
			),
		).toEqual(["copy", "filter"]);
	});

	it("does not click a copy button the site has hidden since", () => {
		liveRow();
		annotateResults(document, poe1Capture(), { ...OFF, itemTools: true });
		const site = document.querySelector(".left > button.copy");
		let clicks = 0;
		site?.addEventListener("click", () => clicks++);
		site?.classList.add("hidden");
		document
			.querySelector<HTMLElement>(`[${SITE_BUTTON_ATTR}="copy"]`)
			?.click();
		expect(clicks).toBe(0);
	});

	it("labels the site's buttons on a row with no captured item", () => {
		liveRow();
		annotateResults(
			document,
			{ ...poe1Capture(), results: new Map() },
			{ ...OFF, itemTools: true },
		);
		const row = document.querySelector(`[${LINKS_ATTR}]`);
		expect(row?.querySelectorAll(`[${SITE_BUTTON_ATTR}]`)).toHaveLength(3);
		expect(row?.querySelector("a")).toBeNull();
	});

	it("removes the links when switched off", () => {
		liveRow();
		annotateResults(document, poe1Capture(), { ...OFF, itemTools: true });
		annotateResults(document, poe1Capture(), OFF);
		expect(document.querySelector(`[${LINKS_ATTR}]`)).toBeNull();
	});
});
