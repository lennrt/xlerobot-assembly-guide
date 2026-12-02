# Contributing

Corrections are the most useful contribution. Fourteen steps are marked "Check this step" because they were worked out from the CAD and from photos, not from a written manual. If you have built the kit, or have the [official 0.4.0 assembly video](https://www.youtube.com/watch?v=4bXCFw57T60) ([Bilibili](https://www.bilibili.com/video/BV1JpiqBfEuf/)) open, you can confirm or fix them. They are listed at the top of [docs/steps-cart.md](docs/steps-cart.md#steps-to-check).

## Reporting a wrong step

Open an issue with the "A step is wrong or unclear" form. It asks for:

- the step, as the end of the page address (for example `#cart-c-wheelL`);
- what the guide shows and what is right;
- how you know: the kit in your hands, the official video with the time in the video, or a page of the manual.

Differences in kit contents (parts, screw sizes, cable lengths) are welcome too. Say where and roughly when you bought the kit, because kits change between batches.

## Changing a step yourself

1. Edit [`tutorial/steps.js`](tutorial/steps.js). The header of the file explains every field and action. Names, descriptions and the kit list are in [`tutorial/kit.js`](tutorial/kit.js).
2. Run `node tools/check.mjs`. It must end with "No problems found."
3. Run `node tools/export_steps.mjs` to regenerate the listings and manuals in `docs/`, and commit them with your change. Their diff shows a reviewer exactly what changed in the sequence. If the step now looks different, redo its picture with `node tools/render_steps.cjs --only <step id>` (needs Playwright) and run the export again.
4. Look at the step: `./tools/serve.sh`, then open the page with `?tweak=1` to get the part ids, the anchor names and a live editor.
5. In the pull request, say what you compared the step with.

Keep one topic to a pull request.

The guide has four builds: with or without the cart, and with the arms as loose parts or assembled. `tools/check.mjs` and `tools/export_steps.mjs` cover all four, so a change that only makes sense in one of them shows up in the others' listings too. To limit a chapter, step or action to one case, use `variants: ['cart']` or `['kit']`, and `ifPrebuilt: 'arms'` or `unlessPrebuilt: 'arms'`.

### Writing step text

- Short sentences, one instruction each, plain words.
- Say what to do and how many screws of which size. Put the reason in a tip.
- Left and right are the robot's own left and right, seen from behind it.
- Metric units.
- If a step is not in a written manual, set its `source` to `cad` or `photo` so that it is marked "Check this step".

### Code

- If you change the page, run `node tools/test_page.cjs` (needs Playwright). It must end with "All … tests passed." Add a test there for new behaviour.

- Plain ES modules and no build step. The page must keep working from any static file server.
- No new runtime dependencies. three.js is vendored in `vendor/three/`.
- Where a part sits when fitted comes from the upstream CAD and lives in `src/engine/robot.js`. Steps only describe how a part gets there.
- Do not edit the files in `assets/` by hand. Regenerate them with `tools/build_meshes.py` and record the upstream commits in the README and in `NOTICE`.

## Licence

By contributing you agree that your contribution is licensed under the Apache License 2.0, like the rest of the guide's own code and text.
