#!/usr/bin/env python3
"""Write the list of firmware versions the web installer offers.

Usage:
  python tools/firmware_index.py DIR [--repository OWNER/NAME]

DIR has one folder per release tag, holding the files `tools/micromod.py package`
made for that release (micromod-<version>.json and micromod-<version>-engine.bin).
Every engine is checked against its manifest, then DIR/index.json is written with
the releases newest first. The Pages workflow runs this on the published site.
"""

import argparse
import hashlib
import json
import re
from pathlib import Path


def version_key(version: str) -> list[int]:
    return [int(part) if part.isdigit() else 0 for part in re.split(r"[.-]", version)]


def collect(root: Path) -> list[dict]:
    releases = []
    for tag_dir in sorted(d for d in root.iterdir() if d.is_dir()):
        for manifest_path in sorted(tag_dir.glob("micromod-*.json")):
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            if manifest.get("schema") != 1:
                print(f"Skipping {manifest_path}: unknown manifest schema")
                continue
            engine = tag_dir / manifest["engine"]["file"]
            if not engine.is_file():
                raise SystemExit(f"{manifest_path} names {engine.name}, which is missing")
            if hashlib.sha256(engine.read_bytes()).hexdigest() != manifest["engine"]["sha256"]:
                raise SystemExit(f"{engine} does not match the checksum in {manifest_path.name}")
            releases.append({"tag": tag_dir.name, "engine": f"{tag_dir.name}/{engine.name}", "manifest": manifest})
    releases.sort(key=lambda r: version_key(r["manifest"]["version"]), reverse=True)
    return releases


def main() -> None:
    parser = argparse.ArgumentParser(description="Write the firmware index for the web installer")
    parser.add_argument("dir", type=Path, help="folder with one subfolder per release tag")
    parser.add_argument("--repository", help="GitHub OWNER/NAME, used to link each release's notes")
    args = parser.parse_args()

    releases = collect(args.dir)
    index = {"schema": 1, "repository": args.repository, "releases": releases}
    out = args.dir / "index.json"
    out.write_text(json.dumps(index, indent=2) + "\n", encoding="utf-8")
    print(f"Indexed {len(releases)} release(s) in {out}")


if __name__ == "__main__":
    main()
