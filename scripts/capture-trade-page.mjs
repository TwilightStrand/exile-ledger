#!/usr/bin/env node
// Turns a trade page saved from the browser ("Webpage, Complete") into a
// local preview: the site's scripts and our own marks go, every account name
// becomes a placeholder, and the site's stylesheets are kept beside it. The
// result is written under preview/captures/, which git ignores, since it
// holds the site's images and other players' listings.
//
// Usage: node scripts/capture-trade-page.mjs <saved.html> <name>
import {
	cpSync,
	existsSync,
	mkdirSync,
	readFileSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { Window } from "happy-dom";

const [source, name] = process.argv.slice(2);
if (!source || !name || !/^[a-z0-9-]+$/.test(name)) {
	console.error("usage: capture-trade-page.mjs <saved.html> <name, a-z 0-9 ->");
	process.exit(1);
}
const isFile = (path) => existsSync(path) && statSync(path).isFile();
if (!isFile(source)) {
	console.error(`no such file: ${source}`);
	process.exit(1);
}

const html = readFileSync(source, "utf8");
const filesFolder = `${basename(source).replace(/\.html?$/, "")}_files`;
const filesDir = join(dirname(source), filesFolder);
if (!existsSync(filesDir))
	console.warn(
		`no ${filesFolder} folder next to the page; images will be missing`,
	);
const out = resolve("preview/captures", name);

const window = new Window({
	settings: {
		disableJavaScriptEvaluation: true,
		disableJavaScriptFileLoading: true,
		disableCSSFileLoading: true,
	},
});
const doc = new window.DOMParser().parseFromString(html, "text/html");

// The site's own scripts would try to run the live app; ours re-run on the copy.
for (const el of doc.querySelectorAll(
	"script, exile-ledger, style[id^='exile-ledger'], style[wxt-shadow-root-document-styles]",
))
	el.remove();
const OURS = [
	"price",
	"listed",
	"tools",
	"links",
	"affixes",
	"anoint",
	"sockets",
	"watch",
	"pin",
];
for (const mark of OURS)
	for (const el of doc.querySelectorAll(`[data-exile-ledger-${mark}]`))
		el.remove();
for (const el of [doc.documentElement, ...doc.querySelectorAll("*")])
	for (const attr of [...el.attributes])
		if (attr.name.startsWith("data-exile-ledger"))
			el.removeAttribute(attr.name);

// Account names are personal data. Each profile link is rewritten from its
// URL, since the text shown may differ from the account it points at, and the
// names found are then replaced anywhere else they appear as text.
const PROFILE = "/account/view-profile/";
const names = new Map();
const placeholderFor = (real, logged) => {
	if (!names.has(real))
		names.set(
			real,
			logged
				? "Player#0000"
				: `Seller${names.size}#${String(names.size).padStart(4, "0")}`,
		);
	return names.get(real);
};
const accountOf = (href) => {
	const at = href.indexOf(PROFILE);
	if (at < 0) return null;
	const raw = href.slice(at + PROFILE.length).split(/[/?#]/)[0];
	try {
		return decodeURIComponent(raw);
	} catch {
		return raw;
	}
};
const logged = doc.querySelector(".loggedInStatus a");
for (const link of doc.querySelectorAll(`a[href*='${PROFILE}']`)) {
	const href = link.getAttribute("href") ?? "";
	const shown = link.textContent?.trim();
	// A link without an account in its path still shows a name.
	const account = accountOf(href) || shown;
	if (!account) continue;
	const placeholder = placeholderFor(account, link === logged);
	if (shown && shown !== account) names.set(shown, placeholder);
	link.setAttribute(
		"href",
		href.replace(
			href.slice(href.indexOf(PROFILE)),
			`${PROFILE}${encodeURIComponent(placeholder)}`,
		),
	);
	link.textContent = placeholder;
}
// Only the rewritten profile link stays: a character name shown beside it,
// or instead of it, has nothing to map it from.
for (const seller of doc.querySelectorAll(".character-name")) {
	const profile = seller.querySelector(".profile-link");
	seller.textContent = profile ? "Acc:\u00a0" : "Character";
	if (profile) seller.append(profile);
}
// Its classes carry the account's challenge count.
for (const badge of doc.querySelectorAll(".loggedInStatus .profile-link"))
	badge.setAttribute("class", "profile-link");
for (const coins of doc.querySelectorAll(".shopCurrentCoinValue"))
	coins.textContent = "0";

// Stylesheets are copied with their image paths pointed at the CDN, so the
// capture keeps its look after the site ships new hashed stylesheets; other
// assets (logo, flags) are copied as they are. Only the bare file name is
// kept, so a crafted path cannot read or write outside the folders.
const CDN_CSS = "https://web.poecdn.com/dist/css/";
const assets = [];
const stylesheets = new Map();
// The browser writes the folder name URL-encoded (spaces as %20).
const decoded = (value) => {
	if (value === null) return null;
	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
};
for (const el of doc.querySelectorAll("[href], [src]")) {
	for (const attr of ["href", "src"]) {
		const value = decoded(el.getAttribute(attr));
		const at = value?.indexOf(`${filesFolder}/`) ?? -1;
		if (!value || at < 0) continue;
		const file = basename(value.slice(at + filesFolder.length + 1));
		const css = file.match(/^([\w.-]+?)(?:_\w+)?\.css$/);
		if (css && !isFile(join(filesDir, file))) {
			el.setAttribute(attr, `${CDN_CSS}${css[1]}.css`);
			continue;
		}
		if (css) {
			const served = `${css[1]}.css`;
			stylesheets.set(file, served);
			el.setAttribute(attr, `assets/${encodeURIComponent(served)}`);
			continue;
		}
		assets.push(file);
		el.setAttribute(attr, `assets/${encodeURIComponent(file)}`);
	}
}

const script = doc.createElement("script");
script.setAttribute("type", "module");
script.setAttribute("src", "/trade-capture.ts");
doc.body.append(script);

let page = `<!doctype html>\n${doc.documentElement.outerHTML}\n`;
for (const [real, placeholder] of names) {
	const pieces = [real, encodeURIComponent(real), real.replace("#", "-")];
	const safe = [
		placeholder,
		encodeURIComponent(placeholder),
		placeholder.replace("#", "-"),
	];
	pieces.forEach((piece, i) => {
		page = page.split(piece).join(safe[i]);
	});
}

// Fails closed: nothing is written while a known name or any profile link
// that is not a placeholder is left.
const placeholders = new Set(names.values());
const left = [...names.keys()].filter((real) =>
	[real, encodeURIComponent(real), real.replace("#", "-")].some((form) =>
		page.includes(form),
	),
);
const unknown = [...page.matchAll(/view-profile\/([^"'?#&<\s]+)/g)].filter(
	([, raw]) => {
		try {
			return !placeholders.has(decodeURIComponent(raw));
		} catch {
			return true;
		}
	},
);
if (left.length > 0 || unknown.length > 0) {
	console.error(
		`account names still in the page: ${left.length + unknown.length}; nothing written`,
	);
	process.exit(1);
}

mkdirSync(join(out, "assets"), { recursive: true });
for (const file of new Set(assets)) {
	const from = join(filesDir, file);
	if (isFile(from)) cpSync(from, join(out, "assets", file));
}
const cdnUrls = (css) =>
	css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (whole, quote, path) =>
		/^(data:|https?:|#)/.test(path)
			? whole
			: `url(${quote}${new URL(path, CDN_CSS).href}${quote})`,
	);
for (const [file, served] of stylesheets) {
	const from = join(filesDir, file);
	if (isFile(from))
		writeFileSync(
			join(out, "assets", served),
			cdnUrls(readFileSync(from, "utf8")),
		);
}
writeFileSync(join(out, "index.html"), page);
console.log(
	`wrote preview/captures/${name}/ (${names.size} names replaced)\n` +
		`open /captures/${name}/ on the preview server (pnpm preview:ui), with the trailing slash`,
);
