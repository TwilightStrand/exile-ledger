/// <reference types="vite/client" />
import type { Game } from "../src/core/tradeUrl";
import poe1AnointedHtml from "../tests/fixtures/trade-dom/poe1-anointed-row.html?raw";
import poe1RowHtml from "../tests/fixtures/trade-dom/poe1-result-row.html?raw";
import poe2RowsHtml from "../tests/fixtures/trade-dom/poe2-result-rows.html?raw";
import { enhance, fixturesFor } from "./enhance";
import { TRADE_CSS } from "./tradeCss";

export function loadTradeCss(doc: Document): void {
	for (const href of TRADE_CSS) {
		if (doc.querySelector(`link[href="${href}"]`)) continue;
		const link = doc.createElement("link");
		link.rel = "stylesheet";
		link.href = href;
		doc.head.append(link);
	}
}

const RESULTSET = '<div class="resultset">';
const rowsOnly = (html: string) =>
	html
		.slice(html.indexOf(RESULTSET) + RESULTSET.length)
		.replace(/<\/div>\s*$/, "");

function rowsFor(game: Game): string {
	if (game === "poe2") return rowsOnly(poe2RowsHtml);
	const [item] = fixturesFor("poe1").items;
	const first = rowsOnly(poe1RowHtml);
	return (
		(item ? first.replace(/data-id="[^"]+"/, `data-id="${item.id}"`) : first) +
		rowsOnly(poe1AnointedHtml)
	);
}

/** Fills a resultset with the game's captured rows and runs our marks on them. */
export function fillRows(host: HTMLElement, game: Game, league: string): void {
	host.innerHTML = rowsFor(game);
	enhance(host.ownerDocument, game, league);
}
