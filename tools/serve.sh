#!/bin/sh
# ES modules and fetch() need HTTP. This server also supports seeking in the films.
exec python3 "$(dirname "$0")/serve.py" "${1:-8080}"
