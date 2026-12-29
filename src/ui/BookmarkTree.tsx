import { createContext } from "preact";
import { memo } from "preact/compat";
import {
	useContext,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "preact/hooks";
import { FOLDER_ICONS, type FolderIcon } from "../core/model";
import { describePrice } from "../core/priceHistory";
import { MAX_DEPTH } from "../core/tree";
import { BookmarkDetails } from "./BookmarkDetails";
import { FOLDER_ICON_COMPONENTS, ITEM_ICON_COMPONENTS } from "./folderIcons";
import { useMessages } from "./i18n";
import {
	Archive,
	Bolt,
	Check,
	ChevronRight,
	Ellipsis,
	Eye,
	FolderPlus,
	Pencil,
	Plus,
	Replace,
	Restore,
	Share,
	Trash,
} from "./icons";
import { PriceTrend } from "./PriceTrend";
import { EmptyState, RowTitle } from "./parts";
import { RowPopover, useHoverPopover } from "./RowPopover";
import {
	type ArchivedFolderView,
	type BookmarkView,
	countBookmarks,
	type FolderView,
	type TreeNodeView,
} from "./viewModels";

export interface DragItem {
	kind: "bookmark" | "folder";
	id: string;
}

/** Where to put an item: under `parentId`, before the sibling `beforeId` (null for the end). */
export interface PlaceTarget {
	parentId: string | null;
	beforeId: string | null;
}

export interface TreeActions {
	/** The bookmark saved last, flashed once so the eye finds it. */
	highlightId?: string | null;
	onRename: (id: string, name: string) => void;
	onDelete: (id: string) => void;
	/** Present only while a search of this game is on the page to overwrite with. */
	onOverwrite?: ((id: string) => void) | undefined;
	onSetDone: (id: string, done: boolean) => void;
	/** Bookmarks with a search watcher. */
	watched?: ReadonlySet<string>;
	onToggleWatch?: (id: string) => void;
	onSetFolderDone: (id: string, done: boolean) => void;
	/** Resolves to how many bookmarks moved. */
	onChangeLeague: (id: string, league: string) => Promise<number>;
	onCreateFolder: (parentId: string | null, name: string) => void;
	onRenameFolder: (id: string, name: string) => void;
	onArchiveFolder: (id: string, archived: boolean) => void;
	onDeleteFolder: (id: string) => void;
	onSetIcon: (id: string, icon: FolderIcon) => void;
	/** Resolves once the folder's share string is on the clipboard. */
	onShareFolder: (id: string) => Promise<void>;
	onPlace: (item: DragItem, target: PlaceTarget) => void;
	/** A bookmark's link was followed, so its folder is the one in use. */
	onOpen?: (id: string) => void;
	isCollapsed: (id: string) => boolean;
	onToggleFolder: (id: string, collapsed: boolean) => void;
}

/** A row's neighbours, for drop targets and keyboard moves. */
interface RowPlace {
	parentId: string | null;
	grandParentId: string | null;
	prevId: string | null;
	nextId: string | null;
	nextNextId: string | null;
}

type DropWhere = "before" | "after" | "into";

type DropHint = { id: string; where: DropWhere } | null;

/**
 * Drag state lives outside Preact's context value so that moving the pointer
 * over the tree re-renders only the rows whose hint or dragged look changes,
 * not every row in a large library.
 */
interface DragStore {
	dragging: () => DragItem | null;
	hint: () => DropHint;
	setDragging: (item: DragItem | null) => void;
	setHint: (hint: DropHint) => void;
	subscribe: (listener: () => void) => () => void;
}

function createDragStore(): DragStore {
	let dragging: DragItem | null = null;
	let hint: DropHint = null;
	const listeners = new Set<() => void>();
	const notify = () => {
		for (const listener of listeners) listener();
	};
	return {
		dragging: () => dragging,
		hint: () => hint,
		setDragging: (item) => {
			dragging = item;
			notify();
		},
		setHint: (next) => {
			hint = next;
			notify();
		},
		subscribe: (listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
	};
}

const DragContext = createContext<DragStore>(createDragStore());

interface RowDragLook {
	hint: DropWhere | null;
	isDragged: boolean;
}

function lookOf(drag: DragStore, id: string): RowDragLook {
	const hint = drag.hint();
	return {
		hint: hint?.id === id ? hint.where : null,
		isDragged: drag.dragging()?.id === id,
	};
}

function useRowDragLook(drag: DragStore, id: string): RowDragLook {
	const [state, setState] = useState(() => lookOf(drag, id));
	// Layout effect: a drag can start right after the row mounts.
	useLayoutEffect(() => {
		const update = () => {
			const next = lookOf(drag, id);
			setState((prev) =>
				prev.hint === next.hint && prev.isDragged === next.isDragged
					? prev
					: next,
			);
		};
		update();
		return drag.subscribe(update);
	}, [drag, id]);
	return state;
}

/** How long a collapsing folder keeps its rows, so the close transition can play. */
const COLLAPSE_MS = 250;

const ROW_BASE =
	"flex h-8 w-full items-center rounded px-2 text-left text-[13px] compact:h-6 compact:text-[12px] transition-colors hover:bg-ledger-raised focus-visible:outline-2 focus-visible:outline-ledger-gold";
const ROW = `${ROW_BASE} gap-2`;
const BOOKMARK_ROW = `${ROW_BASE} gap-1.5`;

const ICON_BUTTON =
	"grid size-6 shrink-0 place-items-center rounded text-ledger-faint transition-colors hover:bg-ledger-border hover:text-ledger-text focus-visible:outline-2 focus-visible:outline-ledger-gold";

const HOVER_ACTIONS =
	"pointer-events-none absolute inset-y-0 right-1 flex items-center gap-0.5 rounded bg-ledger-raised pl-1 opacity-0 transition-opacity duration-150 group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100";

// Box shadows written out: Tailwind's shadow utilities need @property, which shadow roots ignore.
const HINT_CLASSES: Record<DropWhere, string> = {
	before: "[box-shadow:inset_0_2px_0_var(--color-ledger-gold)]",
	after: "[box-shadow:inset_0_-2px_0_var(--color-ledger-gold)]",
	into: "bg-ledger-gold/15 [box-shadow:inset_0_0_0_1px_color-mix(in_srgb,var(--color-ledger-gold)_60%,transparent)]",
};

const KEY_HINT = "Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight";

function dropWhere(
	e: DragEvent,
	item: DragItem,
	rowKind: DragItem["kind"],
): DropWhere | null {
	const target = e.currentTarget;
	if (!(target instanceof HTMLElement)) return null;
	const rect = target.getBoundingClientRect();
	const y = (e.clientY - rect.top) / Math.max(rect.height, 1);
	if (rowKind === "bookmark") {
		if (item.kind !== "bookmark") return null;
		return y < 0.5 ? "before" : "after";
	}
	if (item.kind === "bookmark") return "into";
	if (y < 0.25) return "before";
	if (y > 0.75) return "after";
	return "into";
}

/** Drag source and drop target wiring shared by bookmark and folder rows. */
function useDragRow(
	self: DragItem,
	place: RowPlace,
	actions: TreeActions | undefined,
) {
	const drag = useContext(DragContext);
	const { hint, isDragged } = useRowDragLook(drag, self.id);

	const targetFor = (where: DropWhere): PlaceTarget =>
		where === "into"
			? { parentId: self.id, beforeId: null }
			: {
					parentId: place.parentId,
					beforeId: where === "before" ? self.id : place.nextId,
				};

	const onKeyDown = (e: KeyboardEvent) => {
		if (!actions || !e.altKey) return;
		const moves: Record<string, PlaceTarget | null> = {
			ArrowUp: place.prevId
				? { parentId: place.parentId, beforeId: place.prevId }
				: null,
			ArrowDown: place.nextId
				? { parentId: place.parentId, beforeId: place.nextNextId }
				: null,
			// Bookmarks cannot sit at the root, so they only move out when there is a level above.
			ArrowLeft:
				place.parentId !== null &&
				(self.kind === "folder" || place.grandParentId !== null)
					? { parentId: place.grandParentId, beforeId: null }
					: null,
			ArrowRight:
				self.kind === "folder" && place.prevId
					? { parentId: place.prevId, beforeId: null }
					: null,
		};
		const target = moves[e.key];
		if (target === undefined) return;
		e.preventDefault();
		if (target) actions.onPlace(self, target);
	};

	const props = actions
		? {
				draggable: true,
				onDragStart: (e: DragEvent) => {
					e.stopPropagation();
					// Firefox starts a drag only when some data is set.
					e.dataTransfer?.setData("text/plain", self.id);
					if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
					drag.setDragging(self);
				},
				onDragEnd: () => {
					drag.setDragging(null);
					drag.setHint(null);
				},
				onDragOver: (e: DragEvent) => {
					const item = drag.dragging();
					if (!item || item.id === self.id) return;
					const where = dropWhere(e, item, self.kind);
					if (!where) return;
					e.preventDefault();
					e.stopPropagation();
					const current = drag.hint();
					if (current?.id !== self.id || current.where !== where) {
						drag.setHint({ id: self.id, where });
					}
				},
				onDragLeave: (e: DragEvent) => {
					const next = e.relatedTarget;
					if (
						next instanceof Node &&
						e.currentTarget instanceof Node &&
						e.currentTarget.contains(next)
					) {
						return;
					}
					if (drag.hint()?.id === self.id) drag.setHint(null);
				},
				onDrop: (e: DragEvent) => {
					const item = drag.dragging();
					const where = item ? dropWhere(e, item, self.kind) : null;
					drag.setDragging(null);
					drag.setHint(null);
					if (!item || !where || item.id === self.id) return;
					e.preventDefault();
					e.stopPropagation();
					actions.onPlace(item, targetFor(where));
				},
			}
		: {};

	const stateClass = `${hint ? HINT_CLASSES[hint] : ""} ${isDragged ? "opacity-40" : ""}`;
	return { props, onKeyDown, stateClass };
}

function NameField({
	initial,
	label,
	placeholder,
	onDone,
}: {
	initial: string;
	label: string;
	placeholder?: string;
	/** `byKey` is false when focus left the field, so callers do not pull it back. */
	onDone: (name: string | null, byKey: boolean) => void;
}) {
	const input = useRef<HTMLInputElement>(null);
	// Enter unmounts the field, which then fires blur; finish only once.
	const finished = useRef(false);
	const finish = (name: string | null, byKey: boolean) => {
		if (finished.current) return;
		finished.current = true;
		onDone(name, byKey);
	};
	// Layout effect so keys typed right after the click land in the field.
	useLayoutEffect(() => {
		input.current?.focus();
		input.current?.select();
	}, []);
	return (
		<div class="animate-fade-in px-1 py-0.5">
			<input
				ref={input}
				aria-label={label}
				placeholder={placeholder}
				class="h-7 w-full rounded border border-ledger-gold/60 bg-ledger-bg px-2 text-[13px] text-ledger-text outline-none placeholder:text-ledger-muted"
				defaultValue={initial}
				onKeyDown={(e) => {
					if (e.key === "Enter") finish(e.currentTarget.value, true);
					if (e.key === "Escape") finish(null, true);
				}}
				onBlur={(e) => finish(e.currentTarget.value, false)}
			/>
		</div>
	);
}

function ConfirmRow({
	message,
	confirmLabel,
	onConfirm,
	onCancel,
}: {
	message: string;
	confirmLabel?: string;
	onConfirm: () => void;
	onCancel: () => void;
}) {
	const t = useMessages();
	return (
		<div class="flex min-h-8 animate-fade-in items-center gap-2 rounded bg-ledger-danger-bg/40 px-2 py-1 text-[12px]">
			<span class="min-w-0 flex-1 text-ledger-text">{message}</span>
			<button
				type="button"
				class="rounded px-2 py-0.5 font-semibold text-ledger-danger hover:bg-ledger-danger-mark/20"
				onClick={onConfirm}
			>
				{confirmLabel ?? t.common.delete}
			</button>
			<button
				type="button"
				class="rounded px-2 py-0.5 text-ledger-muted hover:bg-ledger-raised"
				onClick={onCancel}
			>
				{t.common.keep}
			</button>
		</div>
	);
}

function IconPicker({
	current,
	onPick,
}: {
	current: FolderIcon;
	onPick: (icon: FolderIcon | null) => void;
}) {
	const t = useMessages();
	return (
		<fieldset
			aria-label={t.bookmarks.folderIcon}
			class="ml-[15px] grid animate-fade-in grid-cols-6 gap-1 border-0 border-l border-ledger-border py-1 pl-2"
			onKeyDown={(e) => {
				if (e.key === "Escape") onPick(null);
			}}
		>
			{FOLDER_ICONS.map((icon) => {
				const Icon = FOLDER_ICON_COMPONENTS[icon];
				const selected = icon === current;
				return (
					<button
						key={icon}
						type="button"
						aria-pressed={selected}
						aria-label={t.bookmarks.folderIcons[icon]}
						title={t.bookmarks.folderIcons[icon]}
						class={`grid h-7 place-items-center rounded border transition-colors focus-visible:outline-2 focus-visible:outline-ledger-gold ${
							selected
								? "border-ledger-gold/60 bg-ledger-gold/15 text-ledger-gold-bright"
								: "border-transparent text-ledger-muted hover:bg-ledger-raised hover:text-ledger-gold"
						}`}
						onClick={() => onPick(icon)}
					>
						<Icon class="size-4" />
					</button>
				);
			})}
		</fieldset>
	);
}

function ItemGlyph({ icon }: { icon: BookmarkView["itemIcon"] }) {
	if (!icon) return <span class="size-3.5 shrink-0" aria-hidden="true" />;
	const Icon = ITEM_ICON_COMPONENTS[icon];
	return <Icon class="size-3.5 shrink-0 text-ledger-faint" />;
}

const MIDDLE_BUTTON = 1;

const BookmarkRow = memo(function BookmarkRow({
	bookmark,
	place,
	actions,
}: {
	bookmark: BookmarkView;
	place: RowPlace;
	actions: TreeActions | undefined;
}) {
	const t = useMessages();
	const [mode, setMode] = useState<
		"view" | "rename" | "confirm-delete" | "confirm-overwrite"
	>("view");
	const { props, onKeyDown, stateClass } = useDragRow(
		{ kind: "bookmark", id: bookmark.id },
		place,
		actions,
	);
	const details = useHoverPopover();
	const startMode = (next: typeof mode) => {
		details.close();
		setMode(next);
	};
	const opened = () => {
		details.close();
		actions?.onOpen?.(bookmark.id);
	};

	if (mode === "rename" && actions) {
		return (
			<NameField
				initial={bookmark.title}
				label={t.bookmarks.bookmarkName}
				onDone={(name) => {
					if (name !== null && name !== bookmark.title) {
						actions.onRename(bookmark.id, name);
					}
					setMode("view");
				}}
			/>
		);
	}

	if (mode === "confirm-delete" && actions) {
		return (
			<ConfirmRow
				message={t.bookmarks.confirmDeleteBookmark(bookmark.title)}
				onConfirm={() => actions.onDelete(bookmark.id)}
				onCancel={() => setMode("view")}
			/>
		);
	}

	// The line is for the league the link opens in, which can differ from
	// the one the bookmark was saved in.
	const priceLeague = bookmark.price?.latest.league;
	const priceText = bookmark.price
		? `${describePrice(bookmark.price, bookmark.game, t)}${priceLeague !== bookmark.league ? ` (${priceLeague})` : ""}`
		: null;
	const overwrite = actions?.onOverwrite;
	const watched = actions?.watched?.has(bookmark.id) ?? false;
	if (mode === "confirm-overwrite" && overwrite) {
		return (
			<ConfirmRow
				message={t.bookmarks.confirmOverwrite(bookmark.title)}
				confirmLabel={t.bookmarks.replace}
				onConfirm={() => {
					overwrite(bookmark.id);
					setMode("view");
				}}
				onCancel={() => setMode("view")}
			/>
		);
	}

	const detailsId = `bookmark-details-${bookmark.id}`;
	return (
		<div ref={details.anchorRef} {...details.anchorProps}>
			<div class={`group relative rounded ${stateClass}`} {...props}>
				<a
					class={`${BOOKMARK_ROW} text-ledger-text no-underline ${actions?.highlightId === bookmark.id ? "animate-glow" : ""}`}
					href={bookmark.href}
					aria-describedby={details.open ? detailsId : undefined}
					onClick={opened}
					onAuxClick={(e) => {
						if (e.button === MIDDLE_BUTTON) opened();
					}}
					draggable={false}
					aria-keyshortcuts={actions ? KEY_HINT : undefined}
					onKeyDown={onKeyDown}
				>
					<ItemGlyph icon={bookmark.itemIcon} />
					<RowTitle
						class={
							bookmark.done
								? "text-ledger-muted line-through decoration-ledger-faint"
								: ""
						}
					>
						{bookmark.titleParts ? (
							<>
								{bookmark.titleParts.lead}
								<span class={bookmark.done ? "" : "text-ledger-muted"}>
									{bookmark.titleParts.rest}
								</span>
							</>
						) : (
							bookmark.title
						)}
					</RowTitle>
					{bookmark.price && (
						<PriceTrend price={bookmark.price} game={bookmark.game} />
					)}
					{priceText && <span class="sr-only">{priceText}</span>}
					{watched && (
						<span
							class="shrink-0 text-ledger-gold"
							title={t.bookmarks.watch(bookmark.title)}
						>
							<Eye class="size-3.5" />
							<span class="sr-only">{t.bookmarks.watch(bookmark.title)}</span>
						</span>
					)}
					{bookmark.done && (
						<span class="shrink-0 text-ledger-live" title={t.bookmarks.done}>
							<Check class="size-3.5" />
							<span class="sr-only">{t.bookmarks.done}</span>
						</span>
					)}
					{bookmark.live && (
						<span class="shrink-0 text-ledger-live" title={t.common.liveSearch}>
							<Bolt class="size-3.5" />
							<span class="sr-only">{t.common.liveSearch}</span>
						</span>
					)}
				</a>
				{actions && (
					<div class={HOVER_ACTIONS}>
						{overwrite && (
							<button
								type="button"
								class={ICON_BUTTON}
								aria-label={t.bookmarks.overwrite(bookmark.title)}
								title={t.bookmarks.overwrite(bookmark.title)}
								onClick={() => startMode("confirm-overwrite")}
							>
								<Replace class="size-3.5" />
							</button>
						)}
						{bookmark.watchable && actions.onToggleWatch && (
							<button
								type="button"
								class={`${ICON_BUTTON} ${watched ? "text-ledger-gold" : ""}`}
								aria-label={
									watched
										? t.bookmarks.unwatch(bookmark.title)
										: t.bookmarks.watch(bookmark.title)
								}
								aria-pressed={watched}
								onClick={() => actions.onToggleWatch?.(bookmark.id)}
							>
								<Eye class="size-3.5" />
							</button>
						)}
						<button
							type="button"
							class={`${ICON_BUTTON} ${bookmark.done ? "text-ledger-live" : ""}`}
							aria-label={
								bookmark.done
									? t.bookmarks.markNotDone(bookmark.title)
									: t.bookmarks.markDone(bookmark.title)
							}
							aria-pressed={bookmark.done}
							onClick={() => actions.onSetDone(bookmark.id, !bookmark.done)}
						>
							<Check class="size-3.5" />
						</button>
						<button
							type="button"
							class={ICON_BUTTON}
							aria-label={t.bookmarks.rename(bookmark.title)}
							onClick={() => startMode("rename")}
						>
							<Pencil class="size-3.5" />
						</button>
						<button
							type="button"
							class={`${ICON_BUTTON} hover:text-ledger-danger`}
							aria-label={t.bookmarks.delete(bookmark.title)}
							onClick={() => startMode("confirm-delete")}
						>
							<Trash class="size-3.5" />
						</button>
					</div>
				)}
			</div>
			{details.open && (
				<RowPopover
					id={detailsId}
					anchorRef={details.anchorRef}
					onClose={details.close}
				>
					<BookmarkDetails bookmark={bookmark} watched={watched} />
				</RowPopover>
			)}
		</div>
	);
});

type FolderMode =
	| "view"
	| "rename"
	| "new-child"
	| "confirm-delete"
	| "icon"
	| "more"
	| "league";

const MENU_ITEM =
	"w-full rounded px-2 py-1 text-left text-[12px] text-ledger-text transition-colors hover:bg-ledger-raised hover:text-ledger-gold-bright focus-visible:outline-2 focus-visible:outline-ledger-gold";

const FolderRow = memo(function FolderRow({
	folder,
	place,
	actions,
}: {
	folder: FolderView;
	place: RowPlace;
	actions: TreeActions | undefined;
}) {
	const t = useMessages();
	const [mode, setMode] = useState<FolderMode>("view");
	const [copied, setCopied] = useState(false);
	const [status, setStatus] = useState<string | null>(null);
	const moreButton = useRef<HTMLButtonElement>(null);
	const firstMenuItem = useRef<HTMLButtonElement>(null);
	// Set when the menu closes from inside it (Escape or a choice). A league
	// field closed by clicking elsewhere leaves focus where the click put it.
	const refocus = useRef(false);
	// Focus goes into the menu when it opens and back to its button when it closes.
	useLayoutEffect(() => {
		if (mode === "more") firstMenuItem.current?.focus();
		else if (mode === "view" && refocus.current) moreButton.current?.focus();
		refocus.current = false;
	}, [mode]);
	const closeMenu = () => {
		refocus.current = true;
		setMode("view");
	};
	const open = !(actions?.isCollapsed(folder.id) ?? false);
	const count = useMemo(
		() => countBookmarks(folder.children),
		[folder.children],
	);
	const subfolders = folder.children.filter((c) => c.kind === "folder").length;
	// Collapsed rows are not rendered at all; a large library would otherwise
	// keep every hidden row mounted and re-rendered. They stay for the length
	// of the close transition, and rows mounted by opening animate in.
	const childrenMounted = useRef(open);
	const animateIn = useRef(false);
	if (open && !childrenMounted.current) {
		childrenMounted.current = true;
		animateIn.current = true;
	}
	const [, setUnmounted] = useState(0);
	useEffect(() => {
		if (open || !childrenMounted.current) return;
		const timer = setTimeout(() => {
			childrenMounted.current = false;
			animateIn.current = false;
			setUnmounted((n) => n + 1);
		}, COLLAPSE_MS);
		return () => clearTimeout(timer);
	}, [open]);
	const canNest = folder.depth < MAX_DEPTH;
	const Icon = FOLDER_ICON_COMPONENTS[folder.icon];
	const { props, onKeyDown, stateClass } = useDragRow(
		{ kind: "folder", id: folder.id },
		place,
		actions,
	);

	let row = (
		<div class={`group relative rounded ${stateClass}`} {...props}>
			<button
				type="button"
				class={`${ROW} text-ledger-text`}
				aria-expanded={open}
				aria-keyshortcuts={actions ? KEY_HINT : undefined}
				onClick={() => actions?.onToggleFolder(folder.id, open)}
				onKeyDown={onKeyDown}
			>
				<ChevronRight
					class={`size-3.5 shrink-0 text-ledger-faint transition-transform duration-200 ${open ? "rotate-90" : ""}`}
				/>
				<Icon class="size-4 shrink-0 text-ledger-gold/75" />
				<span class="min-w-0 flex-1 truncate font-medium">{folder.name}</span>
				<span class="text-[11px] text-ledger-muted tabular-nums">{count}</span>
			</button>
			{actions && (
				<div class={HOVER_ACTIONS}>
					{canNest && (
						<button
							type="button"
							class={ICON_BUTTON}
							aria-label={t.bookmarks.newFolderIn(folder.name)}
							onClick={() => {
								if (!open) actions.onToggleFolder(folder.id, false);
								setMode("new-child");
							}}
						>
							<FolderPlus class="size-3.5" />
						</button>
					)}
					<button
						type="button"
						class={ICON_BUTTON}
						aria-label={t.bookmarks.changeIcon(folder.name)}
						onClick={() => setMode(mode === "icon" ? "view" : "icon")}
					>
						<Icon class="size-3.5" />
					</button>
					<button
						type="button"
						class={ICON_BUTTON}
						aria-label={t.bookmarks.rename(folder.name)}
						onClick={() => setMode("rename")}
					>
						<Pencil class="size-3.5" />
					</button>
					<button
						type="button"
						class={`${ICON_BUTTON} ${copied ? "text-ledger-live" : ""}`}
						aria-label={
							copied
								? t.bookmarks.shareCopied
								: t.bookmarks.copyShareFor(folder.name)
						}
						title={copied ? t.bookmarks.copied : t.bookmarks.copyShare}
						onClick={() =>
							actions.onShareFolder(folder.id).then(() => {
								setCopied(true);
								setTimeout(() => setCopied(false), 1500);
							})
						}
					>
						{copied ? <Check class="size-3.5" /> : <Share class="size-3.5" />}
					</button>
					<button
						ref={moreButton}
						type="button"
						class={ICON_BUTTON}
						aria-label={t.bookmarks.more(folder.name)}
						aria-expanded={mode === "more"}
						onClick={() => {
							setStatus(null);
							setMode(mode === "more" ? "view" : "more");
						}}
					>
						<Ellipsis class="size-3.5" />
					</button>
					<button
						type="button"
						class={ICON_BUTTON}
						aria-label={t.bookmarks.archive(folder.name)}
						onClick={() => actions.onArchiveFolder(folder.id, true)}
					>
						<Archive class="size-3.5" />
					</button>
					<button
						type="button"
						class={`${ICON_BUTTON} hover:text-ledger-danger`}
						aria-label={t.bookmarks.delete(folder.name)}
						onClick={() => setMode("confirm-delete")}
					>
						<Trash class="size-3.5" />
					</button>
				</div>
			)}
		</div>
	);

	if (mode === "rename" && actions) {
		row = (
			<NameField
				initial={folder.name}
				label={t.bookmarks.folderName}
				onDone={(name) => {
					if (name !== null && name !== folder.name) {
						actions.onRenameFolder(folder.id, name);
					}
					setMode("view");
				}}
			/>
		);
	}
	if (mode === "confirm-delete" && actions) {
		row = (
			<ConfirmRow
				message={t.bookmarks.confirmDeleteFolder(
					folder.name,
					count,
					subfolders,
				)}
				onConfirm={() => actions.onDeleteFolder(folder.id)}
				onCancel={() => setMode("view")}
			/>
		);
	}

	return (
		<li>
			{row}
			{mode === "more" && actions && (
				<ul
					class="ml-[15px] animate-fade-in border-l border-ledger-border py-1 pl-2"
					onKeyDown={(e) => {
						if (e.key === "Escape") closeMenu();
					}}
				>
					<li>
						<button
							ref={firstMenuItem}
							type="button"
							class={MENU_ITEM}
							onClick={() => {
								actions.onSetFolderDone(folder.id, true);
								closeMenu();
							}}
						>
							{t.bookmarks.allDone}
						</button>
					</li>
					<li>
						<button
							type="button"
							class={MENU_ITEM}
							onClick={() => {
								actions.onSetFolderDone(folder.id, false);
								closeMenu();
							}}
						>
							{t.bookmarks.allNotDone}
						</button>
					</li>
					<li>
						<button
							type="button"
							class={MENU_ITEM}
							onClick={() => setMode("league")}
						>
							{t.bookmarks.changeLeague}
						</button>
					</li>
				</ul>
			)}
			{mode === "league" && actions && (
				<div class="ml-[15px] border-l border-ledger-border pl-1.5">
					<NameField
						initial=""
						label={t.bookmarks.league}
						placeholder={t.bookmarks.leaguePlaceholder}
						onDone={(league, byKey) => {
							refocus.current = byKey;
							setMode("view");
							// Only Enter applies: this rewrites the whole folder, so losing
							// focus with half a name typed must not.
							if (!byKey) return;
							const target = league?.trim();
							if (!target) return;
							actions.onChangeLeague(folder.id, target).then(
								(n) => setStatus(t.bookmarks.leagueChanged(n, target)),
								() => setStatus(t.imports.saveFailed),
							);
						}}
					/>
				</div>
			)}
			{status && mode === "view" && (
				<p
					role="status"
					class="ml-[15px] animate-fade-in border-l border-ledger-border py-1 pl-2 text-[12px] text-ledger-muted"
				>
					{status}
				</p>
			)}
			{mode === "icon" && actions && (
				<IconPicker
					current={folder.icon}
					onPick={(icon) => {
						if (icon) actions.onSetIcon(folder.id, icon);
						setMode("view");
					}}
				/>
			)}
			{mode === "new-child" && actions && (
				<div class="ml-[15px] border-l border-ledger-border pl-1.5">
					<NameField
						initial=""
						label={t.bookmarks.newFolderName}
						placeholder={t.bookmarks.folderNamePlaceholder}
						onDone={(name) => {
							if (name?.trim()) actions.onCreateFolder(folder.id, name);
							setMode("view");
						}}
					/>
				</div>
			)}
			{folder.children.length > 0 && childrenMounted.current && (
				// Grid rows animate between 0fr and 1fr, which gives a height
				// transition without measuring content.
				<div
					class={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"} ${animateIn.current ? "animate-folder-open" : ""}`}
					inert={!open}
				>
					<div class="min-h-0 overflow-hidden">
						<TreeLevel
							nodes={folder.children}
							parentId={folder.id}
							grandParentId={place.parentId}
							actions={actions}
							nested
						/>
					</div>
				</div>
			)}
		</li>
	);
});

/** Neighbours among siblings of the same kind; folders and bookmarks order separately. */
function placesFor(
	nodes: TreeNodeView[],
	parentId: string | null,
	grandParentId: string | null,
): Map<string, RowPlace> {
	const places = new Map<string, RowPlace>();
	const kinds: DragItem["kind"][] = ["folder", "bookmark"];
	for (const kind of kinds) {
		const ids = nodes.filter((n) => n.kind === kind).map((n) => n.id);
		ids.forEach((id, i) => {
			places.set(id, {
				parentId,
				grandParentId,
				prevId: ids[i - 1] ?? null,
				nextId: ids[i + 1] ?? null,
				nextNextId: ids[i + 2] ?? null,
			});
		});
	}
	return places;
}

const TreeLevel = memo(function TreeLevel({
	nodes,
	parentId,
	grandParentId,
	actions,
	nested = false,
}: {
	nodes: TreeNodeView[];
	parentId: string | null;
	grandParentId: string | null;
	actions: TreeActions | undefined;
	nested?: boolean;
}) {
	const places = useMemo(
		() => placesFor(nodes, parentId, grandParentId),
		[nodes, parentId, grandParentId],
	);
	const fallback = useMemo<RowPlace>(
		() => ({
			parentId,
			grandParentId,
			prevId: null,
			nextId: null,
			nextNextId: null,
		}),
		[parentId, grandParentId],
	);
	return (
		<ul
			class={
				nested ? "ml-[15px] border-l border-ledger-border pl-0.5" : undefined
			}
		>
			{nodes.map((node) =>
				node.kind === "folder" ? (
					<FolderRow
						key={node.id}
						folder={node}
						place={places.get(node.id) ?? fallback}
						actions={actions}
					/>
				) : (
					<li key={node.id}>
						<BookmarkRow
							bookmark={node}
							place={places.get(node.id) ?? fallback}
							actions={actions}
						/>
					</li>
				),
			)}
		</ul>
	);
});

function ArchivedSection({
	folders,
	actions,
}: {
	folders: ArchivedFolderView[];
	actions: TreeActions | undefined;
}) {
	const t = useMessages();
	const [open, setOpen] = useState(false);
	if (folders.length === 0) return null;
	return (
		<section class="mx-2 mt-2 border-t border-ledger-border pt-2">
			<button
				type="button"
				class={`${ROW} text-ledger-muted`}
				aria-expanded={open}
				onClick={() => setOpen((v) => !v)}
			>
				<ChevronRight
					class={`size-3.5 shrink-0 transition-transform duration-200 ${open ? "rotate-90" : ""}`}
				/>
				<Archive class="size-4 shrink-0" />
				<span class="flex-1">{t.bookmarks.archived}</span>
				<span class="text-[11px] tabular-nums">{folders.length}</span>
			</button>
			{open && (
				<ul class="animate-fade-in">
					{folders.map((f) => (
						<li
							key={f.id}
							class="flex h-8 items-center gap-2 rounded px-2 pl-7 text-[13px] text-ledger-muted compact:h-6 compact:text-[12px] hover:bg-ledger-raised"
						>
							<span class="min-w-0 flex-1 truncate">{f.name}</span>
							<span class="text-[11px] tabular-nums">{f.bookmarks}</span>
							{actions && (
								<button
									type="button"
									class={ICON_BUTTON}
									aria-label={t.bookmarks.restore(f.name)}
									onClick={() => actions.onArchiveFolder(f.id, false)}
								>
									<Restore class="size-3.5" />
								</button>
							)}
						</li>
					))}
				</ul>
			)}
		</section>
	);
}

const NO_ARCHIVED: ArchivedFolderView[] = [];

export const BookmarkTree = memo(function BookmarkTree({
	nodes,
	archived = NO_ARCHIVED,
	actions,
}: {
	nodes: TreeNodeView[];
	archived?: ArchivedFolderView[];
	actions?: TreeActions;
}) {
	const t = useMessages();
	const [creating, setCreating] = useState(false);
	const [drag] = useState(createDragStore);

	return (
		<DragContext.Provider value={drag}>
			<div class="py-2">
				{actions && (
					<div class="flex justify-end px-3 pb-1">
						<button
							type="button"
							class="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-ledger-muted transition-colors hover:bg-ledger-raised hover:text-ledger-gold"
							onClick={() => setCreating(true)}
						>
							<FolderPlus class="size-3.5" />
							{t.bookmarks.newFolder}
						</button>
					</div>
				)}
				{creating && actions && (
					<div class="px-2">
						<NameField
							initial=""
							label={t.bookmarks.newFolderName}
							placeholder={t.bookmarks.folderNamePlaceholder}
							onDone={(name) => {
								if (name?.trim()) actions.onCreateFolder(null, name);
								setCreating(false);
							}}
						/>
					</div>
				)}
				{nodes.length === 0 && !creating ? (
					<EmptyState icon={Plus} title={t.bookmarks.emptyTitle}>
						{t.bookmarks.emptyBody}
					</EmptyState>
				) : (
					<nav aria-label={t.bookmarks.nav} class="px-2">
						<TreeLevel
							nodes={nodes}
							parentId={null}
							grandParentId={null}
							actions={actions}
						/>
					</nav>
				)}
				<ArchivedSection folders={archived} actions={actions} />
			</div>
		</DragContext.Provider>
	);
});
