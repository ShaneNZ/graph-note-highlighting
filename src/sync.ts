import type { App, WorkspaceLeaf } from 'obsidian';

export type SyncMode = 'manual' | 'auto';

/** Which parts of the global graph's settings to copy to local graphs. */
export interface SyncParts {
	search: boolean;
	filters: boolean;
	groups: boolean;
	display: boolean;
	forces: boolean;
}

/** Graph option keys for each part. Keys a local graph doesn't have (such as orphans) are skipped. */
const PART_KEYS: Record<keyof SyncParts, string[]> = {
	search: ['search'],
	filters: ['showTags', 'showAttachments', 'hideUnresolved', 'showOrphans'],
	groups: ['colorGroups'],
	display: ['showArrow', 'textFadeMultiplier', 'nodeSizeMultiplier', 'lineSizeMultiplier'],
	forces: ['centerStrength', 'repelStrength', 'linkStrength', 'linkDistance'],
};

type GraphOptions = Record<string, unknown>;

interface GraphEngine {
	getOptions(): GraphOptions;
	setOptions(options: GraphOptions): void;
}

interface GraphPluginInstance {
	options?: GraphOptions;
	saveOptions?: () => void;
}

/** The core Graph plugin's instance, which holds the global graph's saved settings. */
export function graphPlugin(app: App): GraphPluginInstance | null {
	const internal = (app as unknown as {
		internalPlugins?: { getPluginById?(id: string): { instance?: GraphPluginInstance } | null };
	}).internalPlugins;
	return internal?.getPluginById?.('graph')?.instance ?? null;
}

/** The global graph's current settings: from an open global graph, else the saved ones. */
function globalOptions(app: App): GraphOptions | null {
	const view = app.workspace.getLeavesOfType('graph')[0]?.view as unknown as { dataEngine?: GraphEngine } | undefined;
	return view?.dataEngine?.getOptions() ?? graphPlugin(app)?.options ?? null;
}

function localEngine(leaf: WorkspaceLeaf): GraphEngine | null {
	const engine = (leaf.view as unknown as { engine?: Partial<GraphEngine> }).engine;
	return typeof engine?.getOptions === 'function' && typeof engine.setOptions === 'function'
		? (engine as GraphEngine)
		: null;
}

/**
 * Copy the chosen parts of the global graph's settings to one local graph.
 * Returns false when the local graph isn't loaded yet or nothing changed.
 */
export function syncLocalGraph(app: App, leaf: WorkspaceLeaf, parts: SyncParts): boolean {
	const source = globalOptions(app);
	const engine = localEngine(leaf);
	if (!source || !engine) return false;
	const current = engine.getOptions();
	const next: GraphOptions = { ...current };
	let changed = false;
	for (const part of Object.keys(PART_KEYS) as (keyof SyncParts)[]) {
		if (!parts[part]) continue;
		for (const key of PART_KEYS[part]) {
			if (!(key in current) || !(key in source)) continue;
			if (JSON.stringify(source[key]) === JSON.stringify(current[key])) continue;
			next[key] = structuredClone(source[key]);
			changed = true;
		}
	}
	if (!changed) return false;
	engine.setOptions(next);
	// Save the local graph's new settings with the workspace layout.
	(leaf.view as unknown as { onOptionsChange?: () => void }).onOptionsChange?.();
	return true;
}

/**
 * Sync every local graph. With `loadDeferred`, local graphs Obsidian hasn't loaded yet
 * (background tabs after a restart) are loaded first, so they are synced too.
 * Returns how many local graphs changed.
 */
export async function syncAllLocalGraphs(app: App, parts: SyncParts, loadDeferred: boolean): Promise<number> {
	let count = 0;
	for (const leaf of app.workspace.getLeavesOfType('localgraph')) {
		if (loadDeferred) await leaf.loadIfDeferred();
		if (syncLocalGraph(app, leaf, parts)) count++;
	}
	return count;
}
