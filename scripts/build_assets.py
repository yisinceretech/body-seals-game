#!/usr/bin/env python3
"""
Asset pipeline for 《人體白海豹部隊 Body SEALs》 classroom interactive game.
Extracts/optimizes original Google Slides spreads, Slide 9 step panels, character
avatars, edge-flood-filled transparent Slide 8 cutouts, and generated 3D food icons.
Also renders a checkerboard QA contact sheet to visually inspect alpha edges.
"""

from collections import deque
import glob
import json
import os
import subprocess
import urllib.request
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance

PRESENTATION_ID = "1xWQHPqCNeQV4RqRGw-F0GszCyPDMfkXHt9Jg2yAXAdU"
RAW_DIR = "/tmp/seals_book/raw"
OUT_DIR = "/home/antigravity/body-seals-game/assets"
ARTIFACT_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/aea132a6-e254-4e6f-8fe4-dc8cd59114dd"
QA_PATH = "/tmp/seals_book/sprite_qa_sheet.png"


def ensure_raw_images():
    os.makedirs(RAW_DIR, exist_ok=True)
    expected = [
        "p1_p1_i4.png",
        "p2_p2_i4.png",
        "p3_p3_i4.png",
        "p4_p4_i4.png",
        "p5_p5_i5.png",
        "p8_p8_i4.png",
        "p8_p8_i5.png",
        "p9_p9_i6.png",
        "p9_p9_i3.png",
        "p9_p9_i7.png",
        "p9_p9_i9.png",
        "p9_p9_i11.png",
    ]
    missing = [f for f in expected if not os.path.exists(os.path.join(RAW_DIR, f))]
    if not missing:
        return
    print(f"Downloading missing raw slide images: {missing}")
    out = subprocess.check_output(
        ["gslides", "readonly", "extract-images", PRESENTATION_ID, "--json"],
        text=True,
    )
    items = json.loads(out)
    for it in items:
        fname = f"{it['slide_id']}_{it['object_id']}.png"
        dst = os.path.join(RAW_DIR, fname)
        if not os.path.exists(dst):
            urllib.request.urlretrieve(it["url"], dst)


def find_latest_generated(prefix):
    pattern = os.path.join(ARTIFACT_DIR, f"{prefix}*.jpg")
    matches = sorted(glob.glob(pattern))
    if not matches:
        pattern_png = os.path.join(ARTIFACT_DIR, f"{prefix}*.png")
        matches = sorted(glob.glob(pattern_png))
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
    box = (
        int(round(w * x0)),
        int(round(h * y0)),
        int(round(w * x1)),
        int(round(h * y1)),
    )
    return im.crop(box)


def make_square_avatar(im, size=240):
    w, h = im.size
    side = min(w, h)
    left = (w - side) // 2
    top = (h - side) // 2
    sq = im.crop((left, top, left + side, top + side))
    return sq.resize((size, size), Image.Resampling.LANCZOS)


def is_near_white(r, g, b, threshold=232, max_chroma=28):
    return r >= threshold and g >= threshold and b >= threshold and (max(r, g, b) - min(r, g, b)) <= max_chroma


def remove_white_bg_edge_flood(im, threshold=232, max_chroma=28, extra_seeds=None, trim_pad=6):
    """
    Edge-seeded BFS flood-fill alpha matting.
    Only removes neutral white/near-white pixels reachable from image edges (or explicit seeds),
    preserving enclosed white fur, eyes, teeth, and egg whites.
    """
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

    if extra_seeds:
        for sx, sy in extra_seeds:
            try_seed(int(sx * w), int(sy * h))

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

    # Build alpha channel and 1px soft feather on boundary foreground pixels
    alpha = Image.new("L", (w, h), 255)
    apx = alpha.load()
    for y in range(h):
        for x in range(w):
            if bg_mask[y * w + x]:
                apx[x, y] = 0
            else:
                # Check 4-neighbors for anti-aliased white fringe
                adj_bg = 0
                for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                    if 0 <= nx < w and 0 <= ny < h and bg_mask[ny * w + nx]:
                        adj_bg += 1
                if adj_bg > 0:
                    r, g, b, _ = px[x, y]
                    lum = (r + g + b) / 3.0
                    chroma = max(r, g, b) - min(r, g, b)
                    if lum > 205 and chroma < 36:
                        apx[x, y] = max(0, int(255 * (1.0 - (lum - 180) / 80.0)))

    rgba.putalpha(alpha)

    # Tight crop around non-transparent pixels
    bbox = rgba.getbbox()
    if bbox:
        x0 = max(0, bbox[0] - trim_pad)
        y0 = max(0, bbox[1] - trim_pad)
        x1 = min(w, bbox[2] + trim_pad)
        y1 = min(h, bbox[3] + trim_pad)
        rgba = rgba.crop((x0, y0, x1, y1))

    return rgba


def keep_significant_components(rgba_im, min_ratio=0.015, trim_pad=6):
    """
    Removes tiny detached pixel islands (< min_ratio of total foreground pixels)
    from isolated sprites, then re-trims cleanly.
    """
    rgba = rgba_im.convert("RGBA")
    w, h = rgba.size
    alpha = rgba.getchannel("A")
    apx = alpha.load()

    visited = bytearray(w * h)
    components = []
    total_fg = 0

    for y in range(h):
        for x in range(w):
            idx = y * w + x
            if not visited[idx] and apx[x, y] > 20:
                comp = []
                q = deque([(x, y)])
                visited[idx] = 1
                while q:
                    cx, cy = q.popleft()
                    comp.append((cx, cy))
                    for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                        if 0 <= nx < w and 0 <= ny < h:
                            nidx = ny * w + nx
                            if not visited[nidx] and apx[nx, ny] > 20:
                                visited[nidx] = 1
                                q.append((nx, ny))
                components.append(comp)
                total_fg += len(comp)

    if total_fg == 0:
        return rgba

    cutoff = max(12, int(total_fg * min_ratio))
    for comp in components:
        if len(comp) < cutoff:
            for cx, cy in comp:
                apx[cx, cy] = 0

    rgba.putalpha(alpha)
    bbox = rgba.getbbox()
    if bbox:
        x0 = max(0, bbox[0] - trim_pad)
        y0 = max(0, bbox[1] - trim_pad)
        x1 = min(w, bbox[2] + trim_pad)
        y1 = min(h, bbox[3] + trim_pad)
        rgba = rgba.crop((x0, y0, x1, y1))
    return rgba


def build_vessel_bg(slide2_path, slide4_path):
    """Build a warm, text-free bloodstream arena background from original Slide 2 vascular textures."""
    s2 = Image.open(slide2_path).convert("RGB")
    w, h = s2.size
    # Clean red blood cells & warm bloodstream glow without white skin circle edge
    patch = s2.crop((int(w * 0.25), int(h * 0.67), int(w * 0.52), int(h * 0.96)))
    bg = patch.resize((1280, 720), Image.Resampling.BICUBIC)
    bg = bg.filter(ImageFilter.GaussianBlur(radius=3.5))
    bg = ImageEnhance.Brightness(bg).enhance(0.76)

    overlay = Image.new("RGBA", (1280, 720), (15, 23, 52, 0))
    draw = ImageDraw.Draw(overlay)
    for i in range(40):
        alpha = int((40 - i) * 2.2)
        inset = i * 6
        draw.rectangle(
            [inset, inset, 1280 - inset, 720 - inset],
            outline=(15, 25, 60, max(0, min(90, alpha))),
            width=8,
        )
    merged = Image.alpha_composite(bg.convert("RGBA"), overlay).convert("RGB")
    return merged


def mask_white_polygons(im, norm_polys):
    """Paint normalized polygon regions pure white before flood-fill alpha matting."""
    w, h = im.size
    out = im.copy()
    draw = ImageDraw.Draw(out)
    for poly in norm_polys:
        pts = [(int(px * w), int(py * h)) for px, py in poly]
        draw.polygon(pts, fill=(255, 255, 255))
    return out


def main():
    ensure_raw_images()
    os.makedirs(OUT_DIR, exist_ok=True)

    # 1. Full spreads (WebP max width 1280)
    spreads = {
        "p1_p1_i4.png": "slide1_cover.webp",
        "p2_p2_i4.png": "slide2_body.webp",
        "p3_p3_i4.png": "slide3_hq.webp",
        "p4_p4_i4.png": "slide4_alarm.webp",
        "p5_p5_i5.png": "slide5_flow.webp",
    }
    for src, dst in spreads.items():
        im = Image.open(os.path.join(RAW_DIR, src)).convert("RGB")
        im = resize_max(im, 1280)
        im.save(os.path.join(OUT_DIR, dst), "WEBP", quality=80, method=6)

    # 2. Slide 9 battle panels (WebP max width 880)
    panels = {
        "p9_p9_i6.png": "step1_charge.webp",
        "p9_p9_i3.png": "step2_corkgun.webp",
        "p9_p9_i7.png": "step3_gulp.webp",
        "p9_p9_i9.png": "step4_burst.webp",
        "p9_p9_i11.png": "step5_burp.webp",
    }
    for src, dst in panels.items():
        im = Image.open(os.path.join(RAW_DIR, src)).convert("RGB")
        im = resize_max(im, 880)
        im.save(os.path.join(OUT_DIR, dst), "WEBP", quality=80, method=6)

    # 3. Character avatars & badges
    s3 = Image.open(os.path.join(RAW_DIR, "p3_p3_i4.png")).convert("RGB")
    avatars = {
        "avatar_bubble.webp": (0.06, 0.59, 0.33, 0.98),
        "avatar_y.webp": (0.26, 0.29, 0.44, 0.61),
        "avatar_t.webp": (0.46, 0.24, 0.65, 0.58),
        "avatar_recon.webp": (0.72, 0.34, 0.91, 0.68),
    }
    for dst, box in avatars.items():
        cr = crop_pct(s3, *box)
        sq = make_square_avatar(cr, 220)
        sq.save(os.path.join(OUT_DIR, dst), "WEBP", quality=84, method=6)

    s5 = Image.open(os.path.join(RAW_DIR, "p5_p5_i5.png")).convert("RGB")
    make_square_avatar(crop_pct(s5, 0.025, 0.0, 0.145, 0.145), 180).save(
        os.path.join(OUT_DIR, "badge_salute.webp"), "WEBP", quality=84, method=6
    )
    make_square_avatar(crop_pct(s5, 0.012, 0.867, 0.137, 0.992), 200).save(
        os.path.join(OUT_DIR, "badge_vitc.webp"), "WEBP", quality=84, method=6
    )

    # Bloodstream battle arena background
    vessel_bg = build_vessel_bg(
        os.path.join(RAW_DIR, "p2_p2_i4.png"),
        os.path.join(RAW_DIR, "p4_p4_i4.png"),
    )
    vessel_bg.save(os.path.join(OUT_DIR, "bg_vessel.webp"), "WEBP", quality=78, method=6)

    # 4. Transparent Slide 8 sprite cutouts
    qa_sprites = []
    s8a = Image.open(os.path.join(RAW_DIR, "p8_p8_i4.png")).convert("RGB")
    s8b = Image.open(os.path.join(RAW_DIR, "p8_p8_i5.png")).convert("RGB")

    # Purple angry germ (mask out top-left speech tail tip, tiny green horn overlap in bottom-left & dust along bottom)
    g_pa = crop_pct(s8a, 0.715, 0.380, 0.998, 0.785)
    g_pa = mask_white_polygons(g_pa, [
        [(0.0, 0.0), (0.28, 0.0), (0.15, 0.24), (0.0, 0.26)],
        [(0.0, 0.74), (0.34, 0.74), (0.34, 1.0), (0.0, 1.0)],
        [(0.0, 0.93), (1.0, 0.93), (1.0, 1.0), (0.0, 1.0)],
    ])
    g_pa = remove_white_bg_edge_flood(g_pa, threshold=226, max_chroma=34)
    g_pa = keep_significant_components(g_pa)
    g_pa = resize_max(g_pa, 260, 260)
    g_pa.save(os.path.join(OUT_DIR, "sprite_germ_purple_angry.webp"), "WEBP", quality=88, method=6)
    qa_sprites.append(("germ_purple_angry", g_pa))

    # Small purple angry germ (preserve full round chin; mask far-right sliver from big germ)
    g_ps = crop_pct(s8a, 0.582, 0.535, 0.730, 0.755)
    g_ps = mask_white_polygons(g_ps, [
        [(0.64, 0.80), (1.0, 0.72), (1.0, 1.0), (0.60, 1.0)],
        [(0.90, 0.0), (1.0, 0.0), (1.0, 0.75), (0.92, 0.55)],
    ])
    g_ps = remove_white_bg_edge_flood(g_ps, threshold=226, max_chroma=34)
    g_ps = keep_significant_components(g_ps)
    g_ps = resize_max(g_ps, 200, 200)
    g_ps.save(os.path.join(OUT_DIR, "sprite_germ_purple_small.webp"), "WEBP", quality=88, method=6)
    qa_sprites.append(("germ_purple_small", g_ps))

    # Green angry germ (mask out purple germ horns entering top-left & top-right corners + dust strip)
    g_ga = crop_pct(s8a, 0.642, 0.682, 0.818, 0.905)
    g_ga = mask_white_polygons(g_ga, [
        [(0.0, 0.0), (0.38, 0.0), (0.28, 0.22), (0.0, 0.28)],
        [(0.60, 0.0), (1.0, 0.0), (1.0, 0.26), (0.68, 0.16)],
        [(0.0, 0.93), (1.0, 0.93), (1.0, 1.0), (0.0, 1.0)],
    ])
    g_ga = remove_white_bg_edge_flood(g_ga, threshold=224, max_chroma=34)
    g_ga = keep_significant_components(g_ga)
    g_ga = resize_max(g_ga, 230, 230)
    g_ga.save(os.path.join(OUT_DIR, "sprite_germ_green_angry.webp"), "WEBP", quality=88, method=6)
    qa_sprites.append(("germ_green_angry", g_ga))

    # Bubble shooter (clean out top speech-bubble outline arc, corner lines, flash, bg germ, blue streaks, and bottom shadow)
    b_sh = crop_pct(s8b, 0.005, 0.205, 0.525, 0.938).copy()
    b_sh = mask_white_polygons(b_sh, [
        [(0.34, 0.0), (0.95, 0.0), (0.95, 0.032), (0.34, 0.032)],
        [(0.58, 0.0), (0.94, 0.0), (0.94, 0.14), (0.58, 0.14)],
        [(0.0, 0.0), (0.22, 0.0), (0.22, 0.16), (0.0, 0.16)],
        [(0.78, 0.0), (1.0, 0.0), (1.0, 0.36), (0.78, 0.30)],
        [(0.815, 0.55), (1.0, 0.55), (1.0, 1.0), (0.815, 1.0)],
        [(0.74, 0.78), (0.86, 0.78), (0.86, 0.96), (0.74, 0.96)],
        [(0.0, 0.955), (1.0, 0.955), (1.0, 1.0), (0.0, 1.0)],
    ])
    b_sh = remove_white_bg_edge_flood(b_sh, threshold=225, max_chroma=34)
    b_sh = keep_significant_components(b_sh)
    b_sh = resize_max(b_sh, 420, 420)
    b_sh.save(os.path.join(OUT_DIR, "sprite_bubble_shooter.webp"), "WEBP", quality=88, method=6)
    qa_sprites.append(("bubble_shooter", b_sh))

    # Cork projectile
    cork = crop_pct(s8b, 0.706, 0.395, 0.778, 0.474).copy()
    cork = mask_white_polygons(cork, [
        [(0.0, 0.0), (0.26, 0.0), (0.0, 0.38)],
        [(0.0, 0.72), (0.32, 1.0), (0.0, 1.0)],
    ])
    cork = remove_white_bg_edge_flood(cork, threshold=225, max_chroma=38)
    cork = keep_significant_components(cork)
    cork = resize_max(cork, 110, 110)
    cork.save(os.path.join(OUT_DIR, "sprite_cork.webp"), "WEBP", quality=88, method=6)
    qa_sprites.append(("cork", cork))

    # Purple dizzy germ
    g_pd = crop_pct(s8b, 0.768, 0.175, 0.990, 0.485).copy()
    g_pd = mask_white_polygons(g_pd, [
        [(0.0, 0.16), (0.20, 0.16), (0.16, 0.36), (0.0, 0.36)],
    ])
    g_pd = remove_white_bg_edge_flood(g_pd, threshold=226, max_chroma=34)
    g_pd = resize_max(g_pd, 260, 260)
    g_pd.save(os.path.join(OUT_DIR, "sprite_germ_purple_dizzy.webp"), "WEBP", quality=88, method=6)
    qa_sprites.append(("germ_purple_dizzy", g_pd))

    # Green dizzy germ (extend x1 slightly and mask only the purple germ horn overlap)
    g_gd = crop_pct(s8b, 0.545, 0.510, 0.730, 0.838).copy()
    g_gd = mask_white_polygons(g_gd, [
        [(0.0, 0.0), (0.40, 0.0), (0.22, 0.46), (0.0, 0.46)],
        [(0.0, 0.55), (0.16, 0.55), (0.16, 1.0), (0.0, 1.0)],
        [(0.0, 0.94), (1.0, 0.94), (1.0, 1.0), (0.0, 1.0)],
        [(0.90, 0.38), (1.0, 0.38), (1.0, 0.95), (0.91, 0.78)],
    ])
    g_gd = remove_white_bg_edge_flood(g_gd, threshold=215, max_chroma=42)
    g_gd = resize_max(g_gd, 240, 240)
    g_gd.save(os.path.join(OUT_DIR, "sprite_germ_green_dizzy.webp"), "WEBP", quality=88, method=6)
    qa_sprites.append(("germ_green_dizzy", g_gd))

    # 5. Generated 3D Food Icons (2x2 slice + edge flood-fill)
    food_specs = [
        (
            "food_sheet_vitc",
            [
                ("food_broccoli.webp", (0.01, 0.01, 0.49, 0.49), None),
                ("food_orange.webp", (0.51, 0.01, 0.99, 0.49), None),
                ("food_kiwi.webp", (0.01, 0.51, 0.49, 0.99), None),
                ("food_pepper.webp", (0.51, 0.51, 0.99, 0.99), None),
            ],
            208,
            34,
        ),
        (
            "food_sheet_zinc",
            [
                ("food_clams.webp", (0.01, 0.01, 0.49, 0.49), [(0.50, 0.48), (0.50, 0.54), (0.44, 0.50), (0.56, 0.50)]),
                ("food_beef.webp", (0.51, 0.01, 0.99, 0.49), None),
                ("food_nuts.webp", (0.01, 0.51, 0.49, 0.99), None),
                ("food_egg.webp", (0.51, 0.51, 0.99, 0.99), None),
            ],
            234,
            24,
        ),
        (
            "food_sheet_snacks",
            [
                ("food_lollipop.webp", (0.01, 0.01, 0.49, 0.49), None),
                ("food_fries.webp", (0.51, 0.01, 0.99, 0.49), None),
                ("food_soda.webp", (0.01, 0.51, 0.49, 0.99), None),
                ("food_donut.webp", (0.51, 0.51, 0.99, 0.99), [(0.50, 0.50)]),
            ],
            234,
            24,
        ),
    ]

    for sheet_prefix, items, thresh, chroma in food_specs:
        sheet_im = Image.open(find_latest_generated(sheet_prefix)).convert("RGB")
        for fname, box, extra_seeds in items:
            cell = crop_pct(sheet_im, *box)
            cut = remove_white_bg_edge_flood(
                cell,
                threshold=thresh,
                max_chroma=chroma,
                extra_seeds=extra_seeds,
                trim_pad=6,
            )
            cut = resize_max(cut, 210, 210)
            cut.save(os.path.join(OUT_DIR, fname), "WEBP", quality=88, method=6)
            qa_sprites.append((fname.replace(".webp", ""), cut))

    # 6. Build checkerboard QA contact sheet so we can visually inspect every cutout
    cols = 5
    cell_w, cell_h = 220, 220
    rows = (len(qa_sprites) + cols - 1) // cols
    qa = Image.new("RGBA", (cols * cell_w, rows * cell_h), (60, 75, 95, 255))
    qdraw = ImageDraw.Draw(qa)
    for y in range(0, rows * cell_h, 20):
        for x in range(0, cols * cell_w, 20):
            if ((x // 20) + (y // 20)) % 2 == 0:
                qdraw.rectangle([x, y, x + 19, y + 19], fill=(86, 102, 122, 255))

    for idx, (label, sp) in enumerate(qa_sprites):
        r = idx // cols
        c = idx % cols
        ox = c * cell_w
        oy = r * cell_h
        thumb = sp.copy()
        thumb.thumbnail((cell_w - 20, cell_h - 38), Image.Resampling.LANCZOS)
        tx = ox + (cell_w - thumb.width) // 2
        ty = oy + (cell_h - 24 - thumb.height) // 2
        qa.alpha_composite(thumb, (tx, ty))
        qdraw.rectangle([ox, oy + cell_h - 24, ox + cell_w, oy + cell_h], fill=(15, 23, 42, 220))
        qdraw.text((ox + 8, oy + cell_h - 18), label, fill=(248, 250, 252, 255))

    qa.convert("RGB").save(QA_PATH)

    total_bytes = sum(
        os.path.getsize(os.path.join(OUT_DIR, f))
        for f in os.listdir(OUT_DIR)
        if f.endswith(".webp")
    )
    print(f"Generated {len(os.listdir(OUT_DIR))} assets in {OUT_DIR}, total {total_bytes:,} bytes ({total_bytes/1024:.1f} KB)")


if __name__ == "__main__":
    main()
