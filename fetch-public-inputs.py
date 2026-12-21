"""Download public, unauthenticated Battle SDK inputs. Does not execute them."""
from pathlib import Path
import hashlib
import json
import urllib.request

DEST = Path(__file__).resolve().parent / "vendor-current"
SOURCES = {
    "api-index.json": "api",
    "controller-api.md": "docs/controller-api.md",
    "llms.txt": "llms.txt",
    "arena-sim.mjs": "sdk/arena-sim.mjs",
    "local-test.mjs": "sdk/local-test.mjs",
    "rules-live.json": "api/rules",
    "house-starter.js": "starters/controller.js",
}

def main():
    DEST.mkdir(exist_ok=True)
    manifest = []
    for filename, path in SOURCES.items():
        url = "https://api.battle.training/" + path
        with urllib.request.urlopen(url, timeout=20) as response:
            data = response.read()
        (DEST / filename).write_bytes(data)
        manifest.append({"file": filename, "url": url,
                         "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()})
    (DEST / "download-manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print("Downloaded public inputs only. Inspect them before running the local harness.")

if __name__ == "__main__":
    main()
