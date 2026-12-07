import { Keymap, Notice, Platform, Plugin, debounce, type WorkspaceLeaf } from 'obsidian';
import {
	hoverHighlight,
	hoverTargetAt,
	sameSet,
	sameTarget,
	visibleSearchResults,
	type HoverHighlight,
	type HoverTarget,
} from './hover';
import { computeState, withBoost, withLift } from './opacity';
import { GraphPatcher, type StyleOptions } from './patches';
import {
	DEFAULT_SETTINGS,
	GraphNoteHighlightingSettingTab,
	sanitizeSettings,
	type GraphNoteHighlightingSettings,
} from './settings';
import { activeNotePath, collectSeeds, findOpenLeaf, isAttached, isFileLeaf, leafFilePath } from './tabs';
import { graphPlugin, syncAllLocalGraphs, syncLocalGraph, type SyncParts } from './sync';
import type { GraphNode, GraphRenderer, GraphState } from './types';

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
	/** The note or folder under the pointer in the file explorer or search results. */
	private hover: HoverTarget | null = null;
	/** Nodes given Obsidian's hover ring for a note hovered outside the graph. */
	private focusNodes = new WeakMap<GraphRenderer, GraphNode>();
	/** Local graph views already synced on opening, in automatic sync mode. */
	private syncedViews = new WeakSet<object>();
	/** Files in the search results while the search panel is on screen, or null. */
	private searchIds: Set<string> | null = null;
	/** Watchers on each search panel's results, keyed by the results element. */
	private searchObservers = new Map<HTMLElement, MutationObserver>();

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

		// Hover needs a pointer, so there is nothing to watch on touch devices.
		if (!Platform.isMobile) {
			const watch = (doc: Document) => {
				this.registerDomEvent(doc, 'mouseover', this.onPointerOver);
				this.registerDomEvent(doc.documentElement, 'mouseleave', () => this.setHover(null));
			};
			watch(document);
			this.registerEvent(ws.on('window-open', (win) => watch(win.doc)));
		}

		this.addCommand({
			id: 'sync-local-graphs',
			name: 'Sync global graph settings to local graphs',
			callback: () => void this.syncNow(),
		});

		ws.onLayoutReady(() => {
			const recent = ws.getMostRecentLeaf();
			if (isFileLeaf(recent)) this.lastFileLeaf = recent;
			this.watchGlobalGraph();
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
		for (const renderer of renderers) this.setFocus(renderer, null);
		this.autoSync.cancel();
		this.searchChanged.cancel();
		for (const observer of this.searchObservers.values()) observer.disconnect();
		this.searchObservers.clear();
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
		this.autoSync();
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
		this.watchSearch();
		this.searchIds = this.settings.highlightSearchResults ? visibleSearchResults(this.app) : null;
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
		this.syncNewLocalGraphs();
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
		let state: GraphState | undefined;
		// With no open notes and no connected notes there is nothing to highlight, so leave the graph as Obsidian draws it.
		if (seeds.length > 0 || (this.settings.highlightConnected && activePath)) {
			state = computeState(renderer, seeds, {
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
				});
		}
		// A note or folder hovered in the file explorer or search spotlights its notes in every graph.
		const hover: HoverHighlight | null = this.hover
			? hoverHighlight(renderer, this.hover, this.settings.hoverFolderTags, this.settings.hoverFolderShowNames)
			: null;
		const minOpacity = this.settings.fadeGraph ? this.settings.minOpacity : 1;
		if (this.searchIds) {
			// With search results on screen, the graph fades only to the usual minimum, without the
			// fading that spreads out from highlighted notes: the results, anything hovered, and
			// the active, connected and open notes show at full strength.
			const ids = hover ? new Set([...this.searchIds, ...hover.ids]) : this.searchIds;
			state = withBoost(state, ids, minOpacity);
			if (hover?.focus) state.calmHover = true;
		} else if (hover) {
			// A hovered note, or a hovered folder's notes, light up; the rest of the graph doesn't change.
			state = withLift(state, hover, minOpacity);
		}
		this.setFocus(renderer, hover?.focus ?? null);
		if (state) this.patcher.states.set(renderer, state);
		else this.patcher.states.delete(renderer);
		renderer.changed();
	}

	/** Watch each search panel's results, so the graphs follow a new search. */
	private watchSearch() {
		for (const leaf of this.app.workspace.getLeavesOfType('search')) {
			const el = (leaf.view as unknown as { dom?: { el?: HTMLElement } }).dom?.el;
			if (!el || this.searchObservers.has(el)) continue;
			const observer = new MutationObserver(() => this.searchChanged());
			observer.observe(el, { childList: true, subtree: true });
			this.searchObservers.set(el, observer);
		}
		// Let go of panels that have closed.
		for (const [el, observer] of this.searchObservers) {
			if (el.isConnected) continue;
			observer.disconnect();
			this.searchObservers.delete(el);
		}
	}

	/** Restyle the graphs when the search results on screen change. */
	private searchChanged = debounce(
		() => {
			const ids = this.settings.highlightSearchResults ? visibleSearchResults(this.app) : null;
			if (!sameSet(ids, this.searchIds)) this.refresh();
		},
		150,
		true,
	);

	private onPointerOver = (evt: MouseEvent) => {
		const el = evt.target as Element | null;
		const s = this.settings;
		const target =
			el && typeof el.closest === 'function'
				? hoverTargetAt(this.app, el, { file: s.hoverFile, folder: s.hoverFolder, search: s.hoverSearch })
				: null;
		this.setHover(target);
	};

	private setHover(target: HoverTarget | null) {
		if (sameTarget(target, this.hover)) return;
		this.hover = target;
		this.refresh();
	}

	/**
	 * Give a note hovered outside the graph Obsidian's own hover ring, the one it draws
	 * when the pointer is over the node, or take it away again.
	 */
	private setFocus(renderer: GraphRenderer, id: string | null) {
		const r = renderer as unknown as { highlightNode: GraphNode | null };
		const node = id ? (renderer.nodeLookup[id] ?? null) : null;
		const mine = this.focusNodes.get(renderer);
		if (node) {
			r.highlightNode = node;
			this.focusNodes.set(renderer, node);
		} else if (mine) {
			if (r.highlightNode === mine) r.highlightNode = null;
			this.focusNodes.delete(renderer);
		}
	}

	private syncParts(): SyncParts {
		const s = this.settings;
		return {
			search: s.syncSearch,
			filters: s.syncFilters,
			groups: s.syncGroups,
			display: s.syncDisplay,
			forces: s.syncForces,
		};
	}

	/** The command: copy the global graph's settings to every local graph now, in either sync mode. */
	async syncNow() {
		const total = this.app.workspace.getLeavesOfType('localgraph').length;
		if (total === 0) {
			new Notice('No local graphs are open.');
			return;
		}
		const changed = await syncAllLocalGraphs(this.app, this.syncParts(), true);
		new Notice(
			changed > 0
				? `Synced ${changed} local graph${changed === 1 ? '' : 's'} with the global graph.`
				: 'Local graphs already match the global graph.',
		);
	}

	/** In automatic mode, sync every loaded local graph. Runs after global graph or sync setting changes. */
	private autoSync = debounce(
		() => {
			if (this.settings.syncMode !== 'auto') return;
			for (const leaf of this.app.workspace.getLeavesOfType('localgraph')) syncLocalGraph(this.app, leaf, this.syncParts());
		},
		200,
		true,
	);

	/** In automatic mode, sync each local graph once when it opens (or first loads after a restart). */
	private syncNewLocalGraphs() {
		if (this.settings.syncMode !== 'auto') return;
		for (const leaf of this.app.workspace.getLeavesOfType('localgraph')) {
			const view = leaf.view as unknown as { engine?: unknown };
			if (!view.engine || this.syncedViews.has(view)) continue;
			this.syncedViews.add(view);
			syncLocalGraph(this.app, leaf, this.syncParts());
		}
	}

	/** Find out when the global graph's settings change: Obsidian saves them through the Graph plugin. */
	private watchGlobalGraph() {
		const instance = graphPlugin(this.app);
		const orig = instance?.saveOptions;
		if (!instance || typeof orig !== 'function') return;
		const own = Object.prototype.hasOwnProperty.call(instance, 'saveOptions');
		const autoSync = this.autoSync;
		const wrapped = function (this: unknown) {
			orig.call(this);
			autoSync();
		};
		instance.saveOptions = wrapped;
		this.register(() => {
			if (instance.saveOptions !== wrapped) return;
			if (own) instance.saveOptions = orig;
			else delete instance.saveOptions;
		});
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
