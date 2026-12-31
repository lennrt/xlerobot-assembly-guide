"""Decode every released frame and compare each step to the live guide.

Run from the repository root. Only the published index, guide and media,
Node, FFmpeg, PyAV, Pillow and NumPy are needed. No frame cache or speech
model is read. --proofs writes one contact sheet per group of camera views.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
import subprocess as sp
import tempfile

import av
import numpy as np
from PIL import Image, ImageDraw


def require(ok, message):
    if not ok:
        raise ValueError(message)


def read_guide():
    with tempfile.TemporaryDirectory() as work:
        dest = Path(work) / "script.json"
        sp.run(["node", "tools/studio/script.mjs", str(dest)], check=True)
        guide = json.loads(dest.read_text(encoding="utf-8"))["productions"]
    js = ("import {FILMS,FILM_FPS} from './tutorial/media.js';"
          "console.log(JSON.stringify([FILM_FPS,FILMS]));")
    fps, index = json.loads(sp.check_output(["node", "--input-type=module", "-e", js]))
    require(fps == 30 and guide.keys() == index.keys(), "Film index or build set differs")
    for key, film in guide.items():
        player = index[key]
        require(player["file"] == "xlerobot-assembly-" + film["filename"], key + " filename")
        require(list(player["steps"]) == [s["id"] for s in film["steps"]], key + " step order")
        end = 0
        for step in film["steps"]:
            cuts = player["steps"][step["id"]]
            require(cuts[0] == end and len(cuts) > 1 and cuts == sorted(set(cuts)), step["id"])
            end = cuts[-1]
            step["cuts"] = cuts
        require(end == player["length"], key + " length")
    return guide, fps


def read_captions(text):
    cues = []
    end = 0
    for record in text.strip().split("\n\n"):
        if record == "WEBVTT":
            continue
        lines = record.splitlines()
        if lines[0].isdigit():
            require(int(lines.pop(0)) == len(cues) + 1, "Caption numbering")
        times = [int(x) for x in re.findall(r"\d+", lines.pop(0))]
        require(len(times) == 8 and 1 <= len(lines) <= 2 and max(map(len, lines)) <= 41, record)
        t = [((h * 60 + m) * 60 + s) * 1000 + ms for h, m, s, ms in (times[:4], times[4:])]
        require(end <= t[0] < t[1], "Caption overlap " + record)
        end = t[1]
        cues.append((t[0], t[1], " ".join(lines)))
    return cues


def check_tracks(path, steps, fps, base, frames, chapters):
    srt = read_captions(path.with_suffix(".srt").read_text(encoding="utf-8"))
    vtt = read_captions(path.with_suffix(".vtt").read_text(encoding="utf-8"))
    embedded = sp.check_output(["ffmpeg", "-nostdin", "-v", "error", "-xerror", "-i", str(path),
                                "-map", "0:s:0", "-f", "srt", "-"], encoding="utf-8")
    require(srt == vtt == read_captions(embedded), "Embedded, SRT and WebVTT captions differ")
    at = 0
    for step in steps:
        a, b = [round((i-base) * 1000 / fps) for i in (step["cuts"][0], step["cuts"][-1])]
        words = []
        while at < len(srt) and srt[at][0] < b:
            start, end, text = srt[at]
            require(a <= start < end <= b, f"Caption outside {step['id']} at {start} ms")
            words.extend(text.split())
            at += 1
        require(words == " ".join(step["lines"]).split(), "Wrong or missing words in " + step["id"])
    require(at == len(srt), "Captions past end of film")

    entries = [(s["cuts"][0]-base, s["chapter"]) for i, s in enumerate(steps) if i == 0 or not s["chapterStep"]]
    require(len(entries) == len(chapters), "Chapter count")
    ends = [i for i, _ in entries[1:]] + [frames]
    for (start, name), end, ch in zip(entries, ends, chapters):
        require(abs(float(ch["start_time"]) - start / fps) < .002 and
                abs(float(ch["end_time"]) - end / fps) < .002 and ch["tags"]["title"] == name, name)
    listing = path.with_suffix(".chapters.txt")
    if listing.exists():
        expected = [f"{n // fps // 60}:{n // fps % 60:02d} {title}" for n, title in entries]
        require(listing.read_text(encoding="utf-8").splitlines() == expected, "Chapter list differs")
    elif steps[0]["index"] == 0 and len(steps) == steps[0]["count"]:
        raise FileNotFoundError(listing)
    return srt


def check_audio(path, cues):
    # Decode independently of the video. Check each caption interval for
    # audible content, including the last phrase of the final operation.
    data = sp.check_output(["ffmpeg", "-nostdin", "-v", "error", "-xerror", "-i", str(path),
                            "-map", "0:a:0", "-ac", "1", "-ar", "8000", "-f", "f32le", "-"])
    audio = np.frombuffer(data, dtype="<f4")
    for a, b, text in cues:
        section = audio[a * 8:b * 8]
        require(section.size and np.max(np.abs(section)) > .01, f"Silent cue {a} ms, {text}")
    report = sp.run(["ffmpeg", "-nostdin", "-hide_banner", "-nostats", "-xerror", "-i", str(path),
                     "-map", "0:a:0", "-af", "loudnorm=I=-17:LRA=9:TP=-1.8:print_format=json",
                     "-f", "null", "-"], stderr=sp.PIPE, text=True, check=True).stderr
    stats = json.loads(report[report.rindex("{"):report.rindex("}")+1])
    loudness, peak = (float(stats[k]) for k in ("input_i", "input_tp"))
    require(-18.5 <= loudness <= -15.5 and peak < 0, f"{loudness} LUFS, peak {peak} dBTP")
    return loudness, peak


class ReviewSheets:
    """Collect sixteen consecutive camera views on each local proof."""

    def __init__(self, out):
        out.mkdir(parents=True, exist_ok=True)
        self.out, self.page, self.count = out, None, 0

    def add(self, frame, label):
        n = self.count
        if n % 16 == 0:
            self.page = Image.new("RGB", (4*480, 4*296), "#122236")
        x, y = (n % 4) * 480, (n // 4 % 4) * 296
        self.page.paste(frame.reformat(width=480, height=270).to_image(), (x, y))
        ImageDraw.Draw(self.page).text((x+10, y+276), label, fill="#ffffff")
        self.count += 1
        if self.count % 16 == 0:
            self.save()

    def save(self):
        if self.page is not None:
            self.page.save(self.out / f"sheet-{(self.count+15) // 16:02d}.jpg", quality=94, subsampling=0)
            self.page = None


def decode(path, steps, fps, base, frames, out):
    # Sample luma directly from each decoded frame, avoiding a second RGB copy.
    # Leave the camera title and lower annotations out of the model sample.
    required = {s["cuts"][0]-base: s["id"] for s in steps}
    views = {}
    for s in steps:
        for i, (a, b) in enumerate(zip(s["cuts"], s["cuts"][1:]), 1):
            views[(a+b)//2 - base] = f"{s['number']} / {i}    {s['id']}    {a / fps:.2f} s"
    sheets = ReviewSheets(out) if out else None
    count = samples = 0
    with av.open(str(path)) as container:
        video = container.streams.video[0]
        video.thread_type = "AUTO"
        video.thread_count = 3
        for frame in container.decode(video):
            require(not frame.is_corrupt and frame.pts * frame.time_base * fps == count,
                    f"Decode or timestamp error at frame {count}")
            if count in required:
                require(frame.key_frame, "Missing keyframe at " + required[count])
            p = frame.planes[0]
            y = np.frombuffer(p, np.uint8, count=p.line_size * p.height).reshape(p.height, p.line_size)
            panel = y[:1440:12, :896:12]
            model = y[190:1250:10, 896:2560:10]
            require(np.ptp(panel) > 100 and np.ptp(model) > 24, f"Blank panel or view at frame {count}")
            if count in views:
                if sheets:
                    sheets.add(frame, views[count])
                samples += 1
            count += 1
    if sheets:
        sheets.save()
    require(count == frames and samples == len(views), f"Read {count}/{frames} frames, {samples}/{len(views)} cuts")
    return samples


def check_picture(v, fps, frames):
    require((v["width"], v["height"], v["codec_name"], v["pix_fmt"], v["color_space"],
             v["avg_frame_rate"], int(v["nb_frames"])) ==
            (2560, 1440, "h264", "yuv420p", "bt709", f"{fps}/1", frames), "Picture format or length")


def verify(path, steps, fps, out):
    base = steps[0]["cuts"][0]
    frames = steps[-1]["cuts"][-1] - base
    size = path.stat().st_size / 2**20
    require(size < 100, "GitHub file size limit")
    info = json.loads(sp.check_output(["ffprobe", "-v", "error", "-show_streams", "-show_chapters",
                                       "-show_format", "-of", "json", str(path)]))
    streams = {s["codec_type"]: s for s in info["streams"]}
    v, a, sub = (streams[t] for t in ("video", "audio", "subtitle"))
    check_picture(v, fps, frames)
    require((a["codec_name"], int(a["sample_rate"]), a["channels"], sub["codec_name"]) ==
            ("aac", 48000, 1, "mov_text"), "Audio or subtitle format")
    for stream in (v, a):
        require(abs(float(stream["duration"]) - frames / fps) < .025 and float(stream["start_time"]) == 0,
                "Track timing differs from film index")
    for stream in (a, sub):
        require(stream["tags"]["language"] == "eng", "Missing English language metadata")
    cues = check_tracks(path, steps, fps, base, frames, info["chapters"])
    loudness, peak = check_audio(path, cues)
    print(f"{path} · {size:.2f} MiB · {len(cues)} cues · {loudness} LUFS · {peak} dBTP", flush=True)
    samples = decode(path, steps, fps, base, frames, out)
    print(f"Passed {frames:,} frames · {len(steps)} step keyframes · {samples} cuts · "
          f"chapter count {len(info['chapters'])}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", default=Path("docs/video"), type=Path)
    parser.add_argument("--key", help="verify one build")
    parser.add_argument("--file", type=Path, help="alternate filename for a review clip")
    parser.add_argument("--first", type=int, default=0)
    parser.add_argument("--last", type=int)
    parser.add_argument("--proofs", type=Path)
    args = parser.parse_args()
    plans, fps = read_guide()
    if args.key is None and (args.file or args.first or args.last):
        parser.error("Specify the build with --key for clips")
    for key in ([args.key] if args.key else plans):
        plan = plans[key]
        path = args.file or args.root / ("xlerobot-assembly-" + plan["filename"] + ".mp4")
        verify(path, plan["steps"][args.first:args.last], fps, args.proofs / key if args.proofs else None)
