#!/usr/bin/env python3
"""
Bundles the modular 《人體白海豹部隊 Body SEALs》 web game into a single
100% self-contained offline HTML file (`dist/body-seals-classroom-game.html`).
All CSS, JS, and WebP assets are embedded inline with zero external requests.
"""

import base64
import json
import os
import re

ROOT = "/home/antigravity/body-seals-game"
ASSETS_DIR = os.path.join(ROOT, "assets")
DIST_DIR = os.path.join(ROOT, "dist")
OUT_HTML = os.path.join(DIST_DIR, "body-seals-classroom-game.html")


def read_text(rel_path):
    with open(os.path.join(ROOT, rel_path), "r", encoding="utf-8") as f:
        return f.read()


def main():
    os.makedirs(DIST_DIR, exist_ok=True)

    html = read_text("index.html")
    css = read_text("styles.css")
    chapters_js = read_text("data/chapters.js")
    audio_js = read_text("audio.js")
    game_js = read_text("game.js")

    inline_assets = {}
    for fname in sorted(os.listdir(ASSETS_DIR)):
        if not fname.endswith(".webp"):
            continue
        fpath = os.path.join(ASSETS_DIR, fname)
        with open(fpath, "rb") as f:
            b64 = base64.b64encode(f.read()).decode("ascii")
        inline_assets[f"assets/{fname}"] = f"data:image/webp;base64,{b64}"

    # Strip preload tags since all assets are inlined below
    html = re.sub(
        r"<!-- PRELOAD_ASSETS_START -->.*?<!-- PRELOAD_ASSETS_END -->\s*",
        "",
        html,
        flags=re.DOTALL,
    )

    # Replace external stylesheet with inline <style>
    html = html.replace(
        '<link rel="stylesheet" href="styles.css" />',
        f"<style>\n{css}\n</style>",
    )

    # Rewrite static HTML <img src="assets/..."> to data-inline-src so assets are stored once in INLINE_ASSETS
    blank_gif = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"

    def replace_img_src(match):
        rel = match.group(1)
        return f'data-inline-src="{rel}" src="{blank_gif}"'

    html = re.sub(r'src="(assets/[^"]+\.webp)"', replace_img_src, html)

    # Replace external script tags with inline scripts + window.INLINE_ASSETS
    assets_script = f"<script>\nwindow.INLINE_ASSETS = {json.dumps(inline_assets, ensure_ascii=True)};\n</script>"
    scripts_block = "\n".join(
        [
            assets_script,
            f"<script>\n{chapters_js}\n</script>",
            f"<script>\n{audio_js}\n</script>",
            f"<script>\n{game_js}\n</script>",
        ]
    )

    target_scripts = (
        '<script src="data/chapters.js"></script>\n'
        '  <script src="audio.js"></script>\n'
        '  <script src="game.js"></script>'
    )
    if target_scripts not in html:
        raise RuntimeError("Could not find target <script> block in index.html")
    html = html.replace(target_scripts, scripts_block)

    with open(OUT_HTML, "w", encoding="utf-8") as f:
        f.write(html)

    size_bytes = os.path.getsize(OUT_HTML)
    print(f"Bundled {len(inline_assets)} WebP assets into {OUT_HTML}")
    print(f"Standalone file size: {size_bytes:,} bytes ({size_bytes / (1024 * 1024):.2f} MB)")


if __name__ == "__main__":
    main()
