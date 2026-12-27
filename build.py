#!/usr/bin/env python3
"""Build the static site into dist/.

- Copies src/ into dist/
- Copies every image in images/ into dist/images/
- Writes dist/templates.json, a list of {"name", "file"} entries where the name
  is derived from the filename: "distracted-boyfriend.jpg" -> "Distracted Boyfriend"
"""
import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
IMAGES = ROOT / "images"
DIST = ROOT / "dist"

IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".bmp", ".svg"}


def display_name(filename: str) -> str:
    """'distracted-boyfriend.jpg' -> 'Distracted Boyfriend'."""
    words = re.split(r"[-_\s]+", Path(filename).stem)
    return " ".join(w[:1].upper() + w[1:] for w in words if w)


def main() -> int:
    if DIST.exists():
        shutil.rmtree(DIST)
    shutil.copytree(SRC, DIST)
    out_images = DIST / "images"
    out_images.mkdir(exist_ok=True)

    templates = []
    if IMAGES.is_dir():
        files = [p for p in IMAGES.iterdir() if p.is_file() and p.suffix.lower() in IMAGE_EXTS]
        for p in sorted(files, key=lambda p: display_name(p.name).lower()):
            shutil.copy2(p, out_images / p.name)
            templates.append({"name": display_name(p.name), "file": p.name})

    (DIST / "templates.json").write_text(json.dumps(templates, indent=2) + "\n", encoding="utf-8")
    (DIST / ".nojekyll").touch()

    print(f"Built {DIST.relative_to(ROOT)}/ with {len(templates)} template(s):")
    for t in templates:
        print(f"  {t['file']} -> {t['name']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
