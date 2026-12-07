import { describe, expect, it } from "vitest";
import type { Source } from "../../src/core/source";
import { queuedSource } from "../../src/storage/localSource";

/** A read-then-write store with a pause between, like storage.local. */
function slowStore(): Source<string[]> {
	let stored: string[] = [];
	const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
	return {
		load: async () => stored,
		update: async (change) => {
			const read = stored;
			await tick();
			stored = change(read);
			return stored;
		},
		watch: () => () => {},
	};
}

describe("queuedSource", () => {
	it("keeps both of two updates started together", async () => {
		const source = queuedSource(slowStore());
		await Promise.all([
			source.update((list) => [...list, "a"]),
			source.update((list) => [...list, "b"]),
		]);
		expect(await source.load()).toEqual(["a", "b"]);
	});

	it("goes on after a failed update", async () => {
		const source = queuedSource(slowStore());
		await expect(
			source.update(() => {
				throw new Error("no");
			}),
		).rejects.toThrow("no");
		expect(await source.update((list) => [...list, "c"])).toEqual(["c"]);
	});
});
