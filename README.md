# XLeRobot assembly guide

An interactive 3D assembly guide for the XLeRobot 0.4.0 dual-arm kit (dual arm + base expansion). It shows every part laid out, an exploded view, and then each part being fitted in order. It is a static web page built on three.js: it needs no server-side code and does not talk to the robot.

This is an **unofficial** guide. It is not produced or endorsed by the kit's makers or sellers.

The same steps as plain text, for reading, searching or printing: [with the IKEA cart](docs/steps-cart.md), [kit only](docs/steps-kit.md).

![The overview chapter: every part flies into place, then the exploded view closes into the finished robot](docs/demo.gif)

The animation above is the guide's overview chapter, recorded with [`tools/record_video.cjs`](#recording-a-video). The screenshots below show the page itself.

![The finished robot in the guide's last chapter](docs/preview-finished.png)

| | |
| --- | --- |
| ![A step in progress: the shoulder, in orange, on its way to the place marked in blue](docs/preview-step.png) | ![The first step of a chapter, with the list of what the chapter needs](docs/preview-chapter.png) |
| A step in progress. The part being fitted is orange; the blue copy marks where it goes. | The first step of a chapter lists the motors, parts, screws, cables and tools it needs. |

![Every part laid out, first step](docs/preview-layout.png)

## Two build options

| Option | What it shows |
| --- | --- |
| **Kit only** | What the kit builds on its own: both SO-101 arms, the pan-tilt head, the arm base with its turntables, and two finished drive-wheel modules, wired on a table. 67 steps. |
| **With IKEA cart** | The same sub-assemblies mounted on an IKEA RÅSKOG cart (bought separately): cart build, drive wheels in place of the two front castors, top assembly in the top tray. 76 steps. |

## Run it

```sh
./tools/serve.sh          # then open http://127.0.0.1:8080/
```

Any static file server or static host works. Opening `index.html` straight from disk does not, because browsers block ES modules and `fetch()` on `file://`. three.js is vendored and the meshes are in `assets/`, so the page needs no network apart from an optional web font.

## Using it

- **Move around:** drag to orbit, scroll or pinch to zoom, tap a part to see what it is. **Front, Back, Left, Right, Top** look at the current step from a fixed side; the target button goes back to the step's own view.
- **Step through:** the arrow keys or the buttons step, space plays. With **Step by step** on, playback stops at the end of every step.
- **Where a part goes:** while a part is on its way, a see-through blue copy shows the place it will be fitted. The same happens for a whole sub-assembly, such as an arm going onto its turntable.
- **Before a chapter:** the first step of each chapter lists what the chapter needs: motors, parts, sub-assemblies built earlier, screws, cables and tools. "Check what you have" counts the screws of the whole build.
- **Coming back:** the page remembers the step you stopped at and offers to continue there. The address also names the step (for example `#cart-c-wheelL`), so a link opens the guide at that step.
- **View** changes the colour of the printed parts and the cart, and turns the labels and the blue copies on or off. The slider in the "How it goes together" step sets the exploded view.

URL options: `?variant=kit|cart`, `?step=<id>`, `?tweak=1` (step editor), `?present=1` (captions instead of controls, for recording).

## Changing the steps

Everything you are likely to change is data in two files:

- [`tutorial/steps.js`](tutorial/steps.js) — the sequence. Each step is a title, text, tips, warnings and a list of actions (`place`, `seat`, `screws`, `attach`, `bench`, `joint`, `cable`). The header of the file documents every field. Reorder, retime, reword or re-aim the camera there; durations, highlights and camera framing are derived.
- [`tutorial/kit.js`](tutorial/kit.js) — part names and descriptions, the groups of the parts layout, table positions, cables, and the kit contents list.

`?tweak=1` adds an editor to the step sheet: edit the current step's JSON, press **Apply** to recompile and replay it, then copy it back into `steps.js`. Tapping a part in that mode shows its id and the fastener anchors on it.

After a change, run the self-check and regenerate the text listings. Both need only Node (tested with Node 22):

```sh
node tools/check.mjs          # look for mistakes in the steps
node tools/export_steps.mjs   # rewrite docs/steps-cart.md and docs/steps-kit.md
```

`npm run check` runs the first and then confirms that the listings are up to date. The listings make a change to the steps reviewable as a text diff.

It builds the robot from the mesh pack, compiles both build options and reports unknown part, anchor, cable, screw-size, source, view and bench-spot names, parts that are never fitted, parts without a name or a place in the parts layout, and steps that do not end where the next one starts. It also prints the step count, the screw totals and how many steps come from each source. The same warnings appear in the browser console when the page compiles the steps. The check does not draw anything, so it cannot tell whether a step looks right.

Where parts end up (their seated pose) is not in the steps: it lives in [`src/engine/robot.js`](src/engine/robot.js) and comes from the upstream CAD.

## How it is put together

| Path | Role |
| --- | --- |
| `tutorial/steps.js`, `tutorial/kit.js` | Step data and kit catalogue (edit these) |
| `tutorial/summary.js` | What a step or a chapter consumes, worked out from the steps |
| `docs/steps-cart.md`, `docs/steps-kit.md` | Every step as plain text (generated) |
| `src/engine/robot.js` | The finished robot as frames, parts and fastener anchors |
| `src/engine/timeline.js` | Compiles steps into tweens; `stateAt(step, progress)` is a pure function, so any moment can be shown directly |
| `src/engine/rig.js`, `cables.js`, `layout.js`, `viewer.js` | Posing, cables, the parts layout, and the renderer/camera |
| `src/models/` | Procedural models for everything without upstream CAD: cart, wheels, electronics, tools, screws |
| `assets/` | Generated mesh pack (`meshes.bin`, `meshes.json`) and `cad.json` |
| `tools/build_meshes.py` | Regenerates `assets/` from the upstream CAD |
| `tools/check.mjs` | Self-check for the step data; runs in Node without a browser |
| `tools/export_steps.mjs` | Writes the plain-text step listings in `docs/` |
| `tools/record_video.cjs` | Renders the build to a video file, frame by frame |
| `tools/serve.sh` | Loopback static server |
| `tools/build_hosted_page.py` | Single-file page builder for hosts that wrap the page in their own document (re-encodes the mesh pack as base64 text, which the loader falls back to) |
| `tools/dev/` | Developer pages: seated-robot inspector and model preview |
| `vendor/three/` | three.js r170 (MIT), addons rewritten to relative imports |

## Recording a video

`tools/record_video.cjs` renders the build, or a range of steps, to a video file:

```sh
npm install --no-save playwright && npx playwright install chromium   # once; ffmpeg must be on the PATH
node tools/record_video.cjs --variant cart --out xlerobot-cart.mp4
node tools/record_video.cjs --variant kit --from w.motor --to w.right --size 1280x720 --out wheels.mp4
```

It opens the page with `?present=1`, where a caption replaces the controls and the camera is a function of the build clock, steps the clock by 1/fps and sends a screenshot of every frame to ffmpeg. Nothing plays in real time, so a slow machine takes longer but produces the same frames. The file extension picks the format (`.mp4`, `.webm`, `.gif`, `.webp`). Options: `--size`, `--fps`, `--speed`, `--from` and `--to` (step ids), `--theme light|dark`, `--scale`, `--quality`, `--labels on|off`, `--hold`, `--software`, `--headed`; `--help` lists them. An upright size such as `1080x1920` moves the caption to the bottom.

The whole with-cart build is 6 min 21 s at normal speed. Without a GPU, a 1280×720 frame took between 0.6 and 1.1 seconds on the four-core machine this was tested on, which puts the whole build at 24 fps at around two hours. A GPU should be far quicker; that has not been measured. Several runs at once did not help there, because software rendering already uses every core.

## Sources

| Source | Version | Used for |
| --- | --- | --- |
| [Vector-Wangel/XLeRobot](https://github.com/Vector-Wangel/XLeRobot) (Apache-2.0) | commit `de51ed34cfe29ba1ca6d910a8e656fff6fd949ae` (2026-11-16) | 0.4.0 STEP files (arm base, neck, gimbal, dual-wheel base); assembly, parts-list and dual-wheel docs; the two-wheel driver for motor IDs; the IKEA manual PDF it ships |
| [TheRobotStudio/SO-ARM100](https://github.com/TheRobotStudio/SO-ARM100) (Apache-2.0) | commit `141aea7bcac2744d92998e30268c413202a56f96` (2026-11-20) | SO-101 meshes and URDF (exact link and motor poses), wrist camera mount guide |
| [LeRobot SO-101 guide](https://huggingface.co/docs/lerobot/so101) | `huggingface/lerobot` `main`, fetched 2026-11-27 | Arm assembly order, screw counts, motor setup |
| Retailer listing | search-result excerpts, 2026-11-27 | Kit contents |

Every step names where it comes from. Of the 76 with-cart steps: 33 follow the SO-101 guide, 17 the XLeRobot guide, 3 the XLeRobot software, 2 the 0.4.0 notes page, 2 the IKEA manual, 1 the retailer listing, and 4 are overview steps. The other **14 are marked "Check this step"**: 9 worked out from the CAD and 5 from photos of finished robots.

## Limits you should know about

- **The 0.4.0-specific steps are reconstructed.** Upstream's written 0.4.0 page is still being written, and the official assembly video was not available when this was made. The wheel modules, head bracket, turntables, and where the arm base sits in the top tray (and how it is fixed) come from the CAD and from two upstream photos. Compare those steps with the official video.
- **Kit contents** come from search-result excerpts of the retailer's listing, not from an opened kit. Kits change between batches; trust your packing list. One excerpt says the arms ship assembled, so both arm chapters can be skipped.
- **Screw sizes** for the XLeRobot-specific joints (arm base, neck, wheel caps, tube clips) are read from hole diameters in the CAD, not from a parts list. The SO-101 screw sizes and counts are from its guide.
- **The cart** is modelled from the IKEA manual's drawings and its nominal 35 × 45 × 78 cm size. The frame tube diameter (20 mm) and bend radius (42 mm) are taken from the channel in the wheel mount. It is not measured from a real cart.
- **Screw positions** on the SO-101 arm use the motor's real hole pattern; which holes a given printed part uses is approximate.
- Printed-part and cart colours are viewer preferences, not statements about any kit.

## What was checked

Checked on 2026-11-29 UTC, in headless Chromium with software rendering:

- `node tools/check.mjs` reports no problems for either build option, and `node tools/export_steps.mjs --check` confirms the text listings in `docs/` match the steps. To see that it catches mistakes, six were put into a copy of the steps (an unknown anchor, screw size, source, view and bench spot, and a part left out); it reported every one.
- All 76 with-cart steps and all 67 kit-only steps render with no console errors, both part-way through the step and at its end.
- An interaction test passes: autoplay and step-by-step stop, next/previous by button and keyboard, the exploded-view slider, the chapter drawer, switching build option while keeping the step, the scrubber, tapping a part, a deep link (`#cart-c-wheelL`), the `?tweak=1` editor applying an edited step, the viewpoint buttons, the blue copies and their switch, the chapter lists, the offer to continue on a second visit, and a phone-width layout that does not scroll sideways.
- Presentation mode hides the controls, and seeking away and back gives the same camera position.
- The recorder rendered the overview chapter (26 s, 624 frames) and the head chapter (37 s, 899 frames) at 1280×720 and 24 fps as `.mp4`, and short clips as `.webm`, `.gif` and `.webp`, plus an upright dark clip. Frames from both chapters were looked at. The whole build has not been rendered in one piece.
- The hosted-page build, laid out the way such a host serves it, loads and compiles with no errors.
- The base64 mesh fallback used by the hosted-page build loads all 33 meshes when `meshes.bin` is absent.

Not checked: performance and touch behaviour on real phones and GPUs (only software rendering was available), the recorder with a GPU or in a visible window (`--headed`), and whether a hosted copy runs inside a host's own page frame.

## Found a wrong step?

Corrections are welcome, especially for the steps marked "Check this step". Open an issue with the step's id (the end of the page address, for example `#cart-c-wheelL`), what the guide shows, and what the kit or the official video shows instead. A photo helps. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to change a step yourself.

## Regenerating the meshes

```sh
python3 -m venv .venv && .venv/bin/pip install numpy scipy trimesh fast-simplification manifold3d cadquery-ocp
.venv/bin/python tools/build_meshes.py --so-arm100 /path/to/SO-ARM100 --xlerobot /path/to/XLeRobot --out assets
```

The script only reads CAD and URDF files from the two checkouts; it runs nothing from them. It tessellates the STEP solids, decimates the SO-101 meshes, cuts the motor mesh into body and horn, and records the source file and commit for each mesh in `assets/meshes.json`. With the commits above it produces 33 meshes and 177,285 triangles (2.5 MB).

## Licences

- The guide's own source code and text are licensed under the Apache License 2.0; see [LICENSE](LICENSE).

- `assets/meshes.bin` is derived from XLeRobot and SO-ARM100 CAD, both Apache-2.0; see [NOTICE](NOTICE) and `licenses/`.
- `vendor/three/` is three.js, MIT; see `licenses/three-LICENSE.txt`.
- IKEA and RÅSKOG are trademarks of their owner. The cart model is an original approximation and no IKEA drawing is reproduced.
