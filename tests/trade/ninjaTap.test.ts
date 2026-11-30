import { describe, expect, it, vi } from "vitest";
import { installNinjaTap } from "../../src/builds/ninjaTap";

const CHARACTER_URL =
	"https://poe.ninja/api/protected/characters/poe1/builds/abc123/character?account=a&name=b";

function fakeWindow(fetchImpl: typeof fetch) {
	return {
		location: { href: "https://poe.ninja/poe1/builds/covens/character/a/b" },
		fetch: fetchImpl,
		XMLHttpRequest: class {},
	};
}

describe("installNinjaTap", () => {
	it("reports the character response and leaves it readable for the page", async () => {
		const win = fakeWindow(
			vi.fn(async () => new Response('{"league":"Covens"}', { status: 200 })),
		);
		const seen: [string, string][] = [];
		installNinjaTap(win, (url, body) => seen.push([url, body]));

		const response = await win.fetch(CHARACTER_URL);

		expect(await response.json()).toEqual({ league: "Covens" });
		await vi.waitFor(() => expect(seen).toHaveLength(1));
		expect(seen[0]).toEqual([CHARACTER_URL, '{"league":"Covens"}']);
	});

	it("ignores other poe.ninja calls and failed responses", async () => {
		const win = fakeWindow(
			vi.fn(async (input: RequestInfo | URL) =>
				String(input).includes("character")
					? new Response("nope", { status: 500 })
					: new Response("{}", { status: 200 }),
			),
		);
		const seen: string[] = [];
		installNinjaTap(win, (url) => seen.push(url));

		await win.fetch("https://poe.ninja/api/data/index-state");
		await win.fetch(CHARACTER_URL);
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(seen).toEqual([]);
	});
});
