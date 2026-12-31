"""Frame-accurate voice stem, balanced English captions and chapter metadata."""
from __future__ import annotations

from functools import lru_cache
import json
import math
import re
import subprocess as sp
import wave

import numpy as np
from story import FPS, RATE, ROOT, STEP

VOICE = ROOT / "voice"
LINE = 41


def ms(frame):
    return round(1000 * frame / FPS)


def timestamp(frame, dot="."):
    seconds, milli = divmod(ms(frame), 1000)
    minutes, sec = divmod(seconds, 60)
    hour, minute = divmod(minutes, 60)
    return f"{hour:02}:{minute:02}:{sec:02}{dot}{milli:03}"


def wave_data(cue):
    with wave.open(str(VOICE / cue["file"]), "rb") as source:
        if (source.getnchannels(), source.getsampwidth(), source.getframerate(), source.getnframes()) != \
                (1, 2, RATE, cue["samples"]):
            raise ValueError(f"Check the voice file for {cue['text']}")
        return source.readframes(cue["samples"])


def stem(sections, dest):
    base = sections[0].start
    with wave.open(str(dest), "wb") as sink:
        sink.setparams((1, 2, RATE, 0, "NONE", "not compressed"))

        def pad(frame):
            gap = STEP * (frame - base) - sink.tell()
            if gap < 0:
                raise ValueError(f"Voice overlap at frame {frame}")
            sink.writeframesraw(b"\0\0" * gap)

        for s in sections:
            for q in s.cues:
                pad(q["start"])
                sink.writeframesraw(wave_data(q))
        pad(sections[-1].end)


def master(source, target, length):
    """Measure the whole programme, then match loudness without a hard clip."""
    # The renderer is native 24 kHz mono. Keep a 48 kHz mix for AAC.
    cmd = ["ffmpeg", "-v", "info", "-nostdin", "-hide_banner", "-nostats", "-y", "-i", str(source)]
    norm = "loudnorm=I=-17:TP=-1.8:LRA=9:print_format=json"
    result = sp.run([*cmd, "-af", norm, "-f", "null", "-"], capture_output=True, text=True, check=True)
    values = json.loads(result.stderr[result.stderr.rindex("{"):result.stderr.rindex("}")+1])
    settings = dict(measured_I="input_i", measured_LRA="input_lra", measured_TP="input_tp",
                    measured_thresh="input_thresh", offset="target_offset")
    measured = "".join(f":{key}={values[value]}" for key, value in settings.items())
    samples = length * 48000 // FPS
    filt = norm + measured + f":linear=true,aresample=48000,apad=whole_len={samples},atrim=end_sample={samples}"
    sp.run([*cmd, "-loglevel", "error", "-af", filt, "-c:a", "pcm_s16le", str(target)], check=True)
    with wave.open(str(target), "rb") as audio:
        if audio.getnframes() != samples:
            raise ValueError("Unexpected mix length")


def penalty(before, after):
    """Prefer a sentence or phrase boundary. Preserve units, names and IDs."""
    if before in ("×", "M3", "M2", "motor", "ID", "Step") or after in ("×", "mm", "V", "B."):
        return 50
    if before.endswith((".", "?", "!")):
        return -2.5
    if before.endswith(","):
        return -1.2
    if before.lower() in ("a", "an", "the", "and", "or", "to", "one", "both", "for", "with", "of",
                          "at", "each", "your", "its", "other", "into", "in", "that"):
        return 4
    if after.lower() in ("and", "or", "then", "with", "on", "for", "from", "before", "after", "if"):
        return -.5
    return 0


def split_caption(text):
    """Find the shortest balanced sequence of one- or two-line cards."""
    words = text.split()
    n = len(words)

    @lru_cache(None)
    def block(a, b):
        line = " ".join(words[a:b])
        if len(line) <= LINE:
            return (0, line)
        best = (math.inf, "")
        for i in range(a+1, b):
            left, right = " ".join(words[a:i]), " ".join(words[i:b])
            if max(len(left), len(right)) > LINE:
                continue
            score = ((len(left) - len(right)) / 13) ** 2 + penalty(words[i-1], words[i])
            best = min(best, (score, left + "\n" + right))
        return best

    @lru_cache(None)
    def choose(a):
        if a == n:
            return 0, []
        best = (math.inf, [])
        for b in range(a+1, n+1):
            score, output = block(a, b)
            if not output:
                continue
            remaining, rest = choose(b)
            score += (len(output) - 61) ** 2 / 115 + 30 + remaining
            if b < n:
                score += 2 * penalty(words[b-1], words[b])
            if score < best[0]:
                best = score, [output, *rest]
        return best

    result = choose(0)[1]
    if " ".join(" ".join(result).split()) != " ".join(words):
        raise ValueError(text)
    return result


def split_times(q, cards):
    # Multiple captions in one recording use the actual low-energy gap near
    # each phrase boundary, never the timing of a separately synthesised take.
    if len(cards) == 1:
        return [q["start"], q["end"]]
    signal = np.frombuffer(wave_data(q), "<i2").astype(np.float32)
    energies = np.array([np.mean(signal[i:i+STEP] ** 2) for i in range(0, len(signal), STEP)])
    db = 10 * np.log10(np.maximum(energies, 1))
    limits = [0]
    costs = [len(re.sub(r"\s", "", card)) for card in cards]
    for i in range(1, len(cards)):
        ideal = len(db) * sum(costs[:i]) / sum(costs)
        lo = max(limits[-1] + FPS, int(ideal - .50 * FPS))
        hi = min(len(db) - (len(cards)-i) * FPS, int(ideal + .50 * FPS))
        if hi < lo:
            raise ValueError(q["text"])
        limits.append(min(range(lo, hi+1), key=lambda a: float(db[a]) + .21 * (a-ideal)**2))
    return [q["start"] + i for i in limits] + [q["end"]]


def captions(sections):
    base = sections[0].start
    result = []
    for s in sections:
        for q in s.cues:
            blocks = split_caption(q["text"])
            bounds = split_times(q, blocks)
            for text, a, b in zip(blocks, bounds, bounds[1:]):
                result.append((a - base, b - base, text))
    for i, (start, end, text) in enumerate(result):
        prev = result[i-1][1] if i else 0
        nxt = result[i+1][0] if i+1 < len(result) else sections[-1].end - base
        spare = min(5, max(0, start-prev-1))
        start -= spare
        end = min(nxt, max(end + 6, start+FPS))
        result[i] = start, end, text
        if not prev <= start < end or len(text.splitlines()) > 2 or max(map(len, text.splitlines())) > LINE:
            raise ValueError((start, end, text))
    return result


def write_tracks(sections, prefix):
    subs = captions(sections)
    for ext, sep, header in [("vtt", ".", "WEBVTT\n\n"), ("srt", ",", "")]:
        rows = []
        for i, (a, b, text) in enumerate(subs, 1):
            num = f"{i}\n" if ext == "srt" else ""
            rows.append(num + f"{timestamp(a, sep)} --> {timestamp(b, sep)}\n{text}\n")
        prefix.with_suffix("." + ext).write_text(header + "\n".join(rows), encoding="utf-8")

    base = sections[0].start
    chapters = [(s.start - base, s.step["chapter"]) for i, s in enumerate(sections) if i == 0 or not s.step["chapterStep"]]
    prefix.with_suffix(".chapters.txt").write_text("".join(
        f"{pos // FPS // 60}:{pos // FPS % 60:02d} {title}\n" for pos, title in chapters), encoding="utf-8")
    return chapters


def metadata(path, film, sections, chapters):
    data = [";FFMETADATA1", "title=XLeRobot 0.4.0 · " + film["label"], "artist=Lennart Rudolph",
            "comment=Unofficial two-wheel assembly guide. Synthetic English narration. See NOTICE for credits."]
    ends = [p for p, _ in chapters[1:]] + [sections[-1].end - sections[0].start]
    for (start, name), end in zip(chapters, ends):
        # Use the actual frame time base rather than the rounded text times.
        title = re.sub(r"([=;#\\])", r"\\\1", name)
        data.extend(["[CHAPTER]", f"TIMEBASE=1/{FPS}", f"START={start}", f"END={end}", "title=" + title])
    path.write_text("\n".join(data) + "\n", encoding="utf-8")
