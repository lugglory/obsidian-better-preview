import { App, Plugin, PluginSettingTab, Setting } from "obsidian";

interface BetterPreviewSettings {
	/** Horizontal gap (px) between the file explorer's right edge and the popover. */
	gap: number;
}

const DEFAULT_SETTINGS: BetterPreviewSettings = {
	gap: 8,
};

export default class BetterPreviewPlugin extends Plugin {
	settings: BetterPreviewSettings = DEFAULT_SETTINGS;

	private observer: MutationObserver | null = null;
	private lastMouse = { x: 0, y: 0 };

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
			},
			{ passive: true }
		);

		// Hover popovers are appended to the DOM on demand. Watch for them.
		this.observer = new MutationObserver((mutations) => {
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
	}

	private getFileExplorerEl(): HTMLElement | null {
		return document.querySelector<HTMLElement>(
			'.workspace-leaf-content[data-type="file-explorer"]'
		);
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

		// Leave Obsidian's preview behavior intact; only move it horizontally.
		const left = Math.round(rect.right + this.settings.gap);
		popover.style.setProperty("--bp-left", `${left}px`);
		popover.classList.add("bp-pinned");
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
	}
}
