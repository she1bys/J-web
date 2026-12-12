#!/usr/bin/env python3
"""
Turn the pictures in every games/*/store/ folder into WebP at the sizes the launcher shows them,
so the store and the home screen load quickly:

    name.webp        1280 px wide (the big tile, a game's page, the screenshot viewer)
    name.small.webp   640 px wide (tiles and thumbnails)

The original .jpg / .png is replaced, and store/manifest.json is updated to the .webp names.
Run it after adding or changing a cover or screenshot (needs Pillow: pip install pillow):

    python3 scripts/store-images.py
"""
import json
import pathlib

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
SIZES = (("", 1280, 80), (".small", 640, 76))


def convert(src: pathlib.Path) -> str:
    im = Image.open(src).convert("RGB")
    for suffix, width, quality in SIZES:
        out = im if im.width <= width else im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
        out.save(src.with_name(src.stem + suffix + ".webp"), "WEBP", quality=quality, method=6)
    src.unlink()
    return src.stem + ".webp"


for store in sorted(ROOT.glob("games/*/store")):
    renamed = {}
    for src in sorted([*store.glob("*.jpg"), *store.glob("*.jpeg"), *store.glob("*.png")]):
        renamed[src.name] = convert(src)
        print(f"{store.parent.name}: {src.name} -> {renamed[src.name]}")
    manifest = store / "manifest.json"
    if renamed and manifest.exists():
        text = manifest.read_text()
        for old, new in renamed.items():
            text = text.replace(f'"{old}"', f'"{new}"')
        manifest.write_text(text)
