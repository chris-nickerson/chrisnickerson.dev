# Scripts

These scripts regenerate the baked images. Run them from the repository root after `npm ci`, and commit what they write. The Python scripts need NumPy and Pillow; the ones that sample the terrain call into `src/terrain.ts` through Node.

| Script                                      | Writes                                                       | Run it after changing                          |
| ------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------- |
| `python3 scripts/paint-eclipse.py`          | `public/images/moonwater.webp` and `moonwater-portrait.webp` | the illustration or `src/eclipse-framing.json` |
| `python3 scripts/bake-flight-chart.py`      | `public/images/inlet-chart.webp`, the no-WebGL chart         | the terrain                                    |
| `python3 scripts/bake-relief.py`            | the atlas plates and `src/atlas/positions.json`              | the terrain or the berths                      |
| `npx tsx scripts/render-hangar-previews.ts` | `public/images/aircraft-*.webp`                              | an aircraft model                              |

The chart covers eight world metres per pixel, with the world origin at pixel (810, 400); `index.html` places its markers on that grid. The atlas plates sample the terrain every six metres and are lit from the west and the east. Their contours follow the flight terrain; the rock layers are illustrative. The hangar previews render in Chromium, so they need `npx playwright install chromium`.

`npm test` checks the chart markers in `index.html` against each place's position in `src/places.ts`, and the atlas pins against each berth. Moving a place means moving its chart marker; moving a berth means baking the atlas again.
