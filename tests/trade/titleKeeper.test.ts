import { describe, expect, it } from "vitest";
import { createTitleKeeper } from "../../src/trade/titleKeeper";

describe("createTitleKeeper", () => {
	it("adds our segment, survives the site rewriting the title, and restores it on stop", async () => {
		document.head.innerHTML = "<title>Trade - Path of Exile</title>";
		const keeper = createTitleKeeper(document);
		keeper.set({ segment: "Bow (Standard)", live: true });
		expect(document.title).toBe("⚡ Bow (Standard) - Trade - Path of Exile");

		document.title = "(2) Trade - Path of Exile";
		await new Promise((r) => setTimeout(r, 0));
		expect(document.title).toBe(
			"(2) ⚡ Bow (Standard) - Trade - Path of Exile",
		);

		keeper.stop();
		expect(document.title).toBe("(2) Trade - Path of Exile");
	});
});

/** Another extension that pins the tab title: puts a fixed title back whenever it changes. */
function pinTitle(title: string) {
	let writes = 0;
	const observer = new MutationObserver(() => {
		if (document.title !== title) {
			writes++;
			document.title = title;
		}
	});
	observer.observe(document.head, {
		childList: true,
		subtree: true,
		characterData: true,
	});
	document.title = title;
	return {
		writes: () => writes,
		stop: () => observer.disconnect(),
	};
}

const settle = () => new Promise((r) => setTimeout(r, 20));

describe("createTitleKeeper against an extension that pins the title", () => {
	it("gives up after a few rounds instead of fighting forever", async () => {
		document.head.innerHTML = "<title>Trade - Path of Exile</title>";
		const keeper = createTitleKeeper(document);
		const pin = pinTitle("Pinned");
		keeper.set({ segment: "Bow (Standard)", live: false });
		await settle();
		expect(pin.writes()).toBeLessThanOrEqual(5);
		expect(document.title).toBe("Pinned");

		// The same parts again, as every results pass sends, do not restart it.
		const before = pin.writes();
		keeper.set({ segment: "Bow (Standard)", live: false });
		await settle();
		expect(pin.writes()).toBe(before);

		// A new search tries once more, and gives up again.
		keeper.set({ segment: "Ring (Standard)", live: false });
		await settle();
		expect(pin.writes() - before).toBeLessThanOrEqual(5);
		expect(document.title).toBe("Pinned");

		pin.stop();
		keeper.stop();
	});

	it("still follows the site's whisper count across separate tasks", async () => {
		document.head.innerHTML = "<title>Trade - Path of Exile</title>";
		const keeper = createTitleKeeper(document);
		keeper.set({ segment: "Bow", live: false });
		for (let n = 1; n <= 6; n++) {
			document.title = `(${n}) Trade - Path of Exile`;
			await settle();
			expect(document.title).toBe(`(${n}) Bow - Trade - Path of Exile`);
		}
		keeper.stop();
	});
});
