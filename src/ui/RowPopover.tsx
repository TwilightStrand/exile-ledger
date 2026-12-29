import type { ComponentChildren, RefObject } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";

const OPEN_DELAY_MS = 400;
const CLOSE_DELAY_MS = 150;
const GAP_PX = 8;

export interface HoverPopover {
	open: boolean;
	anchorRef: RefObject<HTMLDivElement | null>;
	anchorProps: {
		onPointerEnter: () => void;
		onPointerLeave: () => void;
		onFocusIn: (e: FocusEvent) => void;
		onFocusOut: (e: FocusEvent) => void;
		onDragStartCapture: () => void;
	};
	close: () => void;
}

function focusVisible(target: EventTarget | null): boolean {
	return target instanceof Element && target.matches(":focus-visible");
}

let closeOpenPopover: (() => void) | null = null;

/** Opens after a short hover, or at once on keyboard focus; stays while the pointer is over it. Opening one closes any other. */
export function useHoverPopover(): HoverPopover {
	const [open, setOpen] = useState(false);
	const anchorRef = useRef<HTMLDivElement>(null);
	const pointerInside = useRef(false);
	const dismissed = useRef(false);
	const timer = useRef<number | undefined>(undefined);
	const clear = () => window.clearTimeout(timer.current);
	const later = (next: boolean, ms: number) => {
		clear();
		timer.current = window.setTimeout(() => setOpen(next), ms);
	};
	const close = () => {
		pointerInside.current = false;
		clear();
		setOpen(false);
	};
	useEffect(() => clear, []);
	useEffect(() => {
		if (!open) return;
		closeOpenPopover?.();
		closeOpenPopover = close;
		const closeOnEscape = (e: KeyboardEvent) => {
			if (e.key !== "Escape") return;
			close();
			dismissed.current = Boolean(anchorRef.current?.querySelector(":focus"));
		};
		window.addEventListener("keydown", closeOnEscape, true);
		return () => {
			if (closeOpenPopover === close) closeOpenPopover = null;
			window.removeEventListener("keydown", closeOnEscape, true);
		};
	}, [open]);

	return {
		open,
		anchorRef,
		anchorProps: {
			onPointerEnter: () => {
				pointerInside.current = true;
				dismissed.current = false;
				later(true, OPEN_DELAY_MS);
			},
			onPointerLeave: () => {
				pointerInside.current = false;
				if (anchorRef.current?.querySelector(":focus-visible")) clear();
				else later(false, CLOSE_DELAY_MS);
			},
			onFocusIn: (e) => {
				if (dismissed.current || !focusVisible(e.target)) return;
				clear();
				setOpen(true);
			},
			onFocusOut: (e) => {
				const next = e.relatedTarget;
				if (next instanceof Node && anchorRef.current?.contains(next)) return;
				dismissed.current = false;
				if (pointerInside.current) return;
				close();
			},
			onDragStartCapture: close,
		},
		close,
	};
}

interface Place {
	top: number;
	left: number | null;
	right: number | null;
}

/** Beside the panel, level with the row; on the side the panel is not on. */
function placeBeside(anchor: HTMLElement, width: number): Place {
	const row = anchor.getBoundingClientRect();
	const panel =
		anchor.closest("#exile-ledger-panel")?.getBoundingClientRect() ?? row;
	const windowWidth = document.documentElement.clientWidth;
	const inWindow = (offset: number) =>
		Math.max(GAP_PX, Math.min(offset, windowWidth - width - GAP_PX));
	const side = anchor.closest("[data-side]")?.getAttribute("data-side");
	return side === "right"
		? {
				top: row.top,
				left: null,
				right: inWindow(windowWidth - panel.left + GAP_PX),
			}
		: { top: row.top, left: inWindow(panel.right + GAP_PX), right: null };
}

function samePlace(a: Place, b: Place): boolean {
	return a.top === b.top && a.left === b.left && a.right === b.right;
}

function scrolledOutOf(scroller: Element, row: HTMLElement): boolean {
	const view = scroller.getBoundingClientRect();
	const rect = row.getBoundingClientRect();
	return rect.bottom <= view.top || rect.top >= view.bottom;
}

export function RowPopover({
	id,
	anchorRef,
	onClose,
	children,
}: {
	id: string;
	onClose: () => void;
	anchorRef: RefObject<HTMLDivElement | null>;
	children: ComponentChildren;
}) {
	const ref = useRef<HTMLDivElement>(null);
	const [place, setPlace] = useState<Place | null>(null);
	const closeRef = useRef(onClose);
	closeRef.current = onClose;

	useLayoutEffect(() => {
		const el = ref.current;
		const anchor = anchorRef.current;
		if (!el || !anchor) return;
		// The top layer escapes the list's scroll box and any transformed parent.
		if (typeof el.showPopover === "function") el.showPopover();
		const follow = () => {
			const beside = placeBeside(anchor, el.offsetWidth);
			const room = window.innerHeight - GAP_PX - el.offsetHeight;
			const next = {
				...beside,
				top: Math.max(GAP_PX, Math.min(beside.top, room)),
			};
			setPlace((prev) => (prev && samePlace(prev, next) ? prev : next));
		};
		follow();
		let frame = requestAnimationFrame(function onFrame() {
			follow();
			frame = requestAnimationFrame(onFrame);
		});
		const shadowRoot = anchor.getRootNode();
		const onScroll = (e: Event) => {
			if (!(e.target instanceof Element) || el.contains(e.target)) return;
			if (scrolledOutOf(e.target, anchor)) closeRef.current();
		};
		shadowRoot.addEventListener("scroll", onScroll, true);
		return () => {
			cancelAnimationFrame(frame);
			shadowRoot.removeEventListener("scroll", onScroll, true);
		};
	}, [anchorRef]);

	return (
		<div
			ref={ref}
			id={id}
			role="tooltip"
			popover="manual"
			class="fixed m-0 max-h-[70vh] w-72 overflow-y-auto overscroll-contain rounded-md border border-ledger-border bg-ledger-surface p-3 text-left text-[12px] leading-[18px] text-ledger-text shadow-[0_8px_24px_rgb(0_0_0/0.45)]"
			style={{
				inset: "auto",
				top: `${place?.top ?? 0}px`,
				left: place?.left === null || !place ? "auto" : `${place.left}px`,
				right: place?.right === null || !place ? "auto" : `${place.right}px`,
				visibility: place ? "visible" : "hidden",
			}}
		>
			{children}
		</div>
	);
}
