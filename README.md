# XLeRobot 0.4.0 assembly guide

**[Build with an agent over MCP](#build-with-an-agent-over-mcp)** · [See an MCP App in action](docs/preview-mcp-troubleshoot.png) · [Download the offline 3D guide](https://raw.githubusercontent.com/agent-lennrt/xlerobot-assembly-guide/main/docs/XLeRobot-guide.zip) · [Print a manual](#read-or-print-the-steps)

> “I’m building the cart with loose arms. Show me the clamp step. The holes are 2 mm out of alignment. What should I check?”

Ask for any step by name, part or number. In a chat that supports **MCP Apps**, the step opens as an interactive card. Enlarge the drawing, check the hardware, describe a problem or tick off the work. You can also [link a live 3D view](docs/mcp.md#share-a-3d-view) so your agent sees the step and close-up you select.

[![MCP App showing the clamp comparison, fit warning, troubleshooting control and step navigation](docs/preview-mcp.png)](docs/mcp.md)

## Build with an agent over MCP

Use the source checkout and Node.js 22 or newer. The server works with local [Model Context Protocol](https://modelcontextprotocol.io/) clients over stdio. The offline ZIP is for standalone use.

```sh
git clone --depth 1 https://github.com/agent-lennrt/xlerobot-assembly-guide.git
cd xlerobot-assembly-guide
npm ci
codex mcp add xlerobot -- node "$PWD/tools/mcp/server.mjs"
```

The last line registers the server with [Codex CLI](https://developers.openai.com/codex/mcp/). For another host, use [the JSON setup and tool examples](docs/mcp.md). Start a new chat and tell the agent whether you have a workbench or cart and loose or preassembled arms.

- **“Show me the reverse side of the left shoulder in 3D.”** Ask for a viewer link and open it on the same computer.
- **“W9 is missing from the scan. Which board should I check?”** Get a follow-up question, the wiring references and checks for your build.
- **“Mark the clamp step blocked and note my measurements.”** [Enable saved progress](docs/mcp.md#resume-a-build) to keep notes and checkmarks between sessions.

Clients without [MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview) can request the same instructions, structured data and JPEGs. The server has no robot access. It cannot measure parts or verify electrical safety.

## Explore the 3D guide

<a href="https://raw.githubusercontent.com/agent-lennrt/xlerobot-assembly-guide/main/docs/video/hello.mp4">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/video/hello.jpg">
    <img src="docs/video/hello.webp" alt="Play the silent opening. XLeRobot waves, taps its gripper twice and lowers its arm." width="100%">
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

| From the first wave to the finished cart · 41 s | The first joint · 1 min 3 s |
| --- | --- |
| [![The robot separated into its main assemblies](docs/video/exploded.jpg)](https://raw.githubusercontent.com/agent-lennrt/xlerobot-assembly-guide/main/docs/video/hello.mp4) | [![Four M3 screws entering the drive side of the left shoulder](docs/video/shoulder.jpg)](https://raw.githubusercontent.com/agent-lennrt/xlerobot-assembly-guide/main/docs/video/first-joint.mp4) |
| [Watch the silent opening](https://raw.githubusercontent.com/agent-lennrt/xlerobot-assembly-guide/main/docs/video/hello.mp4) | [Watch the joint](https://raw.githubusercontent.com/agent-lennrt/xlerobot-assembly-guide/main/docs/video/first-joint.mp4) · [Subtitles](docs/video/first-joint.srt) |

After the wave, the assemblies separate and come back together. The camera turns around the finished robot. The joint clip follows the first motor lead, drive horn, idler and shoulder screws from both sides.

Both films are 1440p. The opening uses on-screen instructions. The joint clip includes English narration and selectable captions. Your browser may download the MP4 when you select a film.

The revised 1440p release currently includes the two excerpts above. [Render the full films locally](tools/studio/README.md). The earlier 720p cart videos for [loose arms](docs/video/xlerobot-assembly-with-cart.mp4) and [assembled arms](docs/video/xlerobot-assembly-with-cart-assembled-arms.mp4) follow the previous step order. Use the illustrated instructions below for the revised build.

## Read or print the steps

Choose your platform and the state of your two arms when you open the box. Each guide starts with four overview scenes. The step counts below cover the work that follows.

| Platform | Arms | Illustrated instructions | A4 print manual |
| --- | --- | ---: | ---: |
| RÅSKOG cart | Loose | [119 steps](docs/steps-cart.md) | [74 pages](docs/manual-cart.html) |
| Workbench | Loose | [107 steps](docs/steps-kit.md) | [68 pages](docs/manual-kit.html) |
| RÅSKOG cart | Assembled | [73 steps](docs/steps-cart-assembled.md) | [50 pages](docs/manual-cart-assembled.html) |
| Workbench | Assembled | [61 steps](docs/steps-kit-assembled.md) | [44 pages](docs/manual-kit-assembled.html) |

**Assembled arms** assumes each arm already has six numbered motors, a controller and internal cables. Check both arms, fit the wrist cameras if needed and set up the four head and wheel motors. For missing operations, use the corresponding loose-arm steps.

**Kit only** leaves the two drives separate. Secure the assemblies before applying power. **With IKEA cart** uses the three-tray steel RÅSKOG. Compare your frame and castors with the [cart notes](docs/assumptions.md#what-the-drawings-assume).

GitHub displays HTML as source. To read or print a manual, open **Chapters** in the [running guide](#run-it). Select the print link, choose A4 at 100% scale and switch off browser headers and footers. The step numbers link back into 3D. [Preview an A4 page](docs/preview-manual.png).

## Run it

**[Download the offline guide](https://raw.githubusercontent.com/agent-lennrt/xlerobot-assembly-guide/main/docs/XLeRobot-guide.zip)** · ZIP · 52.1 MiB

1. Extract the entire folder and open `XLeRobot/index.html` in a recent browser with WebGL 2.
2. Choose **Kit only** or **With IKEA cart**, then set **Arms assembled** to match your kit.
3. Open **Chapters** for the matching print manual. The four illustrated manuals, 3D models, safety checks and subtitle files are included. The films are separate downloads.

If local HTML is blocked, run `python3 -m http.server --bind 127.0.0.1` in the extracted `XLeRobot` folder and open [127.0.0.1:8000](http://127.0.0.1:8000/).

### Run from source

To work on the guide, clone this fork and start the local server with Python 3.

```sh
git clone https://github.com/agent-lennrt/xlerobot-assembly-guide.git
cd xlerobot-assembly-guide
python3 tools/serve.py
```

Open [127.0.0.1:8080](http://127.0.0.1:8080/) in a recent browser with WebGL 2. On macOS and Linux, `./tools/serve.sh` starts the same server. It supports seeking through large films. The source checkout uses ES modules and needs HTTP. The models, fonts and Three.js are included.

## At the workbench

[![The left shoulder in the guide, with the current action and hardware shown beside it.](docs/preview-step.png)](docs/preview-step.png)

- **Inspect a joint.** Drag to orbit, pinch or scroll to zoom and tap a part for its name. Select a close-up to follow one operation. Drag its slider to inspect the fit. A translucent copy shows where a moving part will land.
- **Find a step.** Open **Chapters** or press `/` to search for a part, screw size or instruction. Press Enter to open the first match. The address follows the current step.
- **Control the pace.** Use the arrow keys to step and Space to play or pause. Leave **Step by step** on to pause after each operation. Keys `1` through `6` show front, back, left, right, top and bottom. Press `0` to reframe.
- **Keep your place.** Check off completed work as you go. The browser saves progress for each build. Under **View**, supported browsers can read steps aloud and keep the display awake.
- **Choose detail.** Auto uses lighter geometry for distant parts in motion and restores full detail on pause. Sharp keeps the full meshes. Fast reduces the load on slower devices.

| Inspect the reverse face | Compare the original clamp holes |
| --- | --- |
| [![The four underside screws in the left shoulder](docs/preview-reverse.png)](docs/preview-reverse.png) | [![The clip and mount with their original hole spacing](docs/preview-fit.png)](docs/preview-fit.png) |
| [Sort the kit](docs/preview-layout.png) · [Isolate a motor](docs/preview-chapter.png) | [Watch the wave](docs/preview-wave.png) · [Inspect the finished build](docs/preview-finished.png) |

<details>
<summary>Phone views and a direct step link</summary>

<a href="docs/preview-mobile.png"><img src="docs/preview-mobile.png" alt="Motor installation on a phone" width="36%"></a>
<a href="docs/preview-phone-fit.png"><img src="docs/preview-phone-fit.png" alt="Clamp check on a phone" width="36%"></a>

With the server running, [open the clamp comparison](http://127.0.0.1:8080/?variant=cart&arms=loose&step=c.fit&static=1). Use `variant=kit` for the bench, `arms=assembled` for factory-assembled arms and `gfx=sharp` for full detail. [More options and build tools](docs/development.md).

</details>

## Sources

| Reference | What it establishes |
| --- | --- |
| [XLeRobot · 7af6d56](https://github.com/Vector-Wangel/XLeRobot/tree/7af6d56384391a04f5e9ec4978639eb59c0bf113) | Base, wheel and gimbal models, cart reference, two-wheel driver and bus assignments |
| [SO-ARM100 · 141aea7](https://github.com/TheRobotStudio/SO-ARM100/tree/141aea7bcac2744d92998e30268c413202a56f96) | SO-101 follower parts, joint transforms and wrist adapter |
| [LeRobot · 7b8becc](https://github.com/huggingface/lerobot/tree/7b8becc3678ce997f3ed942d2f46db538642b266) | Follower assembly and motor setup reference |

The written two-wheel instructions are incomplete. **Check this step** marks an inference from CAD or reference photographs. The [hardware notes](docs/assumptions.md) explain the evidence, the clamp patterns, the illustrated matched fit, the power checks and the limits of the model.

## What was checked

The four build sequences are checked for referenced parts, visible hardware, inventory positions, cable endpoints and completed assemblies. Camera tests check the animated close-ups. The printable figures and narrated cuts use the same joint transforms as the viewer. See the [verification and rendering workflow](docs/development.md).

No physical assembly or electrical test has been performed for this revision. The greeting and motion checks are animations. Never use the illustrated poses as servo commands.

## Found a wrong step?

Include the step link, build, arm option and hardware revision with a photograph, measurement or official video timestamp. The [contribution guide](CONTRIBUTING.md) explains how to reproduce and correct a discrepancy.

## Regenerating the meshes

Use the XLeRobot and SO-ARM100 revisions linked above. The checked-in pack contains 33 meshes and 474,302 triangles. Its [manifest](assets/meshes.json) records the provenance of each part.

```sh
python3 -m venv .venv
.venv/bin/pip install numpy scipy trimesh fast-simplification manifold3d cadquery-ocp
.venv/bin/python tools/build_meshes.py --so-arm100 /path/to/SO-ARM100 --xlerobot /path/to/XLeRobot --out assets
```

The script reads STEP, STL and URDF data. Use `--compact` only for a smaller alternate pack. [Rebuild the motion geometry](CONTRIBUTING.md#rebuild-geometry) after changing the pack.

## Licences

© 2026 Lennart Rudolph · [Apache 2.0](LICENSE). See [NOTICE](NOTICE) and [third-party licences](licenses/) for the CAD, Three.js, Inter, Space Grotesk, IBM Plex Mono and Kokoro voice model. IKEA and RÅSKOG are trademarks of their owner. The cart illustration is an approximation.
