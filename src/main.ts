import { Keymap, Plugin, debounce, type WorkspaceLeaf } from 'obsidian';
import { computeState } from './opacity';
import { GraphPatcher, type StyleOptions } from './patches';
import {
	DEFAULT_SETTINGS,
	GraphNoteHighlightingSettingTab,
	sanitizeSettings,
	type GraphNoteHighlightingSettings,
} from './settings';
import { activeNotePath, collectSeeds, findOpenLeaf, isAttached, isFileLeaf, leafFilePath } from './tabs';
import type { GraphRenderer } from './types';

function hexToRgb(hex: string): number {
	return parseInt(hex.replace('#', ''), 16);
}

/**
 * Settings saved before 0.2.0 called open notes "visible" notes
 * (recolorVisible, visibleColor, …). Move those values to the new keys.
 * Returns true if anything changed.
 */
function migrateVisibleKeys(data: Record<string, unknown>): boolean {
	let changed = false;
	for (const oldKey of Object.keys(data)) {
		const newKey =
			oldKey === 'recolorVisible' ? 'recolorOpen' : oldKey.startsWith('visible') ? 'open' + oldKey.slice(7) : null;
		if (!newKey) continue;
		if (!(newKey in data)) data[newKey] = data[oldKey];
		delete data[oldKey];
		changed = true;
	}
	return changed;
}

/**
 * Before 0.5.0, connected notes borrowed the active note's colour and ring, and
 * their names setting was called activeShowNames. Give them their own settings,
 * starting from what they looked like before. Returns true if anything changed.
 */
function migrateConnectedKeys(data: Record<string, unknown>): boolean {
	let changed = false;
	if ('activeShowNames' in data) {
		if (!('connectedShowNames' in data)) data.connectedShowNames = data.activeShowNames;
		delete data.activeShowNames;
		changed = true;
	}
	if ('highlightConnected' in data && !('connectedRing' in data)) {
		const copy: [string, string][] = [
			['recolorActive', 'recolorConnected'],
			['activeColor', 'connectedColor'],
			['activeRing', 'connectedRing'],
			['activeRingColor', 'connectedRingColor'],
			['activeRingWidth', 'connectedRingWidth'],
			['activeRingGap', 'connectedRingGap'],
		];
		for (const [from, to] of copy) if (from in data) data[to] = data[from];
		changed = true;
	}
	return changed;
}

/** Core sidebar panels that show the active note's file without being a tab for it. */
const LINKED_PANELS = new Set(['backlink', 'outgoing-link', 'outline', 'file-properties']);

export default class GraphNoteHighlightingPlugin extends Plugin {
	settings: GraphNoteHighlightingSettings = { ...DEFAULT_SETTINGS };
	private patcher!: GraphPatcher;
	private style!: StyleOptions;
	private lastFileLeaf: WorkspaceLeaf | null = null;
	// Weak, so a closed graph's renderer can be garbage collected.
	private clickRestores = new WeakMap<GraphRenderer, () => void>();
	private hoverRestores = new WeakMap<GraphRenderer, () => void>();
	/** Tab headers tinted for the note under the pointer. */
	private hoverTabs: HTMLElement[] = [];

	async onload() {
		await this.loadSettings();
		this.patcher = new GraphPatcher(
			() => this.style,
			(renderer) => this.restyle(renderer),
		);
		this.addSettingTab(new GraphNoteHighlightingSettingTab(this.app, this));

		const ws = this.app.workspace;
		this.registerEvent(
			ws.on('active-leaf-change', (leaf) => {
				if (isFileLeaf(leaf)) this.lastFileLeaf = leaf;
				this.refreshSoon();
			}),
		);
		this.registerEvent(
			ws.on('layout-change', () => {
				// Let go of a closed tab, so it and its editor can be garbage collected.
				if (this.lastFileLeaf && !isAttached(this.app, this.lastFileLeaf)) this.lastFileLeaf = null;
				this.refreshSoon();
			}),
		);
		this.registerEvent(ws.on('file-open', this.refreshSoon));
		this.registerEvent(ws.on('resize', this.refreshSoon));
		ws.onLayoutReady(() => {
			const recent = ws.getMostRecentLeaf();
			if (isFileLeaf(recent)) this.lastFileLeaf = recent;
			this.refresh();
		});
	}

	onunload() {
		// A pending refresh would re-patch the prototypes after uninstall().
		this.refreshSoon.cancel();
		this.saveSoon.run(); // write any slider change still waiting
		const renderers = this.allGraphLeaves()
			.map((leaf) => this.renderer(leaf))
			.filter((r): r is GraphRenderer => r !== null);
		for (const renderer of renderers) this.clickRestores.get(renderer)?.();
		for (const renderer of renderers) this.hoverRestores.get(renderer)?.();
		this.clearTabHover();
		this.patcher.uninstall();
		for (const renderer of renderers) renderer.changed();
	}

	async loadSettings() {
		const data = ((await this.loadData()) ?? {}) as Record<string, unknown>;
		let migrated = migrateVisibleKeys(data);
		// 0.3.0 and earlier had an "on screen only" scope, now folded into "Tabs in the active split".
		if (data.openScope === 'onscreen') {
			data.openScope = 'split';
			migrated = true;
		}
		if (migrateConnectedKeys(data)) migrated = true;
		// Before 0.5.0 the active and open note sections each had their own Include tags
		// setting. They are now one; the active note's value wins.
		if ('activeIncludeTags' in data || 'openIncludeTags' in data) {
			if (!('includeTags' in data)) data.includeTags = data.activeIncludeTags ?? data.openIncludeTags;
			delete data.activeIncludeTags;
			delete data.openIncludeTags;
			migrated = true;
		}
		// 0.5.0 removed the plugin-wide Enabled setting (and its toggle command).
		if ('enabled' in data) {
			delete data.enabled;
			migrated = true;
		}
		// Before 0.5.0 brightness fell by a factor per hop; it now falls in even steps to a minimum.
		if ('fadePerHop' in data) {
			delete data.fadePerHop;
			migrated = true;
		}
		this.settings = sanitizeSettings(data);
		// Save if a migration ran, or if checking dropped an unknown key or replaced a value.
		const cleaned =
			Object.keys(data).some((key) => !(key in this.settings)) ||
			Object.entries(this.settings).some(([key, value]) => key in data && data[key] !== value);
		if (migrated || cleaned) await this.saveData(this.settings);
		this.updateStyle();
	}

	/**
	 * Apply the settings to every graph and save them. With `soon` (used while a
	 * slider is dragged) the write to disk waits until the changes stop.
	 */
	async saveSettings(soon = false) {
		this.updateStyle();
		this.refresh();
		if (soon) {
			this.saveSoon();
		} else {
			this.saveSoon.cancel();
			await this.saveData(this.settings);
		}
	}

	private saveSoon = debounce(() => void this.saveData(this.settings), 500, true);

	private updateStyle() {
		const s = this.settings;
		this.style = {
			recolor: {
				active: s.recolorActive ? hexToRgb(s.activeColor) : null,
				open: s.recolorOpen ? hexToRgb(s.openColor) : null,
				connected: s.recolorConnected ? hexToRgb(s.connectedColor) : null,
			},
			size: { active: s.activeSize, open: s.openSize, connected: s.connectedSize },
			scaleText: { active: s.activeScaleText, open: s.openScaleText, connected: s.connectedScaleText },
			ring: {
				active: s.activeRing
					? { rgb: s.activeRingMatch ? null : hexToRgb(s.activeRingColor), width: s.activeRingWidth, gap: s.activeRingGap }
					: null,
				open: s.openRing
					? { rgb: s.openRingMatch ? null : hexToRgb(s.openRingColor), width: s.openRingWidth, gap: s.openRingGap }
					: null,
				connected: s.connectedRing
					? { rgb: s.connectedRingMatch ? null : hexToRgb(s.connectedRingColor), width: s.connectedRingWidth, gap: s.connectedRingGap }
					: null,
			},
			dimLabels: s.dimLabels,
			dimLinks: s.dimLinks,
		};
	}

	private refreshSoon = debounce(() => this.refresh(), 50, true);

	private allGraphLeaves(): WorkspaceLeaf[] {
		const ws = this.app.workspace;
		return [...ws.getLeavesOfType('graph'), ...ws.getLeavesOfType('localgraph')];
	}

	private renderer(leaf: WorkspaceLeaf): GraphRenderer | null {
		return (leaf.view as unknown as { renderer?: GraphRenderer }).renderer ?? null;
	}

	private applies(renderer: GraphRenderer): boolean {
		for (const leaf of this.allGraphLeaves()) {
			if (this.renderer(leaf) !== renderer) continue;
			const type = leaf.view.getViewType();
			return type === 'graph' ? this.settings.applyToGlobalGraph : this.settings.applyToLocalGraph;
		}
		return false;
	}

	/** Recompute every open graph. */
	refresh() {
		const live = new Set<GraphRenderer>();
		for (const leaf of this.allGraphLeaves()) {
			const renderer = this.renderer(leaf);
			if (renderer) live.add(renderer);
		}
		this.patcher.pruneRenderers(live);
		this.patcher.pruneRings();
		for (const renderer of live) {
			this.patcher.ensurePatched(renderer);
			this.patchClicks(renderer);
			this.patchHover(renderer);
			this.restyle(renderer);
		}
	}

	/** Recompute one graph from the current tab layout, then ask Obsidian to redraw it. */
	private restyle(renderer: GraphRenderer) {
		const seeds = this.applies(renderer)
			? collectSeeds(
					this.app,
					{
						openWeight: this.settings.openWeight,
						highlightActive: this.settings.highlightActive,
						highlightOpen: this.settings.highlightOpen,
						includeTags: this.settings.includeTags,
						includeSidebars: this.settings.includeSidebars,
						scope: this.settings.openScope,
					},
					this.lastFileLeaf,
				)
			: [];
		const activePath = this.applies(renderer) ? activeNotePath(this.app, this.lastFileLeaf) : null;
		// With no open notes and no connected notes there is nothing to highlight, so leave the graph as Obsidian draws it.
		if (seeds.length > 0 || (this.settings.highlightConnected && activePath)) {
			this.patcher.states.set(
				renderer,
				computeState(renderer, seeds, {
					maxHops: this.settings.maxHops,
					minConnectedBrightness: this.settings.minConnectedBrightness,
					// With fading off, no note drops below full opacity, so nodes, labels and links stay as drawn.
					minOpacity: this.settings.fadeGraph ? this.settings.minOpacity : 1,
					activePath,
					highlightActive: this.settings.highlightActive,
					highlightConnected: this.settings.highlightConnected,
					includeTags: this.settings.includeTags,
					connectedShowNames: this.settings.connectedShowNames,
					openShowNames: this.settings.openShowNames,
				}),
			);
		} else {
			this.patcher.states.delete(renderer);
		}
		renderer.changed();
	}

	/**
	 * Clicking a note that is already open in a tab switches to that tab instead of
	 * opening it again. Modifier clicks and tags keep Obsidian's behaviour. The click
	 * handler is a bound copy on each renderer, so it is wrapped per renderer.
	 */
	private patchClicks(renderer: GraphRenderer) {
		if (this.clickRestores.has(renderer)) return;
		const target = renderer as unknown as { onNodeClick?: (evt: MouseEvent, id: string, type: string) => void };
		const orig = target.onNodeClick;
		if (typeof orig !== 'function') return;
		const wrapped = (evt: MouseEvent, id: string, type: string) => {
			if (type !== 'tag' && !Keymap.isModEvent(evt)) {
				const leaf = findOpenLeaf(this.app, id);
				if (leaf) {
					this.app.workspace
						.revealLeaf(leaf)
						.then(() => this.app.workspace.setActiveLeaf(leaf, { focus: true }))
						.catch((e) => console.error('Graph Note Highlighting: failed to switch to the open note', e));
					return;
				}
			}
			orig(evt, id, type);
		};
		target.onNodeClick = wrapped;
		this.clickRestores.set(renderer, () => {
			if (target.onNodeClick === wrapped) target.onNodeClick = orig;
		});
	}

	/**
	 * While the pointer is over a note in the graph, tint every visible tab that
	 * holds it. The hover handlers are bound copies on each renderer, so they are
	 * wrapped per renderer, like the click handler.
	 */
	private patchHover(renderer: GraphRenderer) {
		if (this.hoverRestores.has(renderer)) return;
		const target = renderer as unknown as {
			onNodeHover?: (evt: unknown, id: string, type: string) => void;
			onNodeUnhover?: () => void;
		};
		const origHover = target.onNodeHover;
		const origUnhover = target.onNodeUnhover;
		if (typeof origHover !== 'function' || typeof origUnhover !== 'function') return;
		const hover = (evt: unknown, id: string, type: string) => {
			this.clearTabHover();
			if (this.settings.highlightTabOnHover && type !== 'tag') this.showTabHover(renderer, id);
			origHover(evt, id, type);
		};
		const unhover = () => {
			this.clearTabHover();
			origUnhover();
		};
		target.onNodeHover = hover;
		target.onNodeUnhover = unhover;
		this.hoverRestores.set(renderer, () => {
			if (target.onNodeHover === hover) target.onNodeHover = origHover;
			if (target.onNodeUnhover === unhover) target.onNodeUnhover = origUnhover;
		});
	}

	/**
	 * Tint colour for a hovered note: its own colour if its section recolours it,
	 * else its ring colour, else white.
	 */
	private tabHoverColour(renderer: GraphRenderer, id: string): string {
		const role = this.patcher.states.get(renderer)?.roles.get(id);
		const rgb = (role && (this.style.recolor[role] ?? this.style.ring[role]?.rgb)) ?? 0xffffff;
		return '#' + rgb.toString(16).padStart(6, '0');
	}

	private showTabHover(renderer: GraphRenderer, id: string) {
		const colour = this.tabHoverColour(renderer, id);
		this.app.workspace.iterateAllLeaves((leaf) => {
			if (leafFilePath(this.app, leaf) !== id) return;
			// Panels that follow the active note (backlinks, outline…) show it but don't hold it.
			if (LINKED_PANELS.has(leaf.view.getViewType())) return;
			const header = (leaf as unknown as { tabHeaderEl?: HTMLElement }).tabHeaderEl;
			// Skip tabs whose header can't be seen, such as those in a collapsed sidebar.
			if (!header?.isShown()) return;
			header.addClass('graph-note-highlighting-tab-hover');
			header.setCssProps({ '--graph-note-highlighting-tab-hover': colour });
			this.hoverTabs.push(header);
		});
	}

	private clearTabHover() {
		for (const header of this.hoverTabs) {
			header.removeClass('graph-note-highlighting-tab-hover');
			header.style.removeProperty('--graph-note-highlighting-tab-hover');
		}
		this.hoverTabs = [];
	}
}
