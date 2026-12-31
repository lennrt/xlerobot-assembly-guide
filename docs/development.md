# Work on the guide

Run commands from the repository root. The [contribution guide](../CONTRIBUTING.md) covers editing steps, rebuilding geometry and packaging the offline copy. The [film workflow](../tools/studio/README.md) covers the narrated 1440p films, inspection views and print illustrations.

## Check a change

Use Node 22 or newer. The data checks have no npm dependencies. The browser checks use Playwright and Chromium. The print test can produce local A4 proofs under `build/manuals/`.

```sh
npm run check
npm run check:views
npm install --no-save playwright
npx playwright install chromium
node tools/test_page.cjs --full
node tools/test_manual.cjs --pdf
```

`npm run check` checks part and source references, inventory poses, counts, cameras, the end state of each build and the generated manuals. `check:views` samples the detailed views through their motion. The full page test visits every step during the operation and at its end. The manual tests check fonts, images, links and overflow on desktop, phone and print layouts. These checks cannot establish physical fit, polarity or the safe travel of a joint.

To reproduce the README images run `node tools/capture_readme.cjs`. Use names such as `layout mobile reverse` to select a subset. Review the PNGs under `build/previews/` before copying them to `docs/`.

## Find the source of a scene

| File | What to change |
| --- | --- |
| [Steps](../tutorial/steps.js) and [catalogue](../tutorial/kit.js) | Operations, kit options, names, assembly evidence and warnings |
| [Summary](../tutorial/summary.js) | Chapter needs, part lists and hardware counts |
| [Robot](../src/engine/robot.js) and [models](../src/models/) | Assembly frames, anchors, screws, boards, tools, cart and wheel models |
| [Timeline](../src/engine/timeline.js) and [rig](../src/engine/rig.js) | Step compilation, joint transforms, moving parts, ghost destinations and direct seeking |
| [Director](../src/engine/director.js) and [inspection](../src/engine/inspection.js) | Layout, shot framing, hardware close-ups, cable studies and opening wave |
| [Film edit](../tools/studio/story.py) and [shot index](../tutorial/media.js) | Shot order and lengths. Rebuild the index with `tools/studio/guide.py` |
| [Exporter](../tools/export_steps.mjs) | Markdown listings and printable manuals. Rebuild with `npm run steps` |

## Open a specific view

Use `python3 tools/serve.py` and append options to [the local address](http://127.0.0.1:8080/), for example `?variant=cart&arms=loose&step=L.j1.shoulder&static=1`.

| Option | Effect |
| --- | --- |
| `variant=cart` or `variant=kit` | Cart or bench |
| `arms=assembled` or `arms=loose` | Start with completed arms or loose parts |
| `step=L.j1.shoulder` | Open a step by its stable ID |
| `film=1` | Open the matching film at this step |
| `static=1` | Suppress opening autoplay |
| `gfx=auto`, `gfx=sharp` or `gfx=fast` | Set geometry and display quality |
| `tweak=1` | Open the development editor |
| `present=1` | Use the recording layout. Add `&caption=0` for just the picture |

## Record a browser preview

For a quick silent recording, install FFmpeg and the Playwright tools above. Browser recording uses the interactive clock. Each animation frame is sampled directly, so a slow machine only increases render time. Keep these previews under `build/`. The narrated films use a different edit with spoken instructions, additional holds and reverse views.

```sh
node tools/record_video.cjs --variant cart --from L.j1.motor --to L.j1.shoulder --out build/joint.mp4
node tools/record_video.cjs --variant kit --arms assembled --by-chapter build/bench --subtitles --out build/bench.mp4
```

`--subtitles` writes an SRT, chapter list and FFmpeg metadata. `--intro 0` omits the browser recording's opening card. Use `--help` for frame rates, dimensions and other output formats. If a scene changes, choose a new chapter directory to avoid reusing an older render.

## Serving the files

A static web server can serve the source checkout directly. Serve JavaScript as modules, keep relative paths intact and support HTTP byte ranges on MP4 files. The loopback server implements range requests. `tools/build_hosted_page.py` is a separate helper for hosts that supply their own enclosing HTML and accept binary meshes as base64 text. For a local offline copy use the [portable guide workflow](../CONTRIBUTING.md#package-the-offline-guide).
