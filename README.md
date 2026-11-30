# Port Calder Prop Studio — Stage 1 prototype

A dependency-free browser application built on the supplied GE-3D-Engine. It uses native HTML, CSS, JavaScript, WebGL2, Blob downloads, and IndexedDB where the browser permits it. No package manager, build step, framework, external library, or network connection is required.

## Run

1. Extract the ZIP.
2. Open `engine3d/index.html` in a current desktop browser with WebGL2 enabled (Chrome or Edge recommended).
3. If the browser blocks local-file storage, project download still works. IndexedDB autosave availability for `file://` pages varies by browser.

## Current Stage 1 functionality

- Minimal dark interface with collapsible asset and properties panels.
- Existing GE WebGL2 renderer retained.
- Lightweight workshop scene with a floor and sample objects.
- First-person character controls and a detached free camera; no third-person mode. New assets spawn in front of the active editor camera.
- WASD navigation; Shift to move faster; right mouse drag to look around.
- Basic shape creation: cube, sphere, cylinder, cone, plane.
- Starter props: crate, bench, streetlight.
- Object selection by clicking, property editing, duplicate, delete.
- Move/rotate/scale values in the inspector; move tool supports viewport dragging.
- Material base color, roughness, and metallic controls.
- Scene hierarchy, undo/redo, project JSON download, project JSON drag-and-drop loading.
- Local IndexedDB autosave with automatic recovery after refresh; project export also updates the local backup.

## Controls

- Free camera: WASD to move, Space / C to rise or descend, Shift to move faster, right mouse drag to look around
- First person: click Lock mouse, use WASD to move, mouse to look, Space to jump
- Q / W / E / R: select / move / rotate / scale tool
- Ctrl+S: download project
- Ctrl+Z / Ctrl+Y: undo / redo
- Delete: delete selected object

## Important limitations of this first milestone

This is a working foundation, not the completed modeling application. The first milestone does not yet include professional mesh editing, UV tools, texture painting, 3D model file import, true transform gizmo handles, collision/LOD authoring, or Unreal export. The workshop character is a lightweight low-poly model with basic walking motion. Those belong to later roadmap stages. The current project file format serializes the primitive scene data; complex mesh and imported asset serialization will be added with the asset pipeline.
