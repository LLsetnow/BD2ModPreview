export const CAMERA_DRAG_THRESHOLD_PX = 6;
export const RIGHT_LONG_PRESS_MS = 400;
const SUPPRESS_CONTEXT_MENU_FALLBACK_MS = 250;

export interface PointerEventLike {
	pointerId: number;
	button: number;
	clientX: number;
	clientY: number;
}

export interface PreviewPointerControllerOptions<TEvent extends PointerEventLike> {
	isDatingEnabled: () => boolean;
	isSequenceActive: () => boolean;
	tryInteractionPointerDown: (event: TEvent) => boolean;
	tryInteractionPointerMove: (event: TEvent) => boolean;
	tryInteractionPointerUp: (event: TEvent) => boolean;
	onInteractionStarted?: () => void;
	hitTestStanding: (event: TEvent) => boolean;
	onStandingClick: () => void;
	onPan: (dx: number, dy: number) => void;
	capturePointer: (pointerId: number) => void;
	releasePointer: (pointerId: number) => void;
	setPanningCursor: (panning: boolean) => void;
	setTimeoutFn?: (callback: () => void, delayMs: number) => ReturnType<typeof setTimeout>;
	clearTimeoutFn?: (timerId: ReturnType<typeof setTimeout>) => void;
}

interface CameraDragState {
	id: number;
	button: number;
	x: number;
	y: number;
	startX: number;
	startY: number;
	click: boolean;
	moved: boolean;
	longPress: boolean;
}

/**
 * Coordinates pointer interactions and camera panning on the preview canvas.
 * In dating interaction mode, left click/drag is reserved strictly for dating
 * interactions, while right-button hold/drag pans the camera and single
 * right-click opens the context menu.
 */
export class PreviewPointerController<TEvent extends PointerEventLike> {
	private readonly options: PreviewPointerControllerOptions<TEvent>;
	private readonly scheduleTimeout: (
		callback: () => void,
		delayMs: number,
	) => ReturnType<typeof setTimeout>;
	private readonly cancelTimeout: (timerId: ReturnType<typeof setTimeout>) => void;

	private drag: CameraDragState | null = null;
	private longPressTimer: ReturnType<typeof setTimeout> | null = null;
	private suppressContextMenu = false;
	private suppressTimer: ReturnType<typeof setTimeout> | null = null;

	constructor(options: PreviewPointerControllerOptions<TEvent>) {
		this.options = options;
		this.scheduleTimeout =
			options.setTimeoutFn ?? ((callback, delayMs) => globalThis.setTimeout(callback, delayMs));
		this.cancelTimeout =
			options.clearTimeoutFn ?? ((timerId) => globalThis.clearTimeout(timerId));
	}

	get panning(): boolean {
		return Boolean(this.drag && (this.drag.moved || this.drag.longPress));
	}

	private clearLongPressTimer(): void {
		if (this.longPressTimer !== null) {
			this.cancelTimeout(this.longPressTimer);
			this.longPressTimer = null;
		}
	}

	private clearSuppressTimer(): void {
		if (this.suppressTimer !== null) {
			this.cancelTimeout(this.suppressTimer);
			this.suppressTimer = null;
		}
	}

	private scheduleSuppressReset(): void {
		this.suppressContextMenu = true;
		this.clearSuppressTimer();
		this.suppressTimer = this.scheduleTimeout(() => {
			this.suppressContextMenu = false;
			this.suppressTimer = null;
		}, SUPPRESS_CONTEXT_MENU_FALLBACK_MS);
	}

	pointerDown(event: TEvent): boolean {
		const dating = this.options.isDatingEnabled();
		const allowRightPan = dating && event.button === 2;
		if (event.button !== 0 && event.button !== 1 && !allowRightPan) {
			return false;
		}

		if (!this.options.isSequenceActive() && this.options.tryInteractionPointerDown(event)) {
			this.options.onInteractionStarted?.();
			return true;
		}

		// Left button in dating mode is exclusively for click/drag interactions.
		if (dating && event.button === 0) {
			return false;
		}

		if (event.button === 2) {
			this.suppressContextMenu = false;
			this.clearSuppressTimer();
		}
		this.clearLongPressTimer();

		this.options.capturePointer(event.pointerId);
		this.drag = {
			id: event.pointerId,
			button: event.button,
			x: event.clientX,
			y: event.clientY,
			startX: event.clientX,
			startY: event.clientY,
			click: event.button === 0 && this.options.hitTestStanding(event),
			moved: false,
			longPress: false,
		};

		if (event.button === 2) {
			const pointerId = event.pointerId;
			this.longPressTimer = this.scheduleTimeout(() => {
				this.longPressTimer = null;
				if (!this.drag || this.drag.id !== pointerId || this.drag.button !== 2) {
					return;
				}
				this.drag.longPress = true;
				this.suppressContextMenu = true;
				this.options.setPanningCursor(true);
			}, RIGHT_LONG_PRESS_MS);
		}

		return true;
	}

	pointerMove(event: TEvent): boolean {
		if (this.options.tryInteractionPointerMove(event)) {
			return false;
		}
		if (!this.drag || this.drag.id !== event.pointerId) {
			return false;
		}

		if (!this.drag.moved) {
			if (
				Math.hypot(
					event.clientX - this.drag.startX,
					event.clientY - this.drag.startY,
				) <= CAMERA_DRAG_THRESHOLD_PX
			) {
				return false;
			}
			this.drag.moved = true;
			if (this.drag.button === 2) {
				this.suppressContextMenu = true;
				this.clearLongPressTimer();
			}
			this.options.setPanningCursor(true);
		}

		const dx = event.clientX - this.drag.x;
		const dy = event.clientY - this.drag.y;
		this.drag.x = event.clientX;
		this.drag.y = event.clientY;
		this.options.onPan(dx, dy);
		return true;
	}

	pointerUp(event: TEvent): boolean {
		if (this.options.tryInteractionPointerUp(event)) {
			return true;
		}
		if (!this.drag || this.drag.id !== event.pointerId) {
			return false;
		}

		this.clearLongPressTimer();
		const pressed = this.drag;
		this.drag = null;
		this.options.setPanningCursor(false);
		this.options.releasePointer(event.pointerId);

		if (pressed.button === 2) {
			if (pressed.moved || pressed.longPress) {
				this.scheduleSuppressReset();
			}
			return true;
		}

		if (
			pressed.click &&
			!pressed.moved &&
			Math.hypot(
				event.clientX - pressed.startX,
				event.clientY - pressed.startY,
			) <= CAMERA_DRAG_THRESHOLD_PX &&
			this.options.hitTestStanding(event)
		) {
			this.options.onStandingClick();
		}
		return true;
	}

	shouldSuppressContextMenu(): boolean {
		const activeRightPan =
			this.drag?.button === 2 && (this.drag.moved || this.drag.longPress);
		if (!this.suppressContextMenu && !activeRightPan) {
			return false;
		}
		this.suppressContextMenu = false;
		this.clearSuppressTimer();
		return true;
	}

	cancel(pointerId?: number): void {
		if (pointerId !== undefined && this.drag && this.drag.id !== pointerId) {
			return;
		}
		this.clearLongPressTimer();
		if (this.drag?.button === 2 && (this.drag.moved || this.drag.longPress)) {
			this.scheduleSuppressReset();
		}
		this.drag = null;
		this.options.setPanningCursor(false);
	}

	dispose(): void {
		this.clearLongPressTimer();
		this.clearSuppressTimer();
		this.drag = null;
		this.suppressContextMenu = false;
		this.options.setPanningCursor(false);
	}
}
