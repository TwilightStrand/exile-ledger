/// <reference types="vite/client" />
import anointedHtml from "../tests/fixtures/trade-dom/poe1-anointed-row.html?raw";
import rowHtml from "../tests/fixtures/trade-dom/poe1-result-row.html?raw";
import { enhance, fixtureItems } from "./enhance";
import { TRADE_CSS } from "./tradeCss";

// A live row with the site's own CSS and our marks on it, so placement can be
// checked without the trade site, which blocks automated browsers.
for (const href of TRADE_CSS) {
	const link = document.createElement("link");
	link.rel = "stylesheet";
	link.href = href;
	document.head.append(link);
}

const [item] = fixtureItems;
const host = document.getElementById("rows");
if (host && item) {
	// The fixture's own resultset wrapper is dropped for the page's scoped one.
	const row = rowHtml.slice(rowHtml.indexOf('<div class="row"'));
	const anointed = anointedHtml.slice(anointedHtml.indexOf('<div class="row"'));
	host.innerHTML =
		row
			.replace(/<\/div>\s*$/, "")
			.replace(/data-id="[^"]+"/, `data-id="${item.id}"`) +
		anointed.replace(/<\/div>\s*$/, "");
	enhance(document);
}
