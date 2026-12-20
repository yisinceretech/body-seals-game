#!/usr/bin/env python3
"""
Processes generated v2.0 storyboard illustrations & 8-item 3D icon sheet into
lightweight static WebP assets under `/home/antigravity/body-seals-game/assets/`.
Reuses edge-flood alpha matting and produces a checkerboard QA sheet.
"""

from collections import deque
import glob
import os
from PIL import Image, ImageDraw

ARTIFACT_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/aea132a6-e254-4e6f-8fe4-dc8cd59114dd"
OUT_DIR = "/home/antigravity/body-seals-game/assets"
QA_PATH = "/tmp/seals_book/v2_qa_sheet.png"


def find_latest_generated(prefix):
    matches = sorted(glob.glob(os.path.join(ARTIFACT_DIR, f"{prefix}*.jpg")))
    if not matches:
        matches = sorted(glob.glob(os.path.join(ARTIFACT_DIR, f"{prefix}*.png")))
    if not matches:
        raise FileNotFoundError(f"Generated image not found for prefix: {prefix}")
    return matches[-1]


def resize_max(im, max_w, max_h=None):
    w, h = im.size
    if max_h is None:
        if w <= max_w:
            return im
        scale = max_w / float(w)
    else:
        scale = min(max_w / float(w), max_h / float(h), 1.0)
    nw = max(1, int(round(w * scale)))
    nh = max(1, int(round(h * scale)))
    return im.resize((nw, nh), Image.Resampling.LANCZOS)


def crop_pct(im, x0, y0, x1, y1):
    w, h = im.size
    return im.crop((
        int(round(w * x0)),
        int(round(h * y0)),
        int(round(w * x1)),
        int(round(h * y1)),
    ))


def is_near_white(r, g, b, threshold=240, max_chroma=20):
    return r >= threshold and g >= threshold and b >= threshold and (max(r, g, b) - min(r, g, b)) <= max_chroma


def remove_white_bg_edge_flood(im, threshold=240, max_chroma=20, trim_pad=6):
    rgba = im.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    visited = bytearray(w * h)
    bg_mask = bytearray(w * h)
    q = deque()

    def try_seed(x, y):
        if 0 <= x < w and 0 <= y < h:
            idx = y * w + x
            if not visited[idx]:
                r, g, b, _ = px[x, y]
                if is_near_white(r, g, b, threshold, max_chroma):
                    visited[idx] = 1
                    bg_mask[idx] = 1
                    q.append((x, y))

    for x in range(w):
        try_seed(x, 0)
        try_seed(x, h - 1)
    for y in range(h):
        try_seed(0, y)
        try_seed(w - 1, y)

    while q:
        cx, cy = q.popleft()
        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                nidx = ny * w + nx
                if not visited[nidx]:
                    visited[nidx] = 1
                    r, g, b, _ = px[nx, ny]
                    if is_near_white(r, g, b, threshold, max_chroma):
                        bg_mask[nidx] = 1
                        q.append((nx, ny))

    alpha = Image.new("L", (w, h), 255)
    apx = alpha.load()

    # Clean boundary feathering
    for y in range(h):
        for x in range(w):
            if bg_mask[y * w + x]:
                apx[x, y] = 0
            else:
                adj_bg = 0
                for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                    if 0 <= nx < w and 0 <= ny < h and bg_mask[ny * w + nx]:
                        adj_bg += 1
                if adj_bg > 0:
                    r, g, b, _ = px[x, y]
                    lum = (r + g + b) / 3.0
                    chroma = max(r, g, b) - min(r, g, b)
                    if lum > 220 and chroma < 24:
                        apx[x, y] = max(0, int(255 * (1.0 - (lum - 205) / 55.0)))

    rgba.putalpha(alpha)
    bbox = rgba.getbbox()
    if bbox:
        rgba = rgba.crop((
            max(0, bbox[0] - trim_pad),
            max(0, bbox[1] - trim_pad),
            min(w, bbox[2] + trim_pad),
            min(h, bbox[3] + trim_pad),
        ))
    return rgba


def fit_square(rgba_im, size=280, padding=14):
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    inner = size - padding * 2
    im = rgba_im.copy()
    im.thumbnail((inner, inner), Image.Resampling.LANCZOS)
    ox = (size - im.width) // 2
    oy = (size - im.height) // 2
    canvas.alpha_composite(im, (ox, oy))
    return canvas


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(os.path.dirname(QA_PATH), exist_ok=True)

    # 1. Process 9 16:9 scenes -> max 1280px WebP
    scene_map = {
        "v2_s6_dixi_slide": "scene_s6_dixi_slide.webp",
        "v2_s7_lymph_dock": "scene_s7_lymph_dock.webp",
        "v2_s8_drb_antibody": "scene_s8_drb_antibody.webp",
        "v2_s9_crisis_wave": "scene_s9_crisis_wave.webp",
        "v2_s10_airdrop_crates": "scene_s10_airdrop_crates.webp",
        "v2_s11_powerup_quad": "scene_s11_powerup_quad.webp",
        "v2_s12_counterattack": "scene_s12_counterattack.webp",
        "v2_s13_highfive": "scene_s13_highfive.webp",
        "v2_s15_bigboss_salute": "scene_s15_bigboss_salute.webp",
    }
    scene_bytes = 0
    for prefix, out_name in scene_map.items():
        src_path = find_latest_generated(prefix)
        im = Image.open(src_path).convert("RGB")
        im = resize_max(im, 1280)
        dst_path = os.path.join(OUT_DIR, out_name)
        im.save(dst_path, "WEBP", quality=80, method=6)
        sz = os.path.getsize(dst_path)
        scene_bytes += sz
        print(f"Saved {out_name}: {im.size[0]}x{im.size[1]}, {sz:,} bytes")

    # 2. Process 2x4 food/care sheet -> 280x280 transparent WebP
    sheet = Image.open(find_latest_generated("v2_items_sheet")).convert("RGB")
    item_specs = [
        ("food_guava.webp", (0.01, 0.02, 0.24, 0.49), 238, 22),
        ("food_salmon.webp", (0.26, 0.02, 0.49, 0.49), 238, 22),
        ("food_walnut.webp", (0.51, 0.02, 0.74, 0.49), 238, 22),
        ("food_tofu.webp", (0.76, 0.02, 0.99, 0.49), 247, 10),
        ("food_eggyolk.webp", (0.01, 0.51, 0.24, 0.98), 247, 10),
        ("icon_plate.webp", (0.26, 0.51, 0.49, 0.98), 240, 20),
        ("icon_water.webp", (0.51, 0.51, 0.74, 0.98), 244, 14),
        ("icon_sleep.webp", (0.76, 0.51, 0.99, 0.98), 247, 10),
    ]

    qa_items = []
    icon_bytes = 0
    for fname, box, thresh, chroma in item_specs:
        cell = crop_pct(sheet, *box)
        cut = remove_white_bg_edge_flood(cell, threshold=thresh, max_chroma=chroma, trim_pad=4)
        final_im = fit_square(cut, size=280, padding=14)
        dst_path = os.path.join(OUT_DIR, fname)
        final_im.save(dst_path, "WEBP", quality=86, method=6)
        sz = os.path.getsize(dst_path)
        icon_bytes += sz
        qa_items.append((fname.replace(".webp", ""), final_im))
        print(f"Saved {fname}: {final_im.size[0]}x{final_im.size[1]}, {sz:,} bytes")

    # 3. Build checkerboard QA sheet
    cols, cell_w, cell_h = 4, 240, 240
    rows = 2
    qa = Image.new("RGBA", (cols * cell_w, rows * cell_h), (60, 75, 95, 255))
    qdraw = ImageDraw.Draw(qa)
    for y in range(0, rows * cell_h, 20):
        for x in range(0, cols * cell_w, 20):
            if ((x // 20) + (y // 20)) % 2 == 0:
                qdraw.rectangle([x, y, x + 19, y + 19], fill=(92, 108, 128, 255))

    for idx, (label, sp) in enumerate(qa_items):
        r, c = divmod(idx, cols)
        ox, oy = c * cell_w, r * cell_h
        thumb = sp.copy()
        thumb.thumbnail((cell_w - 16, cell_h - 32), Image.Resampling.LANCZOS)
        qa.alpha_composite(thumb, (ox + (cell_w - thumb.width) // 2, oy + 6))
        qdraw.rectangle([ox, oy + cell_h - 26, ox + cell_w, oy + cell_h], fill=(15, 23, 42, 225))
        qdraw.text((ox + 10, oy + cell_h - 19), label, fill=(248, 250, 252, 255))

    qa.convert("RGB").save(QA_PATH)
    print(f"Total v2 assets size: {(scene_bytes + icon_bytes) / 1024:.1f} KB (scenes={scene_bytes/1024:.1f} KB, icons={icon_bytes/1024:.1f} KB)")
    print(f"QA sheet saved to {QA_PATH}")


if __name__ == "__main__":
    main()
