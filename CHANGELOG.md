# Changelog

## 0.4.0 - 2026-12-29

#### Bookmark details on hover

Hovering a bookmark for a moment, or tabbing to it, opens a card beside the panel with its whole name, league and state, its price line and everything it searches for. It replaces the browser's plain tooltip on bookmark rows, stays open while the pointer is over it and closes on Escape.

The price line shows the latest cheapest listing, the low and high, and since when it has been tracked. A bookmark with no price yet says how to start tracking it, including that listings in other currencies need Equivalent prices.

The search filters start with the item or text and who may be selling, then each stat group (All of, None of, Count and so on) with its mods and their ranges, then the trade site's filter groups, for example "Item Level ≥ 75" or "Corrupted: No". Names come from the trade site's own lists, so they are in the site's language. Filters and groups you switched off are struck through and marked "off".

#### Item icons and quieter mods on bookmark rows

A bookmark row starts with a small icon for what it searches for, such as a ring, boots or a weapon, worked out from the base type or category. In a name like "Ruby Ring: +120 to maximum Life", the item stays in full tone and the mods after it are muted. A name in your own words is shown as it is.

#### Fractured toggle reads as an action

The Fractured button beside a mod on the current search card looked like it said the mod was fractured. It now shows a plus until you switch it on, and hovering it says what it does, such as "Search +80 to maximum Life as fractured".

#### Game switch opens that game's trade site

Picking PoE1 or PoE2 in the panel header now takes the page to that game's trade site, in the league you last had open there, so the panel and the page show the same game.

#### New bookmarks go to the folder you are using

Save search, and saving from history, used to put every new bookmark in Saved searches. They now go to the folder you last opened a bookmark from, moved a bookmark into or saved into, so a tweaked search lands next to the one it came from. Each game remembers its own folder on this machine. If that folder was deleted or archived, the bookmark goes to Saved searches as before.

## 0.3.0 - 2026-12-09

#### Oils under an item's anoint

A PoE1 trade result with an anoint now lists the three oils that make it, right under the "Allocates" line. With equivalent prices on, the line also gives what those oils cost together at poe.ninja prices, so you can compare buying the anointed item with anointing a cheaper one yourself. Turn it off with Anoint oils in the result settings.

#### Oils for an anoint in pobb.in builds

The trade items panel on pobb.in builds now names the three oils under an item's anoint, as trade results do. Anoint oils in the result settings turns both off.

#### Trade searches from pobb.in builds

A Trade items button on pobb.in builds (PoE1), anonymous or saved to an account, lists the build's gear, flasks and jewels. Pick one to see its mods matched to trade filters, each with a minimum at a share of the item's roll (a "reduced" or "-8 to" line searches for at least that share off), tick what matters, and open the search on the trade site. With five or more mods ticked, the search also finds items missing any two of them, as a rare planned in Path of Building rarely exists with every mod. The search starts in the league of your latest PoE1 trade search, since a build code names none. Turn it on under Build sites in the settings, where you also set the starting minimum.

#### Fractured toggle that keeps the roll

Switching a mod to fractured on the trade site clears its min and max. The current search card now lists the searched mods that can be fractured, each with a Fractured link that runs the same search with that mod switched and its values kept. A mod that is already fractured links back to the plain search for it. Only mods every item must have get the link, once per mod, and not where the search rules fractured items out, such as for uniques.

The search warnings also skip filter groups you have switched off, and the fractured unique warning now covers Unique (Relic) too.

#### Item links next to the item

Each trade result links the item on the wiki and PoEDB. PoE1 items also open their base in Craft of Exile at the item's level, and timeless jewels open their seed and conqueror in the timeless jewel viewer. The links show beside the site's own buttons when you hover the item, each with its name. Our Copy item button is left out where the site has its own. The affix count moves onto the item's Item Level line, for example "Item Level: 87 · 2P · 3S", and is left off uniques, whose mods are fixed.

#### Mod highlights on the current item card

The trade site changed how it draws an item's mods, so the lines your search filtered on had stopped being highlighted. They are highlighted again, now including a filtered anoint.

#### Searches named after their mods

Searches used to be named only by item, text or category, and "Any item" otherwise. The panel, history, tab title and new bookmarks now add the mods searched for, using the trade site's own stat texts, for example "+15 to Intelligence, Corrupted Blood cannot be inflicted on you +1 more" or "Cobalt Jewel: +20 to Intelligence". A few uniques that are searched for one variant show the item and that variant instead: The Light of Meaning gets "(Energy Shield)" and Bound By Destiny "(Crusader Intelligence)". Turn it off under Settings, Results.

#### Game switch in the panel header

The panel header has a PoE1 and PoE2 switch. It starts on the game of the page you are on and lists the other game's bookmarks, history and watchers when flipped. The game labels on every row are gone, and the sync dot with them: sync now says something only when it has stopped and needs you, with a button to its settings.

The panel header has a settings button, so the settings page no longer needs the extension icon in the toolbar.

#### Price line on bookmarks

Each time you open a bookmarked search sorted by price, the cheapest listing is kept for that bookmark. The bookmark row shows a small line of the last 30 visits, the latest price and whether it went up or down, and hovering shows the low, the high and since when. Prices in other currencies are converted with the poe.ninja rates when equivalent prices are on; without them, only listings in chaos (PoE1) or exalted (PoE2) are kept. Each league and realm keeps its own line, and changing what a bookmark searches for starts a new one. Visits within 10 minutes count as one, and the history stays on this machine.

The equivalent price now sits under the asking price instead of under the gold fee.

#### Labels on the trade site's item buttons

When you hover a result, the site's refresh, copy and filter icons become labelled buttons in one row with the item links, and you can reach them with the keyboard. Narrow windows and the two-column compact layout keep the site's own icons.

#### Smaller site logo

A new setting under Trade site shows the trade site's logo at about half size, so the search form starts higher on the page. It is off by default.

Tab titles, history entries and suggested bookmark names no longer name a category whose filter group is switched off, since the site does not search on it.

#### Trade tab no longer hangs over its title

When another extension also kept the tab title to itself, both kept putting their own title back, and the trade tab froze until the browser killed it. Exile Ledger now steps aside after a few rounds and takes the title back once the other extension lets go of it or the search changes. A bookmark name with extra spaces could freeze the tab the same way; that is fixed too.

## 0.2.0 - 2026-11-28

#### Watchers

Watch a listing from its Watch button on the trade site, or a saved search with the eye button on a bookmark. Exile Ledger checks them in the background and the new Watch tab shows whether a listing is still up, sold or repriced, and how many new results a search has; opening a search there marks them seen. Optional browser notifications tell you when something changes, and clicking one opens it. Checks use at most half of the trade site's rate limits, so your own searches still have room. The site asks for access once, on the settings page, where you also pick how often checks run. Backups include watchers, and restoring adds them without touching existing ones.

#### Keyboard shortcuts

On the trade site: show or hide the panel, jump to item search, add a stat filter, clear the search, and go to a stat filter's min or max. Change or remove them on the settings page.

#### Nine languages

Exile Ledger now speaks Deutsch, Español, 简体中文, Français, Português, Русский, Polski and 한국어 as well as English. It follows the browser's language by default; pick another on the settings page. The translations are machine-made and corrections are welcome.

#### Look and layout

Pick a theme (dark gold, blood, verdant, azure or bone), turn on compact rows, and set the panel width in percent of the window or in pixels. All under Appearance and Panel in the settings.

#### More on each result

The exact time it was listed, its prefix and suffix count, a Copy item button for Path of Building or paste search, a wiki link, and, with equivalent prices on, the value of a whole divination card stack at poe.ninja's price. An optional PoE1 warning flags items whose item level caps their sockets. Fuzzy ~ for stat filters is now its own setting.

#### Bookmarks

Replace a bookmark with the current search, tick bookmarks off as done one at a time or a whole folder at once, move a folder to another league in one go, and import from TFT Trade Extension (current and older exports) on the settings page.

#### Faster live search

Each new listing is handled once instead of three times, the panel no longer redraws for every result, and collapsed folders cost nothing until opened, so long live searches and large bookmark libraries stay smooth. Dragging the panel edge follows the pointer without lag, and a Pin button on a row the site reused now pins the listing it shows.

#### Safer imports and sync

A damaged record in a backup or share string no longer blocks the rest, and the import says how many it left out. Oversized or hidden data can no longer fill your sync space, and a search too large to sync is refused with a message when you save it. The panel says when a change could not be saved. If another browser syncs with a newer Exile Ledger, sync pauses and asks you to update instead of overwriting. Update every browser you sync to 0.2.0: an older version resets the new settings when it saves.

#### A single search result now reads "1 result" instead of "1 results".
