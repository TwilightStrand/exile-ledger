import { describe, expect, it } from "vitest";
import { wantedStatIds } from "../../src/core/highlight";

describe("wantedStatIds", () => {
	it("keeps what the search asks for and drops what it turns off or excludes", () => {
		const ids = wantedStatIds({
			query: {
				stats: [
					{
						type: "and",
						filters: [
							{ id: "explicit.a" },
							{ id: "explicit.off", disabled: true },
							{ id: "enchant.anoint", value: { option: 27163 } },
						],
					},
					{
						type: "count",
						filters: [{ id: "enchant.anoint", value: { option: "1" } }],
					},
					{ type: "not", filters: [{ id: "explicit.excluded" }] },
					{
						type: "and",
						disabled: true,
						filters: [{ id: "explicit.group-off" }],
					},
				],
			},
		});
		expect([...ids].sort()).toEqual([
			"enchant.anoint",
			"enchant.anoint|1",
			"enchant.anoint|27163",
			"explicit.a",
		]);
	});
});
