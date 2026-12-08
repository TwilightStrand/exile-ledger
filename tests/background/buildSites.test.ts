import { describe, expect, it } from "vitest";
import { plannedScripts } from "../../src/background/buildSites";

describe("plannedScripts", () => {
	it("registers the panel only where pobb.in is allowed", () => {
		expect(plannedScripts(false)).toEqual([]);
		expect(plannedScripts(true)).toEqual([
			{
				id: "exile-ledger-build-ui",
				matches: ["https://pobb.in/*"],
				js: ["content-scripts/build.js"],
			},
		]);
	});
});
