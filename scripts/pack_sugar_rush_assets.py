#!/usr/bin/env python3
"""
Packs the 3D raytraced Sugar Rush 1000 RGBA sprites into:
- Individual transparent WebP sprites (src/games/sugar-rush-1000/assets/sprites/*.webp + public/)
- PixiJS v8 spritesheet atlas (symbols-atlas.webp + symbols-atlas.json)
- 3D Pastel Candy Factory background (sugar-factory-bg.webp)
- High-res commercial Lobby cover art (src/lobby/assets/sugar-rush-1000.webp)
"""

import json
import math
import os
import random
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

RAW_DIR = "/tmp/sr_raw"
ASSET_DIR = "/home/antigravity/src/games/sugar-rush-1000/assets"
SPRITE_DIR = os.path.join(ASSET_DIR, "sprites")
PUB_DIR = "/home/antigravity/public/assets/sugar-rush-1000"
LOBBY_ASSET = "/home/antigravity/src/lobby/assets/sugar-rush-1000.webp"
LOBBY_PUB = "/home/antigravity/public/assets/lobby/sugar-rush-1000.webp"

os.makedirs(SPRITE_DIR, exist_ok=True)
os.makedirs(PUB_DIR, exist_ok=True)
os.makedirs(os.path.dirname(LOBBY_ASSET), exist_ok=True)
os.makedirs(os.path.dirname(LOBBY_PUB), exist_ok=True)

SPRITE_SIZE = 384
FINAL_CELL = 256

SYMBOLS = [
    "gummy_orange",
    "gummy_purple",
    "gummy_red",
    "star_green",
    "jelly_pink",
    "heart_orange",
    "round_pink",
    "scatter",
]

FONT_PATHS = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
]


def load_font(size: int):
    for fp in FONT_PATHS:
        if os.path.exists(fp):
            return ImageFont.truetype(fp, size)
    return ImageFont.load_default()


def enhance_sprite(name: str, img: Image.Image) -> Image.Image:
    # Auto-trim with generous padding so every symbol fills ~88% of its 256x256 cell uniformly
    bbox = img.getbbox()
    if bbox:
        cropped = img.crop(bbox)
        w, h = cropped.size
        scale = int(FINAL_CELL * (0.90 if name == "scatter" else 0.86)) / max(w, h)
        nw, nh = max(1, int(w * scale)), max(1, int(h * scale))
        resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", (FINAL_CELL, FINAL_CELL), (0, 0, 0, 0))
        ox = (FINAL_CELL - nw) // 2
        oy = (FINAL_CELL - nh) // 2 - (4 if name == "scatter" else 0)
        canvas.paste(resized, (ox, max(2, oy)), resized)
    else:
        canvas = img.resize((FINAL_CELL, FINAL_CELL), Image.Resampling.LANCZOS)

    # Subtle rich candy saturation & contrast boost
    rgb = canvas.convert("RGB")
    alpha = canvas.getchannel("A")
    rgb = ImageEnhance.Color(rgb).enhance(1.16)
    rgb = ImageEnhance.Contrast(rgb).enhance(1.06)
    canvas = Image.merge("RGBA", (*rgb.split(), alpha))

    # Soft studio contact drop shadow / rim glow for pop against pastel & dark multiplier spots
    shadow_alpha = alpha.filter(ImageFilter.GaussianBlur(radius=4))
    shadow = Image.new("RGBA", (FINAL_CELL, FINAL_CELL), (25, 6, 35, 0))
    shadow.putalpha(shadow_alpha.point(lambda a: int(a * 0.42)))
    out = Image.new("RGBA", (FINAL_CELL, FINAL_CELL), (0, 0, 0, 0))
    out.paste(shadow, (0, 4), shadow)
    out.paste(canvas, (0, 0), canvas)

    # For Scatter Rocket, add a sleek golden-crimson "SCATTER" ribbon pill at bottom
    if name == "scatter":
        draw = ImageDraw.Draw(out)
        pill_w, pill_h = 178, 42
        px0 = (FINAL_CELL - pill_w) // 2
        py0 = FINAL_CELL - pill_h - 8
        # Gold border pill
        draw.rounded_rectangle(
            [px0 - 3, py0 - 3, px0 + pill_w + 3, py0 + pill_h + 3],
            radius=21,
            fill=(255, 214, 70, 255),
        )
        draw.rounded_rectangle(
            [px0, py0, px0 + pill_w, py0 + pill_h],
            radius=18,
            fill=(195, 16, 72, 255),
        )
        font = load_font(27)
        text = "SCATTER"
        tb = draw.textbbox((0, 0), text, font=font)
        tw, th = tb[2] - tb[0], tb[3] - tb[1]
        tx = px0 + (pill_w - tw) // 2
        ty = py0 + (pill_h - th) // 2 - 3
        draw.text((tx + 2, ty + 2), text, font=font, fill=(60, 5, 25, 220))
        draw.text((tx, ty), text, font=font, fill=(255, 248, 210, 255))

    return out


def main():
    sprites = {}
    for name in SYMBOLS:
        raw_path = os.path.join(RAW_DIR, f"{name}.rgba")
        with open(raw_path, "rb") as f:
            data = f.read()
        raw_img = Image.frombytes("RGBA", (SPRITE_SIZE, SPRITE_SIZE), data)
        final_img = enhance_sprite(name, raw_img)
        sprites[name] = final_img

        final_img.save(os.path.join(SPRITE_DIR, f"{name}.webp"), "WEBP", quality=92, method=6)
        final_img.save(os.path.join(PUB_DIR, f"{name}.webp"), "WEBP", quality=92, method=6)
        print(f"Saved sprite: {name}.webp")

    # Pack 4x2 spritesheet atlas (1024 x 512)
    cols, rows = 4, 2
    atlas_w, atlas_h = cols * FINAL_CELL, rows * FINAL_CELL
    atlas = Image.new("RGBA", (atlas_w, atlas_h), (0, 0, 0, 0))
    frames = {}
    for idx, name in enumerate(SYMBOLS):
        cx = (idx % cols) * FINAL_CELL
        cy = (idx // cols) * FINAL_CELL
        atlas.paste(sprites[name], (cx, cy), sprites[name])
        frames[name] = {
            "frame": {"x": cx, "y": cy, "w": FINAL_CELL, "h": FINAL_CELL},
            "rotated": False,
            "trimmed": False,
            "spriteSourceSize": {"x": 0, "y": 0, "w": FINAL_CELL, "h": FINAL_CELL},
            "sourceSize": {"w": FINAL_CELL, "h": FINAL_CELL},
            "anchor": {"x": 0.5, "y": 0.5},
        }

    atlas_meta = {
        "frames": frames,
        "meta": {
            "app": "RoyalSweets3DPacker",
            "version": "1.0",
            "image": "symbols-atlas.webp",
            "format": "RGBA8888",
            "size": {"w": atlas_w, "h": atlas_h},
            "scale": "1",
        },
    }

    atlas.save(os.path.join(ASSET_DIR, "symbols-atlas.webp"), "WEBP", quality=92, method=6)
    atlas.save(os.path.join(PUB_DIR, "symbols-atlas.webp"), "WEBP", quality=92, method=6)
    with open(os.path.join(ASSET_DIR, "symbols-atlas.json"), "w") as f:
        json.dump(atlas_meta, f, indent=2)
    with open(os.path.join(PUB_DIR, "symbols-atlas.json"), "w") as f:
        json.dump(atlas_meta, f, indent=2)
    print("Packed symbols-atlas.webp + symbols-atlas.json")

    # Process 1280x720 Pastel Candy Factory background with luminous pastel sparkles
    bg_raw_path = os.path.join(RAW_DIR, "sugar-factory-bg.rgb")
    with open(bg_raw_path, "rb") as f:
        bg_data = f.read()
    bg = Image.frombytes("RGB", (1280, 720), bg_data)
    # Rich vibrant pastel candy palette without harsh white blowout
    bg = ImageEnhance.Color(bg).enhance(1.28)
    bg = ImageEnhance.Brightness(bg).enhance(0.92)
    bg = ImageEnhance.Contrast(bg).enhance(1.08)

    # Add crisp warm cotton-candy sky tint & luminous white/gold sparkles
    tint = Image.new("RGBA", (1280, 720), (0, 0, 0, 0))
    tdraw = ImageDraw.Draw(tint)
    for y in range(720):
        frac = y / 719.0
        if frac < 0.45:
            # Vibrant lilac-sky top framing
            a = int(68 * (1.0 - frac / 0.45))
            tdraw.line([(0, y), (1280, y)], fill=(128, 72, 210, a))
        else:
            # Deep rose-berry pastel frosting bottom grounding
            a = int(52 * ((frac - 0.45) / 0.55))
            tdraw.line([(0, y), (1280, y)], fill=(215, 58, 145, a))

    bg_rgba = bg.convert("RGBA")
    bg_rgba.alpha_composite(tint)

    sparkle = Image.new("RGBA", (1280, 720), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(sparkle)
    rng = random.Random(1000)
    for _ in range(55):
        bx = rng.randint(24, 1256)
        by = rng.randint(24, 696)
        br = rng.randint(4, 14)
        sdraw.ellipse([bx - br, by - br, bx + br, by + br], fill=(255, 250, 225, 110))
    sparkle = sparkle.filter(ImageFilter.GaussianBlur(radius=4))
    bg_rgba.alpha_composite(sparkle)
    bg_final = bg_rgba.convert("RGB")
    bg_final.save(os.path.join(ASSET_DIR, "sugar-factory-bg.webp"), "WEBP", quality=88, method=6)
    bg_final.save(os.path.join(PUB_DIR, "sugar-factory-bg.webp"), "WEBP", quality=88, method=6)
    print("Saved sugar-factory-bg.webp")

    # Compose vibrant commercial Lobby Cover (960x600)
    cover = bg_final.resize((960, 600), Image.Resampling.LANCZOS).convert("RGBA")

    # Radial pastel-gold sunburst glow behind center hero candies
    glow = Image.new("RGBA", (960, 600), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow)
    cx, cy = 480, 290
    for r in range(320, 40, -18):
        alpha_v = int(26 * (1 - r / 340))
        gdraw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(255, 220, 120, alpha_v))
    # Subtle glowing 7x7 multiplier tile motif in backdrop
    for gx in range(-2, 3):
        for gy in range(-1, 2):
            tx = cx + gx * 116 - 50
            ty = cy + gy * 116 - 50
            gdraw.rounded_rectangle(
                [tx, ty, tx + 100, ty + 100],
                radius=18,
                fill=(236, 72, 153, 32),
                outline=(255, 215, 110, 75),
                width=2,
            )
    glow = glow.filter(ImageFilter.GaussianBlur(radius=3))
    cover.alpha_composite(glow)

    # Arrange our real 3D raytraced symbols in an iconic commercial hero composition
    placements = [
        ("gummy_purple", 155, 235, 190, -14),
        ("gummy_orange", 805, 235, 190, 14),
        ("star_green", 240, 445, 170, -18),
        ("jelly_pink", 725, 440, 170, 16),
        ("heart_orange", 135, 420, 145, -10),
        ("gummy_red", 830, 425, 145, 12),
        ("round_pink", 365, 295, 250, -8),
        ("scatter", 585, 275, 285, 6),
    ]
    for name, px, py, sz, angle in placements:
        sp = sprites[name].resize((sz, sz), Image.Resampling.LANCZOS)
        if angle != 0:
            sp = sp.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True)
        cover.alpha_composite(sp, (px - sp.width // 2, py - sp.height // 2))

    # Glowing "1024×" neon badge in lower-center of cover
    cdraw = ImageDraw.Draw(cover)
    bx0, by0, bx1, by1 = 385, 470, 575, 536
    cdraw.rounded_rectangle([bx0 - 4, by0 - 4, bx1 + 4, by1 + 4], radius=24, fill=(255, 215, 70, 245))
    cdraw.rounded_rectangle([bx0, by0, bx1, by1], radius=20, fill=(190, 24, 93, 245))
    f_badge = load_font(38)
    btxt = "1024×"
    bb = cdraw.textbbox((0, 0), btxt, font=f_badge)
    btw, bth = bb[2] - bb[0], bb[3] - bb[1]
    cdraw.text((480 - btw // 2 + 2, 503 - bth // 2 - 4), btxt, font=f_badge, fill=(65, 8, 30, 220))
    cdraw.text((480 - btw // 2, 503 - bth // 2 - 6), btxt, font=f_badge, fill=(255, 248, 215, 255))

    cover.convert("RGB").save(LOBBY_ASSET, "WEBP", quality=90, method=6)
    cover.convert("RGB").save(LOBBY_PUB, "WEBP", quality=90, method=6)
    print("Saved commercial Lobby cover: sugar-rush-1000.webp")


if __name__ == "__main__":
    main()
