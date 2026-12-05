# Port Calder Prop Studio

A touch-first 3D prop builder that runs in Chrome (made for a touchscreen Chromebook, works with mouse and keyboard too) and exports `.glb` files that drop straight into Godot 4.

**Live editor:** https://lucadilley09-a11y.github.io/PortCalderPropStudio/
In Chrome, use the install icon in the address bar (or Menu > Install) to get it as an app that also works offline.

![Prop Studio](docs/screenshot.png)

## What it does

- **Build from parts.** 16 shapes made at their real size in metres (block, soft block, wedge, corner, cylinder, tube, arch, cone, ball, dome, ring, hex, pyramid, corrugated tin sheet, rock, lump), 20 pre-sized parts (planks, posts, ply, tin, pipe, cinder block, brick, tyre, bolts, cable, bulb…) and 10 ready-made props to start from (shed, well, fence panel, hand-crank charger, car battery, crate, oil drum, pallet, workbench, tree).
- **Grimy materials.** 24 finishes (old boards, rusty steel, galvanised tin, painted metal, concrete, cinder block, brick, rubber, dirty glass, tarp, glow…), 16 faded colours plus any colour, and three wear levels (clean, worn, grimy). Textures are generated in the browser and are seamless at 1 tile per metre.
- **Tools.** Move, size, turn and paint; copy, mirror (exact, including turned parts), rows and circles, turn 90°, drop onto what is below, group, lock, hide, undo/redo (100 steps), snap from 1 cm to 1 m, and exact numbers in Details.
- **Requests.** Tap the prop name to see the list of props to build. Each request has its own saved build. Tick it when it is done; **Export finished** packs every ticked prop into one zip (`props/*.glb` + `manifest.json`) to hand over. New request lists load from a `.json` file or a link: `?queue=<url>`.
- **Export.** `.glb` (glTF 2.0): 1 unit = 1 m, +Y up, front = −Z (the FRONT arrow), every part a named node, PBR materials with embedded textures. The editable build is stored inside the `.glb`, so you can open it again here. Before export a quiet clean-up runs on a copy (see below).
- **Walk around it** in first or third person (on-screen stick, or WASD).
- **Saves itself** on the device after every change (IndexedDB), and the last prop reopens on launch. `.pcps` project files are still supported (old ones convert on open).

## Gestures

| | Touch / Pencil / pen | Mouse and keyboard |
|---|---|---|
| Look around | drag empty space | left-drag empty space |
| Zoom / slide view | pinch / two-finger drag | wheel / right- or middle-drag |
| Select | tap (tap again inside a group for one part) | click |
| Select several | long-press, or the Multi button | Shift+click |
| Move | drag a selected part (it slides on the floor and sits on or against other parts), or pull an arrow | same, arrow keys nudge, PgUp/PgDn up and down |
| Zoom to a part | double-tap | double-click, F |

Shortcuts: 1–4 tools, Ctrl+Z / Ctrl+Y, Ctrl+D copy, Del delete, R turn 90°, M mirror, G group (Shift+G ungroup), A add, P paint, S snap, Ctrl+E export, Ctrl+S save project, Ctrl+O open, Esc let go.

## Export clean-up

`js/app/cleanup.js` runs on a copy of the prop when it is exported; the editable build is never changed and nothing is shown in the editor. What it did is written into the `.glb` extras and the bundle manifest. It:

- removes hidden, zero-size and exactly duplicated parts;
- fixes z-fighting between flat faces that share a plane (the smaller part is pushed 1 mm out);
- closes small gaps (a few mm, scaled to the prop) between flat faces that face each other;
- sets parts hovering a few mm above the floor down on it, and stands the prop on y = 0, centred in X/Z;
- checks the size against the request's target and only rescales obvious unit mistakes (more than 4× off);
- adds light wear to spotless builds when the request asks for a worn look; tidies numbers.

It does not remove hidden faces between touching parts, check curved surfaces for gaps, or merge parts into one mesh. `PS.Cleanup.reviewHook` is an optional async hook for a future AI review step; nothing uses it now.

## Request list format

```json
{ "format": "pcps-queue", "version": 1, "title": "Fission Factory props",
  "items": [ { "id": "ff-shed", "name": "Shed", "desc": "Shown to the builder", "size": "About 3 x 2.6 x 2.4 m",
               "notes": "Shown to the builder", "intent": "Not shown: used by the clean-up and copied into the manifest",
               "target": [3, 2.6, 2.4], "category": "building", "wear": 2 } ] }
```

Loading a list keeps progress on items that are already there. The built-in list is `queue/fission-factory.json`; after editing it run `node tools/make-queue-seed.mjs` so the offline copy matches.

## Code

No build step and no dependencies: plain scripts on the local GE WebGL2 engine (`js/engine`). The app is in `js/app`: `shapes` (geometry), `textures`, `materials`, `doc` (prop, undo, storage, requests), `templates`, `cleanup`, `glb` (export, import, zip), `thumbs`, `view` (camera, picking, walk), `editor` (gestures, handles, tools), `main` (screens). `sw.js` + `manifest.webmanifest` make it installable and offline.

Tests: `bash tests/run-all.sh` (needs Node and `npm i playwright`; set `CHROME=/path/to/chrome` to use an installed Chrome). They drive the app in Chrome with touch emulation: gestures, handles, tools, files, export, offline.
