import { App, Plugin, PluginSettingTab, Setting } from "obsidian";

interface BetterPreviewSettings {
	/** Horizontal gap (px) between the file explorer's right edge and the popover. */
	gap: number;
	/** Vertical offset (px) from the hovered file explorer row. */
	verticalOffset: number;
}

const DEFAULT_SETTINGS: BetterPreviewSettings = {
	gap: 8,
	verticalOffset: 0,
};

export default class BetterPreviewPlugin extends Plugin {
	settings: BetterPreviewSettings = DEFAULT_SETTINGS;

	private observer: MutationObserver | null = null;
	private popoverResizeObservers = new Map<HTMLElement, ResizeObserver>();
	private lastMouse = { x: 0, y: 0 };
	private lastExplorerItem: HTMLElement | null = null;

	async onload() {
		await this.loadSettings();

		// Track the cursor only to tell whether a popover came from the file
		// explorer (page preview popovers carry no source marker on the element).
		this.registerDomEvent(
			document,
			"mousemove",
			(e: MouseEvent) => {
				this.lastMouse.x = e.clientX;
				this.lastMouse.y = e.clientY;
				this.lastExplorerItem = this.findExplorerItemFromEvent(e);
			},
			{ passive: true }
		);

		// Hover popovers are appended to the DOM on demand. Watch for them.
		this.observer = new MutationObserver((mutations) => {
			this.cleanupPopoverResizeObservers();
			for (const mutation of mutations) {
				mutation.addedNodes.forEach((node) => {
					if (!(node instanceof HTMLElement)) return;
					const popover = node.classList.contains("hover-popover")
						? node
						: node.querySelector<HTMLElement>(".hover-popover");
					if (popover) this.reposition(popover);
				});
			}
		});
		this.observer.observe(document.body, { childList: true, subtree: true });

		this.addSettingTab(new BetterPreviewSettingTab(this.app, this));
	}

	onunload() {
		this.observer?.disconnect();
		this.observer = null;
		this.popoverResizeObservers.forEach((observer) => observer.disconnect());
		this.popoverResizeObservers.clear();
	}

	private getFileExplorerEl(): HTMLElement | null {
		return document.querySelector<HTMLElement>(
			'.workspace-leaf-content[data-type="file-explorer"]'
		);
	}

	private findExplorerItemFromEvent(event: MouseEvent): HTMLElement | null {
		const explorer = this.getFileExplorerEl();
		const target =
			event.target instanceof HTMLElement ? event.target : null;
		if (!explorer || !target || !explorer.contains(target)) return null;

		const item = target.closest<HTMLElement>(
			".nav-file-title, .nav-folder-title, .tree-item-self"
		);
		return item && explorer.contains(item) ? item : null;
	}

	private reposition(popover: HTMLElement) {
		const explorer = this.getFileExplorerEl();
		if (!explorer) return;

		const rect = explorer.getBoundingClientRect();
		if (rect.width === 0) return; // explorer hidden/collapsed

		// Only move popovers triggered from inside the file explorer; leave
		// editor link-hover popovers alone.
		const { x, y } = this.lastMouse;
		const insideExplorer =
			x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
		if (!insideExplorer) return;

		// Apply positions synchronously so the popover never paints over the
		// explorer. If there is not enough room below the row, anchor the popover
		// to the row's bottom edge so it opens upward like Obsidian's default.
		const left = Math.round(rect.right + this.settings.gap);
		const item = this.getTargetItem();
		popover.style.setProperty("--bp-left", `${left}px`);
		if (item === null) {
			popover.style.removeProperty("--bp-top");
		} else {
			this.setPopoverTop(popover, item);
			this.watchPopoverSize(popover, item);
		}
		popover.classList.add("bp-pinned");
	}

	private setPopoverTop(popover: HTMLElement, item: HTMLElement) {
		const setAnchoredTop = () => {
			const viewportMargin = 8;
			const itemRect = item.getBoundingClientRect();
			const popoverRect = popover.getBoundingClientRect();
			if (itemRect.height === 0 || popoverRect.height === 0) return;

			const belowTop = itemRect.top + this.settings.verticalOffset;
			const viewportBottom = window.innerHeight - viewportMargin;
			const hasRoomBelow = belowTop + popoverRect.height <= viewportBottom;
			const desiredTop = hasRoomBelow
				? belowTop
				: itemRect.bottom - popoverRect.height + this.settings.verticalOffset;
			const top = Math.min(
				Math.max(desiredTop, viewportMargin),
				Math.max(viewportMargin, viewportBottom - popoverRect.height)
			);
			popover.style.setProperty("--bp-top", `${Math.round(top)}px`);
		};

		popover.style.setProperty(
			"--bp-top",
			`${Math.round(item.getBoundingClientRect().top + this.settings.verticalOffset)}px`
		);
		setAnchoredTop();
		window.requestAnimationFrame(setAnchoredTop);
	}

	private watchPopoverSize(popover: HTMLElement, item: HTMLElement) {
		if (this.popoverResizeObservers.has(popover)) return;

		const observer = new ResizeObserver(() => {
			this.setPopoverTop(popover, item);
		});
		observer.observe(popover);
		this.popoverResizeObservers.set(popover, observer);

		window.setTimeout(() => this.setPopoverTop(popover, item), 100);
		window.setTimeout(() => this.setPopoverTop(popover, item), 300);
	}

	private cleanupPopoverResizeObservers() {
		this.popoverResizeObservers.forEach((observer, popover) => {
			if (popover.isConnected) return;
			observer.disconnect();
			this.popoverResizeObservers.delete(popover);
		});
	}

	private getTargetItem(): HTMLElement | null {
		const item = this.lastExplorerItem;
		if (!item || !item.isConnected) return null;

		const explorer = this.getFileExplorerEl();
		if (!explorer || !explorer.contains(item)) return null;

		return item;
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}
}

class BetterPreviewSettingTab extends PluginSettingTab {
	plugin: BetterPreviewPlugin;

	constructor(app: App, plugin: BetterPreviewPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName("가로 간격 (px)")
			.setDesc("파일탐색기 우측 가장자리와 미리보기 창 사이의 간격입니다.")
			.addText((text) =>
				text
					.setPlaceholder(String(DEFAULT_SETTINGS.gap))
					.setValue(String(this.plugin.settings.gap))
					.onChange(async (value) => {
						const n = Number(value);
						if (!Number.isNaN(n)) {
							this.plugin.settings.gap = n;
							await this.plugin.saveSettings();
						}
					})
			);

		new Setting(containerEl)
			.setName("세로 보정값 (px)")
			.setDesc("파일탐색기에서 마우스를 올린 항목의 위쪽 위치를 기준으로 미리보기 창을 위아래로 조정합니다.")
			.addText((text) =>
				text
					.setPlaceholder(String(DEFAULT_SETTINGS.verticalOffset))
					.setValue(String(this.plugin.settings.verticalOffset))
					.onChange(async (value) => {
						const n = Number(value);
						if (!Number.isNaN(n)) {
							this.plugin.settings.verticalOffset = n;
							await this.plugin.saveSettings();
						}
					})
			);
	}
}
