#!/bin/sh
# Serve the tutorial on http://127.0.0.1:8080/ (loopback only). ES modules and fetch() do not
# work from file://, so the page needs a web server; any static server will do.
cd "$(dirname "$0")/.." && exec python3 -m http.server "${1:-8080}" --bind 127.0.0.1
