import { describe, expect, it } from "vitest";
import {
	DEFAULT_UI_STATE,
	parseUiState,
	setCollapsed,
	setLastFolder,
} from "../../src/core/uiState";

describe("uiState", () => {
	it("defaults to nothing collapsed", () => {
		expect(parseUiState(undefined)).toEqual(DEFAULT_UI_STATE);
		expect(parseUiState({ collapsed: [1], panelOpen: false })).toEqual({
			...DEFAULT_UI_STATE,
			panelOpen: false,
		});
	});

	it("keeps the remembered leagues, and forgets them all when one is unreadable", () => {
		expect(
			parseUiState({ leagues: { poe1: "Covens", poe2: 3 } }).leagues,
		).toEqual({});
		expect(parseUiState({ leagues: { poe1: "Covens" } }).leagues).toEqual({
			poe1: "Covens",
		});
		expect(parseUiState({ syncDismissed: "quota:" }).syncDismissed).toBe(
			"quota:",
		);
	});

	it("adds and removes collapsed folders without duplicates", () => {
		const once = setCollapsed(DEFAULT_UI_STATE, "a", true);
		expect(setCollapsed(once, "a", true).collapsed).toEqual(["a"]);
		expect(setCollapsed(once, "a", false).collapsed).toEqual([]);
	});
});

describe("lastFolders", () => {
	it("keeps a folder per game and drops a malformed value", () => {
		const state = setLastFolder(DEFAULT_UI_STATE, "poe2", "sceptre");
		expect(parseUiState(state).lastFolders).toEqual({ poe2: "sceptre" });
		expect(parseUiState({ lastFolders: { poe2: 4 } }).lastFolders).toEqual({});
	});
});
