#!/usr/bin/env python3
"""Confirm that Ollama is running and the requested model is installed."""

import json
import os
import sys
from urllib.error import URLError
from urllib.request import urlopen


base_url = os.getenv("ORESOLVE_OLLAMA_BASE_URL", "http://127.0.0.1:11434/v1")
model = os.getenv("ORESOLVE_OLLAMA_MODEL", "llama3.2")
tags_url = f"{base_url.removesuffix('/v1')}/api/tags"

try:
    with urlopen(tags_url, timeout=5) as response:  # nosec B310: local Ollama only
        payload = json.load(response)
except URLError as exc:
    print(f"Ollama is not reachable at {tags_url}: {exc}", file=sys.stderr)
    print("Start it with `ollama serve`, then run `ollama pull llama3.2`.", file=sys.stderr)
    raise SystemExit(1) from exc

models = {entry.get("name", "") for entry in payload.get("models", [])}
if model not in models and not any(name.startswith(f"{model}:") for name in models):
    print(f"Ollama is running, but model '{model}' is not installed.", file=sys.stderr)
    print(f"Install it with: ollama pull {model}", file=sys.stderr)
    raise SystemExit(1)

print(f"Ollama is ready at {base_url} with model '{model}'.")
