/**
 * Every selector for the trade site's own DOM lives here, so a site update is
 * a one-file fix. Most come from Better Trading's enhancers (MIT), which target
 * the same pages; the result row ones are checked against a live PoE1 row
 * (tests/fixtures/trade-dom/poe1-result-row.html).
 */
export const SELECTORS = {
	resultRow: ".resultset > div.row[data-id]",
	resultList: ".resultset",
	// `.item-mod` is the live PoE1 card (tests/fixtures/trade-dom); the older
	// classes are what Better Trading targets and what the PoE2 fixture models,
	// as no live PoE2 row has been captured yet.
	modLine:
		".item-mod, .enchantMod, .implicitMod, .fracturedMod, .explicitMod, .craftedMod, .runeMod, .pseudoMod",
	// Names the line's stat, so a line is matched by id, not by wording.
	modStat: '[data-field^="stat."]',
	// One mod line on the item card; its stat span carries data-field="stat.<id>".
	itemMod: ".item-mod",
	// The asking price on its own; `.price` also holds the gold fee below it.
	// It is the site's clickable sort control, so marks go after it.
	askingPrice: '.details [data-field="price"]',
	price: ".price",
	// The item's column, where the site shows its own icon buttons on hover.
	itemColumn: ".left",
	// On the item card; clicking these searchable fields adds a filter, so
	// marks go beside them, never inside.
	itemLevel: '[data-field="ilvl"]',
	// The site's icon buttons, shown on hover. A hidden copy button is the
	// site's own "not for this item".
	siteRefresh: ".left > button.refresh",
	siteCopy: ".left > button.copy:not(.hidden)",
	siteCopyAny: ".left > button.copy",
	siteFilter: ".left > button.searchBy",
	logoLink: ".wrapper > .logo > a",
	actions: ".details .btns",
	details: ".details",
	buttons: ".btns",
	// The search form; these match what TFT targets on both games' sites.
	itemSearch: ".search-left input",
	statPane: ".search-advanced-pane.brown",
	addStatFilter:
		".search-advanced-pane.brown .filter-group-body input.multiselect__input",
	statFilter: ".filter",
	minMax: "input.minmax",
	filtersHidden: ".search-advanced-hidden",
	toggleFilters: ".toggle-search-btn",
	clearButton: ".clear-btn",
} as const;
