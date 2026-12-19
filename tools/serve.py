#!/usr/bin/env python3
"""Serve the guide on loopback. Support seeking without downloading a whole film."""
from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import argparse
import os
import re


def byte_range(value, size):
    """Return an inclusive byte range, or None for unsupported range syntax."""
    match = re.fullmatch(r"bytes=(\d{0,20})-(\d{0,20})", value.strip())
    if not match or not any(match.groups()):
        return None
    a, b = match.groups()
    start = int(a) if a else max(0, size - int(b))
    end = min(int(b), size - 1) if a and b else size - 1
    if not (0 <= start <= end < size):
        raise ValueError
    return start, end


class GuideHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript",
        ".woff2": "font/woff2", ".vtt": "text/vtt", ".mp4": "video/mp4",
    }

    def send_head(self):
        self.remaining = None
        path = Path(self.translate_path(self.path))
        if path.suffix.lower() != ".mp4" or not path.is_file():
            return super().send_head()
        try:
            f = path.open("rb")
        except OSError:
            self.send_error(HTTPStatus.NOT_FOUND)
            return None
        stat = os.fstat(f.fileno())
        size = stat.st_size
        modified = self.date_time_string(stat.st_mtime)
        value = self.headers.get("Range", "") if self.headers.get("If-Range", modified) == modified else ""
        try:
            span = byte_range(value, size)
        except ValueError:
            f.close()
            self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
            self.send_header("Content-Range", f"bytes */{size}")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return None
        if span:
            start, end = span
            f.seek(start)
            self.remaining = end - start + 1
            self.send_response(HTTPStatus.PARTIAL_CONTENT)
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        else:
            self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "video/mp4")
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(self.remaining or size))
        self.send_header("Last-Modified", modified)
        self.end_headers()
        return f

    def copyfile(self, source, outputfile):
        if self.remaining is None:
            return super().copyfile(source, outputfile)
        try:
            while self.remaining > 0:
                data = source.read(min(self.remaining, 128 * 1024))
                if not data:
                    break
                outputfile.write(data)
                self.remaining -= len(data)
        except (ConnectionResetError, BrokenPipeError):
            pass  # The player sought elsewhere.


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("port", type=int, default=8080, nargs="?")
    handler = partial(GuideHandler, directory=str(Path(__file__).resolve().parents[1]))
    with ThreadingHTTPServer(("127.0.0.1", parser.parse_args().port), handler) as server:
        print(f"Open http://127.0.0.1:{server.server_port}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
