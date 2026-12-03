import { App, PluginSettingTab, Setting } from 'obsidian';
import type GraphNoteHighlightingPlugin from './main';
import type { OpenScope } from './tabs';
import type { NodeRole } from './types';

export interface GraphNoteHighlightingSettings {
	applyToGlobalGraph: boolean;
	applyToLocalGraph: boolean;
	includeTags: boolean;
	highlightTabOnHover: boolean;

	highlightActive: boolean;
	recolorActive: boolean;
	activeColor: string;
	activeSize: number;
	activeScaleText: boolean;
	activeRing: boolean;
	activeRingColor: string;
	activeRingMatch: boolean;
	activeRingWidth: number;
	activeRingGap: number;

	highlightConnected: boolean;
	connectedShowNames: boolean;
	recolorConnected: boolean;
	connectedColor: string;
	connectedSize: number;
	connectedScaleText: boolean;
	connectedRing: boolean;
	connectedRingColor: string;
	connectedRingMatch: boolean;
	connectedRingWidth: number;
	connectedRingGap: number;

	highlightOpen: boolean;
	recolorOpen: boolean;
	openColor: string;
	openSize: number;
	openScaleText: boolean;
	openRing: boolean;
	openRingColor: string;
	openRingMatch: boolean;
	openRingWidth: number;
	openRingGap: number;
	openWeight: number;
	openScope: OpenScope;
	includeSidebars: boolean;
	openShowNames: boolean;

	maxHops: number;
	minConnectedBrightness: number;
	minOpacity: number;
	dimLabels: boolean;
	dimLinks: boolean;
}

export const DEFAULT_SETTINGS: GraphNoteHighlightingSettings = {
	applyToGlobalGraph: true,
	applyToLocalGraph: true,
	includeTags: true,
	highlightTabOnHover: true,

	highlightActive: true,
	recolorActive: false,
	activeColor: '#ffffff',
	activeSize: 1,
	activeScaleText: true,
	activeRing: true,
	activeRingColor: '#ffffff',
	activeRingMatch: false,
	activeRingWidth: 2,
	activeRingGap: 3,

	highlightConnected: false,
	connectedShowNames: true,
	recolorConnected: false,
	connectedColor: '#ffffff',
	connectedSize: 1,
	connectedScaleText: false,
	connectedRing: true,
	connectedRingColor: '#ffffff',
	connectedRingMatch: false,
	connectedRingWidth: 1,
	connectedRingGap: 2,

	highlightOpen: true,
	recolorOpen: true,
	openColor: '#ffffff',
	openSize: 1,
	openScaleText: false,
	openRing: false,
	openRingColor: '#ffffff',
	openRingMatch: false,
	openRingWidth: 1,
	openRingGap: 2,
	openWeight: 0.8,
	openScope: 'split',
	includeSidebars: true,
	openShowNames: false,

	maxHops: 3,
	minConnectedBrightness: 0.25,
	minOpacity: 0.1,
	dimLabels: true,
	dimLinks: true,
};

type Settings = GraphNoteHighlightingSettings;
type KeysOfType<T> = { [K in keyof Settings]: Settings[K] extends T ? K : never }[keyof Settings];

interface Limits {
	min: number;
	max: number;
	step: number;
}

const SIZE: Limits = { min: 1, max: 3, step: 0.1 };
const RING_WIDTH: Limits = { min: 0.5, max: 8, step: 0.5 };
const RING_GAP: Limits = { min: 0, max: 10, step: 0.5 };
const FRACTION: Limits = { min: 0, max: 1, step: 0.05 };

/** Slider limits for every number setting, also used to clamp values read from disk. */
const NUMBER_LIMITS: Record<KeysOfType<number>, Limits> = {
	activeSize: SIZE,
	connectedSize: SIZE,
	openSize: SIZE,
	activeRingWidth: RING_WIDTH,
	connectedRingWidth: RING_WIDTH,
	openRingWidth: RING_WIDTH,
	activeRingGap: RING_GAP,
	connectedRingGap: RING_GAP,
	openRingGap: RING_GAP,
	openWeight: FRACTION,
	maxHops: { min: 1, max: 10, step: 1 },
	minConnectedBrightness: FRACTION,
	minOpacity: FRACTION,
};

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const OPEN_SCOPES: readonly string[] = ['split', 'all'] satisfies OpenScope[];

/**
 * Settings from saved data, keeping only known keys with values of the right type
 * and range. Anything missing or invalid (say, from a hand-edited data.json) falls
 * back to its default, and numbers are clamped to their slider's limits.
 */
export function sanitizeSettings(data: Record<string, unknown>): Settings {
	const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
	for (const [key, fallback] of Object.entries(DEFAULT_SETTINGS)) {
		if (!Object.prototype.hasOwnProperty.call(data, key)) continue;
		const value = data[key];
		if (typeof value !== typeof fallback) continue;
		if (typeof value === 'number') {
			if (!Number.isFinite(value)) continue;
			const { min, max, step } = NUMBER_LIMITS[key as KeysOfType<number>];
			const clamped = Math.min(max, Math.max(min, value));
			out[key] = step >= 1 ? Math.round(clamped) : clamped;
		} else if (typeof value === 'string') {
			const valid = key === 'openScope' ? OPEN_SCOPES.includes(value) : HEX_COLOR.test(value);
			if (valid) out[key] = value;
		} else {
			out[key] = value;
		}
	}
	return out as unknown as Settings;
}

/** Settings keys for the per-role options, so active, connected and open notes share one builder. */
const ROLE_KEYS = {
	active: {
		recolor: 'recolorActive',
		color: 'activeColor',
		size: 'activeSize',
		scaleText: 'activeScaleText',
		ring: 'activeRing',
		ringColor: 'activeRingColor',
		ringMatch: 'activeRingMatch',
		ringWidth: 'activeRingWidth',
		ringGap: 'activeRingGap',
	},
	connected: {
		recolor: 'recolorConnected',
		color: 'connectedColor',
		size: 'connectedSize',
		scaleText: 'connectedScaleText',
		ring: 'connectedRing',
		ringColor: 'connectedRingColor',
		ringMatch: 'connectedRingMatch',
		ringWidth: 'connectedRingWidth',
		ringGap: 'connectedRingGap',
	},
	open: {
		recolor: 'recolorOpen',
		color: 'openColor',
		size: 'openSize',
		scaleText: 'openScaleText',
		ring: 'openRing',
		ringColor: 'openRingColor',
		ringMatch: 'openRingMatch',
		ringWidth: 'openRingWidth',
		ringGap: 'openRingGap',
	},
} as const satisfies Record<NodeRole, Record<string, keyof Settings>>;

export class GraphNoteHighlightingSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private plugin: GraphNoteHighlightingPlugin,
	) {
		super(app, plugin);
	}

	private async set<K extends keyof Settings>(key: K, value: Settings[K], redraw = false, saveSoon = false) {
		this.plugin.settings[key] = value;
		await this.plugin.saveSettings(saveSoon);
		if (redraw) this.display();
	}

	private stepEl: HTMLElement | null = null;

	/** Show how much brightness each hop removes, and the brightness at each hop. */
	private updateStep() {
		if (!this.stepEl) return;
		const { maxHops, minConnectedBrightness: min } = this.plugin.settings;
		const step = (1 - min) / Math.max(1, maxHops);
		const levels = Array.from({ length: maxHops + 1 }, (_, h) => (1 - step * h).toFixed(2).replace(/\.?0+$/, ''));
		this.stepEl.setText(`Each hop removes ${step.toFixed(2)} brightness: ${levels.join(' → ')}.`);
	}

	private slider(
		el: HTMLElement,
		name: string,
		desc: string,
		key: KeysOfType<number>,
		after?: () => void,
	) {
		const { min, max, step } = NUMBER_LIMITS[key];
		new Setting(el)
			.setName(name)
			.setDesc(desc)
			.addSlider((s) =>
				s
					.setLimits(min, max, step)
					.setValue(this.plugin.settings[key])
					.onChange(async (v) => {
						// Sliders fire on every step of a drag; write to disk once it stops.
						await this.set(key, v, false, true);
						after?.();
					}),
			);
	}

	private toggle(el: HTMLElement, name: string, desc: string, key: KeysOfType<boolean>) {
		new Setting(el)
			.setName(name)
			.setDesc(desc)
			.addToggle((t) => t.setValue(this.plugin.settings[key]).onChange(async (v) => this.set(key, v)));
	}

	/**
	 * A toggle with a colour picker beside it; the picker is disabled while the toggle
	 * is off, or while `pickerOff` is true.
	 */
	private toggledColor(
		el: HTMLElement,
		name: string,
		desc: string,
		toggleKey: KeysOfType<boolean>,
		colorKey: KeysOfType<string>,
		pickerOff = false,
	) {
		const s = this.plugin.settings;
		new Setting(el)
			.setName(name)
			.setDesc(desc)
			.addColorPicker((c) =>
				c
					.setValue(s[colorKey])
					.setDisabled(!s[toggleKey] || pickerOff)
					.onChange(async (v) => this.set(colorKey, v)),
			)
			.addToggle((t) =>
				// Redraw so the colour picker (and any ring sliders) follow the toggle.
				t.setValue(s[toggleKey]).onChange(async (v) => this.set(toggleKey, v, true)),
			);
	}

	/** Colour, size and ring rows for one kind of highlighted note. */
	private roleRows(el: HTMLElement, role: NodeRole, noteDesc: string) {
		const k = ROLE_KEYS[role];
		this.toggledColor(
			el,
			'Colour',
			`Recolour ${noteDesc}. Off keeps the colour group colour.`,
			k.recolor,
			k.color,
		);
		this.slider(el, 'Size', 'Node size multiplier.', k.size);
		this.toggle(
			el,
			'Scale text to node size',
			`Grow the names of ${noteDesc} by the same multiplier as the node. Off leaves the text at Obsidian's size.`,
			k.scaleText,
		);
		const s = this.plugin.settings;
		this.toggledColor(el, 'Ring', `Draw a ring around ${noteDesc}.`, k.ring, k.ringColor, s[k.ringMatch]);
		if (s[k.ring]) {
			new Setting(el)
				.setName('Match note colour')
				.setDesc("Colour the ring the same as the note's dot instead of the colour picked above.")
				.addToggle((t) =>
					// Redraw so the ring colour picker follows the toggle.
					t.setValue(s[k.ringMatch]).onChange(async (v) => this.set(k.ringMatch, v, true)),
				);
			this.slider(el, 'Ring width', 'Thickness of the ring, in pixels.', k.ringWidth);
			this.slider(el, 'Ring gap', 'Space between the note and its ring, in pixels.', k.ringGap);
		}
	}

	display(): void {
		const el = this.containerEl;
		el.empty();

		this.toggle(el, 'Global graph', 'Apply to the global graph view.', 'applyToGlobalGraph');
		this.toggle(el, 'Local graph', 'Apply to local graph views.', 'applyToLocalGraph');
		this.toggle(
			el,
			'Include tags',
			'When the graph shows tags, light up tags on the active and open notes, and the notes that share them. Off leaves tags faded.',
			'includeTags',
		);
		this.toggle(
			el,
			'Highlight tab on hover',
			"While the pointer is over a note in the graph, tint every visible tab that holds it with a faint wash of the note's colour (or its ring colour, or white).",
			'highlightTabOnHover',
		);

		new Setting(el).setName('Active note').setHeading();
		new Setting(el)
			.setName('Highlight active note')
			.setDesc(
				'Style the note you are editing and light up the notes around it. Off treats it like any other open note, and connected notes are not highlighted.',
			)
			.addToggle((t) =>
				// Redraw so the active-note settings below follow the toggle.
				t.setValue(this.plugin.settings.highlightActive).onChange(async (v) => this.set('highlightActive', v, true)),
			);
		if (this.plugin.settings.highlightActive) {
			this.roleRows(el, 'active', 'the note you are editing');
		}

		new Setting(el).setName('Connected notes').setHeading();
		new Setting(el)
			.setName('Highlight connected notes')
			.setDesc(
				'Style the notes linked to the active note. Their links blend from the colour at one end to the other (the ring colour, or the dot colour where there is no ring).',
			)
			.addToggle((t) =>
				// Redraw so the connected-note settings below follow the toggle.
				t
					.setValue(this.plugin.settings.highlightConnected)
					.onChange(async (v) => this.set('highlightConnected', v, true)),
			);
		if (this.plugin.settings.highlightConnected) {
			this.roleRows(el, 'connected', 'notes linked to the active note');
			this.toggle(
				el,
				'Always display node names',
				'Show the names of notes linked to the active note at every zoom level.',
				'connectedShowNames',
			);
		}

		new Setting(el).setName('Open notes').setHeading();
		new Setting(el)
			.setName('Highlight open notes')
			.setDesc(
				'Style the other open notes and light up the notes around them. Off leaves them as Obsidian draws them.',
			)
			.addToggle((t) =>
				// Redraw so the open-note settings below follow the toggle.
				t.setValue(this.plugin.settings.highlightOpen).onChange(async (v) => this.set('highlightOpen', v, true)),
			);
		if (this.plugin.settings.highlightOpen) this.openRows(el);

		this.fadingSection(el);
	}

	private openRows(el: HTMLElement) {
		this.roleRows(el, 'open', 'open notes');
		new Setting(el)
			.setName('Count as open')
			.setDesc('Which other notes count as open. Notes showing in other panes always count.')
			.addDropdown((d) =>
				d
					.addOptions({
						split: 'Tabs in the active split',
						all: 'All tabs',
					})
					.setValue(this.plugin.settings.openScope)
					.onChange(async (v) => this.set('openScope', v as OpenScope)),
			);
		this.slider(
			el,
			'Reach',
			'How strongly an open note lights up its neighbours, relative to the active note.',
			'openWeight',
		);
		this.toggle(
			el,
			'Include sidebars',
			'Count notes in the sidebars as open notes. With tabs in the active split, the sidebar must be expanded.',
			'includeSidebars',
		);
		this.toggle(el, 'Always display node names', 'Show the names of open notes at every zoom level.', 'openShowNames');
	}

	private fadingSection(el: HTMLElement) {
		new Setting(el).setName('Fading').setHeading();
		this.slider(
			el,
			'Maximum hops',
			'How many links away from an open note are lit up. Notes further away drop to the minimum opacity.',
			'maxHops',
			() => this.updateStep(),
		);
		this.slider(
			el,
			'Minimum brightness for connected notes',
			'Brightness of notes at the last lit hop. Brightness falls in even steps from the open note down to this.',
			'minConnectedBrightness',
			() => this.updateStep(),
		);
		this.stepEl = new Setting(el).setName('Step per hop').descEl;
		this.updateStep();
		this.slider(
			el,
			'Minimum opacity',
			'Opacity of notes no open note reaches. Keeps them faintly visible.',
			'minOpacity',
		);
		this.toggle(el, 'Fade labels', 'Fade note titles along with their nodes.', 'dimLabels');
		this.toggle(el, 'Fade links', 'Fade links to match the fainter of their two notes.', 'dimLinks');
	}
}
