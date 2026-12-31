"""Build the silent README short from the same shots as the cart guide."""
import argparse
from itertools import accumulate
import json
from pathlib import Path
import subprocess
import tempfile

from story import FPS, Section, frames, script, shots


def storyboard():
    cart = script()["productions"]["cart"]
    intro, spread, assembly = cart["steps"][:3]
    if [s["id"] for s in (intro, spread, assembly)] != ["o.intro", "o.explode", "o.done"]:
        raise ValueError("Recheck the opening against the cart overview")

    # The last shot of the greeting frames the complete, neutral robot.
    # Move the camera around that pose, then hold the final three-quarter view.
    orbit = shots(intro)[-1]
    orbit.orbit = (-.82, .18)
    orbit.motion, orbit.pre, orbit.post = frames(4.6), 0, frames(1.9)
    end = dict(intro, closing=True, title="The finished cart",
               copy="Explore the build in 3D, print the manual or ask an MCP assistant to guide you.")
    timeline = []
    start = 0
    for step, views, seconds in [(intro, shots(intro), 18), (spread, shots(spread), 8),
                                 (assembly, shots(assembly), 8.5), (end, [orbit], 6.5)]:
        # Extend the last hold for reading. Preserve the pace of the actual action.
        card = dict(step, index=len(timeline), count=4, number=f"1.{len(timeline)+1:02d}")
        scene = Section(card, start, views)
        views[-1].post += max(0, frames(seconds) - scene.length)
        timeline.append(scene)
        start = scene.end
    return cart, timeline


def check(path, scenes):
    from verify_release import check_picture, decode, require
    streams = json.loads(subprocess.check_output(
        ["ffprobe", "-v", "error", "-of", "json", "-show_streams", str(path)]))["streams"]
    require(len(streams) == 1 and streams[0]["codec_type"] == "video", "Expected video only")
    length = scenes[-1].end
    check_picture(streams[0], FPS, length)
    steps = [{"number": s.step["number"], "id": s.step["title"],
              "cuts": list(accumulate((v.length for v in s.shots), initial=s.start))} for s in scenes]
    cuts = decode(path, steps, FPS, 0, length, None)
    print(f"Checked {length} frames and {cuts} camera views in {path}")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    mode = cli.add_mutually_exclusive_group()
    mode.add_argument("--plan", action="store_true", help="list the cuts and exit")
    mode.add_argument("--check", action="store_true", help="verify an existing MP4")
    cli.add_argument("--out", type=Path, default=Path("build/review/hello.mp4"))
    cli.add_argument("--threads", type=int, default=8)
    cli.add_argument("--preset", default="slow")
    cli.add_argument("--crf", type=float, default=17)
    cli.set_defaults(target_mib=None)
    args = cli.parse_args()
    cart, scenes = storyboard()
    for scene in scenes:
        print(f"{scene.start/FPS:5.1f}–{scene.end/FPS:4.1f} s   {scene.step['title']}")
    if args.plan:
        return
    if args.check:
        return check(args.out, scenes)

    from film import encode_picture
    from frames import path_for, render
    render({path_for(p): p for scene in scenes for shot in scene.shots for p, _ in shot.poses()})
    args.out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=args.out.parent) as tmp:
        movie = Path(tmp) / "hello.mp4"
        tags = ["-metadata", "title=XLeRobot 0.4.0 — Two-wheel assembly guide",
                "-metadata", "artist=Lennart Rudolph"]
        encode_picture(cart, scenes, scenes[-1].end, Path(tmp), movie, args, tracks=tags)
        check(movie, scenes)
        movie.replace(args.out)


if __name__ == "__main__":
    main()
