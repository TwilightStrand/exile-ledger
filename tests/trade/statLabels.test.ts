import { afterEach, describe, expect, it, vi } from "vitest";
import {
	createFilterLabelLoader,
	createStatLabelLoader,
	RETRY_AFTER_MS,
} from "../../src/trade/statLabels";
import poe2Filters from "../fixtures/trade/poe2-filters.json";

const list = {
	result: [
		{
			entries: [{ id: "explicit.stat_328541901", text: "+# to Intelligence" }],
		},
	],
};
const ok = () => Promise.resolve(new Response(JSON.stringify(list)));

describe("createStatLabelLoader", () => {
	afterEach(() => vi.useRealTimers());

	it("fetches each game's list once and shares it", async () => {
		const fetchList = vi.fn(ok);
		const loader = createStatLabelLoader(
			"https://www.pathofexile.com",
			fetchList,
		);
		const seen = vi.fn();
		loader.source.watch(seen);

		const [a, b] = await Promise.all([
			loader.load("poe1"),
			loader.load("poe1"),
		]);
		await loader.load("poe1");

		expect(fetchList).toHaveBeenCalledTimes(1);
		expect(fetchList).toHaveBeenCalledWith(
			"https://www.pathofexile.com/api/trade/data/stats",
		);
		expect(a).toBe(b);
		expect(a?.get("explicit.stat_328541901")).toBe("+# to Intelligence");
		expect(seen).toHaveBeenCalledWith({ poe1: a });
	});

	it("waits a minute after a failure before asking again", async () => {
		vi.useFakeTimers();
		const fetchList = vi
			.fn<(url: string) => Promise<Response>>()
			.mockResolvedValueOnce(new Response("busy", { status: 503 }))
			.mockImplementation(ok);
		const loader = createStatLabelLoader(
			"https://www.pathofexile.com",
			fetchList,
		);

		expect(await loader.load("poe2")).toBeNull();
		expect(await loader.load("poe2")).toBeNull();
		expect(fetchList).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(RETRY_AFTER_MS);
		expect(await loader.load("poe2")).not.toBeNull();
		expect(fetchList).toHaveBeenCalledTimes(2);
	});

	it("gives null when the request throws", async () => {
		const loader = createStatLabelLoader("https://x", () =>
			Promise.reject(new Error("offline")),
		);
		expect(await loader.load("poe1")).toBeNull();
	});
});

describe("stat texts", () => {
	it("are one line", async () => {
		const loader = createStatLabelLoader("https://x", () =>
			Promise.resolve(
				new Response(
					JSON.stringify({
						result: [
							{
								entries: [
									{
										id: "a",
										text: "Your Maps have +#% chance to contain other Extra Content that can\nbe turned off",
									},
								],
							},
						],
					}),
				),
			),
		);
		expect((await loader.load("poe1"))?.get("a")).toBe(
			"Your Maps have +#% chance to contain other Extra Content that can be turned off",
		);
	});
});

describe("createFilterLabelLoader", () => {
	it("fetches the game's filter list from the same host", async () => {
		const fetchList = vi.fn(() =>
			Promise.resolve(new Response(JSON.stringify(poe2Filters))),
		);
		const loader = createFilterLabelLoader(
			"https://www.pathofexile.com",
			fetchList,
		);
		const labels = await loader.load("poe2");
		expect(fetchList).toHaveBeenCalledWith(
			"https://www.pathofexile.com/api/trade2/data/filters",
		);
		expect(labels?.get("misc_filters")?.filters.get("corrupted")?.text).toBe(
			"Corrupted",
		);
	});
});
