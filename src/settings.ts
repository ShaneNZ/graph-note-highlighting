import {
	App,
	ColorComponent,
	PluginSettingTab,
	SettingDefinition,
	SettingDefinitionItem,
	SettingDefinitionPage,
	SettingGroupItem,
} from 'obsidian';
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

	fadeGraph: boolean;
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

	fadeGraph: true,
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

type Predicate = () => boolean;

export class GraphNoteHighlightingSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private plugin: GraphNoteHighlightingPlugin,
	) {
		super(app, plugin);
	}

	/** Rows drawn by hand that must follow a toggle elsewhere on the page. */
	private syncers = new Set<() => void>();
	private stepEl: HTMLElement | null = null;

	/**
	 * Store a changed value and apply it. Sliders fire on every step of a drag, so
	 * numbers are written to disk once the drag stops. A changed toggle can show,
	 * hide or disable other rows, so those are re-evaluated.
	 */
	async setControlValue(key: string, value: unknown): Promise<void> {
		(this.plugin.settings as unknown as Record<string, unknown>)[key] = value;
		await this.plugin.saveSettings(typeof value === 'number');
		if (typeof value === 'boolean') {
			this.syncers.forEach((sync) => sync());
			this.refreshDomState();
		}
		if (key === 'highlightActive' || key === 'highlightConnected' || key === 'highlightOpen' || key === 'fadeGraph')
			this.update();
		if (key === 'maxHops' || key === 'minConnectedBrightness') this.updateStep();
	}

	/** Show how much brightness each hop removes, and the brightness at each hop. */
	private updateStep() {
		if (!this.stepEl) return;
		const { maxHops, minConnectedBrightness: min } = this.plugin.settings;
		const step = (1 - min) / Math.max(1, maxHops);
		const levels = Array.from({ length: maxHops + 1 }, (_, h) => (1 - step * h).toFixed(2).replace(/\.?0+$/, ''));
		this.stepEl.setText(`Each hop removes ${step.toFixed(2)} brightness: ${levels.join(' → ')}.`);
	}

	private slider(name: string, desc: string, key: KeysOfType<number>, visible?: Predicate): SettingDefinition {
		return { name, desc, visible, control: { type: 'slider', key, ...NUMBER_LIMITS[key] } };
	}

	private toggle(name: string, desc: string, key: KeysOfType<boolean>, visible?: Predicate): SettingDefinition {
		return { name, desc, visible, control: { type: 'toggle', key } };
	}

	/**
	 * A toggle with a colour picker beside it; the picker is disabled while the toggle
	 * is off, or while `pickerOff` is true. Two controls on one row have no declarative
	 * form, so this row is drawn by hand.
	 */
	private toggledColor(
		name: string,
		desc: string,
		toggleKey: KeysOfType<boolean>,
		colorKey: KeysOfType<string>,
		visible: Predicate,
		pickerOff: Predicate = () => false,
	): SettingDefinition {
		const s = this.plugin.settings;
		return {
			name,
			desc,
			visible,
			render: (setting) => {
				let picker: ColorComponent | undefined;
				setting
					.setName(name)
					.setDesc(desc)
					.addColorPicker((c) => {
						picker = c.setValue(s[colorKey]).onChange((v) => void this.setControlValue(colorKey, v));
					})
					.addToggle((t) => t.setValue(s[toggleKey]).onChange((v) => void this.setControlValue(toggleKey, v)));
				const sync = () => {
					picker?.setDisabled(!s[toggleKey] || pickerOff());
				};
				sync();
				this.syncers.add(sync);
				return () => {
					this.syncers.delete(sync);
				};
			},
		};
	}

	/** Colour, size and ring rows for one kind of highlighted note, shown while `on` is true. */
	private roleRows(role: NodeRole, noteDesc: string, on: Predicate): SettingGroupItem[] {
		const s = this.plugin.settings;
		const k = ROLE_KEYS[role];
		const ringOn = () => on() && s[k.ring];
		return [
			this.toggledColor('Colour', `Recolour ${noteDesc}. Off keeps the colour group colour.`, k.recolor, k.color, on),
			this.slider('Size', 'Node size multiplier.', k.size, on),
			this.toggle(
				'Scale text to node size',
				`Grow the names of ${noteDesc} by the same multiplier as the node. Off leaves the text at Obsidian's size.`,
				k.scaleText,
				on,
			),
			this.toggledColor('Ring', `Draw a ring around ${noteDesc}.`, k.ring, k.ringColor, on, () => s[k.ringMatch]),
			this.toggle(
				'Match note colour',
				"Colour the ring the same as the note's dot instead of the colour picked above.",
				k.ringMatch,
				ringOn,
			),
			this.slider('Ring width', 'Thickness of the ring, in pixels.', k.ringWidth, ringOn),
			this.slider('Ring gap', 'Space between the note and its ring, in pixels.', k.ringGap, ringOn),
		];
	}

	/**
	 * A section on its own sub-page, opened from a row on the main page. Where the
	 * section has an on/off toggle, the row shows whether it is on.
	 */
	private page(name: string, desc: string, items: SettingGroupItem[], on?: Predicate): SettingDefinitionPage {
		return {
			type: 'page',
			name,
			desc,
			displayValue: on && (() => (on() ? 'On' : 'Off')),
			items: [{ type: 'group', items }],
		};
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		const s = this.plugin.settings;
		const activeOn = () => s.highlightActive;
		const connectedOn = () => s.highlightConnected;
		const openOn = () => s.highlightOpen;
		const fadeOn = () => s.fadeGraph;
		return [
			{
				type: 'group',
				heading: 'Highlighting',
				items: [
					this.page(
						'Active note',
						'How the note you are editing is drawn.',
						[
							this.toggle(
								'Highlight active note',
								'Style the note you are editing and light up the notes around it. Off treats it like any other open note, and connected notes are not highlighted.',
								'highlightActive',
							),
							...this.roleRows('active', 'the note you are editing', activeOn),
						],
						activeOn,
					),
					this.page(
						'Connected notes',
						'How notes linked to the active note are drawn.',
						[
							this.toggle(
								'Highlight connected notes',
								'Style the notes linked to the active note. Their links blend from the colour at one end to the other (the ring colour, or the dot colour where there is no ring).',
								'highlightConnected',
							),
							...this.roleRows('connected', 'notes linked to the active note', connectedOn),
							this.toggle(
								'Always display node names',
								'Show the names of notes linked to the active note at every zoom level.',
								'connectedShowNames',
								connectedOn,
							),
						],
						connectedOn,
					),
					this.page(
						'Open notes',
						'How the other open notes are drawn, and which notes count as open.',
						[
							this.toggle(
								'Highlight open notes',
								'Style the other open notes and light up the notes around them. Off leaves them as Obsidian draws them.',
								'highlightOpen',
							),
							...this.roleRows('open', 'open notes', openOn),
							{
								name: 'Count as open',
								desc: 'Which other notes count as open. Notes showing in other panes always count.',
								visible: openOn,
								control: {
									type: 'dropdown',
									key: 'openScope',
									options: { split: 'Tabs in the active split', all: 'All tabs' },
								},
							},
							this.slider(
								'Reach',
								'How strongly an open note lights up its neighbours, relative to the active note.',
								'openWeight',
								openOn,
							),
							this.toggle(
								'Include sidebars',
								'Count notes in the sidebars as open notes. With tabs in the active split, the sidebar must be expanded.',
								'includeSidebars',
								openOn,
							),
							this.toggle(
								'Always display node names',
								'Show the names of open notes at every zoom level.',
								'openShowNames',
								openOn,
							),
						],
						openOn,
					),
					this.page(
						'Fading',
						'How quickly highlighting fades with distance, and how faint the rest of the graph gets.',
						[
							this.toggle(
								'Fade the rest of the graph',
								'Fade each note by how far it is from an open note. Off keeps every note at full opacity; open, active and connected notes are still styled.',
								'fadeGraph',
							),
							this.slider(
								'Maximum hops',
								'How many links away from an open note are lit up. Notes further away drop to the minimum opacity.',
								'maxHops',
								fadeOn,
							),
							this.slider(
								'Minimum brightness for connected notes',
								'Brightness of notes at the last lit hop. Brightness falls in even steps from the open note down to this.',
								'minConnectedBrightness',
								fadeOn,
							),
							{
								name: 'Step per hop',
								visible: fadeOn,
								searchable: false,
								render: (setting) => {
									setting.setName('Step per hop');
									this.stepEl = setting.descEl;
									this.updateStep();
									return () => {
										if (this.stepEl === setting.descEl) this.stepEl = null;
									};
								},
							},
							this.slider(
								'Minimum opacity',
								'Opacity of notes no open note reaches. Keeps them faintly visible.',
								'minOpacity',
								fadeOn,
							),
							this.toggle('Fade labels', 'Fade note titles along with their nodes.', 'dimLabels', fadeOn),
							this.toggle('Fade links', 'Fade links to match the fainter of their two notes.', 'dimLinks', fadeOn),
						],
						fadeOn,
					),
				],
			},
			{
				type: 'group',
				heading: 'General settings',
				items: [
					this.toggle('Global graph', 'Apply to the global graph view.', 'applyToGlobalGraph'),
					this.toggle('Local graph', 'Apply to local graph views.', 'applyToLocalGraph'),
					this.toggle(
						'Include tags',
						'When the graph shows tags, light up tags on the active and open notes, and the notes that share them. Off leaves tags faded.',
						'includeTags',
					),
					this.toggle(
						'Highlight tab on hover',
						"While the pointer is over a note in the graph, tint every visible tab that holds it with a faint wash of the note's colour (or its ring colour, or white).",
						'highlightTabOnHover',
					),
				],
			},
		];
	}
}
