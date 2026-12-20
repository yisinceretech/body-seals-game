#!/usr/bin/env python3
"""
產出教育部 115 年「校園數位內容與教學軟體選購名單」官方規格送件包：
1. moe-submission/logo_300x300.png (精確 300x300 px, <= 200 KB)
2. moe-submission/screenshots/01..04.png (<= 800x600 px, 各 <= 400 KB)
3. moe-submission/產品DM型錄_人體白海豹部隊.pdf (<= 2 MB)
4. moe-submission/使用說明與108課綱教學手冊_人體白海豹部隊.pdf (<= 2 MB)
"""

import base64
import html
import io
import os
import pathlib
import tempfile
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path("/home/antigravity/body-seals-game")
ASSETS = ROOT / "assets"
OUT_DIR = ROOT / "moe-submission"
SHOTS_DIR = OUT_DIR / "screenshots"

FONT_BOLD = "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"
FONT_REG = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"
FONT_TC_INDEX = 3  # Verified: index 3 = Noto Sans CJK TC

BASE_URL = "http://localhost:8765"
CHROME_BIN = "/usr/bin/google-chrome"


def img_to_jpeg_data_uri(path: pathlib.Path, max_width: int = 860, quality: int = 82) -> str:
    with Image.open(path) as im:
        im = im.convert("RGB")
        if im.width > max_width:
            ratio = max_width / im.width
            im = im.resize((max_width, int(round(im.height * ratio))), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, format="JPEG", quality=quality, optimize=True)
        b64 = base64.b64encode(buf.getvalue()).decode("ascii")
        return f"data:image/jpeg;base64,{b64}"


def img_to_png_data_uri(path: pathlib.Path, max_width: int = 360) -> str:
    with Image.open(path) as im:
        im = im.convert("RGBA")
        if im.width > max_width:
            ratio = max_width / im.width
            im = im.resize((max_width, int(round(im.height * ratio))), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, format="PNG", optimize=True)
        b64 = base64.b64encode(buf.getvalue()).decode("ascii")
        return f"data:image/png;base64,{b64}"


def build_logo():
    """Create crisp 300x300 PNG official product logo <= 200 KB."""
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    # Draw at 2x (600x600) then downsample to exact 300x300 for ultra-sharp edges
    S = 600
    canvas = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)

    # Outer rounded shield card with dark navy gradient
    bg = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    bg_draw = ImageDraw.Draw(bg)
    for y in range(S):
        t = y / (S - 1)
        r = int(26 * (1 - t) + 9 * t)
        g = int(56 * (1 - t) + 21 * t)
        b = int(116 * (1 - t) + 48 * t)
        bg_draw.line([(0, y), (S, y)], fill=(r, g, b, 255))

    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([16, 16, S - 17, S - 17], radius=86, fill=255)
    canvas.paste(bg, (0, 0), mask)

    draw = ImageDraw.Draw(canvas)
    # Gold outer border & cyan inner accent ring
    draw.rounded_rectangle([16, 16, S - 17, S - 17], radius=86, outline=(250, 204, 21, 255), width=14)
    draw.rounded_rectangle([32, 32, S - 33, S - 33], radius=72, outline=(56, 189, 248, 170), width=4)

    # Mascot circle centerpiece
    cx, cy, cr = S // 2, 232, 162
    # Warm glow backing
    draw.ellipse([cx - cr - 14, cy - cr - 14, cx + cr + 14, cy + cr + 14], fill=(249, 115, 22, 255))
    draw.ellipse([cx - cr - 6, cy - cr - 6, cx + cr + 6, cy + cr + 6], fill=(250, 204, 21, 255))

    with Image.open(ASSETS / "badge_salute.webp") as mascot:
        mascot = mascot.convert("RGBA")
        # Square crop centered
        side = min(mascot.width, mascot.height)
        left = (mascot.width - side) // 2
        top = (mascot.height - side) // 2
        mascot = mascot.crop((left, top, left + side, top + side))
        mascot = mascot.resize((cr * 2, cr * 2), Image.Resampling.LANCZOS)
        circ_mask = Image.new("L", (cr * 2, cr * 2), 0)
        ImageDraw.Draw(circ_mask).ellipse([0, 0, cr * 2 - 1, cr * 2 - 1], fill=255)
        canvas.paste(mascot, (cx - cr, cy - cr), circ_mask)

    # Bottom title pill banner
    draw.rounded_rectangle([46, 412, S - 47, 548], radius=34, fill=(255, 253, 247, 255), outline=(250, 204, 21, 255), width=6)

    font_title = ImageFont.truetype(FONT_BOLD, 56, index=FONT_TC_INDEX)
    font_sub = ImageFont.truetype(FONT_BOLD, 30, index=FONT_TC_INDEX)

    t_main = "人體白海豹部隊"
    bbox = draw.textbbox((0, 0), t_main, font=font_title)
    tw = bbox[2] - bbox[0]
    draw.text(((S - tw) / 2, 421), t_main, font=font_title, fill=(15, 33, 71, 255))

    t_sub = "Body SEALs  互動教學"
    sb = draw.textbbox((0, 0), t_sub, font=font_sub)
    sw = sb[2] - sb[0]
    draw.text(((S - sw) / 2, 496), t_sub, font=font_sub, fill=(234, 88, 12, 255))

    # Top corner mini shield tags
    draw.ellipse([54, 54, 114, 114], fill=(16, 185, 129, 255), outline=(255, 255, 255, 255), width=4)
    font_badge = ImageFont.truetype(FONT_BOLD, 24, index=FONT_TC_INDEX)
    tb = draw.textbbox((0, 0), "108", font=font_badge)
    draw.text((54 + (60 - (tb[2] - tb[0])) / 2, 68), "108", font=font_badge, fill=(255, 255, 255, 255))

    final_logo = canvas.resize((300, 300), Image.Resampling.LANCZOS)
    logo_path = OUT_DIR / "logo_300x300.png"
    final_logo.save(logo_path, format="PNG", optimize=True)
    size = logo_path.stat().st_size
    if size > 200 * 1024:
        quant = final_logo.quantize(colors=256, method=Image.Quantize.FASTOCTREE)
        quant.save(logo_path, format="PNG", optimize=True)
        size = logo_path.stat().st_size
    assert final_logo.size == (300, 300), f"Bad logo dimensions: {final_logo.size}"
    assert size <= 200 * 1024, f"Logo too big: {size} bytes"
    print(f"[OK] Logo: {logo_path} ({final_logo.size[0]}x{final_logo.size[1]}, {size:,} bytes)")
    return logo_path


def save_resized_screenshot(raw_png_bytes: bytes, dest: pathlib.Path, target_size=(800, 600), max_bytes=400 * 1024):
    with Image.open(io.BytesIO(raw_png_bytes)) as im:
        im = im.convert("RGB")
        if im.size != target_size:
            im = im.resize(target_size, Image.Resampling.LANCZOS)
        im.save(dest, format="PNG", optimize=True)
        if dest.stat().st_size > max_bytes:
            q = im.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)
            q.save(dest, format="PNG", optimize=True)
        assert dest.stat().st_size <= max_bytes, f"Screenshot {dest.name} exceeds {max_bytes}: {dest.stat().st_size}"
        assert im.width <= 800 and im.height <= 600
        print(f"[OK] Screenshot: {dest.name} ({im.width}x{im.height}, {dest.stat().st_size:,} bytes)")


def capture_screenshots(extra_dir: pathlib.Path):
    SHOTS_DIR.mkdir(parents=True, exist_ok=True)
    extra_dir.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME_BIN, headless=True, args=["--no-sandbox"])
        context = browser.new_context(viewport={"width": 1024, "height": 768}, device_scale_factor=1)
        page = context.new_page()

        # Mute SFX in headless capture so AudioContext doesn't log anything
        page.goto(BASE_URL, wait_until="networkidle")
        page.wait_for_timeout(450)
        page.click("#btn-toggle-mute")
        page.wait_for_timeout(150)

        # 1. Cover Screenshot (Official Slot 1)
        raw1 = page.screenshot()
        save_resized_screenshot(raw1, SHOTS_DIR / "01_cover.png")

        # 2. Stage 1 Explore + Loupe Modal (Official Slot 2)
        page.click("#nav-stage-1")
        page.wait_for_timeout(350)
        # Solve 2 hotspots first so progress looks lively
        for hid, ans in [("skin_surface", "皮膚（表面）"), ("through_skin", "穿過皮膚")]:
            page.click(f"#hotspot-{hid}")
            page.wait_for_timeout(120)
            page.locator(f"#modal-options button:has-text('{ans}')").click()
            page.wait_for_timeout(120)
            page.click("#btn-modal-done")
            page.wait_for_timeout(120)
        # Open White Blood Cell hotspot modal with loupe & answer feedback for screenshot 2
        page.click("#hotspot-wbc")
        page.wait_for_timeout(220)
        page.locator("#modal-options button:has-text('白血球（守護你！）')").click()
        page.wait_for_timeout(220)
        raw2 = page.screenshot()
        save_resized_screenshot(raw2, SHOTS_DIR / "02_stage1_explore.png")
        page.click("#btn-modal-done")
        page.wait_for_timeout(120)
        # Finish remaining Stage 1 hotspots so report shows complete 4/4 and 9/9
        for hid, ans in [("cell_world", "細胞的世界"), ("rbc", "運送氧氣！"), ("cell", "身體的基本單位！")]:
            page.click(f"#hotspot-{hid}")
            page.wait_for_timeout(100)
            page.locator(f"#modal-options button:has-text('{ans}')").click()
            page.wait_for_timeout(100)
            page.click("#btn-modal-done")
            page.wait_for_timeout(100)

        # Extra shot for PDFs: Stage 2 Nutrition Airdrop
        page.click("#nav-stage-2")
        page.wait_for_timeout(280)
        for fid in ["broccoli", "orange", "kiwi", "pepper", "clams", "beef"]:
            page.click(f"#food-{fid}")
            page.wait_for_timeout(100)
        page.wait_for_timeout(220)
        save_resized_screenshot(page.screenshot(), extra_dir / "extra_stage2.png")

        # 3. Stage 3 Five-Step Cork Arena Mid-Action (Official Slot 3)
        page.click("#nav-stage-3")
        page.wait_for_timeout(250)
        page.click("#bstep-chip-2")
        page.wait_for_timeout(450)
        # Stun 4 germs carefully (use dispatch_event because RAF animation moves germs continuously)
        for gid in ["germ-0", "germ-1", "germ-3", "germ-4"]:
            page.locator(f"#{gid}").dispatch_event("click")
            page.wait_for_timeout(280)
        raw3 = page.screenshot()
        save_resized_screenshot(raw3, SHOTS_DIR / "03_stage3_battle.png")

        # Complete Stage 3 & Stage 4 cleanly to populate authentic analytics & Finale Medal
        for gid in ["germ-2", "germ-5", "germ-6"]:
            page.locator(f"#{gid}").dispatch_event("click")
            page.wait_for_timeout(260)
        page.click("#btn-step2-to-3")
        page.wait_for_timeout(250)
        page.click("#btn-gulp-all")
        page.wait_for_timeout(250)
        page.click("#btn-step3-to-4")
        page.wait_for_timeout(250)
        page.locator("#btn-breath-charge").dispatch_event("pointerdown")
        page.wait_for_timeout(1300)
        page.evaluate("window.dispatchEvent(new PointerEvent('pointerup'))")
        page.wait_for_timeout(1000)

        # Stage 4 Ordering + Quiz -> Finale Medal (extra screenshot) -> Report Modal (Official Slot 4)
        page.click("#nav-stage-4")
        page.wait_for_timeout(300)
        for oid in ["order_1", "order_2", "order_3", "order_4", "order_5"]:
            page.click(f"#tray-{oid}")
            page.wait_for_timeout(100)
        page.click("#btn-check-order")
        page.wait_for_timeout(200)
        page.click("#btn-order-to-quiz")
        page.wait_for_timeout(200)
        for ans in ["紅血球", "鋅", "亮橘色維生素 C 防爆護盾"]:
            page.locator(f"#s4-quiz-options button:has-text('{ans}')").click()
            page.wait_for_timeout(150)
            page.click("#btn-s4-quiz-next")
            page.wait_for_timeout(200)

        save_resized_screenshot(page.screenshot(), extra_dir / "extra_finale_medal.png")

        # 4. Learning Report Modal (Official Slot 4)
        page.click("#btn-finale-report")
        page.wait_for_timeout(300)
        raw4 = page.screenshot()
        save_resized_screenshot(raw4, SHOTS_DIR / "04_report_medal.png")

        # Extra shot of 108 Curriculum Modal for Manual PDF
        page.click("#btn-close-report")
        page.wait_for_timeout(150)
        page.click("#btn-open-info")
        page.wait_for_timeout(150)
        page.click("#tab-curriculum")
        page.wait_for_timeout(250)
        save_resized_screenshot(page.screenshot(), extra_dir / "extra_curriculum.png")

        browser.close()


def render_pdf(html_str: str, out_pdf: pathlib.Path, max_bytes: int = 1_850_000, margin_mm: int = 10):
    with tempfile.NamedTemporaryFile("w", suffix=".html", encoding="utf-8", delete=False) as tf:
        tf.write(html_str)
        tmp_html = tf.name
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=CHROME_BIN, headless=True, args=["--no-sandbox"])
            page = browser.new_page()
            page.goto(f"file://{tmp_html}", wait_until="load")
            page.pdf(
                path=str(out_pdf),
                format="A4",
                print_background=True,
                margin={
                    "top": f"{margin_mm}mm",
                    "right": f"{margin_mm}mm",
                    "bottom": f"{margin_mm}mm",
                    "left": f"{margin_mm}mm",
                },
            )
            browser.close()
    finally:
        if os.path.exists(tmp_html):
            os.remove(tmp_html)

    size = out_pdf.stat().st_size
    assert size <= max_bytes, f"PDF {out_pdf.name} exceeded {max_bytes}: {size:,} bytes"
    print(f"[OK] PDF: {out_pdf.name} ({size:,} bytes, {size / 1024:.1f} KB)")


SHARED_PDF_CSS = """
@page { size: A4; }
* { box-sizing: border-box; }
body {
  font-family: "Noto Sans CJK TC", "WenQuanYi Zen Hei", sans-serif;
  color: #1e293b;
  margin: 0;
  padding: 0;
  font-size: 10pt;
  line-height: 1.48;
  background: #ffffff;
}
.page-break { page-break-before: always; break-before: page; }
.avoid-break { page-break-inside: avoid; break-inside: avoid; }
h1, h2, h3, h4 { color: #0f2147; margin: 0 0 5px; }
p { margin: 0 0 6px; }
ul, ol { margin: 3px 0 6px; padding-left: 17px; }
li { margin-bottom: 2px; }
.hero-banner {
  background: linear-gradient(135deg, #0f2147 0%, #1b3872 100%);
  color: #ffffff;
  border-radius: 13px;
  padding: 13px 16px;
  border: 3px solid #facc15;
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 10px;
}
.hero-banner h1 { color: #ffffff; font-size: 18pt; margin-bottom: 3px; }
.hero-banner .sub { color: #bae6fd; font-size: 10pt; font-weight: 700; margin-bottom: 5px; }
.pill-row { display: flex; flex-wrap: wrap; gap: 5px; }
.pill {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 8.2pt;
  font-weight: 700;
  background: rgba(56, 189, 248, 0.22);
  border: 1px solid #38bdf8;
  color: #e0f2fe;
}
.pill.gold {
  background: #facc15;
  color: #091530;
  border-color: #eab308;
}
.sec-title {
  font-size: 12pt;
  font-weight: 900;
  color: #0f2147;
  border-left: 5px solid #f97316;
  padding-left: 8px;
  margin: 9px 0 6px;
}
.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 9px; }
.grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 7px; }
.card {
  background: #f8fafc;
  border: 1.5px solid #cbd5e1;
  border-radius: 9px;
  padding: 8px 10px;
}
.card.warm { background: #fff7ed; border-color: #fdba74; }
.card.safe { background: #ecfdf5; border-color: #6ee7b7; }
.card.blue { background: #eff6ff; border-color: #93c5fd; }
.shot-figure {
  border: 1.5px solid #cbd5e1;
  border-radius: 9px;
  overflow: hidden;
  background: #fff;
}
.shot-figure img { width: 100%; display: block; }
.shot-caption {
  padding: 4px 7px;
  font-size: 8.2pt;
  font-weight: 700;
  color: #0f2147;
  background: #f1f5f9;
  border-top: 1px solid #e2e8f0;
}
table.tbl {
  width: 100%;
  border-collapse: collapse;
  font-size: 8.6pt;
  margin: 4px 0 8px;
}
table.tbl th, table.tbl td {
  border: 1px solid #cbd5e1;
  padding: 4px 6px;
  text-align: left;
  vertical-align: top;
}
table.tbl th {
  background: #0f2147;
  color: #ffffff;
  font-weight: 700;
}
table.tbl tr:nth-child(even) td { background: #f8fafc; }
.code {
  display: inline-block;
  padding: 1px 5px;
  border-radius: 4px;
  background: #dbeafe;
  color: #1e40af;
  font-family: monospace;
  font-size: 7.8pt;
  font-weight: 700;
}
.footer-bar {
  margin-top: 8px;
  padding-top: 5px;
  border-top: 1px dashed #94a3b8;
  font-size: 8.2pt;
  color: #475569;
  display: flex;
  justify-content: space-between;
}
.char-chip {
  display: flex;
  align-items: center;
  gap: 6px;
  background: #fff;
  border: 1.5px solid #e2e8f0;
  border-radius: 8px;
  padding: 5px 7px;
}
.char-chip img {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  object-fit: cover;
  border: 2px solid #f97316;
}
"""


def build_dm_pdf(logo_path: pathlib.Path, extra_dir: pathlib.Path):
    logo_uri = img_to_png_data_uri(logo_path, max_width=200)
    cover_uri = img_to_jpeg_data_uri(ASSETS / "slide1_cover.webp", max_width=700, quality=76)
    shot1 = img_to_jpeg_data_uri(SHOTS_DIR / "01_cover.png", max_width=680, quality=76)
    shot2 = img_to_jpeg_data_uri(SHOTS_DIR / "02_stage1_explore.png", max_width=680, quality=76)
    shot3 = img_to_jpeg_data_uri(SHOTS_DIR / "03_stage3_battle.png", max_width=680, quality=76)
    shot4 = img_to_jpeg_data_uri(SHOTS_DIR / "04_report_medal.png", max_width=680, quality=76)
    medal_shot = img_to_jpeg_data_uri(extra_dir / "extra_finale_medal.png", max_width=680, quality=76)

    av_bubble = img_to_png_data_uri(ASSETS / "avatar_bubble.webp", max_width=84)
    av_t = img_to_png_data_uri(ASSETS / "avatar_t.webp", max_width=84)
    av_y = img_to_png_data_uri(ASSETS / "avatar_y.webp", max_width=84)
    av_recon = img_to_png_data_uri(ASSETS / "avatar_recon.webp", max_width=84)

    dm_extra_css = """
    .dm-p2-shot img { height: 158px; object-fit: contain; background: #091530; }
    .dm-p1-shot img { height: 184px; object-fit: contain; background: #091530; }
    """

    html_doc = f"""<!DOCTYPE html>
<html lang="zh-Hant">
<head><meta charset="UTF-8"><style>{SHARED_PDF_CSS}{dm_extra_css}</style></head>
<body>
  <!-- Page 1 -->
  <div class="hero-banner">
    <img src="{logo_uri}" style="width:86px;height:86px;border-radius:16px;flex-shrink:0;" alt="產品 Logo" />
    <div style="flex:1;">
      <h1>人體白海豹部隊 Body SEALs（v1.0.0 正式版）</h1>
      <div class="sub">教育部「校園數位內容與教學軟體選購名單」推薦規格・108 課綱素養導向繪本互動教材</div>
      <div class="pill-row">
        <span class="pill gold">國小一～四年級（健體／生活）</span>
        <span class="pill">課堂大螢幕共學 ✕ 平板自學雙模式</span>
        <span class="pill">100% 離線無外連</span>
        <span class="pill">無 AI／零個資蒐集</span>
      </div>
    </div>
  </div>

  <div class="grid-2 avoid-break" style="margin-bottom:8px; align-items:stretch;">
    <div class="shot-figure">
      <img src="{cover_uri}" alt="原創繪本主視覺" />
      <div class="shot-caption">原汁原味繪本改編：以「Navy SEALs」比喻人體白血球免疫大作戰</div>
    </div>
    <div class="card blue" style="display:flex;flex-direction:column;justify-content:space-between;">
      <div>
        <h3 style="font-size:11pt;color:#0f2147;">🎯 專為臺灣國小教室打造的沉浸式健康素養教具</h3>
        <p style="font-size:8.9pt;">配合《海豹部隊繪本》，將抽象的免疫防線、營養攝取與吞噬作用轉化為 4 個高互動課堂關卡。老師可投放大螢幕帶全班搶答喊口號，學生也能用平板自主閱讀並開啟離線語音朗讀。</p>
      </div>
      <div class="grid-2" style="gap:5px;">
        <div class="char-chip"><img src="{av_bubble}"><div><strong style="font-size:8.7pt;">巡邏兵泡泡</strong><div style="font-size:7.6pt;color:#475569;">前線吞噬與呼吸爆破主角</div></div></div>
        <div class="char-chip"><img src="{av_t}"><div><strong style="font-size:8.7pt;">T 隊長</strong><div style="font-size:7.6pt;color:#475569;">總部指揮官・關注礦物質鋅</div></div></div>
        <div class="char-chip"><img src="{av_y}"><div><strong style="font-size:8.7pt;">Y 隊員</strong><div style="font-size:7.6pt;color:#475569;">防禦支援・營養辨識衛兵</div></div></div>
        <div class="char-chip"><img src="{av_recon}"><div><strong style="font-size:8.7pt;">偵察員</strong><div style="font-size:7.6pt;color:#475569;">顯微雷達監測與預警</div></div></div>
      </div>
    </div>
  </div>

  <div class="sec-title">四關完整學習旅程 × 全方位教室互動設計</div>
  <div class="grid-4 avoid-break" style="margin-bottom:8px;">
    <div class="card warm">
      <strong style="color:#c2410c;font-size:9.3pt;">第 1 關・顯微鏡大探索</strong>
      <p style="font-size:8.3pt;margin-top:3px;">點擊 6 個閃爍構造點並搭配圓形放大鏡，認識皮膚、血管通道、細胞世界、紅血球、白血球與細胞。</p>
    </div>
    <div class="card safe">
      <strong style="color:#047857;font-size:9.3pt;">第 2 關・營養大空投</strong>
      <p style="font-size:8.3pt;margin-top:3px;">分辨花椰菜/柳丁/奇異果/甜椒（維生素 C 防爆護盾）、蛤蜊/牛肉/堅果/蛋（鋅）與高糖油炸零食差異。</p>
    </div>
    <div class="card blue">
      <strong style="color:#1d4ed8;font-size:9.3pt;">第 3 關・五步驟實戰</strong>
      <p style="font-size:8.3pt;margin-top:3px;">衝鋒→軟木塞定身移動靶→吞噬→麥克風/長按呼吸爆破（含維 C 不足肚子痛反差救援）→嗝！完成。</p>
    </div>
    <div class="card">
      <strong style="color:#0f2147;font-size:9.3pt;">第 4 關・排序與評量</strong>
      <p style="font-size:8.3pt;margin-top:3px;">5 步驟圖卡重排＋3 題記憶快問快答，領取可列印大老闆勳章與匿名 CSV / xAPI 學習評量報告。</p>
    </div>
  </div>

  <div class="sec-title">實機教學畫面一覽</div>
  <div class="grid-2 avoid-break">
    <div class="shot-figure dm-p1-shot">
      <img src="{shot1}" alt="封面與雙模式入口" />
      <div class="shot-caption">① 雙教學模式入口・一鍵切換共學／平板自學與 Aa 大字高對比</div>
    </div>
    <div class="shot-figure dm-p1-shot">
      <img src="{shot2}" alt="顯微鏡放大探索" />
      <div class="shot-caption">② 第 1 關顯微鏡圓形放大鏡探索與即時回饋講解</div>
    </div>
  </div>

  <div class="footer-bar">
    <span>《人體白海豹部隊 Body SEALs》產品型錄（第 1 / 2 頁）</span>
    <span>符合 108 課綱・全繁體中文臺灣用語</span>
  </div>

  <!-- Page 2 -->
  <div class="page-break"></div>

  <div class="grid-2 avoid-break" style="margin-bottom:8px;">
    <div class="shot-figure dm-p2-shot">
      <img src="{shot3}" alt="第 3 關軟木塞定身戰場" />
      <div class="shot-caption">③ 第 3 關泡泡軟木塞射擊互動・物理游動與碰撞分離</div>
    </div>
    <div class="shot-figure dm-p2-shot">
      <img src="{shot4}" alt="匿名學習評量報告" />
      <div class="shot-caption">④ 匿名形成性評量報告・支援匯出 CSV 與標準 xAPI JSON</div>
    </div>
  </div>

  <div class="sec-title">教育部 108 課綱學習重點精準對應（健康與體育領域・跨生活課程）</div>
  <table class="tbl avoid-break" style="font-size:8.2pt;margin-bottom:7px;">
    <thead>
      <tr>
        <th style="width:17%;">適用學段</th>
        <th style="width:41%;">學習表現代碼與條目</th>
        <th style="width:42%;">學習內容代碼與條目</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>核心素養與議題</strong></td>
        <td><span class="code">健體-E-A1</span> <span class="code">健體-E-A2</span> <span class="code">健體-E-B1</span> <span class="code">健體-E-C2</span></td>
        <td>議題融入：閱讀素養教育、生命教育、安全教育（均衡飲食與身體保護）</td>
      </tr>
      <tr>
        <td><strong>第一學習階段</strong><br/>（國小一～二年級）</td>
        <td><span class="code">1a-I-1</span> 認識基本健康常識｜<span class="code">1a-I-2</span> 健康生活習慣｜<span class="code">2a-I-1</span> 覺察生活行為｜<span class="code">2b-I-2</span> 養成健康習慣｜<span class="code">4a-I-1</span> 使用健康資訊</td>
        <td><span class="code">Da-I-2</span> 身體部位與衛生保健｜<span class="code">Ea-I-2</span> 基本飲食習慣｜<span class="code">Fb-I-1</span> 健康覺察｜<span class="code">Fb-I-2</span> 常見疾病預防照顧</td>
      </tr>
      <tr>
        <td><strong>第二學習階段</strong><br/>（國小三～四年級）</td>
        <td><span class="code">1a-II-1</span> 認識身心健康意義｜<span class="code">1a-II-2</span> 促進健康方法｜<span class="code">2a-II-1</span> 覺察健康影響因素｜<span class="code">2b-II-1</span> 遵守健康規範</td>
        <td><span class="code">Da-II-1</span> 良好衛生習慣｜<span class="code">Ea-II-1</span> 食物與營養需求｜<span class="code">Ea-II-2</span> 飲食搭配與攝取｜<span class="code">Ea-II-3</span> 飲食選擇因素｜<span class="code">Fb-II-1</span> <span class="code">Fb-II-2</span></td>
      </tr>
    </tbody>
  </table>

  <div class="grid-2 avoid-break" style="margin-bottom:8px;">
    <div class="card safe">
      <h4 style="color:#065f46;font-size:10pt;">🛡️ 最高等級校園資安與法規合規設計</h4>
      <ul style="font-size:8.2pt;">
        <li><strong>零對外網路連線</strong>：CSP <span class="code">connect-src 'none'</span>，零外部 CDN／廣告／分析腳本；無陸港澳廠商元件或伺服器。</li>
        <li><strong>零個人資料蒐集</strong>：免登入使用；麥克風僅即時計算音量均方根，絕不錄音或上傳；報告為純匿名統計。</li>
        <li><strong>無 AI 功能明確揭露</strong>：100% 規則式確定性互動，無生成式 AI 幻覺或兒少接觸不當內容風險。</li>
        <li><strong>前端安全防護</strong>：全介面採純文字 DOM 建構（防範 XSS），CSV 匯出具備公式注入防護。</li>
      </ul>
    </div>
    <div class="card">
      <h4 style="color:#0f2147;font-size:10pt;">💻 跨載具系統環境需求（免安裝即開即用）</h4>
      <table class="tbl" style="margin:3px 0 0;font-size:7.9pt;">
        <tr><th style="width:28%;">項目</th><th>規格與相容環境</th></tr>
        <tr><td><strong>適用載具</strong></td><td>教室大型互動觸控顯示器、桌機/筆電、iPad、Android 平板、Chromebook</td></tr>
        <tr><td><strong>作業系統</strong></td><td>Windows 10/11、macOS 12+、ChromeOS、iPadOS 15+、Android 11+、Linux</td></tr>
        <tr><td><strong>瀏覽器</strong></td><td>Chrome 100+、Edge 100+、Safari 15.4+、Firefox 100+</td></tr>
        <tr><td><strong>交付模式</strong></td><td>① 校園 Web 版（HTTPS）｜② 單檔離線版 HTML（2.61 MB 隨開即用）</td></tr>
      </table>
    </div>
  </div>

  <div class="grid-2 avoid-break" style="align-items:stretch;">
    <div class="shot-figure">
      <img src="{medal_shot}" style="height:142px;object-fit:contain;background:#091530;" alt="大老闆認證勳章與團隊榮譽榜" />
      <div class="shot-caption">課末儀式感：團隊榮譽榜＋可列印「身體大老闆認證勳章」</div>
    </div>
    <div class="card warm">
      <h4 style="color:#9a3412;font-size:10pt;">🏫 校園授權方案與聯繫窗口（申請廠商填寫範本）</h4>
      <table class="tbl" style="margin:3px 0;font-size:7.9pt;">
        <tr><th>方案別</th><th>說明（配合教育部數位學習計畫經費科目）</th></tr>
        <tr><td><strong>單校永久授權包</strong><br/>（離線＋校內網）</td><td>含正式完整教材＋108 課綱教案，全校不限班級永久使用；符合耐用年限 2 年以上且單價 1 萬元以上規定，可編列<strong>資本門</strong>或經常門採購。</td></tr>
        <tr><td><strong>年度校園雲端訂閱</strong></td><td>線上 Web 版＋自動更新＋教師研習指南（適用<strong>經常門</strong>預算）。</td></tr>
      </table>
      <p style="font-size:7.8pt;margin:3px 0 0;color:#7c2d12;">
        <strong>申請廠商：</strong>[待填：依法登記公司/法人全銜・統編] ｜ <strong>聯絡窗口：</strong>[姓名・電話・信箱・PSIRT 通報信箱]
      </p>
    </div>
  </div>

  <div class="footer-bar">
    <span>《人體白海豹部隊 Body SEALs》v1.0.0 正式版・產品規格與教育應用型錄（第 2 / 2 頁）</span>
    <span>教育部「校園數位內容與教學軟體選購名單」參考規格文件</span>
  </div>
</body>
</html>
"""
    render_pdf(html_doc, OUT_DIR / "產品DM型錄_人體白海豹部隊.pdf", margin_mm=9)


def build_manual_pdf(logo_path: pathlib.Path, extra_dir: pathlib.Path):
    logo_uri = img_to_png_data_uri(logo_path, max_width=180)
    shot1 = img_to_jpeg_data_uri(SHOTS_DIR / "01_cover.png", max_width=560, quality=68)
    shot2 = img_to_jpeg_data_uri(SHOTS_DIR / "02_stage1_explore.png", max_width=560, quality=68)
    shot_s2 = img_to_jpeg_data_uri(extra_dir / "extra_stage2.png", max_width=560, quality=68)
    shot3 = img_to_jpeg_data_uri(SHOTS_DIR / "03_stage3_battle.png", max_width=560, quality=68)
    shot4 = img_to_jpeg_data_uri(SHOTS_DIR / "04_report_medal.png", max_width=560, quality=68)
    shot_medal = img_to_jpeg_data_uri(extra_dir / "extra_finale_medal.png", max_width=560, quality=68)
    shot_curr = img_to_jpeg_data_uri(extra_dir / "extra_curriculum.png", max_width=560, quality=68)

    html_doc = f"""<!DOCTYPE html>
<html lang="zh-Hant">
<head><meta charset="UTF-8"><style>{SHARED_PDF_CSS}</style></head>
<body>
  <!-- Page 1: Cover & System Specs -->
  <div class="hero-banner" style="padding:20px;">
    <img src="{logo_uri}" style="width:88px;height:88px;border-radius:16px;" alt="Logo" />
    <div>
      <h1>《人體白海豹部隊 Body SEALs》</h1>
      <div class="sub">完整繁體中文使用說明・教師操作指引・108 課綱教案暨資安規格書</div>
      <div class="pill-row">
        <span class="pill gold">v1.0.0 正式版（第一輯：巡邏兵泡泡篇）</span>
        <span class="pill">適用階段：國小一～四年級</span>
        <span class="pill">領域：健康與體育／生活課程</span>
      </div>
    </div>
  </div>

  <div class="sec-title">一、產品基本規格與適用環境</div>
  <table class="tbl avoid-break">
    <thead><tr><th style="width:24%;">規格項目</th><th>詳細說明</th></tr></thead>
    <tbody>
      <tr><td><strong>產品名稱與版本</strong></td><td>人體白海豹部隊 Body SEALs（v1.0.0 正式成品版，2026 年 12 月釋出）</td></tr>
      <tr><td><strong>產品分類建議</strong></td><td>數位內容（附課堂互動、合作計分與匿名形成性評量工具）</td></tr>
      <tr><td><strong>學習主題與目標</strong></td><td>改編自《海豹部隊繪本》，帶領國小學童認識人體防禦系統（皮膚、紅血球、白血球、細胞）、維生素 C 防爆護盾與礦物質鋅營養價值，以及吞噬細菌「呼吸爆破」五步驟。</td></tr>
      <tr><td><strong>支援硬體載具</strong></td><td>教室大螢幕電子白板（觸控顯示器）、平板電腦（iPad / Android）、Chromebook、筆記型及桌上型電腦。獨立運作，無需另購專屬硬體或實體感測套件。</td></tr>
      <tr><td><strong>作業系統與瀏覽器</strong></td><td>Windows 10/11、macOS 12+、iPadOS 15+、Android 11+、ChromeOS、Linux；支援 Chrome 100+、Edge 100+、Safari 15.4+、Firefox 100+（皆可跨平台即開即用）。</td></tr>
      <tr><td><strong>檔案交付與部署</strong></td><td>① 線上 Web 版（HTTPS 部署於校內網或公有雲）｜② 單檔離線 HTML 版（單一檔案約 2.61 MB，免網路、免安裝、隨身碟或 MDM 派送平板皆可開啟）。</td></tr>
      <tr><td><strong>語系與輔助機能</strong></td><td>100% 繁體中文（臺灣使用習慣）；內建「Aa 大字高對比模式」、離線語音朗讀按鈕（Web Speech Synthesis）、鍵盤 Tab/Space/Esc 全操作與 <code>aria-live</code> 即時播報。</td></tr>
    </tbody>
  </table>

  <div class="sec-title">二、快速啟動與課堂環境部署步驟</div>
  <div class="grid-2 avoid-break">
    <div class="card blue">
      <h4>方式 A：校園 Web / HTTPS 線上開啟</h4>
      <ol style="font-size:9pt;">
        <li>使用瀏覽器開啟本產品專屬網址（審查期間提供 90 天以上試用連結，完全免帳號密碼或可採共用教學端進入）。</li>
        <li>點擊右上角 <strong>⛶</strong> 即可進入全螢幕投影模式，點擊介面任一處即可自動啟動離線 Web Audio 合成音效。</li>
        <li>若教室需讓全班大喊啟動「第 3 關呼吸爆破」，於瀏覽器彈出麥克風權限提示時選擇「允許」即可。</li>
      </ol>
    </div>
    <div class="card safe">
      <h4>方式 B：無網路教室「單檔離線版」開啟</h4>
      <ol style="font-size:9pt;">
        <li>直接以滑鼠雙擊 <code>body-seals-classroom-game.html</code>（或於 iPad「檔案」App／Chromebook 本機開啟）。</li>
        <li>36 張原創繪本圖片與合成音效已全數封裝於單一檔案中，拔除網路線亦 100% 流暢執行。</li>
        <li><strong>無麥克風教室備援</strong>：第 3 關步驟 ④ 支援滑鼠／觸控「按住不放」、連續點擊或鍵盤 <strong>空白鍵 (Space)</strong> 集氣，任何設備皆可順利過關。</li>
      </ol>
    </div>
  </div>

  <div class="footer-bar"><span>《人體白海豹部隊 Body SEALs》完整使用說明與教學手冊</span><span>第 1 / 6 頁</span></div>

  <!-- Page 2: UI & Teacher Controls -->
  <div class="page-break"></div>
  <div class="sec-title">三、主介面導覽、雙教學模式與教師控場工具</div>

  <div class="grid-2 avoid-break" style="margin-bottom:8px;">
    <div class="shot-figure">
      <img src="{shot1}" alt="主封面與頂部導覽列" />
      <div class="shot-caption">主封面：整合頂部控場列、教學模式切換與四關快捷入口</div>
    </div>
    <div class="card">
      <h4>1. 頂部常駐導覽與控場列</h4>
      <ul style="font-size:8.7pt;">
        <li><strong>首頁徽章（左上）：</strong>隨時返回繪本封面。</li>
        <li><strong>關卡自由切換（1 探索／2 營養／3 實戰／4 複習）：</strong>教師可依課堂進度自由跳關複習，無強制鎖關限制，完成之關卡顯示綠色完成標記。</li>
        <li><strong>⭐ 防禦星計數：</strong>全班合作答題累積獎勵（共同守護大老闆身體）。</li>
        <li><strong>🏆 分組：</strong>開啟「班級小隊加分板」，支援 2～6 隊、自訂隊名（XSS 防護）、+1 / +5 / -1 及歸零。</li>
        <li><strong>📖 小抄：</strong>開啟「老師隱藏引導小抄」，依當前關卡提供即時話術、科普補充與一鍵控場按鈕（重玩、跳關、<strong>切換維C 10%/100% 示範肚子痛</strong>、全揭曉）。</li>
        <li><strong>📊 報告 / ℹ️ 課綱說明 / Aa / 🔊 / ⛶：</strong>分別開啟匿名學習報告、108 課綱與資安說明視窗、大字高對比切換、靜音與全螢幕。</li>
      </ul>
    </div>
  </div>

  <div class="grid-2 avoid-break">
    <div class="card warm">
      <h4>2. 課堂共學 ✕ 平板自主學習 雙模式設計</h4>
      <p style="font-size:9pt;">封面提供即時模式切換，設定自動儲存在本機瀏覽器偏好（不含任何個資）：</p>
      <ul style="font-size:8.8pt;">
        <li><strong>🖥️ 課堂大螢幕共學模式：</strong>以師生口語問答、動作呼口號為主，靜態進入各關卡，避免自動朗讀搶走老師說話節奏。</li>
        <li><strong>📱 平板自主學習模式：</strong>專為一對一生生用平板設計，進入各關過場繪本故事時自動啟動離線中文語音朗讀，各題目旁並設有 <strong>🗣️ 朗讀</strong> 按鈕，照護低年級或識字量尚少之學童。</li>
      </ul>
    </div>
    <div class="card blue">
      <h4>3. 無障礙與操作快速鍵一覽</h4>
      <table class="tbl" style="margin:4px 0;font-size:8.6pt;">
        <tr><th style="width:30%;">按鍵 / 控制項</th><th>功能說明</th></tr>
        <tr><td><strong>Tab / Shift+Tab</strong></td><td>於所有按鈕與選項間依序移動高對比金色焦點外框（<code>:focus-visible</code>）。</td></tr>
        <tr><td><strong>空白鍵 (Space)</strong></td><td>於第 3 關步驟 ④「呼吸爆破」長按代替麥克風集氣。</td></tr>
        <tr><td><strong>Esc 鍵</strong></td><td>快速關閉放大鏡問答、課綱說明、學習報告或左右兩側抽屜。</td></tr>
        <tr><td><strong>Aa 大字高對比</strong></td><td>放大各關敘事台詞與選項文字並加深背景對比。</td></tr>
      </table>
    </div>
  </div>

  <div class="footer-bar"><span>《人體白海豹部隊 Body SEALs》完整使用說明與教學手冊</span><span>第 2 / 6 頁</span></div>

  <!-- Page 3: Stages 1 & 2 Detailed Guide -->
  <div class="page-break"></div>
  <div class="sec-title">四、分關卡操作詳解：第 1 關 & 第 2 關</div>

  <div class="grid-2 avoid-break" style="margin-bottom:10px;align-items:center;">
    <div class="shot-figure">
      <img src="{shot2}" alt="第 1 關顯微鏡大探索" />
      <div class="shot-caption">第 1 關：點擊發光點啟動「圓形放大鏡」局部特寫問答</div>
    </div>
    <div class="card">
      <h4>🔍 第 1 關：顯微鏡大探索（身體是一個大世界）</h4>
      <ol style="font-size:8.8pt;">
        <li><strong>玩法：</strong>畫面呈現金色「🔒 秘密 1～6」遮罩與藍色脈動掃描點，點擊任一點即開啟「顯微鏡放大鏡視窗」，並自動產生選項隨機排序（防背位置）。</li>
        <li><strong>教學引導點：</strong>依序帶學生認識「① 皮膚（表面）→ ② 穿過皮膚 → ③ 細胞的世界 → ④ 紅血球（運送氧氣）→ ⑤ 白血球（守護你）→ ⑥ 細胞（基本單位）」。</li>
        <li><strong>答錯補救：</strong>若選錯選項，該選項將反紅提示「看看左邊放大鏡裡的畫面再猜一次」，系統同步於背景匿名記錄誤答次數供教師於「📊 報告」回顧；答對後揭開原圖標籤並獲得防禦星。</li>
      </ol>
    </div>
  </div>

  <div class="grid-2 avoid-break" style="align-items:center;">
    <div class="shot-figure">
      <img src="{shot_s2}" alt="第 2 關大老闆的營養空投" />
      <div class="shot-caption">第 2 關：12 張食物卡分組辨識維生素 C、鋅與高糖油炸零食</div>
    </div>
    <div class="card safe">
      <h4>🥗 第 2 關：大老闆的營養空投</h4>
      <ol style="font-size:8.8pt;">
        <li><strong>三大食物陣營（共 12 張，每次隨機洗牌）：</strong>
          <ul>
            <li>🍊 <strong>維生素 C 蔬果（花椰菜、柳丁、奇異果、紅甜椒）：</strong>每項 +25% 防爆護盾，達 75% 以上即準備就緒。</li>
            <li>🛡️ <strong>含鋅補給（蛤蜊海鮮、牛肉、南瓜子堅果、水煮蛋）：</strong>每項 +25%，呼應 T 隊長台詞「除非裡面有鋅」。</li>
            <li>🍭 <strong>高糖油炸零食（棒棒糖、薯條、珍奶汽水、甜甜圈）：</strong>無法製造防爆護盾（維 C 下降 10%），搭配隊員趣味勸導語建立飲食辨識力。</li>
          </ul>
        </li>
        <li><strong>刻意實驗教學法：</strong>老師可先讓學生少拿蔬果（維 C &lt; 75%），直接出發第 3 關，觸發超有記憶點的「泡泡肚子痛反差救援劇情」！</li>
      </ol>
    </div>
  </div>

  <div class="footer-bar"><span>《人體白海豹部隊 Body SEALs》完整使用說明與教學手冊</span><span>第 3 / 6 頁</span></div>

  <!-- Page 4: Stages 3 & 4 + Report & FAQ -->
  <div class="page-break"></div>
  <div class="sec-title">五、分關卡操作詳解：第 3 關實戰 & 第 4 關總複習暨學習報告</div>

  <div class="grid-2 avoid-break" style="margin-bottom:8px;align-items:center;">
    <div class="shot-figure">
      <img src="{shot3}" alt="第 3 關軟木塞暈眩槍戰場" />
      <div class="shot-caption">第 3 關步驟 ②：物理游動與碰撞分離血管戰場（7 隻壞菌）</div>
    </div>
    <div class="card blue">
      <h4>⚡ 第 3 關：巡邏兵泡泡五步驟大作戰</h4>
      <ul style="font-size:8.6pt;">
        <li><strong>① 泡泡衝鋒：</strong>全班齊聲唸出「巡邏兵泡泡——出擊！」點擊按鈕迎戰。</li>
        <li><strong>② 軟木塞暈眩槍：</strong>點擊血管中游動的 7 隻壞菌發射軟木塞，「啵！」定住變成頭暈狀態。</li>
        <li><strong>③ 一口吞下：</strong>逐隻點擊頭暈壞菌，或全班齊喊「啊嗚——咕嚕！」一鍵全吞。</li>
        <li><strong>④ 呼吸爆破：</strong>點擊「開啟麥克風」讓全班對著麥克風大喊「呼——！」（附靈敏度滑桿），或按住按鈕 / 空白鍵集氣。若維 C &lt; 75% 將觸發「肚子痛警告」與下方 4 種緊急蔬果空投救援。</li>
        <li><strong>⑤ 嗝～完成：</strong>護盾啟動，壞菌安全分解光光！</li>
      </ul>
    </div>
  </div>

  <div class="grid-2 avoid-break" style="margin-bottom:8px;align-items:center;">
    <div class="shot-figure">
      <img src="{shot_medal}" alt="第 4 關大老闆認證勳章" />
      <div class="shot-caption">第 4 關完成頁面：團隊積分榜＋可列印「身體大老闆認證勳章」</div>
    </div>
    <div class="card warm">
      <h4>🏅 第 4 關：步驟排序・快問快答・評量報告匯出</h4>
      <ul style="font-size:8.6pt;">
        <li><strong>步驟排序（點選＋拖曳雙支援）：</strong>將打亂的 5 張劇情插畫放回第 1～5 步，按「確認作戰順序」即時標示紅／綠框並引導修正。</li>
        <li><strong>3 題總複習快問快答：</strong>強化「紅血球送氧氣」、「T 隊長的鋅」與「維生素 C 防爆護盾」。</li>
        <li><strong>📊 學習評量報告與匯出：</strong>點擊頂部「📊 報告」或勳章頁按鈕，可檢視匿名一次答對率、迷思概念補救清單，並支援匯出 <strong>CSV（UTF-8 BOM Excel 相容）</strong> 與標準 <strong>JSON（xAPI 1.0.3 學習紀錄結構）</strong>。</li>
      </ul>
    </div>
  </div>

  <div class="sec-title">六、常見操作問題排除（FAQ）</div>
  <table class="tbl avoid-break">
    <thead><tr><th style="width:28%;">常見狀況</th><th>建議處理方式</th></tr></thead>
    <tbody>
      <tr><td><strong>平板／電腦無麥克風或權限遭拒</strong></td><td>直接按住畫面橘色「按住不放集氣」大按鈕、連續點擊，或按住鍵盤 <strong>Space 空白鍵</strong>，一樣可完成「呼吸爆破」動畫。</td></tr>
      <tr><td><strong>離線狀態沒聽到語音朗讀</strong></td><td>部分精簡作業系統若未預裝中文 TTS 語音包，點擊「🗣️ 朗讀」會安全降級並保持畫面與 Web Audio 合成音效正常，可改由教師領讀或學生看大字版閱讀。</td></tr>
      <tr><td><strong>投影畫面文字需要再大一些</strong></td><td>點擊右上角 <strong>⛶ 全螢幕</strong> 並按下 <strong>Aa</strong> 啟用「大字／高對比模式」。</td></tr>
    </tbody>
  </table>

  <div class="footer-bar"><span>《人體白海豹部隊 Body SEALs》完整使用說明與教學手冊</span><span>第 4 / 6 頁</span></div>

  <!-- Page 5: 108 Curriculum & 40-min Lesson Plan -->
  <div class="page-break"></div>
  <div class="sec-title">七、108 課綱對應檢核暨 40 分鐘公開觀課教學教案設計</div>

  <div class="grid-2 avoid-break" style="margin-bottom:8px;align-items:center;">
    <div class="shot-figure">
      <img src="{shot_curr}" alt="軟體內建 108 課綱查詢介面" />
      <div class="shot-caption">軟體內建「ℹ️ 課綱說明」分頁，備課與觀課隨時一鍵查閱官方指標代碼</div>
    </div>
    <div class="card">
      <h4>教案基本資訊（國小一～四年級單節課 40 分鐘）</h4>
      <ul style="font-size:8.6pt;">
        <li><strong>單元名稱：</strong>人體白海豹部隊——身體守護者與營養小隊出動！</li>
        <li><strong>領域／跨領域：</strong>健康與體育領域（低年級可銜接生活課程；全階段融入閱讀素養教育、生命教育、安全教育）。</li>
        <li><strong>核心素養：</strong><span class="code">健體-E-A1</span> <span class="code">健體-E-A2</span> <span class="code">健體-E-B1</span> <span class="code">健體-E-C2</span></li>
        <li><strong>學習表現：</strong><span class="code">1a-I-1</span> <span class="code">1a-I-2</span> <span class="code">2a-I-1</span> <span class="code">2b-I-2</span> <span class="code">4a-I-1</span>（低）；<span class="code">1a-II-1</span> <span class="code">1a-II-2</span> <span class="code">2a-II-1</span> <span class="code">2b-II-1</span>（中）</li>
        <li><strong>學習內容：</strong><span class="code">Da-I-2</span> <span class="code">Ea-I-2</span> <span class="code">Fb-I-1</span> <span class="code">Fb-I-2</span>（低）；<span class="code">Da-II-1</span> <span class="code">Ea-II-1</span> <span class="code">Ea-II-2</span> <span class="code">Ea-II-3</span> <span class="code">Fb-II-1</span> <span class="code">Fb-II-2</span>（中）</li>
      </ul>
    </div>
  </div>

  <table class="tbl avoid-break">
    <thead>
      <tr>
        <th style="width:14%;">教學流程</th>
        <th style="width:10%;">時間</th>
        <th style="width:44%;">師生互動與數位教材操作步驟（善用 📖 小抄引導話術）</th>
        <th style="width:32%;">對應課綱與評量檢核</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>一、準備活動</strong><br/>情境破冰</td>
        <td>5 分鐘</td>
        <td>開啟繪本封面，引導學童聯想海軍海豹部隊與「身體守護部隊」的勇氣、觀察與合作精神；教師開啟 🏆 分組加分板激勵合作。</td>
        <td><span class="code">健體-E-A1</span><br/>口頭問答參與度。</td>
      </tr>
      <tr>
        <td><strong>二、發展活動 1</strong><br/>顯微探索</td>
        <td>8 分鐘</td>
        <td>進行第 1 關《顯微鏡大探索》，請小組代表上台點擊掃描點，透過圓形放大鏡觀察並共同決定答案，認識皮膚、紅血球、白血球與細胞。</td>
        <td><span class="code">1a-I-1</span> <span class="code">1a-II-1</span> <span class="code">Da-I-2</span> <span class="code">Fb-I-1</span><br/>實作探索與第 1 關答對率。</td>
      </tr>
      <tr>
        <td><strong>三、發展活動 2</strong><br/>營養大空投</td>
        <td>7 分鐘</td>
        <td>進入第 2 關空投食材，討論花椰菜／柳丁／奇異果／甜椒與蛤蜊／牛肉／堅果的差異。教師可透過小抄「切換維C護盾 10%」伏筆實驗。</td>
        <td><span class="code">1a-I-2</span> <span class="code">Ea-I-2</span> <span class="code">Ea-II-1</span> <span class="code">Ea-II-3</span><br/>食物分類與護盾達成率。</td>
      </tr>
      <tr>
        <td><strong>四、發展活動 3</strong><br/>五步驟實戰</td>
        <td>10 分鐘</td>
        <td>第 3 關全班齊喊口令衝鋒，輪流射擊軟木塞定住壞菌、「啊嗚咕嚕」吞下，並對麥克風（或空白鍵）合力完成「呼吸爆破」與低維 C 救援！</td>
        <td><span class="code">1a-II-2</span> <span class="code">2b-I-2</span> <span class="code">Fb-I-2</span> <span class="code">Fb-II-2</span><br/>動作配合度與操作完成。</td>
      </tr>
      <tr>
        <td><strong>五、綜合活動</strong><br/>排序與評量</td>
        <td>10 分鐘</td>
        <td>完成第 4 關五步驟圖卡重排與 3 題快問快答，頒發大老闆認證勳章；教師現場打開 📊 報告檢視全班迷思概念並約定「今日多吃蔬果」。</td>
        <td><span class="code">2a-II-1</span> <span class="code">2b-II-1</span> <span class="code">4a-I-1</span> <span class="code">Da-II-1</span><br/>圖卡排序紀錄與總複習統計。</td>
      </tr>
    </tbody>
  </table>

  <div class="footer-bar"><span>《人體白海豹部隊 Body SEALs》完整使用說明與教學手冊</span><span>第 5 / 6 頁</span></div>

  <!-- Page 6: Cybersecurity, Privacy, AI Disclosure & PSIRT -->
  <div class="page-break"></div>
  <div class="sec-title">八、資通安全規範、AI 揭露、個資保護暨維護應變說明（審查佐證）</div>

  <div class="grid-2 avoid-break" style="margin-bottom:10px;">
    <div class="shot-figure">
      <img src="{shot4}" alt="匿名評量報告與隱私宣告" />
      <div class="shot-caption">實作檢核畫面：匿名評量報告明確標註零個資儲存與匯出格式</div>
    </div>
    <div class="card safe">
      <h4>1. 資通安全與對外連線檢核摘要</h4>
      <ul style="font-size:8.7pt;">
        <li><strong>對外網路連線清冊：</strong><u>本產品無對外連線行為</u>。網頁標頭強制套用 CSP <code>connect-src 'none'; default-src 'none'; object-src 'none';</code>。</li>
        <li><strong>供應鏈安全：</strong>不依賴外部 CDN、第三方統計腳本（GA/Pixel）、雲端 AI 或任何中資、陸港澳廠商組件／主機。</li>
        <li><strong>傳輸加密（線上版）：</strong>部署於教育機關或廠商主機時全程強制採用 TLS 1.2 以上 HTTPS 加密。</li>
        <li><strong>輸入安全防禦（OWASP A03）：</strong>已清除所有動態 <code>innerHTML</code> 拼接，分組名稱與環境偏好採用白名單清洗與 TextNode 渲染，通過 XSS 注入測試。</li>
      </ul>
    </div>
  </div>

  <div class="card blue avoid-break" style="margin-bottom:10px;">
    <h4>2. 個人資料保護（兒少安全）與 AI 產品揭露</h4>
    <ul style="font-size:8.8pt;">
      <li><strong>個人資料保護與零註冊設計：</strong>本產品全流程免除個人帳號密碼，不要求輸入學童真實姓名、學號、身分證字號或肖像照片。本機僅存匿名團隊代稱與課堂暫存偏好；麥克風收音僅即時於本機記憶體運算能量條，不進行任何錄音、保存或傳送。</li>
      <li><strong>AI 產品資訊揭露表聲明：</strong>本產品「<strong>未使用任何生成式 AI 或外部機器學習模型</strong>」，所有提問解析、食物反應與呼吸爆破邏輯皆經教學團隊設計與確認，適合未滿 18 歲國小學童安全使用。</li>
      <li><strong>未來教育體系擴充架構（OpenID & 教育大數據）：</strong>本版已先行實作符合 ADL Experience API（xAPI 1.0.3）之學習歷程 JSON 匯出結構；後續配合學校端正式導入雲端教學管理需求時，可依教育部資科司規格串接 OpenID 單一簽入與教育大數據資料庫匿名學習事件上拋。</li>
    </ul>
  </div>

  <div class="card avoid-break">
    <h4>3. 產品版本管理、漏洞修補 SOP 與 PSIRT 事件應變機制</h4>
    <table class="tbl" style="margin:4px 0 0;font-size:8.6pt;">
      <thead><tr><th style="width:26%;">管理項目</th><th>維運執行規範與通報應變標準</th></tr></thead>
      <tbody>
        <tr><td><strong>語意化版本控管</strong></td><td>採用 SemVer <code>MAJOR.MINOR.PATCH</code>（現行正式版為 <code>v1.0.0</code>），每次更新均附帶發行紀錄（Changelog）並標示於產品內「ℹ️ 課綱說明」分頁。</td></tr>
        <tr><td><strong>資安檢測與定期覆檢</strong></td><td>每次重大版更皆執行靜態安全掃描、OWASP/XSS 實機測試及 CSP 合規檢驗，確保不存在中等（Medium）以上風險漏洞。</td></tr>
        <tr><td><strong>漏洞修補 SLA</strong></td><td>接獲高風險（High/Critical）漏洞通報於 24 小時內回應、72 小時內提供緩解與修補更新版；中低風險於 14 個工作日內釋出更新檔（單檔離線版同步提供置換）。</td></tr>
        <tr><td><strong>PSIRT 資安應變窗口</strong></td><td>依循「資通安全事件通報及應變辦法」，由申請廠商設置專責 PSIRT 技術聯絡人（[待申請廠商填具專責姓名、電話、psirt@公司網域]）配合學校與教育部聯防通報與跡證檢核。</td></tr>
      </tbody>
    </table>
  </div>

  <div class="footer-bar"><span>《人體白海豹部隊 Body SEALs》完整使用說明與教學手冊</span><span>第 6 / 6 頁</span></div>
</body>
</html>
"""
    render_pdf(html_doc, OUT_DIR / "使用說明與108課綱教學手冊_人體白海豹部隊.pdf")


def main():
    extra_dir = pathlib.Path("/tmp/moe_extra_shots")
    logo_path = build_logo()
    capture_screenshots(extra_dir)
    build_dm_pdf(logo_path, extra_dir)
    build_manual_pdf(logo_path, extra_dir)
    print("\n=== ALL MOE PACKAGE ASSETS GENERATED SUCCESSFULLY ===")


if __name__ == "__main__":
    main()
