"""Encode a full release or a frame-accurate range of steps for review."""
from __future__ import annotations

import argparse
from fractions import Fraction
import json
from pathlib import Path
import subprocess as sp
import tempfile
import time

import av
from PIL import Image

import art
from frames import path_for
from sound import master, metadata, stem, write_tracks
from story import FPS, WIDTH, HEIGHT, films

BASE = Fraction(1, FPS)


def picture(pipe, film, sections, full_length):
    """Mux one uncompressed RGB packet per unique pose.

    Send explicit timestamps for the holds. FFmpeg expands these to a fixed
    30 fps *after* conversion to Rec.709. The final sample makes the last
    hold exact even with a demuxer that ignores the last packet's duration.
    """
    points = art.landmarks(sections)
    origin = sections[0].start
    start = time.monotonic()
    n = 0
    with av.open(pipe, "w", format="nut") as container:
        stream = container.add_stream("rawvideo", rate=FPS)
        stream.width, stream.height = WIDTH, HEIGHT
        stream.pix_fmt = "rgb24"
        stream.time_base = BASE

        def send(rgb, pts, duration):
            packet = av.Packet(rgb)
            packet.stream = stream
            packet.time_base = BASE
            packet.pts = packet.dts = pts
            packet.duration = duration
            packet.is_keyframe = True
            container.mux_one(packet)

        for s in sections:
            panel = art.panel(s.step, film, full_length)
            for j, v in enumerate(s.shots):
                layers = art.Layers(s, j, points)
                for request, count in v.poses():
                    with Image.open(path_for(request)) as mat:
                        image = art.compose(panel, mat, layers)
                    rgb = image.tobytes()
                    if count > 1 and n + count == sections[-1].end - origin:
                        send(rgb, n, count-1)
                        send(rgb, n + count-1, 1)
                    else:
                        send(rgb, n, count)
                    n += count
            if n != s.end-origin:
                raise ValueError("Dropped pose " + s.step["id"])
            print(f"{s.step['number']} {s.step['title']}  {n:,} frames  "
                  f"{n/(time.monotonic()-start):.1f} fps", flush=True)


def verify(path, count, chapters):
    check = sp.check_output(["ffprobe", "-v", "error", "-of", "json", "-show_streams",
                             "-show_chapters", "-show_format", str(path)])
    info = json.loads(check)
    streams = {s["codec_type"]: s for s in info["streams"]}
    video = streams["video"]
    if (int(video["nb_frames"]), video["width"], video["height"], video["r_frame_rate"],
            video["pix_fmt"], video["color_space"]) != (count, WIDTH, HEIGHT, f"{FPS}/1", "yuv420p", "bt709"):
        raise ValueError(video)
    for typ in ("video", "audio"):
        if abs(float(streams[typ]["duration"]) - count/FPS) > .025:
            raise ValueError("Check duration of " + typ)
    if streams["subtitle"]["codec_name"] != "mov_text" or len(chapters) != len(info["chapters"]):
        raise ValueError("Check captions and chapter count")
    for (frame, name), chapter in zip(chapters, info["chapters"]):
        if abs(float(chapter["start_time"]) - frame/FPS) > .002 or chapter["tags"]["title"] != name:
            raise ValueError((name, chapter))


def encode_picture(film, sections, total, scratch, output, args, timing=(), tracks=(), reference=None):
    """Use the same colour conversion, cuts and cadence with or without a soundtrack."""
    count = sections[-1].end - sections[0].start
    # FFmpeg forces the first frame *at or after* each timestamp. Rounding
    # 2/30 up to 0.066667 would put the keyframe one frame into the step.
    starts = [(s.start - sections[0].start) * 1000 // FPS for s in sections]
    force = ",".join(f"{t // 1000}.{t % 1000:03d}" for t in starts)
    convert = ("scale=flags=lanczos+accurate_rnd+full_chroma_int:out_color_matrix=bt709:out_range=limited,"
               "format=yuv420p,setsar=1")
    cadence = f"fps=fps={FPS}:round=near"
    ffmpeg = ["ffmpeg", "-hide_banner", "-nostdin", "-loglevel", "warning", "-y", "-filter_threads", "2"]
    raw = ["-f", "nut", "-i", "pipe:0"]
    colour = ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"]
    threads = ["-threads:v", str(args.threads)]
    x264 = ["-c:v", "libx264", "-profile:v", "high", "-level:v", "5.0", *threads,
            "-preset", args.preset, "-force_key_frames", force, "-g", str(FPS*30),
            "-x264-params", "aq-mode=3:deblock=-1,-1:ref=4", *colour]
    mux = [*tracks, "-movflags", "+faststart", str(output)]

    def feed(command):
        with sp.Popen(command, stdin=sp.PIPE) as encoder:
            try:
                picture(encoder.stdin, film, sections, total)
            finally:
                encoder.stdin.close()
            if encoder.wait():
                raise RuntimeError("FFmpeg failed")

    if args.target_mib:
        # Store one lossless 4:2:0 picture per distinct pose. The time base
        # divides the 30 Hz clock exactly, including the last held frame.
        cache = scratch / "lossless.mp4"
        feed([*ffmpeg, *raw, "-an", "-vf", convert, "-fps_mode", "passthrough",
              "-c:v", "libx264", "-preset", "ultrafast", "-qp", "0", *threads,
              "-g", str(FPS*6), "-video_track_timescale", "30000", *colour, str(cache)])
        # Allow 72 kb/s for mono AAC and 6 kb/s for sample tables, chapters
        # and timed text. A few MiB of headroom absorb encoder variance.
        rate = int(args.target_mib * 2**23 * FPS / count / 1000 - 78)
        if rate < 128:
            raise ValueError("Requested file is too small for this duration")
        rc = ["-b:v", f"{rate}k", "-qcomp", "0.74", "-passlogfile", str(scratch / "stats")]
        source_args = [*ffmpeg, "-i", str(cache)]
        v = ["-vf", cadence, *x264, *rc]
        print(f"Analysis pass, {rate} kb/s at {FPS} fps", flush=True)
        sp.run([*source_args, "-map", "0:v:0", *v, "-pass", "1", "-an", "-f", "null", "-"], check=True)
        print("Distribution encode", flush=True)
        sp.run([*source_args, *timing, *v, "-pass", "2", *mux], check=True)
        if reference:
            cache.replace(reference)
    else:
        feed([*ffmpeg, *raw, *timing, "-vf", convert + "," + cadence,
              *x264, "-crf", str(args.crf if args.crf is not None else 19), *mux])


def encode(film, sections, prefix, total, scratch, args):
    count = sections[-1].end - sections[0].start
    chapters = write_tracks(sections, prefix)
    meta, source, audio = (scratch / name for name in ("chapters.ffmetadata", "voice.wav", "mix.wav"))
    metadata(meta, film, sections, chapters)
    stem(sections, source)
    master(source, audio, count)
    output = scratch / "film.mp4"
    timing = ["-i", str(audio), "-i", str(prefix.with_suffix(".srt")), "-f", "ffmetadata", "-i", str(meta),
              "-map", "0:v:0", "-map", "1:a:0", "-map", "2:s:0", "-map_metadata", "3", "-map_chapters", "3"]
    tracks = ["-c:a", "aac", "-b:a", "72k", "-ar", "48000", "-metadata:s:a:0", "language=eng",
              "-c:s", "mov_text", "-metadata:s:s:0", "language=eng", "-disposition:s:0", "0"]
    reference = prefix.with_suffix(".reference.mp4") if args.keep_reference else None
    encode_picture(film, sections, total, scratch, output, args, timing, tracks, reference)
    verify(output, count, chapters)
    keys = sp.check_output(["ffprobe", "-v", "error", "-select_streams", "v:0", "-skip_frame", "nokey",
                            "-show_entries", "frame=pts_time", "-of", "json", str(output)])
    found = {round(float(f["pts_time"]) * FPS) for f in json.loads(keys)["frames"]}
    missing = [s.step["id"] for s in sections if s.start - sections[0].start not in found]
    if missing:
        raise ValueError(f"Missing step keyframes {missing}")
    final = prefix.with_suffix(".mp4")
    size = output.stat().st_size / 2**20
    print(f"{final}  {size:.2f} MiB  {count/FPS:.3f} s", flush=True)
    if size >= 100 and not args.master:
        raise ValueError("File exceeds the GitHub blob limit. Use --master for a local master.")
    output.replace(final)


def poster(film, first, total, folder):
    # A clean single-sample title with the uninterrupted three-quarter view.
    v = first.shots[0]
    req = v.at(v.motion - 1)
    with Image.open(path_for(req)) as im:
        card = art.intro(first.step, film, total, poster=True)
        pic = art.compose(card, im)
    path = folder / ("poster-" + film["filename"] + ".jpg")
    pic.save(path, quality=95, subsampling=0, optimize=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--key", help="build key, default all")
    parser.add_argument("--first", type=int, default=0, help="zero-based first step")
    parser.add_argument("--last", type=int, help="exclusive last step")
    parser.add_argument("--out", type=Path, default=Path("docs/video"))
    rate = parser.add_mutually_exclusive_group()
    rate.add_argument("--crf", type=float, help="constant quality H.264 (default 19)")
    rate.add_argument("--target-mib", type=float, help="two-pass encode to this total size in MiB")
    parser.add_argument("--keep-reference", action="store_true", help="retain lossless review source for quality measurements")
    parser.add_argument("--threads", type=int, default=4)
    parser.add_argument("--preset", default="slow")
    parser.add_argument("--master", action="store_true", help="allow local files over 100 MiB")
    parser.add_argument("--poster-only", action="store_true")
    parser.add_argument("--tracks-only", action="store_true")
    args = parser.parse_args()
    if args.target_mib is not None and args.target_mib <= 0:
        parser.error("Use a positive file size")
    if args.keep_reference and not args.target_mib:
        parser.error("--keep-reference requires --target-mib")
    if (args.first or args.last or args.master or args.keep_reference) and args.out.resolve() == Path("docs/video").resolve():
        parser.error("Use --out for review copies and masters")
    args.out.mkdir(exist_ok=True, parents=True)
    found = False
    for key, film, all_sections in films():
        if args.key and key != args.key:
            continue
        found = True
        prefix = args.out / ("xlerobot-assembly-" + film["filename"])
        sections = all_sections[args.first:args.last]
        if not sections:
            parser.error("Empty step interval")
        total = all_sections[-1].end
        if args.tracks_only:
            write_tracks(sections, prefix)
            continue
        if not args.first and not args.last:
            poster(film, all_sections[0], total, args.out)
        if args.poster_only:
            continue
        for s in sections:
            for v in s.shots:
                for request, _ in v.poses():
                    if not path_for(request).is_file():
                        raise FileNotFoundError(f"Render the poses for {key} {s.step['id']} first")
        with tempfile.TemporaryDirectory(dir=args.out) as dest:
            encode(film, sections, prefix, total, Path(dest), args)
    if not found:
        parser.error(f"Unknown key {args.key}")


if __name__ == "__main__":
    main()
