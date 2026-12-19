# Contributing

A correction is most useful when another builder can repeat the check. The [list of steps to check](docs/steps-cart.md#steps-to-check) covers the illustrated cart build. The [hardware notes](docs/assumptions.md) distinguish measurements, kit-specific choices and outstanding questions.

## Report a discrepancy

Open an issue with the step link or code (for example `#cart-c-wheelL`), the build and arm options, and the hardware revision. Describe what the guide shows and how your part differs. Include a measurement, photograph, manual page or timestamp in the [manufacturer’s video](https://www.youtube.com/watch?v=4bXCFw57T60) when available. If the issue involves kit contents, the supplier and approximate purchase date help identify the batch.

## Change a step

1. Edit [tutorial/steps.js](tutorial/steps.js). Its header describes the actions and fields. Names, kit contents, sources and wiring are in [tutorial/kit.js](tutorial/kit.js). Fitted part transforms and fastening positions live in [src/engine/robot.js](src/engine/robot.js).
2. Run `node tools/check.mjs`. Inspect the change with `./tools/serve.sh` and add `?tweak=1` to the local address for the live editor. Check the left and right assemblies, including the reverse faces of joints.
3. If the text, camera, animation or timing changes, follow the [film and illustration workflow](tools/studio/README.md). Update the edit, narration, film index, affected pictures and recordings together. Review the appropriate step and the transitions on each side of it. The generated index and the film share a 30 fps clock.
4. Run `npm run steps` to rebuild the Markdown listings and print manuals. Run `npm run check` and `npm run check:views`. These verify the four combinations of platform and arm configuration. Check the generated changes before committing them.
5. For browser work, install Playwright and Chromium locally. Run `node tools/test_page.cjs`, or `node tools/test_page.cjs --full` to render all steps partway and at completion. Run `npm run test:manuals` after a print change. Include relevant tests and the evidence for any mechanical correction in the pull request.

### Writing instructions

- Use short sentences. State the part, orientation, action, hardware and check. Use a warning when proceeding with the wrong part could cause damage or injury.
- Use metric units. Left and right are the robot's own sides as seen from behind.
- Use `source: 'cad'` or `source: 'photo'` for an inferred step. Give measurements and their provenance in the [hardware notes](docs/assumptions.md). Avoid inferring screw lengths or tightening torques from drawings.
- Use `variants: ['cart']` or `variants: ['kit']` to restrict a platform. Use `ifPrebuilt: 'arms'` or `unlessPrebuilt: 'arms'` to select the arm configuration.
- Keep step IDs stable. When an ID changes, add a redirect to `STEP_ALIASES` and test a saved link.

## Rebuild geometry

The guide runs as plain ES modules on a static server. Three.js and the fonts are vendored. The optional build tools stay separate from the page.

Regenerate the full pack using [the mesh instructions](README.md#regenerating-the-meshes). Record the source commits in the manifest and [NOTICE](NOTICE). Build the lighter triangle lists from that exact pack.

```sh
npm install --prefix build/meshopt13 --no-save --ignore-scripts meshoptimizer@1.3.0
node tools/build_motion.mjs
npm run check
```

The motion data reuses the source positions and normals. The simplifier preserves the six extremes of each part. Auto can use the lighter geometry on distant parts during motion. Sharp, the film renderer and the printed figures always use the full meshes. A changed mesh or material also needs a fresh render cache.

## Package the offline guide

The ZIP contains a self-contained 3D page, all four illustrated manuals, the checks and licences, and timed text. Readers can choose an online film or open their local MP4. The page keeps the file in memory for the session. A selected file never leaves the device.

After building the current posters, subtitles and films, run the following commands with Node 22 or newer, FFmpeg, and Playwright for the browser test.

```sh
npm install --prefix build/offline --ignore-scripts --no-save esbuild@0.28.2 fflate@0.8.2 marked@16.4.2
npm run portable
npm run test:portable
```

The build writes `build/portable/XLeRobot-guide.zip` and an unpacked copy in the same directory. Test the ZIP contents before updating the download in `docs/`. Use `npm run portable -- --repo OWNER/REPOSITORY` to change the film source for a fork. The test denies external requests, checks both links for every step, opens each corresponding local film and checks the English captions.

## Licence

Contributions to the guide are licensed under the [Apache License 2.0](LICENSE). Preserve attribution and applicable licences for all third-party material.
