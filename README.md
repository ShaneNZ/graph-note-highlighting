# Graph Note Highlighting

An Obsidian plugin that shows your open notes on the graph view and fades the rest of the graph by how far each note is from them. It also highlights notes you hover in the file explorer or search, shows search results on the graph, and can sync the global graph's settings to local graphs.

## What it does

### Highlighting from tabs

- **Active note** — the note you're editing is recoloured (or keeps its colour group colour), enlarged, and ringed. It stays highlighted when you click into the graph itself.
- **Connected notes** — notes linked to the active note, in either direction, get their own colour, size and ring, and can always show their names. While the active note is highlighted too, the links between them blend from the colour at one end to the other (the ring colour, or the dot colour for a note without a ring).
- **Open notes** — other open notes get their own colour, size and ring. Either all tabs count (the default), including other splits and popout windows, or only the tabs in the active note's split. Notes in the sidebars can count too.
- **Fade by distance** — every open note lights up the notes around it, losing brightness with each link. Light from several open notes adds up, so a note linked to two open notes is brighter than one linked to only one of them. Every note keeps a minimum opacity, so the whole graph stays faintly visible. Fading can be turned off, leaving only the highlighted notes styled.
- Distance is measured over the links the graph is actually drawing, so graph filters apply and unlinked mentions are ignored.
- Other notes keep their colour group colour; only their opacity changes.
- With no notes open, nothing hovered and no search results on screen, the graph is drawn exactly as Obsidian draws it.

### In the graph

- **Click to switch** — clicking a note in the graph that is already open in a tab switches to that tab instead of opening the note again. Modifier clicks (such as Cmd-click to open in a new tab) and tag clicks work as normal.
- **Hover to find the tab** — while the pointer is over a note in the graph, every visible tab that holds it gets a faint tint of the note's colour (or its ring colour, or white). Tabs in a collapsed sidebar are skipped.
- Works in the global graph and in local graphs, and each can be turned off.

### File explorer and search

- **Hover a note** in the file explorer or the search results, and that note lights up in every open graph with Obsidian's own hover ring. The rest of the graph doesn't change, and notes linked to it are not highlighted.
- **Hover a folder**, and every note and attachment inside it lights up (subfolders included), and optionally the tags its notes use. Again the rest of the graph doesn't change.
- **Search results on the graph** — while the search panel is on screen and has results, every matching note is shown at full strength in every open graph. The rest of the graph fades to the minimum opacity, without the fading that spreads out from the active, connected and open notes; those notes stay at full strength. It follows the search as you type, and stops when the panel is hidden or the search is cleared.
- The active, open and connected notes, and the links between the active and connected notes, keep their usual strength and colour whatever is hovered, here or in the graph.
- Hover highlighting is desktop only.

### Sync global graph to local graphs

Copy the global graph's search term, filters, colour groups, display and forces settings to local graphs. Each part can be switched off. Sync runs either automatically, whenever the global graph's settings change and whenever a local graph opens, or only when you run the **Sync global graph settings to local graphs** command.

## Settings

### Highlighting from tabs

| Setting | Default |
|---|---|
| **Active note** | |
| Highlight active note (off: the active note is treated as an open note, or left alone when open notes are off; connected notes are still highlighted, but not their links to it) | on |
| Colour (or keep its colour group colour) / size | white, 1.5× |
| Scale text to node size (grow the name by the size multiplier; off keeps Obsidian's text size) | on |
| Ring: colour (or match the note colour) / width / gap | white, 2 px, 3 px |
| **Connected notes** | |
| Highlight connected notes | on |
| Always display node names (at every zoom level) | on |
| Colour (or keep its colour group colour) / size | kept, 1× |
| Scale text to node size | off |
| Ring: colour (or match the note colour) / width / gap | white, 2 px, 3 px |
| **Open notes** | |
| Highlight open notes (off: other open notes are left as Obsidian draws them) | on |
| Colour (or keep its colour group colour) / size | kept, 1× |
| Scale text to node size | off |
| Ring: colour (or match the note colour) / width / gap | white, 1 px, 2 px |
| Count as open: tabs in the active split / all tabs (other splits and popout windows count only with all tabs) | all tabs |
| Reach: how strongly an open note lights up its neighbours, relative to the active note | 0.8 |
| Include sidebars: count notes in the sidebars as open notes (with tabs in the active split, the sidebar must be expanded) | on |
| Always display node names (at every zoom level) | off |
| **Other notes** | |
| Fade the rest of the graph (off: every note stays at full opacity; highlighted notes are still styled) | on |
| Maximum hops: how many links away from an open note are lit up | 2 |
| Minimum brightness for connected notes: brightness at the last lit hop, reached in even steps (the step per hop is shown) | 0.75 |
| Minimum opacity | 0.15 |
| Fade labels / fade links | on |

### General settings

| Setting | Default |
|---|---|
| Highlight global graph / local graphs | on |
| Include tags: when the graph shows tags, light up tags on the active and open notes, and the notes that share them | off |
| Highlight tab on hover: tint the tabs that hold the note under the pointer in the graph | on |

### File explorer and search

| Setting | Default |
|---|---|
| Highlight on file hover (file explorer) | on |
| Highlight on search result hover | on |
| Highlight on folder hover (notes and attachments in the folder and its subfolders) | on |
| Highlight tags on folder hover (needs Tags on in the graph's filters) | on |
| Show note names on folder hover (at every zoom level) | off |
| Highlight search results (while the search panel is on screen) | on |

### Sync global graph to local graphs

| Setting | Default |
|---|---|
| Sync: manual (command only) / automatic | manual |
| Search term / filters / groups | on |
| Display / forces | off |

To turn the plugin off, disable it under Community plugins.

## How it works

Obsidian draws the graph with PixiJS, so CSS can't style individual nodes. This plugin patches the prototype methods Obsidian's graph nodes and links use each frame (`getFillColor`, `getSize`, `render`), and recomputes opacities when tabs change, when something is hovered and when search results change. Hover and sync also read the file explorer, the search view and the Graph core plugin's settings. These are undocumented internals, verified against Obsidian 1.16; an Obsidian update may break them. The plugin needs Obsidian 1.13 or later.

Inspired by [Graph Style Customizer](https://github.com/CreamNuts/obsidian-graph-style-customizer).

## Development

```bash
npm install
npm run dev     # watch build
npm run build   # production build
npm run lint
```

Contributors and coding agents: see [AGENTS.md](AGENTS.md) for the branch, pull request and release workflow.
