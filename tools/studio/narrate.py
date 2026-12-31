"""Render the optional local English voice track, one caption cue at a time."""
import argparse
import hashlib
import json
import os
import re
from pathlib import Path

import numpy as np
import soundfile as sf

VOICE = "af_heart"
SPEED = 0.99
RATE = 24000
MODELS = {
    "kokoro-v1.0.onnx": "beb0d1848dee9a49da392cc3df26958d46cfa35d321edf434f52949153f0df3a",
    "voices-v1.0.bin": "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d",
}
DIGITS = "zero one two three four five six seven eight nine ten".split()
WORDS = {
    "XLeRobot": "Ex Lee Robot",
    "0.4.0": "zero point four point zero",
    "SO-101": "S O one oh one",
    "RÅSKOG": "raw skoog",
    "Waveshare": "Wave Share",
    "Feetech": "Fee Tech",
    "30 × 37 × 4 mm": "thirty by thirty seven by four millimeter",
    "127 mm": "one hundred and twenty seven millimeter",
    "2.5 mm": "two point five millimeter",
    "35.6 mm": "thirty five point six millimeters",
    "33.6 mm": "thirty three point six millimeters",
    "3-pin": "three pin",
    "M2×6": "M two by six millimeter",
    "M3×6": "M three by six millimeter",
    "M3×8": "M three by eight millimeter",
    "7.4 V motor": "seven point four volt motor",
    "12 V servos": "twelve volt servos",
    "12 V": "twelve volts",
    "USB-C": "U S B type C",
    "USB": "U S B",
    "RGB": "R G B",
    "DC": "D C",
    "IDs": "I Dees",
    "ID": "I D",
    "CAD": "cad",
    "’": "'",
}


def spoken(text):
    for key, value in WORDS.items():
        text = text.replace(key, value)
    text = re.sub(r"\b([MLRHW])(\d{1,2})\b", lambda m: m[1] + " " + DIGITS[int(m[2])], text)
    text = re.sub(r"(\d)–(\d)", r"\1 through \2", text)
    text = re.sub(r"\b(\d{1,2})\b", lambda m: DIGITS[int(m[1])], text)
    if re.search(r"[\d×]", text):
        raise ValueError(f"Add a spoken form for {text}")
    return text


def sentences(line):
    cues = []
    for t in re.split(r"(?<=[.?!])\s+", line):
        if cues and (len(t) < 26 or len(cues[-1]) < 25) and len(cues[-1]) + len(t) <= 81:
            cues[-1] += " " + t
        else:
            cues.append(t)
    return cues


def init(path):
    import onnxruntime as rt
    from kokoro_onnx import Kokoro

    rt.disable_telemetry_events()
    for model, digest in MODELS.items():
        if hashlib.sha256((path / model).read_bytes()).hexdigest() != digest:
            raise ValueError("Unexpected model file " + model)
    options = rt.SessionOptions()
    options.intra_op_num_threads = int(os.getenv("VOICE_THREADS", "3"))
    options.inter_op_num_threads = 1
    session = rt.InferenceSession(str(path / "kokoro-v1.0.onnx"), options, providers=["CPUExecutionProvider"])
    return Kokoro.from_session(session, str(path / "voices-v1.0.bin"))


def take(model, text):
    wave, rate = model.create(text, voice=VOICE, speed=SPEED, lang="en-us")
    if rate != RATE or not np.isfinite(wave).all():
        raise ValueError(text)
    active = np.flatnonzero(abs(wave) > 0.002)
    if len(active) < RATE / 14:
        raise ValueError("Empty take " + text)
    wave = wave[max(0, active[0] - 1250):active[-1] + 2100].copy()
    # Gentle levelling with transient headroom. Taper only the outer 4 ms.
    rms = np.sqrt(np.mean(np.square(wave)))
    wave *= min(0.079 / rms, 0.785 / abs(wave).max())
    wave[:96] *= np.linspace(0, 1, 96)
    wave[-96:] *= np.linspace(1, 0, 96)
    return wave


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--script", type=Path, default=Path("build/studio/script.json"))
    parser.add_argument("--models", type=Path, default=Path("build/narration"))
    parser.add_argument("--out", type=Path, default=Path("build/studio/voice"))
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    lines = []
    for film in json.loads(args.script.read_text())["productions"].values():
        for step in film["steps"]:
            for line in step["lines"]:
                if line not in lines:
                    lines.append(line)
    model, index = None, {}
    for i, line in enumerate(lines):
        index[line] = []
        for cue in sentences(line):
            text = spoken(cue)
            name = hashlib.sha256(f"{VOICE}, {SPEED}, {text}".encode()).hexdigest()[:20] + ".wav"
            dest = args.out / name
            if not args.check and not dest.exists():
                if model is None:
                    model = init(args.models)
                audio = take(model, text)
                temp = dest.with_suffix(".tmp.wav")
                sf.write(temp, audio, RATE, subtype="PCM_16")
                temp.replace(dest)
            info = sf.info(dest) if dest.exists() else None
            index[line].append(dict(text=cue, say=text, file=name, samples=info.frames if info else 0))
        print(f"{i + 1}/{len(lines)} {line[:68]}", flush=True)
    if not args.check:
        temp = args.out / "index.tmp.json"
        temp.write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n")
        temp.replace(args.out / "index.json")
    if args.check:
        print("Speech substitutions complete.")


if __name__ == "__main__":
    main()
