"""Make the README wave and a reduced-motion cover from the original poses."""
import argparse
from pathlib import Path

from PIL import Image
import art
from frames import path_for
from story import films, FPS, WIDTH, HEIGHT


def preview(folder, width, quality):
    key, film, sections = next(f for f in films() if f[0] == "cart")
    part = sections[0]
    shot = part.shots[0]
    assert shot.request["greeting"]
    folder.mkdir(exist_ok=True, parents=True)
    side = art.panel(part.step, film, sections[-1].end)
    pictures, durations = [], []
    total = 0
    for i, (req, hold) in enumerate(shot.poses()):
        with Image.open(path_for(req)) as scene:
            frame = art.compose(side, scene)
        if i == 46:
            frame.save(folder / "hello.jpg", quality=96, subsampling=0, optimize=True)
        pictures.append(frame.resize((width, round(width*HEIGHT/WIDTH)), Image.Resampling.LANCZOS))
        # Avoid drifting to 30.30 fps by accumulating 33 ms approximations.
        durations.append(round((total+hold)*1000/FPS) - round(total*1000/FPS))
        total += hold
    assert total == shot.length
    path = folder / "hello.webp"
    pictures[0].save(path, save_all=True, append_images=pictures[1:], duration=durations,
                     loop=0, quality=quality, method=4, allow_mixed=False)
    with Image.open(path) as check:
        length = 0
        for i in range(check.n_frames):
            check.seek(i)
            check.load()
            length += check.info["duration"]
        assert length == sum(durations)
        print(f"{key}  {check.n_frames} poses  {length} ms  {path.stat().st_size/2**20:.2f} MiB")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("docs/video"))
    parser.add_argument("--width", type=int, default=1120)
    parser.add_argument("--quality", type=int, default=85)
    opts = parser.parse_args()
    preview(opts.out, opts.width, opts.quality)
