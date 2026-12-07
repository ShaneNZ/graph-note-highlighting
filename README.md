# Graph Note Highlighting

An Obsidian plugin that shows your open notes on the graph view, and fades the rest of the graph by how far each note is from them.

## What it does

- **Active note** — the note you're editing is recoloured (or keeps its colour group colour), enlarged, and ringed. It stays highlighted when you click into the graph itself.
- **Open notes** — notes showing in other panes (selected tabs in other splits, popout windows, and optionally the sidebars) get their own colour, size and ring. Background tabs count too: either those in the active note's split (the default), or all of them.
- **Fade by distance** — every open note lights up the notes around it, losing brightness with each link. Light from several open notes adds up, so a note linked to two open notes is brighter than one linked to only one of them. Every note keeps a minimum opacity, so the whole graph stays faintly visible. Fading can be turned off, leaving only the highlighted notes styled.
- Distance is measured over the links the graph is actually drawing, so graph filters apply and unlinked mentions are ignored.
- With no notes open, the graph is drawn exactly as Obsidian draws it.
- **Click to switch** — clicking a note in the graph that is already open in a tab switches to that tab instead of opening the note again. Modifier clicks (such as Cmd-click to open in a new tab) and tag clicks work as normal.
- **Hover to find the tab** — while the pointer is over a note in the graph, every visible tab that holds it gets a faint tint of the note's colour (or its ring colour, or white). Tabs in a collapsed sidebar are skipped.
- Works in the global graph and in local graphs.
- **Hover in the file explorer and search** — while the pointer is over a note in the file explorer or the search results, that note lights up in every open graph, with Obsidian's own hover ring. The rest of the graph doesn't change, and notes linked to it are not highlighted. Over a folder, every note and attachment inside it lights up (subfolders included), and optionally its notes' tags; again the rest of the graph doesn't change. The active note, open notes, connected notes and the links between the active and connected notes keep their usual strength and colour whatever is hovered, here or in the graph. Desktop only.
- **Search results on the graph** — while the search panel is on screen and has results, every matching note is shown at full strength in every open graph. The rest of the graph fades to the minimum opacity, without the fading that spreads out from the active, connected and open notes; those notes stay at full strength. Hovering a result lifts that note. It follows the search as you type, and stops when the panel is hidden or the search is cleared.
- **Sync global graph to local graphs** — copy the global graph's search term, filters, colour groups, display and forces settings (each can be switched off) to local graphs, either automatically whenever they change and whenever a local graph opens, or only when you run the **Sync global graph settings to local graphs** command.

Notes that aren't open keep their colour-group colour; only their opacity changes.

## Settings

| Setting | Default |
|---|---|
| Include tags: when the graph shows tags, light up tags on the active and open notes, and the notes that share them | off |
| Highlight tab on hover: tint the tabs that hold the note under the pointer | on |
| Highlight active note (off: the active note is treated as an open note, or left alone when open notes are off; connected notes are still highlighted, but not their links to it) | on |
| Active note colour (or keep its colour group colour) / size | white, 1.5× |
| Active note: scale text to node size (grow the name by the size multiplier; off keeps Obsidian's text size) | on |
| Active note ring: colour (or match the note colour) / width / gap | white, 2 px, 3 px |
| Highlight connected notes: style the notes linked to the active note; their links blend from the colour at one end to the other (ring colour, or dot colour without a ring) | on |
| Connected note colour (or keep its colour group colour) / size | kept, 1× |
| Connected note: scale text to node size (grow the name by the size multiplier; off keeps Obsidian's text size) | off |
| Connected note ring: colour (or match the note colour) / width / gap | white, 2 px, 3 px |
| Connected notes: always display node names (at every zoom level) | on |
| Highlight open notes (off: other open notes are left as Obsidian draws them) | on |
| Open note colour (or keep its colour group colour) / size | kept, 1× |
| Open note: scale text to node size (grow the name by the size multiplier; off keeps Obsidian's text size) | off |
| Open note ring: colour (or match the note colour) / width / gap | white, 1 px, 2 px |
| Open note reach (relative to the active note) | 0.8 |
| Count as open: tabs in the active split / all tabs (notes showing in other panes always count) | all tabs |
| Fade the rest of the graph (off: every note stays at full opacity; highlighted notes are still styled) | on |
| Maximum hops: how many links away from an open note are lit up | 2 |
| Minimum brightness for connected notes: brightness at the last lit hop, reached in even steps (step per hop is shown) | 0.75 |
| Minimum opacity | 0.15 |
| Count notes in the sidebars | on |
| Open notes: always display node names (at every zoom level) | off |
| Fade labels / fade links | on |
| Highlight on file hover (file explorer) | on |
| Highlight on search result hover | on |
| Highlight on folder hover (notes and attachments in the folder and its subfolders) | on |
| Highlight tags on folder hover (needs Tags on in the graph's filters) | on |
| Show note names on folder hover (at every zoom level) | off |
| Highlight search results (while the search panel is on screen) | on |
| Sync global graph to local graphs: manual (command only) / automatic | manual |
| Sync search term / filters / groups | on |
| Sync display / forces | off |

To turn the plugin off, disable it under Community plugins.

## How it works

Obsidian draws the graph with PixiJS, so CSS can't style individual nodes. This plugin patches the prototype methods Obsidian's graph nodes and links use each frame (`getFillColor`, `getSize`, `render`), and recomputes opacities when tabs change. These are undocumented internals, verified against Obsidian 1.15; an Obsidian update may break them.

Inspired by [Graph Style Customizer](https://github.com/CreamNuts/obsidian-graph-style-customizer).

## Development

```bash
npm install
npm run dev     # watch build
npm run build   # production build
npm run lint
```
