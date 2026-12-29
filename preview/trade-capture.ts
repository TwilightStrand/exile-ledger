import { SELECTORS } from "../src/trade/selectors";
import { capturedPage } from "./capturedPage";
import { enhance, fixturesFor } from "./enhance";

// A saved trade page has no API data behind it, so each row takes a fixture
// item of the page's game in turn: the marks show what the item would get,
// not what the row lists. Add ?small-logo to the URL to see that setting,
// ?no-panel to leave the panel out; the preview's own URL parameters work
// here too.
const location_ = capturedPage(document)?.location;
const game = location_?.game ?? "poe1";
const league = location_?.league ?? "Standard";
const { items } = fixturesFor(game);
const rows = document.querySelectorAll<HTMLElement>(SELECTORS.resultRow);
const known = new Set(items.map((item) => item.id));
rows.forEach((row, index) => {
	if (row.dataset.id && known.has(row.dataset.id)) return;
	const item = items[index % items.length];
	if (item) row.dataset.id = item.id;
});
const params = new URLSearchParams(location.search);
enhance(document, game, league, params.has("small-logo"));

if (!params.has("no-panel")) {
	document.documentElement.setAttribute("data-preview-capture", "");
	const app = document.createElement("div");
	app.id = "app";
	document.body.append(app);
	import("./main");
}
