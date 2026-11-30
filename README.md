# Port Calder Prop Studio

A dependency-free, browser-based 3D prop editor built on the local GE WebGL2 engine. The published app runs directly in Chrome or Edge; no package manager, external library, or account setup is required.

**Live editor:** https://lucadilley09-a11y.github.io/PortCalderPropStudio/

## Current features

- First-person character mode and detached free camera. Third-person mode has been removed.
- Chromebook-aware rendering defaults, adaptive resolution, disabled real-time shadows, and manual Auto / Performance / Balanced / Quality settings.
- Primitive creation: cube, sphere, cylinder, cone, plane, and ring.
- Starter props: wooden crate, park bench, and streetlight.
- Object inspector for position, rotation, scale, color, roughness, and metallic.
- Perspective-correct ray-based object selection, visible selection bounds, and axis transform gizmos.
- Grid snapping, multi-selection, grouping, and ungrouping.
- Scene hierarchy visibility toggles and edit locks, plus Focus Selection (F) and Frame All (Home).
- Scene hierarchy, duplicate/delete, undo/redo, and project JSON export/import.
- Local IndexedDB autosave with automatic recovery after refresh.

## Controls

**Free camera**
- WASD: move
- Space / C: move up / down
- Shift: move faster
- Right mouse drag: look around
- Mouse wheel: adjust camera movement speed

**First person**
- Select First Person, then click **Lock mouse**
- WASD: move
- Mouse: look
- Space: jump
- Shift: run
- Escape: release the mouse

**Editing**
- Select / Move / Rotate / Scale: toolbar buttons
- Alt + 1 / 2 / 3 / 4: Select / Move / Rotate / Scale
- Drag the X / Y / Z gizmo handles to transform selected objects
- Click: select the object under the cursor; Shift + click: add or remove an object from the selection
- F: frame the current selection; Home: frame all visible objects
- In the hierarchy, use the eye control to hide/show an object and the diamond control to lock/unlock editing
- Group / Ungroup: combine selected objects for coordinated transforms
- Snap: enable grid snapping; use the adjacent selector to choose the increment
- Ctrl + S: export the project
- Ctrl + Z / Ctrl + Y: undo / redo
- Delete: delete the selected object
- Drag a .pcps project file onto the viewport to open it

## Performance

The editor detects common low-memory / low-core devices and starts at a reduced render scale. Auto quality adjusts resolution when frame rate remains low or recovers. Performance mode prioritizes frame rate; Quality mode raises resolution. All modes keep real-time shadows and antialiasing disabled to reduce load on integrated GPUs.

## Current limitations

Phase 3 adds core scene-management and viewport-navigation workflows. This is an active milestone, not a finished professional modeling suite. Full vertex/edge/face editing, UV unwrapping, texture painting, imported mesh formats, collision and LOD authoring, animation authoring, and Unreal export are still planned. The current project format preserves primitive objects and the built-in grouped props; imported complex meshes are not supported yet.
