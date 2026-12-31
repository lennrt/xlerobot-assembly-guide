# Render the assembly films

Run these commands from the repository root. The viewer and the manuals do not need Python, a compiler or a speech model. The offline renderer uses the same Three.js models, joint transforms, camera fits and wire paths as the guide.

## Build tools

The reference environment is Linux with Python 3.12, Node 22 or newer, a C++17 compiler with OpenMP, Embree 4 and FFmpeg 7 with libx264 and the loudnorm filter. Install the development headers for Embree 4 (on Debian 13, `libembree-dev`) and the GitHub CLI for the optional model download.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r tools/studio/requirements.txt
mkdir -p build/studio build/narration
c++ -std=c++17 -O3 -march=native -ffast-math -fopenmp -Wall -Wextra \
  tools/studio/render.cpp -lembree4 -o build/studio/render
gh release download model-files-v1.1 --repo thewh1teagle/kokoro-onnx \
  --pattern kokoro-v1.0.onnx --pattern voices-v1.0.bin --dir build/narration
```

The two model files are also available on the [release page](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.1). `narrate.py` checks their SHA-256 hashes before inference. The model, the voice library, the working audio and the frame cache stay under the ignored `build/` directory. All speech synthesis and rendering run locally.

## Render the silent opening

The README film uses the first three cart scenes, then turns around the assembled robot. The panels carry the instructions. You can skip the model download, speech and audio steps for this cut.

```sh
node tools/studio/script.mjs
python tools/studio/opening.py --plan
python tools/studio/opening.py --out build/review/hello.mp4
python tools/studio/opening.py --check --out docs/video/hello.mp4
```

The renderer verifies a single silent 1440p video track, checks each cut and decodes every frame before replacing the destination. Review the draft, copy it to `docs/video/hello.mp4`, then run the last command on the published copy. The final view should hold on the complete cart.

## Make an edit

1. Edit the guide in [tutorial/steps.js](../../tutorial/steps.js). Change the shot list and spoken cue indices in [story.py](story.py) when the action or phrasing changes. Mirrored steps share cut points.
2. Rebuild the script and speech. The pronunciation table expands the motor labels, dimensions and model names. Listen to revised takes before rendering. A missing spoken form for a number fails the build.
3. Render the unique poses for the selected steps. A camera cut has one title, an optional face or tool label and either a hold or a range of actual assembly motion.
4. Encode and check a short interval, then build the release.

```sh
node tools/studio/script.mjs
python tools/studio/narrate.py
python tools/studio/story.py
export OMP_NUM_THREADS=4 OMP_WAIT_POLICY=PASSIVE OPENBLAS_NUM_THREADS=1
python tools/studio/frames.py --selection cart --first 11 --last 16
python tools/studio/film.py --key cart --first 11 --last 16 --crf 17 --out build/review
```

`--first` is zero-based and `--last` is exclusive. The example covers the left arm from its base to the first shoulder. `--step` in `frames.py` also accepts a regular expression such as `'^L\.j1\.'`. Use `--sample 12` for a contact sheet pass that renders every twelfth pose and both endpoints.

```sh
python tools/studio/frames.py
python tools/studio/frames.py --check
python tools/studio/film.py --tracks-only --out build/review
```

The four builds share identical poses. Budget several hours and at least 20 GB of free storage for a complete render. The cache stores atomic 4:4:4 JPEGs at quality 98. Each pose key includes the build, step, time, camera, resolution and sample setting. If the mesh, rig or shader changes, bump `EDITION` in `frames.py` or move `build/frames` aside before rendering. The script can resume after a normal interruption.

## Encode and verify a release

Use a scratch directory until the video and its subtitle files have passed review. The four keys are `cart`, `kit`, `cart-assembled` and `kit-assembled`. Pass `--key cart` to either command to work on just the complete cart build.

```sh
python tools/studio/film.py --target-mib 96 --out build/distribution
python tools/studio/verify_release.py --root build/distribution --proofs build/review
```

For a size target the encoder first makes a lossless Rec. 709 intermediate. It stores one image per pose with the exact duration of each hold. FFmpeg expands the holds at 30 fps and uses two H.264 passes to allocate more space to difficult shots. The target includes audio and a container allowance. Actual size can vary. Use `--keep-reference` on a short interval to retain its intermediate for quality measurements.

`film.py` lays out the type at twice the output resolution. It measures the narration and makes a second loudness pass targeting −17 LUFS and −1.8 dBTP. The muxer checks frame count, resolution, duration, chapter markers, colour matrix and the selectable English track. Use `--master --out build/masters` for local high-bitrate copies. A normal encode refuses to replace a video with a file larger than GitHub’s 100 MiB limit.

The independent verifier rebuilds the step list, reads the player's frame index and decodes every frame. It checks timestamps, keyframes at step boundaries, visible panel and model content, chapter limits, loudness and audible speech during every caption. It compares the text and timing of the embedded track with SRT and WebVTT, then compares each step with the narration script. The optional proof sheets include a frame from each camera cut. Review small fasteners, placement and wiring at full resolution as well.

To verify the checked-in videos, run `python tools/studio/verify_release.py`. To check a short interval, use the same key and step range used to render it. For example, `python tools/studio/verify_release.py --key cart --first 11 --last 16 --file docs/video/first-joint.mp4`.

After copying the verified files to `docs/video/`, use `npm run test:films` with Playwright and a Chromium build with H.264 support. It launches the guide's own loopback server, checks byte ranges, seeks through the steps in both directions and returns to the matching 3D view. Pass `-- cart` to test the complete cart film alone. Use `-- --index-only` to check the step boundaries without loading any video files.

The opening wave is a visual greeting. It uses the same joint hierarchy as the later assembly tests and returns all joints to neutral before the exploded view. Never send these illustrative poses to a physical robot.

## Inspection views and print figures

`guide.py` writes the shot list and the frame at each cut to [tutorial/media.js](../../tutorial/media.js). The browser uses these positions for its close-ups and video player. `stills.py` uses the same views at print resolution. Its panels keep the screw side and the reverse face separate. The clamp comparison projects measurements from the unchanged loose parts.

```sh
python tools/studio/guide.py
python tools/studio/guide.py --check
python tools/studio/stills.py --plan
python tools/studio/stills.py --out build/proof
python tools/studio/stills.py
node tools/export_steps.mjs
```

Review the proofs before replacing the published images. For one joint use `--step '^L\.j1\.shoulder$'`. For the parts catalogue alone use `--parts-only`. When retiring a step or switching to a shared picture, remove its obsolete files from `docs/steps/`. A build with factory-assembled arms reuses the loose-arm picture only when the selected cameras and poses agree.
