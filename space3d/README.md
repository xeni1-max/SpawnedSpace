# Spawned Space 3D

Open `../spawned-space-3d.html` directly in a browser with WebGL 2. The page includes the renderer, fonts, icons and license notices. It works offline without a server. The original 2D simulation remains in `../spawned-space-return-to-a.html`.

## Explore

Press **V** for first person and move the mouse to look. Press **Esc** to release the pointer. Use **W / S** to fly along your gaze, **A / D** to strafe, and **Q / E** to descend or ascend. The ground stays fixed. You can pass through it. On touchscreens, drag to look and use the thumbstick and height buttons.

The 24° opening follows your gaze. Try moving sideways while looking at the sun. The scenery stays aligned because the second camera looks out from the original spawn point. The apparent size of the opening changes with distance. Press **F** or choose a character under **Look at** to face them.

A character less than **25 m from you in your frame** appears as a translucent projection inside the sphere, including when you look slightly away and they leave the window. A hollow dot identifies them in the list. At exactly 25 m and beyond, that character is visible only through the window. The player’s **Look at** list separates world distance from the spawn point (**From spawn**) and distance to the marked enemy (**From you**). For example, if E1 approaches to 2 m from you along its original bearing and you are at the center, E1 can be 23 m from the spawn point. Both viewpoints show the same 2 m separation. A dash indicates an unmarked enemy with no local projection.

Both views use the vector from you to a marked projection, q′ − s. That is the opposite of the vector the enemy sees, (Bᵢ + s) − q. The scenery and unmarked bodies keep their original world bearings. Selecting a hologram changes the map overlay only.

Use **1–5** in first person to switch to an enemy. Each has a separate viewing direction and sees the outer world directly. Marked enemies see the player at the location given by their own reference frame. Press **0** to return to the main character.

Press **V** to return to the map. Select a sphere or use **1–5** for enemies and **0** for yourself. In Split view, try dragging an enemy in either frame. Right-drag to aim and Shift-drag a body to change its height. Drop an enemy sphere onto a cube in either map to match its 3D position, or select the enemy and choose **Touch object**. The reverse works too. Move them apart to watch the 3-second mark expire. **Run demo** shows contact and transparency automatically.

## Implementation

- `mechanics.mjs` implements the rules in meters and seconds. The original X and Y axes define the horizontal plane. Z is height. All distances and projections use 3D vectors. Terrain is a visual reference and movement has no collision constraints.
- `renderer.mjs` and `shaders.mjs` render the scene and two cameras. The world camera is at the spawn origin with a square 24° field of view. For each pixel, the inside camera intersects a translated spherical cap along the gaze direction, then samples the matching bearing from the world camera. The mask clips the image to the cap. Nearby characters are excluded from that image and drawn once with the inside camera. Object marks retain the center-based transparency rule.
- `app.mjs` handles input, the demo, the clock and the inspector. `overlay.mjs` projects guides and labels into each camera.
- `template.html` and `style.css` define the interface. Edit the source in this folder and regenerate the standalone file.

## Build and test

With Node.js 22 and npm, run these commands in this directory.

```sh
npm ci
npm test
npm run build
```

The mechanics tests can also run without dependencies using `node mechanics.test.mjs`.
