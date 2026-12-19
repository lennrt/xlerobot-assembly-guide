# XLeRobot 0.4.0 assembly guide

<a href="https://raw.githubusercontent.com/agent-lennrt/xlerobot-assembly-guide/main/docs/video/hello.mp4">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/video/hello.jpg">
    <img src="docs/video/hello.webp" alt="XLeRobot waves to the camera, taps its gripper twice and lowers its arm as the camera pulls back. Play the narrated opening." width="100%">
  </picture>
</a>

**[Run the interactive guide](#run-it)** · [Watch the build](#watch-the-build) · [Read or print the instructions](#read-or-print-the-steps) · [Sources](#sources)

Build the two-wheel servo version on a workbench or an IKEA RÅSKOG cart. Start with loose SO-101 parts or preassembled arms. Inspect the work from any angle, replay an operation and check your progress. The guide runs locally in your browser and sends no commands to the robot.

> [!IMPORTANT]
> This unofficial guide supplements the manufacturer's instructions. Compare the motor voltage, printed parts and fasteners with your kit before fitting anything. The reference drive clip and mount have different hole spacings. Stop if your parts do not match. [Check the assumptions and fit warnings](docs/assumptions.md).

Use the official references alongside the guide.

- **WowRobo assembly video** · [YouTube](https://www.youtube.com/watch?v=4bXCFw57T60) · [Bilibili](https://www.bilibili.com/video/BV1JpiqBfEuf/)
- **XLeRobot** · [Two-wheel assembly](https://xlerobot.readthedocs.io/en/latest/hardware/getting_started/assemble_2wheel.html) · [Documentation](https://xlerobot.readthedocs.io/en/latest/) · [Hardware and software](https://github.com/Vector-Wangel/XLeRobot)
- **SO-101** · [Follower arm instructions](https://huggingface.co/docs/lerobot/so101)

If the instructions conflict, follow the official material for your revision and [report the difference](#found-a-wrong-step).

## Watch the build

**[Play the 1440p opening with sound](https://raw.githubusercontent.com/agent-lennrt/xlerobot-assembly-guide/main/docs/video/hello.mp4)** · 19.5 s · [Subtitles](docs/video/hello.srt) · [Still image](docs/video/hello.jpg)

**[Watch the first joint in 1440p](https://raw.githubusercontent.com/agent-lennrt/xlerobot-assembly-guide/main/docs/video/first-joint.mp4)** · 1 min 3 s · 8 MB · [Subtitles](docs/video/first-joint.srt)

See how to route the first lead, tell the drive horn from the idler and secure the shoulder from both sides. The greeting and this narrated sequence come from the [1440p production](tools/studio/README.md). The earlier videos below are retained until the new films have passed playback checks.

Two videos of the with-cart build, every step in order. Click a picture to open the file, then play it there or download it.

| If your arms came assembled | If your arms are loose parts |
| --- | --- |
| [![The build with assembled arms as a video: 3 minutes 57 seconds. Click to open it.](docs/video/poster-with-cart-assembled-arms.jpg)](docs/video/xlerobot-assembly-with-cart-assembled-arms.mp4) | [![The complete build as a video: 6 minutes 27 seconds. Click to open it.](docs/video/poster-with-cart.jpg)](docs/video/xlerobot-assembly-with-cart.mp4) |
| [Arms assembled](docs/video/xlerobot-assembly-with-cart-assembled-arms.mp4): 3 min 57 s. Starts with two finished arms. | [Complete build](docs/video/xlerobot-assembly-with-cart.mp4): 6 min 27 s. Builds both arms joint by joint first. |

Both are 1280×720 with a chapter marker for each chapter:

| Chapter | Arms assembled | Complete build |
| --- | --- | --- |
| Overview | 0:00 | 0:00 |
| Before you start | 0:29 | 0:29 |
| Left arm | | 0:38 |
| Right arm | | 2:30 |
| The assembled arms: check them, fit the wrist cameras | 0:37 | |
| Head | 0:58 | 3:28 |
| Arm base | 1:34 | 4:04 |
| Drive wheels | 2:08 | 4:37 |
| The cart | 2:43 | 5:13 |
| Onto the cart | 3:15 | 5:44 |
| Wiring | 3:24 | 5:53 |
| Finish | 3:44 | 6:13 |

The text of every step, timed to the video, is in a subtitle file next to each video ([arms assembled](docs/video/xlerobot-assembly-with-cart-assembled-arms.srt), [complete build](docs/video/xlerobot-assembly-with-cart.srt)); most players load it if it sits beside the video. The caption of a step that is not in a written manual yet says "Check this step". The videos were made by [`tools/record_video.cjs`](#recording-a-video) from the same step data as the page. There are no videos of the kit-only builds yet.

## Read or print the steps

The same steps without the 3D page. Pick the column for your kit: the arms as loose parts, or the arms assembled (see [Build options](#build-options)).

| | With the IKEA cart | With the cart, arms assembled | Kit only | Kit only, arms assembled |
| --- | --- | --- | --- | --- |
| Illustrated listing, readable here on GitHub | [steps-cart.md](docs/steps-cart.md) | [steps-cart-assembled.md](docs/steps-cart-assembled.md) | [steps-kit.md](docs/steps-kit.md) | [steps-kit-assembled.md](docs/steps-kit-assembled.md) |
| Every part with its picture, name and count | [parts](docs/steps-cart.md#parts) | [parts](docs/steps-cart-assembled.md#parts) | [parts](docs/steps-kit.md#parts) | [parts](docs/steps-kit-assembled.md#parts) |
| Printable manual | [manual-cart.html](docs/manual-cart.html) | [manual-cart-assembled.html](docs/manual-cart-assembled.html) | [manual-kit.html](docs/manual-kit.html) | [manual-kit-assembled.html](docs/manual-kit-assembled.html) |

To use a printable manual, clone or download the repository, open the file in a browser, then print it or save it as PDF.

## What the page looks like

![The overview chapter: every part flies into place, then the exploded view closes into the finished robot](docs/demo.gif)

The animation above is the guide's overview chapter, taken from the video. The screenshots below show the page itself.

![The finished robot in the guide's last chapter](docs/preview-finished.png)

| | |
| --- | --- |
| ![A step in progress: the shoulder, in orange, on its way to the place marked in blue](docs/preview-step.png) | ![The first step of a chapter, with the list of what the chapter needs](docs/preview-chapter.png) |
| A step in progress. The part being fitted is orange; the blue copy marks where it goes. | The first step of a chapter lists the motors, parts, screws, cables and tools it needs. |

![Every part laid out, first step](docs/preview-layout.png)

![Two pages of the printable manual: what a chapter needs, then one picture and its instructions per step](docs/preview-manual.png)

## Build options

There are two choices, and the guide covers all four combinations.

**With or without the cart**

| Option | What it shows |
| --- | --- |
| **Kit only** | What the kit builds on its own: both SO-101 arms, the pan-tilt head, the arm base with its turntables, and two finished drive-wheel modules, wired on a table. 67 steps. |
| **With IKEA cart** | The same sub-assemblies mounted on an IKEA RÅSKOG cart (bought separately): cart build, drive wheels in place of the two front castors, top assembly in the top tray. 76 steps. |

**Arms as loose parts, or assembled**

Some kits include the two SO-101 arms already put together. Turn on **Arms assembled** (in the top bar; "Check what you have" also asks) and the guide leaves out the two arm chapters, 33 steps. It starts with two finished arms and has a short chapter in their place:

- check both arms;
- fit the two wrist cameras, which are packed separately;
- number and set the IDs of only the four loose motors, with the arm's own motor chain unplugged while you do it.

That makes 46 steps with the cart and 37 without. If your arms came as loose parts, leave it off and the guide builds them joint by joint.

## Run it

```sh
./tools/serve.sh          # then open http://127.0.0.1:8080/
```

Any static file server or static host works. Opening `index.html` straight from disk does not, because browsers block ES modules and `fetch()` on `file://`; the page says so if you try. three.js is vendored and the meshes are in `assets/`, so the page needs no network apart from an optional web font.

To put it online, publish the repository as it is: there is nothing to build. `index.html` is the page, and the printable manuals are then at `docs/manual-cart.html` and `docs/manual-kit.html`, linked from **Chapters**. The empty `.nojekyll` file tells GitHub Pages to serve the files untouched.

## Using it

- **Move around:** drag to orbit, scroll or pinch to zoom, tap a part to see what it is. **Front, Back, Left, Right, Top** look at the current step from a fixed side; the target button goes back to the step's own view.
- **Step through:** the arrow keys or the buttons step, space plays. With **Step by step** on, playback stops at the end of every step. Keys 1 to 5 look from the front, back, left, right and top; 0 returns to the step's own view.
- **Find a step:** press `/`, or open **Chapters**, and type what you are looking for: a part, a screw size, a word from a tip. Enter opens the first match.
- **Arms assembled:** if your kit's two arms came put together, turn this on in the top bar and the arm chapters go away (see [Build options](#build-options)). The choice is remembered.
- **Tick things off:** "Check what you have" has a box for every item in the kit, and "Set each motor's ID" a button for each of the sixteen motors. The ticks stay in your browser.
- **At the bench:** under **View**, "Read each step aloud" speaks the step, its warnings and its screws when you move to it, and "Keep the screen on" stops a tablet from sleeping while your hands are full. Both appear only in browsers that can do them.
- **Where a part goes:** while a part is on its way, a see-through blue copy shows the place it will be fitted. The same happens for a whole sub-assembly, such as an arm going onto its turntable. In the wiring steps, the cable being connected is highlighted.
- **Before a chapter:** the first step of each chapter lists what the chapter needs: motors, parts, sub-assemblies built earlier, screws, cables and tools. "Check what you have" counts the screws of the whole build.
- **Coming back:** the page remembers the step you stopped at and offers to continue there. The address also names the step (for example `#cart-c-wheelL`), so a link opens the guide at that step. **Chapters** ticks off what is behind you and links to the printable manual.
- **View** changes the colour of the printed parts and the cart, and turns the labels and the blue copies on or off. The slider in the "How it goes together" step sets the exploded view.
- **Graphics** (under View) is Auto by default: the page starts at full detail and switches to a lighter picture if the device draws slowly while things move. Sharp and Fast force one or the other.

URL options: `?variant=kit|cart`, `?arms=loose|assembled`, `?step=<id>`, `?gfx=auto|sharp|fast`, `?tweak=1` (step editor), `?present=1` (captions instead of controls, for recording; add `&caption=0` for the picture alone).

## Changing the steps

Everything you are likely to change is data in two files:

- [`tutorial/steps.js`](tutorial/steps.js) — the sequence. Each step is a title, text, tips, warnings and a list of actions (`place`, `seat`, `screws`, `attach`, `bench`, `joint`, `cable`). The header of the file documents every field. Reorder, retime, reword or re-aim the camera there; durations, highlights and camera framing are derived. A chapter marked `prebuilt: 'arms'` is the one a kit with assembled arms leaves out; `ifPrebuilt` and `unlessPrebuilt` limit a chapter, step or action to one of the two cases.
- [`tutorial/kit.js`](tutorial/kit.js) — part names and descriptions, the groups of the parts layout, table positions, cables, and the kit contents list.

`?tweak=1` adds an editor to the step sheet: edit the current step's JSON, press **Apply** to recompile and replay it, then copy it back into `steps.js`. Tapping a part in that mode shows its id and the fastener anchors on it.

Where parts end up (their seated pose) is not in the steps: it lives in [`src/engine/robot.js`](src/engine/robot.js) and comes from the upstream CAD.

### After a change

**1. Check the steps.** Needs only Node (tested with Node 22):

```sh
node tools/check.mjs
```

It builds the robot from the mesh pack, compiles both build options and reports unknown part, anchor, cable, screw-size, source, view and bench-spot names, parts that are never fitted, parts without a name or a place in the parts layout, steps with nothing for the camera to frame, and steps that do not end where the next one starts. It also prints the step count, the screw totals and how many steps come from each source. The same warnings appear in the browser console when the page compiles the steps. The check does not draw anything, so it cannot tell whether a step looks right.

**2. Regenerate the listings and manuals.** Also only Node:

```sh
node tools/export_steps.mjs   # rewrites docs/steps-*.md and docs/manual-*.html
```

The listings make a change to the steps reviewable as a text diff. Each starts with the [steps to check](docs/steps-cart.md#steps-to-check): the ones that are not in a written manual yet. `npm run check` runs step 1 and then confirms that these files are up to date.

**3. Redo the picture of a step that now looks different.** This and the next step need Playwright (see [Recording a video](#recording-a-video)):

```sh
node tools/render_steps.cjs --only h.base,h.yaw   # or no --only, for every step and every part
node tools/render_steps.cjs --arms assembled      # only the builds with assembled arms
node tools/render_steps.cjs --parts-only          # only the part pictures
node tools/render_steps.cjs --pdf-only            # print the manuals to docs/manual-*.pdf
```

Each step picture shows the step finished, from the step's own viewpoint, with what the step adds in orange and named. The builds with assembled arms have pictures of their own only up to the end of their arms chapter; after that a step looks the same in both and the listings use the one picture. Each part picture shows one part alone on the centimetre grid. Run the export again afterwards if a picture is new; `tools/check.mjs` notes any step or part that has none.

**4. If you changed the page itself, run the browser tests.**

```sh
node tools/test_page.cjs          # playback, chapters, search, checklists, viewpoints, graphics levels, phone layout…
node tools/test_page.cjs --full   # also draws every step of all four builds and fails on any console error
```

`npm test` runs the data checks and then the browser tests.

## How it is put together

| Path | Role |
| --- | --- |
| `tutorial/steps.js`, `tutorial/kit.js` | Step data and kit catalogue (edit these) |
| `tutorial/summary.js` | What a step or a chapter consumes, worked out from the steps |
| `docs/steps-*.md`, `docs/manual-*.html` | Every step as an illustrated listing and as a printable manual, one of each per build (generated) |
| `docs/steps/`, `docs/parts/` | One picture per step and build option, and one per different part (generated) |
| `docs/video/` | The with-cart build as two videos (arms assembled, and the complete build), each with its subtitle file and chapter list (generated) |
| `src/engine/robot.js` | The finished robot as frames, parts and fastener anchors |
| `src/engine/timeline.js` | Compiles steps into tweens; `stateAt(step, progress)` is a pure function, so any moment can be shown directly |
| `src/engine/rig.js`, `cables.js`, `layout.js`, `viewer.js` | Posing, cables, the parts layout, and the renderer/camera |
| `src/models/` | Procedural models for everything without upstream CAD: cart, wheels, electronics, tools, screws |
| `assets/` | Generated mesh pack (`meshes.bin`, `meshes.json`) and `cad.json` |
| `tools/build_meshes.py` | Regenerates `assets/` from the upstream CAD |
| `tools/check.mjs` | Self-check for the step data; runs in Node without a browser |
| `tools/test_page.cjs` | Browser tests for the page |
| `tools/export_steps.mjs` | Writes the listings and printable manuals in `docs/` |
| `tools/render_steps.cjs` | Renders the step pictures, and prints the manuals to PDF |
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
node tools/record_video.cjs --variant cart --by-chapter build/video --subtitles --out docs/video/xlerobot-assembly-with-cart.mp4
node tools/record_video.cjs --variant cart --arms assembled --by-chapter build/video --subtitles --out docs/video/xlerobot-assembly-with-cart-assembled-arms.mp4
```

It opens the page with `?present=1`, where a caption replaces the controls and the camera is a function of the build clock, steps the clock by 1/fps and sends a screenshot of every frame to ffmpeg. Nothing plays in real time, so a slow machine takes longer but produces the same frames. The file extension picks the format (`.mp4`, `.webm`, `.gif`, `.webp`). Options: `--arms loose|assembled`, `--size`, `--fps`, `--speed`, `--from` and `--to` (step ids), `--theme light|dark`, `--scale`, `--quality`, `--labels on|off`, `--hold`, `--software`, `--headed`; `--help` lists them. An upright size such as `1080x1920` moves the caption to the bottom.

A recording that starts at the first step opens with a three-second card (title, build option, and the notice that the guide is unofficial); `--intro` sets its length and `--intro 0` leaves it out. The caption of a step marked "Check this step" says so. An `.mp4` or `.webm` gets a chapter marker for every chapter of the guide. `--subtitles` also writes `<out>.srt` (the text of every step, timed), `<out>.chapters.txt` (a chapter list to paste into a video description) and `<out>.ffmeta`; `--captions off` leaves the caption box out of the picture, for use with the subtitle file. `--sidecars-only` writes those files for a range without rendering.

`--by-chapter DIR` is the way to render a whole build: it writes one file per chapter into `DIR` and joins them into the output. A chapter that is already there, rendered with the same settings from the same steps, is not rendered again. So a recording that takes hours can be stopped and picked up later, and after a change to a few steps only their chapters are redone. The videos in `docs/video/` are made this way; `build/` is not kept in the repository.

The whole with-cart build is 6 min 21 s at normal speed. Without a GPU, a 1280×720 frame took between 0.5 and 1.4 seconds on the four-core machine this was tested on: the whole build at 20 fps (7,674 frames) took just under two hours, rendered one chapter per run with `--from` and `--to` and joined afterwards. A GPU should be far quicker; that has not been measured. Several runs at once did not help, because software rendering already uses every core.

## Sources

| Source | Version | Used for |
| --- | --- | --- |
| [Vector-Wangel/XLeRobot](https://github.com/Vector-Wangel/XLeRobot) (Apache-2.0) | commit `de51ed34cfe29ba1ca6d910a8e656fff6fd949ae` (2026-11-16) | 0.4.0 STEP files (arm base, neck, gimbal, dual-wheel base); assembly, parts-list and dual-wheel docs; the two-wheel driver for motor IDs; the IKEA manual PDF it ships |
| [TheRobotStudio/SO-ARM100](https://github.com/TheRobotStudio/SO-ARM100) (Apache-2.0) | commit `141aea7bcac2744d92998e30268c413202a56f96` (2026-11-20) | SO-101 meshes and URDF (exact link and motor poses), wrist camera mount guide |
| [LeRobot SO-101 guide](https://huggingface.co/docs/lerobot/so101) | `huggingface/lerobot` `main`, fetched 2026-11-27 | Arm assembly order, screw counts, motor setup |
| Retailer listing | search-result excerpts, 2026-11-27 | Kit contents |

Not yet used as a source: the [official XLeRobot 0.4.0 assembly video](https://www.youtube.com/watch?v=4bXCFw57T60) by WowRobo ([Bilibili](https://www.bilibili.com/video/BV1JpiqBfEuf/)). Checking the steps marked "Check this step" against it is the most useful correction anyone can make.

Every step names where it comes from. Of the 76 with-cart steps: 33 follow the SO-101 guide, 17 the XLeRobot guide, 3 the XLeRobot software, 2 the 0.4.0 notes page, 2 the IKEA manual, 1 the retailer listing, and 4 are overview steps. The other **14 are marked "Check this step"**: 9 worked out from the CAD and 5 from photos of finished robots.

## Limits you should know about

- **The 0.4.0-specific steps are reconstructed.** Upstream's written [0.4.0 page](https://xlerobot.readthedocs.io/en/latest/hardware/getting_started/assemble_2wheel.html) is still under construction and has no step-by-step instructions. The [official 0.4.0 assembly video](https://www.youtube.com/watch?v=4bXCFw57T60) (WowRobo, January 2026) covers the build, but these steps were not checked against it: the wheel modules, head bracket, turntables, and where the arm base sits in the top tray (and how it is fixed) come from the CAD and from two upstream photos. Compare those steps with the video before you rely on them.
- **Kit contents** come from descriptions of the retailer's listing, not from an opened kit. Kits change between batches; trust your packing list.
- **What "assembled" means.** The assembled-arms build assumes each arm arrives with its six motors fitted and numbered, the motor cables linked, and the control board mounted, and that the wrist cameras are packed separately. That follows the seller's description of the combination kit; it has not been checked against one. If your arms came with the cameras fitted, skip those two steps. If something else is missing, the loose-parts build shows how it goes on.
- **Screw sizes** for the XLeRobot-specific joints (arm base, neck, wheel caps, tube clips) are read from hole diameters in the CAD, not from a parts list. The SO-101 screw sizes and counts are from its guide.
- **The cart** is modelled from the IKEA manual's drawings and its nominal 35 × 45 × 78 cm size. The frame tube diameter (20 mm) and bend radius (42 mm) are taken from the channel in the wheel mount. It is not measured from a real cart.
- **Screw positions** on the SO-101 arm use the motor's real hole pattern; which holes a given printed part uses is approximate.
- Printed-part and cart colours are viewer preferences, not statements about any kit.

## What was checked

Checked on 2026-11-30 UTC, in headless Chromium with software rendering:

- `node tools/check.mjs` reports no problems for any of the four builds (with or without the cart, arms loose or assembled), and `node tools/export_steps.mjs --check` confirms the listings and manuals in `docs/` match the steps. To see that the check catches mistakes, six were put into a copy of the steps (an unknown anchor, screw size, source, view and bench spot, and a part left out); it reported every one.
- `node tools/test_page.cjs --full` passes: 16 tests. They cover loading, playback, the scrubber and the exploded-view slider, the chapter list and its search, switching build option, the arms-assembled choice (from the top bar, from "Check what you have", from an arm chapter and from a link), links to a step, the step editor, tapping a part, viewpoints by button and by key, the blue destination copies, the chapter lists, the checklists, reading aloud (with the browser's speech replaced by a recorder), resuming, presentation mode and stills, the graphics levels, a phone-sized layout including a 360-pixel screen without the web font, the page opened straight from disk, and every step of all four builds drawn part-way and at its end with no console error.
- All step and part pictures were rendered and looked at as contact sheets, and the four manuals were printed to PDF (36 and 32 A4 pages with the arms as loose parts, 26 and 21 with them assembled); a sample of pages of the two with-cart manuals was looked at.
- Both videos in `docs/video/` were rendered at 1280×720 and 20 fps, chapter by chapter, and frames from every chapter and across the joins were looked at. The kit-only builds have not been rendered as videos.
- The hosted-page build, laid out the way such a host serves it, loads and compiles with no errors, and the base64 mesh fallback loads all 33 meshes when `meshes.bin` is absent.

Not checked: performance and touch behaviour on real phones and GPUs (only software rendering was available, so the automatic graphics step-down has only been seen under software rendering), speech and the screen wake lock on a real device, the recorder with a GPU or in a visible window (`--headed`), how the manuals print from browsers other than Chromium, and whether a hosted copy runs inside a host's own page frame. Nothing has been compared with a physical kit.

## Found a wrong step?

Corrections are welcome, especially for the steps marked "Check this step". Open an issue with the step's id (the end of the page address, for example `#cart-c-wheelL`), what the guide shows, and what the kit or the official video shows instead. A photo helps. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to change a step yourself.

## Regenerating the meshes

```sh
python3 -m venv .venv && .venv/bin/pip install numpy scipy trimesh fast-simplification manifold3d cadquery-ocp
.venv/bin/python tools/build_meshes.py --so-arm100 /path/to/SO-ARM100 --xlerobot /path/to/XLeRobot --out assets
```

The script only reads CAD and URDF files from the two checkouts; it runs nothing from them. It tessellates the STEP solids, decimates the SO-101 meshes, cuts the motor mesh into body and horn, and records the source file and commit for each mesh in `assets/meshes.json`. With the commits above it produces 33 meshes and 177,285 triangles (2.5 MB).

## Licences

- The guide's own source code and text are licensed under the Apache License 2.0; see [LICENSE](LICENSE). Copyright 2026 Lennart Rudolph.
- `assets/meshes.bin` is derived from XLeRobot and SO-ARM100 CAD, both Apache-2.0; see [NOTICE](NOTICE) and `licenses/`.
- `vendor/three/` is three.js, MIT; see `licenses/three-LICENSE.txt`.
- The fonts (Barlow Semi Condensed, IBM Plex Sans, IBM Plex Mono) are loaded from Google Fonts and are licensed under the SIL Open Font License 1.1; see [NOTICE](NOTICE).
- IKEA and RÅSKOG are trademarks of their owner. The cart model is an original approximation and no IKEA drawing is reproduced.
