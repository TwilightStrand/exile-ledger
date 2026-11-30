import { describe, expect, it } from "vitest";
import { plannedScripts } from "../../src/background/buildSites";

describe("plannedScripts", () => {
	it("registers nothing without either site", () => {
		expect(plannedScripts(false, false)).toEqual([]);
	});

	it("adds the response tap only where poe.ninja is allowed", () => {
		expect(plannedScripts(false, true)).toEqual([
			{
				id: "exile-ledger-build-ui",
				matches: ["https://pobb.in/*"],
				js: ["content-scripts/build.js"],
				world: "ISOLATED",
			},
		]);
		expect(plannedScripts(true, true).map((s) => [s.id, s.matches])).toEqual([
			["exile-ledger-build-main", ["https://poe.ninja/*"]],
			["exile-ledger-build-ui", ["https://poe.ninja/*", "https://pobb.in/*"]],
		]);
	});
});
