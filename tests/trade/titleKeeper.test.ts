import { afterEach, describe, expect, it, vi } from "vitest";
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

/**
 * Another extension's tab title option: while a title is pinned it puts that
 * title back whenever ours replaces it; switched off, it writes the site's
 * default title once.
 */
function pinTitle(initial: string) {
	let pinned: string | null = initial;
	let writes = 0;
	const titleEl = document.querySelector("title");
	const observer = new MutationObserver(() => {
		if (pinned !== null && titleEl && titleEl.textContent !== pinned) {
			writes++;
			titleEl.textContent = pinned;
		}
	});
	observer.observe(document.head, {
		childList: true,
		subtree: true,
		characterData: true,
	});
	if (titleEl) titleEl.textContent = initial;
	return {
		writes: () => writes,
		off(siteTitle: string) {
			pinned = null;
			if (titleEl) titleEl.innerHTML = siteTitle;
		},
		stop: () => observer.disconnect(),
	};
}

// One for our first write, one for each of the three times we put ours back.
const PIN_WRITES = 4;
const settle = () => new Promise((r) => setTimeout(r, 20));
const microtasks = async () => {
	for (let i = 0; i < 20; i++) await Promise.resolve();
};

describe("createTitleKeeper against an extension that pins the title", () => {
	afterEach(() => vi.useRealTimers());

	it("gives up after a few rounds instead of fighting forever", async () => {
		document.head.innerHTML = "<title>Trade - Path of Exile</title>";
		const keeper = createTitleKeeper(document);
		const pin = pinTitle("Pinned");
		keeper.set({ segment: "Bow (Standard)", live: false });
		await settle();
		expect(pin.writes()).toBe(PIN_WRITES);
		expect(document.title).toBe("Pinned");

		// The same parts again, as every results pass sends, do not restart it.
		keeper.set({ segment: "Bow (Standard)", live: false });
		await settle();
		expect(pin.writes()).toBe(PIN_WRITES);

		// A new search tries once more, and gives up again.
		keeper.set({ segment: "Ring (Standard)", live: false });
		await settle();
		expect(pin.writes()).toBe(2 * PIN_WRITES);
		expect(document.title).toBe("Pinned");

		pin.stop();
		keeper.stop();
	});

	it("comes back once the pin is switched off, without a new search", async () => {
		document.head.innerHTML = "<title>Trade - Path of Exile</title>";
		const keeper = createTitleKeeper(document);
		const pin = pinTitle("Pinned");
		keeper.set({ segment: "Bow", live: false });
		await settle();
		expect(document.title).toBe("Pinned");

		pin.off("Trade - Path of Exile");
		await settle();
		expect(document.title).toBe("Bow - Trade - Path of Exile");

		document.title = "(1) Trade - Path of Exile";
		await settle();
		expect(document.title).toBe("(1) Bow - Trade - Path of Exile");

		pin.stop();
		keeper.stop();
	});
});

describe("createTitleKeeper and the site's whisper count", () => {
	afterEach(() => vi.useRealTimers());

	it("follows it across separate tasks", async () => {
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

	it("follows it in a background tab, where time and timers stand still", async () => {
		vi.useFakeTimers();
		document.head.innerHTML = "<title>Trade - Path of Exile</title>";
		const keeper = createTitleKeeper(document);
		keeper.set({ segment: "Bow", live: true });
		for (let n = 1; n <= 8; n++) {
			document.title = `(${n}) Trade - Path of Exile`;
			await microtasks();
			expect(document.title).toBe(`(${n}) ⚡ Bow - Trade - Path of Exile`);
		}
		keeper.stop();
	});

	it("takes the title back when the site repeats the same title after a pause", async () => {
		vi.useFakeTimers();
		document.head.innerHTML = "<title>Trade - Path of Exile</title>";
		const keeper = createTitleKeeper(document);
		keeper.set({ segment: "Bow", live: false });
		// Five identical rewrites close together look like a pin, so we yield.
		for (let i = 0; i < 5; i++) {
			document.title = "(2) Trade - Path of Exile";
			await microtasks();
			vi.advanceTimersByTime(30);
		}
		vi.advanceTimersByTime(5000);
		document.title = "(2) Trade - Path of Exile";
		await microtasks();
		expect(document.title).toBe("(2) Bow - Trade - Path of Exile");
		keeper.stop();
	});

	it("does not wrap its own title when the segment has stray spaces", async () => {
		document.head.innerHTML = "<title>Trade - Path of Exile</title>";
		const keeper = createTitleKeeper(document);
		keeper.set({ segment: " Bow  T1", live: false });
		await settle();
		expect(document.title).toBe("Bow T1 - Trade - Path of Exile");
		keeper.stop();
	});
});
