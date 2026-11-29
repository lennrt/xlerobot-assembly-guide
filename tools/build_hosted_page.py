#!/usr/bin/env python3
"""Build a single-file page for hosts that wrap a page in their own <html>/<head>/<body>.

Takes index.html, keeps what sits between the "page:" markers, inlines src/app.css and
writes the result, plus a JSON map of the supporting files (modules, meshes) to publish
beside it. Such hosts often serve only a fixed list of file types, so the binary mesh pack
is re-encoded as base64 text; src/engine/assets.js falls back to it when meshes.bin is absent.

usage: build_hosted_page.py OUT_DIR [--head-extra '<meta ...>']
"""
import base64
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SUPPORT_DIRS = ["src", "tutorial", "vendor", "assets"]
SKIP = {"app.css"}


def main(out_dir, head_extra=""):
    html = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
    head = re.search(r"<!-- page:begin -->(.*?)<!-- page:head-end -->", html, re.S).group(1)
    body = re.search(r"<!-- page:body -->(.*?)<!-- page:end -->", html, re.S).group(1)
    css = open(os.path.join(ROOT, "src", "app.css"), encoding="utf-8").read()
    head = re.sub(r'<link rel="stylesheet" href="src/app\.css"[^>]*>', "<style>\n" + css + "</style>", head)
    os.makedirs(out_dir, exist_ok=True)
    page = os.path.join(out_dir, "xlerobot-assembly.html")
    with open(page, "w", encoding="utf-8") as fh:
        fh.write(head.strip() + "\n" + (head_extra + "\n" if head_extra else "") + body.strip() + "\n")
    files = {}
    for d in SUPPORT_DIRS:
        for base, _, names in os.walk(os.path.join(ROOT, d)):
            for n in sorted(names):
                if n in SKIP or n.startswith("."):
                    continue
                full = os.path.join(base, n)
                rel = os.path.relpath(full, ROOT).replace(os.sep, "/")
                if n.endswith(".bin"):
                    # binary files are not a served type on such hosts: ship the pack as base64 text
                    txt = os.path.join(out_dir, n[:-4] + ".b64.txt")
                    with open(full, "rb") as src, open(txt, "w", encoding="ascii") as dst:
                        dst.write(base64.b64encode(src.read()).decode("ascii"))
                    files[rel[:-4] + ".b64.txt"] = txt
                else:
                    files[rel] = full
    with open(os.path.join(out_dir, "files.json"), "w", encoding="utf-8") as fh:
        json.dump(files, fh, indent=1)
    size = sum(os.path.getsize(v) for v in files.values())
    print("page: %s (%d bytes)\nsupporting files: %d (%.2f MB)" % (page, os.path.getsize(page), len(files), size / 1e6))


if __name__ == "__main__":
    args = sys.argv[1:]
    extra = ""
    if "--head-extra" in args:
        i = args.index("--head-extra")
        extra = args[i + 1]
        del args[i:i + 2]
    main(args[0] if args else "dist", extra)
