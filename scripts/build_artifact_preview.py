#!/usr/bin/env python3
"""
Builds a lightweight self-contained HTML artifact copy of 《人體白海豹部隊 Body SEALs》 v2.0.0
optimized for instant in-app artifact preview.
Leaves source files and the high-resolution `dist/body-seals-classroom-game.html` untouched.
"""

import base64
import io
import os
import re
import json
from PIL import Image

ROOT = "/home/antigravity/body-seals-game"
ASSETS_DIR = os.path.join(ROOT, "assets")
OUT_ARTIFACT = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/aea132a6-e254-4e6f-8fe4-dc8cd59114dd/body_seals_v2_playable.html"

MAX_WIDTH = 840
LARGE_WEBP_QUALITY = 72
SMALL_WEBP_QUALITY = 78


def read_text(rel_path):
    with open(os.path.join(ROOT, rel_path), "r", encoding="utf-8") as f:
        return f.read()


def compress_webp_to_data_uri(fpath):
    with Image.open(fpath) as im:
        has_alpha = im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info)
        w, h = im.size
        resized = False
        if w > MAX_WIDTH:
            scale = MAX_WIDTH / float(w)
            new_h = max(1, int(round(h * scale)))
            im = im.resize((MAX_WIDTH, new_h), Image.Resampling.LANCZOS)
            resized = True
        buf = io.BytesIO()
        if has_alpha:
            out_im = im.convert("RGBA")
            out_im.save(buf, format="WEBP", quality=LARGE_WEBP_QUALITY if resized else SMALL_WEBP_QUALITY, method=6)
        else:
            out_im = im.convert("RGB")
            out_im.save(buf, format="WEBP", quality=LARGE_WEBP_QUALITY if resized else SMALL_WEBP_QUALITY, method=6)
        raw_bytes = buf.getvalue()
        # Keep original bytes if re-encoding was not smaller and no resize occurred
        if not resized:
            orig_bytes = open(fpath, "rb").read()
            if len(orig_bytes) < len(raw_bytes):
                raw_bytes = orig_bytes
    b64 = base64.b64encode(raw_bytes).decode("ascii")
    return f"data:image/webp;base64,{b64}", len(raw_bytes)


def main():
    html = read_text("index.html")
    css = read_text("styles.css")
    chapters_js = read_text("data/chapters.js")
    audio_js = read_text("audio.js")
    game_js = read_text("game.js")

    inline_assets = {}
    total_img_bytes = 0
    for fname in sorted(os.listdir(ASSETS_DIR)):
        if not fname.endswith(".webp"):
            continue
        fpath = os.path.join(ASSETS_DIR, fname)
        uri, sz = compress_webp_to_data_uri(fpath)
        inline_assets[f"assets/{fname}"] = uri
        total_img_bytes += sz

    # Strip preload tags since assets are inlined below
    html = re.sub(
        r"<!-- PRELOAD_ASSETS_START -->.*?<!-- PRELOAD_ASSETS_END -->\s*",
        "",
        html,
        flags=re.DOTALL,
    )

    # Remove strict CSP meta ONLY in the artifact preview copy so host preview frame scripts/styles aren't blocked
    html = re.sub(
        r'\s*<meta\s+http-equiv="Content-Security-Policy"[^>]*/>\s*',
        "\n",
        html,
        flags=re.IGNORECASE,
    )

    # Inline stylesheet
    target_css = '<link rel="stylesheet" href="styles.css" />'
    if target_css not in html:
        raise RuntimeError("Could not find stylesheet link in index.html")
    html = html.replace(target_css, f"<style>\n{css}\n</style>")

    # Rewrite static <img src="assets/..."> to data-inline-src so bytes aren't duplicated
    blank_gif = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
    html = re.sub(
        r'src="(assets/[^"]+\.webp)"',
        lambda m: f'data-inline-src="{m.group(1)}" src="{blank_gif}"',
        html,
    )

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

    out_content = "<!-- ARTIFACT_PREVIEW_BUILD_PENDING -->\n" + html
    with open(OUT_ARTIFACT, "w", encoding="utf-8") as f:
        f.write(out_content)

    final_size = os.path.getsize(OUT_ARTIFACT)
    print(f"Inlined {len(inline_assets)} WebP assets (raw compressed: {total_img_bytes:,} bytes = {total_img_bytes/1024:.1f} KB)")
    print(f"Preview artifact written: {OUT_ARTIFACT}")
    print(f"Total HTML size: {final_size:,} bytes ({final_size/(1024*1024):.2f} MB)")


if __name__ == "__main__":
    main()
