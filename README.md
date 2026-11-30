# After Rain

The source of [chrisnickerson.dev](https://chrisnickerson.dev), Chris Nickerson's portfolio. The page opens over an alpine inlet with a floatplane flying through it. **Get to know me** leads to three short stories; **Go flying** hands you the controls. You can land on the water, water the hillsides from the air, fly at night, or open the relief atlas of the terrain.

![The inlet at the opening of the page](docs/inlet.webp)

The terrain, aircraft, swans, buildings, trees, weather and rainbow are generated in the browser with [three.js](https://threejs.org), and the sound with the Web Audio API. The [design notes](docs/design.md) explain the main decisions.

## Run it

Use the Node version in `.node-version`.

```sh
npm ci
npm run dev
```

The dev server also listens on your local network, so the Network URL it prints opens the site on a phone.

Two query parameters help when working on the flight. `?seed=42`, `43` or `44` fixes the departure point and the swans' route; without a seed, each visit draws a new one. `?fallback` skips the renderer and shows the static page that browsers without WebGL get.

## Check a change

```sh
npm test              # simulation, persistence and page tests, in Node
npm run build         # type-check everything, then build dist/
npm run format        # Prettier
npm run test:e2e      # browser tests in Chromium and WebKit, against a production build
```

CI runs the format check, `npm test` and `npm run build` on every pull request.

The browser tests render the inlet on the GPU, so they run locally rather than in CI. Install the browsers once with `npx playwright install chromium webkit`. `e2e/inlet-views.spec.ts` compares five views against `e2e/inlet-views.png`; if a rendering change is intended, replace the tile it names.

## Find your way around

- `index.html` holds every element of the page, the workshop stories and the no-JavaScript copy. The biography and links are in `src/profile.ts`.
- `src/main.ts` runs the page: dialogs, controls, and `updateUI`, which redraws the panels from the simulation about three times a second. `tests/page-contract.test.ts` checks that the ids and data attributes the code and the browser tests look up exist.
- `src/simulation.ts` builds the inlet without blocking the page, then steps the physics at a fixed 60 Hz and renders each frame.
- `src/flight.ts` is manual and automatic flight, including landing on and taking off from the water. `src/arrival.ts` is the guided approach to a berth.
- `src/terrain.ts` defines the height of the land. `src/world.ts` builds the terrain, forest, water and sky from it.
- `src/hydrology.ts` moves water across the watershed, and `src/watershed-store.ts` saves it in `localStorage`.
- `src/rainbow.ts` computes the rainbow's colours; `src/shower.ts` and `src/shaders.ts` draw it.
- `src/atlas/` and `atlas/index.html` are the relief atlas. The [scripts](scripts/README.md) regenerate its plates and the other baked images.

The site is static. Cloudflare Pages deploys `main`. Three.js ships with its [license notice](public/THIRD_PARTY_NOTICES.txt).
