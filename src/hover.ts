import type { App, TFile } from 'obsidian';
import type { GraphRenderer } from './types';

/** A note or folder under the pointer in the file explorer or the search results. */
export interface HoverTarget {
	kind: 'file' | 'folder';
	path: string;
}

export interface HoverSources {
	file: boolean;
	folder: boolean;
	search: boolean;
}

/** What to highlight in one graph while something is hovered. */
export interface HoverHighlight {
	/** Nodes drawn at full strength; every other node fades. */
	ids: Set<string>;
	/** Nodes whose names show at every zoom level. */
	labelled: Set<string>;
	/** The hovered note's node, given Obsidian's own hover ring. Null for folders. */
	focus: string | null;
}

export function sameTarget(a: HoverTarget | null, b: HoverTarget | null): boolean {
	return a?.kind === b?.kind && a?.path === b?.path;
}

/** The file explorer item or search result that contains `el`, if hover highlighting is on for it. */
export function hoverTargetAt(app: App, el: Element, sources: HoverSources): HoverTarget | null {
	const item = el.closest<HTMLElement>('.nav-file-title[data-path], .nav-folder-title[data-path], .search-result');
	if (!item) return null;
	if (item.matches('.nav-file-title')) return sources.file ? { kind: 'file', path: item.dataset.path! } : null;
	if (item.matches('.nav-folder-title')) return sources.folder ? { kind: 'folder', path: item.dataset.path! } : null;
	if (!sources.search) return null;
	for (const leaf of app.workspace.getLeavesOfType('search')) {
		const lookup = (leaf.view as unknown as { dom?: { resultDomLookup?: Map<TFile, { el?: HTMLElement }> } }).dom
			?.resultDomLookup;
		if (!lookup) continue;
		for (const [file, result] of lookup) {
			if (result.el === item) return { kind: 'file', path: file.path };
		}
	}
	return null;
}

/**
 * Paths of the files in the search results, while a search panel is on screen and
 * has results. Null when there is nothing to show.
 */
export function visibleSearchResults(app: App): Set<string> | null {
	for (const leaf of app.workspace.getLeavesOfType('search')) {
		const view = leaf.view as unknown as {
			containerEl: HTMLElement;
			dom?: { resultDomLookup?: Map<TFile, unknown> };
		};
		const lookup = view.dom?.resultDomLookup;
		if (!lookup?.size || !view.containerEl.isShown()) continue;
		return new Set([...lookup.keys()].map((file) => file.path));
	}
	return null;
}

export function sameSet(a: Set<string> | null, b: Set<string> | null): boolean {
	if (!a || !b) return a === b;
	if (a.size !== b.size) return false;
	for (const id of a) if (!b.has(id)) return false;
	return true;
}

function neighbours(renderer: GraphRenderer, id: string): string[] {
	const node = renderer.nodeLookup[id];
	if (!node) return [];
	return [...Object.keys(node.forward), ...Object.keys(node.reverse)].filter((n) => n in renderer.nodeLookup);
}

/**
 * The nodes to highlight in one graph: the hovered note on its own, or every note and
 * attachment inside a hovered folder (subfolders included), and optionally the tags its
 * notes use. Linked notes aren't included. Only nodes the graph shows are included, so
 * its filters hold.
 */
export function hoverHighlight(
	renderer: GraphRenderer,
	target: HoverTarget,
	folderTags: boolean,
	folderNames: boolean,
): HoverHighlight | null {
	const lookup = renderer.nodeLookup;
	if (target.kind === 'file') {
		if (!lookup[target.path]) return null;
		return { ids: new Set([target.path]), labelled: new Set(), focus: target.path };
	}

	// The vault root is "/", and holds everything.
	const prefix = target.path === '/' ? '' : target.path + '/';
	const members = renderer.nodes.filter((n) => n.type !== 'tag' && n.type !== 'unresolved' && n.id.startsWith(prefix));
	const ids = new Set(members.map((n) => n.id));
	if (folderTags) {
		for (const member of members) {
			for (const id of neighbours(renderer, member.id)) {
				if (lookup[id]!.type === 'tag') ids.add(id);
			}
		}
	}
	return { ids, labelled: folderNames ? new Set(members.map((n) => n.id)) : new Set(), focus: null };
}
