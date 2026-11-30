# Design notes

The inlet gives the portfolio a place to explore, but it must never stand between a visitor and the writing. These notes record the decisions that follow from that, and why. The field station, workshop and dock are fictional.

## The page works before the flight does

The renderer and three.js are about 190 kB of compressed JavaScript and the inlet takes a moment to build, so the profile does not wait for them. `main.ts` fills in the profile and wires the dialogs, then imports `simulation.ts` on the next frame. An illustrated eclipse covers the scene while it loads and dissolves into the first live frame; the introduction, **Get to know me** and the skip link sit above it and work throughout.

Every way the flight can fail ends on the same static page: a relief chart behind the profile, with the flight controls disabled and a note that flying needs WebGL 2. That page appears if WebGL 2 is missing or the GPU context is lost at any point. A slow download is different: if the renderer is still loading after eight seconds, the chart replaces the eclipse while the page keeps loading, and the flight takes over when it is ready. Without JavaScript, a short paragraph and the relief atlas link stand in.

Reduced motion keeps the eclipse still and opens the simulation paused. Sound starts only from a visitor's click.

## Startup without long tasks

`Simulation.create` builds the inlet in steps and yields to the page between them (`startup.ts`), so a tap on **Get to know me** during startup is handled at once. It also compiles shader programs before the first frame and polls them between steps, which lets drivers with parallel compilation do that work off the main thread. Three.js keys a program on its render target and on whether shadows are enabled, so each scene is compiled into the target it draws into, and the inlet is compiled with shadows both on and off.

The shadow map and the materials seen on the water are also prepared at startup. Otherwise their allocation lands in the first frame after the floats touch down, which is the moment a hitch is most visible.

## Flight, landing and the camera

Physics runs at a fixed 60 Hz, so a seed (`?seed=42`) replays the same automatic flight on any display. On faster displays the renderer interpolates between the last two physics poses (`flight-presentation.ts`). That costs one tick of latency and keeps motion even at 120 or 144 Hz; extrapolating instead would push the floats through the water at touchdown. Any jump across the map (a visit, a rain run, the edge of the world) resets the pose history so nothing is drawn in between.

Landing is part of the ordinary flight model, not a scripted animation. When a pilot's floats reach water deep enough to land on, `Flight` switches to a buoyancy and drag model. Bank and pitch decide when the floats touch, and the sink rate at that moment decides whether the landing was gentle. **Fly in** is different: it is a guided approach that starts 190 m from the berth, long enough to show the flare and short enough to reach the story in about six seconds. Tests hold both to the terrain: every approach lane must be clear water as wide as the floats.

## One wind field

`valley-wind.ts` derives exposure and rising air from the same terrain grid as everything else. The water shader, the falling water, the flight model and the sound all read it, so a sheltered cove is calm to look at, to fly through and to hear.

The watershed is a 128 × 128 grid that moves surface water downhill, absorbs some into the soil and grows vegetation where it stays wet. Soil moisture is saved in `localStorage`. Two open tabs could overwrite each other's progress, so each save first checks that the stored snapshot is the one this tab last saw; if not, the tab adopts the newer one and drops its unsaved changes. A snapshot from a newer version of the site is left alone: the tab keeps flying on its own soil and stops saving. **Reset the watershed** replaces whatever is stored (`watershed-store.ts`).

## A rainbow from the optics

The double rainbow opposite the clearing is computed rather than painted. `rainbow.ts` integrates Airy's theory of the rainbow over wavelength, a spread of drop sizes and the disk of the sun, then converts the spectrum to colour. The result puts red outside violet on the primary bow, reverses it on the secondary, and leaves Alexander's dark band between them. The table takes tens of milliseconds to compute, so a worker builds it while the page starts.

The bow is drawn on a column of rain that stays on the far side of the inlet from the camera. Rays that miss the column return early, so the shower costs little when it is out of view. The water shader traces the same column along the reflected ray, so the inlet mirrors the bow.

## Night flight

**Night flight** relights the same scene with moonlight, an aurora, the landing light and the station lamps. The lights and materials exist in both modes, with zero intensity by day, because three.js recompiles programs when the number of lights changes, and doing that mid-flight stalls a frame for up to half a second. The lamps and windows are attached to their buildings, so their reflections stay put as the pilot turns.

## Rendering choices

- Clouds and rain render at reduced resolution and are composited with four depth-aware taps against the full-resolution scene, so mountain edges stay sharp.
- The near clip plane is 8 m, comfortably inside the chase camera's distance, to keep depth precision for distant shorelines.
- Terrain is split into tiles that share one index buffer and have their own culling bounds. A higher-detail patch is built around the destination of each visit.
- Pixel ratio adapts to frame time and, where the browser exposes it, GPU timer queries (`adaptive-quality.ts`).

## Assets

The terrain, aircraft, swans, buildings, trees and sound are generated in code. Apart from the GhostHost screenshot and the sky panorama, the images are baked by the scripts in `scripts/`: the eclipse illustrations, the fallback chart, the hangar previews, and the relief atlas, which samples the flight terrain every six metres and lights it from two directions so the page can blend between them. The sky panorama (`src/storm-sky.webp`) was generated with OpenAI's image model and blended at the seam.
