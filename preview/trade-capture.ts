import { SELECTORS } from "../src/trade/selectors";
import { enhance, fixtureItems } from "./enhance";

// A saved trade page has no API data behind it, so each row takes a fixture
// item in turn: the marks show what the item would get, not what the row
// lists. Add ?small-logo to the URL to see that setting.
const rows = document.querySelectorAll<HTMLElement>(SELECTORS.resultRow);
rows.forEach((row, index) => {
	const item = fixtureItems[index % fixtureItems.length];
	if (item) row.dataset.id = item.id;
});
enhance(document, new URLSearchParams(location.search).has("small-logo"));
