#!/usr/bin/env python3
"""Generate v2.5.0 Cyber Pantheon Office pixel-art sprite variants:
1. Nap / sleeping animation on idle frames (0..3) for Gemini, ChatGPT, and Claude
   (closed peaceful curved eyes, cozy blush, gently resting 2-3px lower on desk).
2. Gemini sub-model hair palette variants:
   - gemini (classic starry blue-lavender-pink)
   - gemini_neon (electric cyan -> violet -> hot pink)
   - gemini_carbon (obsidian carbon -> cool slate -> silver + micro-gold sheen)
   - gemini_helium (champagne sunlit gold -> amber -> warm cream white)
   - gemini_hydrogen (pure crystal ice-cyan -> sky blue -> ice white)
3. Cute 4-frame floating pixel 'Zzz' sleep bubble (vfx/bubble_sleep.png).
"""

from __future__ import annotations

from pathlib import Path
from PIL import Image

ASSETS = Path(__file__).resolve().parents[1]
CHARS_DIR = ASSETS / "characters"
VFX_DIR = ASSETS / "vfx"

OUTLINE = (46, 26, 52, 255)      # #2e1a34
LASH_SOFT = (74, 46, 70, 255)    # #4a2e46
SKIN = (255, 228, 212, 255)      # #ffe4d4
BLUSH = (246, 150, 160, 255)     # #f696a0
SLEEP_MOUTH = (196, 102, 120, 255)


def hex_rgba(h: str) -> tuple[int, int, int, int]:
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 255)


# Exact RGB hair palette swaps for Gemini (preserves eyes, skin, starry tiara & outfit 100%)
GEMINI_HAIR_VARIANTS: dict[str, dict[tuple[int, int, int], tuple[int, int, int]]] = {
    "gemini_neon": {
        (0xDE, 0xE2, 0xFF): (0xA8, 0xE6, 0xFF),  # specular sheen -> electric sky glow
        (0x96, 0xA6, 0xF0): (0x4F, 0xAC, 0xFE),  # upper hair -> neon cyan-blue
        (0x6E, 0x6C, 0xC4): (0x5B, 0x3F, 0xD6),  # hair shadow -> rich neon violet
        (0xBA, 0xA0, 0xEC): (0x8B, 0x5C, 0xF6),  # mid hair -> vibrant purple
        (0xC4, 0xA8, 0xF0): (0xC0, 0x6C, 0xF8),  # lower mid -> neon orchid
        (0xF0, 0xA8, 0xD6): (0xFB, 0x72, 0x99),  # lower tips -> signature neon pink
        (0xFA, 0xB6, 0xD2): (0xFF, 0x9A, 0xC1),  # ear inner -> bright neon pink
    },
    "gemini_carbon": {
        (0xDE, 0xE2, 0xFF): (0xF3, 0xD9, 0x8B),  # specular sheen -> subtle micro-gold highlight
        (0x96, 0xA6, 0xF0): (0x4B, 0x55, 0x68),  # upper hair -> cool metallic slate
        (0x6E, 0x6C, 0xC4): (0x2B, 0x2D, 0x3A),  # hair shadow -> deep obsidian carbon
        (0xBA, 0xA0, 0xEC): (0x64, 0x74, 0x8B),  # mid hair -> crisp slate-grey
        (0xC4, 0xA8, 0xF0): (0x94, 0xA3, 0xB8),  # lower mid -> cool silver
        (0xF0, 0xA8, 0xD6): (0xE2, 0xE8, 0xF0),  # lower tips -> bright silver-grey
        (0xFA, 0xB6, 0xD2): (0xCB, 0xD5, 0xE1),  # ear inner -> soft metallic ash
    },
    "gemini_helium": {
        (0xDE, 0xE2, 0xFF): (0xFF, 0xFB, 0xEB),  # specular sheen -> luminous cream white
        (0x96, 0xA6, 0xF0): (0xFD, 0xE6, 0x8A),  # upper hair -> champagne sunlit gold
        (0x6E, 0x6C, 0xC4): (0xC4, 0x7A, 0x14),  # hair shadow -> warm honey amber shadow
        (0xBA, 0xA0, 0xEC): (0xF5, 0x9E, 0x0B),  # mid hair -> sunlit amber gold
        (0xC4, 0xA8, 0xF0): (0xFC, 0xD3, 0x4D),  # lower mid -> warm bright gold
        (0xF0, 0xA8, 0xD6): (0xFE, 0xF3, 0xC7),  # lower tips -> airy warm cream-gold
        (0xFA, 0xB6, 0xD2): (0xFD, 0xE6, 0x8A),  # ear inner -> soft champagne gold
    },
    "gemini_hydrogen": {
        (0xDE, 0xE2, 0xFF): (0xF0, 0xF9, 0xFF),  # specular sheen -> pure ice specular
        (0x96, 0xA6, 0xF0): (0x38, 0xBD, 0xF8),  # upper hair -> pure crystal ice-blue
        (0x6E, 0x6C, 0xC4): (0x0C, 0x6A, 0xA8),  # hair shadow -> glacial azure shadow
        (0xBA, 0xA0, 0xEC): (0x7D, 0xD3, 0xFC),  # mid hair -> crystal sky cyan
        (0xC4, 0xA8, 0xF0): (0xBA, 0xE6, 0xFD),  # lower mid -> translucent frost blue
        (0xF0, 0xA8, 0xD6): (0xE0, 0xF2, 0xFE),  # lower tips -> ice-white cyan
        (0xFA, 0xB6, 0xD2): (0xBA, 0xE6, 0xFD),  # ear inner -> pale ice blue
    },
}


def apply_hair_palette(img: Image.Image, mapping: dict[tuple[int, int, int], tuple[int, int, int]]) -> Image.Image:
    out = img.copy().convert("RGBA")
    px = out.load()
    w, h = out.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            rep = mapping.get((r, g, b))
            if rep is not None:
                px[x, y] = (rep[0], rep[1], rep[2], a)
    return out


def make_nap_frame(frame0: Image.Image, breath_drop: int, sigh: bool) -> Image.Image:
    """Turn frame 0 (32x32) into a cozy afternoon-nap frame:
    - Peaceful curved closed sleeping eyes
    - Soft rosy blush & gentle sleeping mouth
    - Shifted down 2-3px so chin/cheeks rest cozily toward the desk in a breathing rhythm
    """
    f = frame0.copy().convert("RGBA")
    px = f.load()

    # Clear open eye areas (x=11..13, 18..20; y=14..16) with warm skin
    for y in (14, 15, 16):
        for x in (11, 12, 13, 18, 19, 20):
            if px[x, y][3] > 0:
                px[x, y] = SKIN
    # Also soften upper dark eye-lash pixels on y=13 (e.g. ChatGPT/Claude top lash) to skin so sleeping eyes look peaceful
    for x in (11, 12, 13, 18, 19, 20):
        if px[x, 13][:3] == (0x2E, 0x1A, 0x34):
            px[x, 13] = SKIN

    # Draw peaceful curved closed sleeping eyes (︶  ︶)
    for lx in (11, 13):
        px[lx, 15] = LASH_SOFT
    px[12, 16] = OUTLINE
    for rx in (18, 20):
        px[rx, 15] = LASH_SOFT
    px[19, 16] = OUTLINE

    # Rosy sleeping cheeks
    for bx in (11, 12, 19, 20):
        px[bx, 18] = BLUSH

    # Soft sleeping mouth (tiny breathing 'o' on exhale frames)
    if sigh:
        px[15, 18] = SLEEP_MOUTH
        px[16, 18] = SKIN
    else:
        px[15, 18] = SLEEP_MOUTH
        px[16, 18] = SLEEP_MOUTH

    # Shift down gently toward desk (bottom rows >= 26 are tucked behind desk front)
    shifted = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    shifted.paste(f, (0, breath_drop))
    return shifted


def build_nap_strip(src_strip: Image.Image) -> Image.Image:
    """Replace idle frames 0..3 with cozy 4-frame nap animation, preserving typing (4..7) & thinking (8..9)."""
    out = src_strip.copy().convert("RGBA")
    f0 = src_strip.crop((0, 0, 32, 32))
    # Gentle slow nap breathing cycle: resting -> deeper exhale -> resting -> slight rise
    specs = [
        (2, False),
        (2, False),
        (3, True),
        (2, True),
    ]
    for idx, (drop, sigh) in enumerate(specs):
        nap_f = make_nap_frame(f0, breath_drop=drop, sigh=sigh)
        out.paste(nap_f, (idx * 32, 0))
    return out


def draw_pixel_z(px, x0: int, y0: int, small: bool, fg: tuple[int, int, int, int], outline: tuple[int, int, int, int]) -> None:
    """Draw a crisp 4x4 (small 'z') or 5x5 (large 'Z') unmistakable pixel Z with dark 1px outline."""
    if small:
        pts = [
            (0, 0), (1, 0), (2, 0), (3, 0),
            (2, 1),
            (1, 2),
            (0, 3), (1, 3), (2, 3), (3, 3),
        ]
    else:
        pts = [
            (0, 0), (1, 0), (2, 0), (3, 0), (4, 0),
            (3, 1),
            (2, 2),
            (1, 3),
            (0, 4), (1, 4), (2, 4), (3, 4), (4, 4),
        ]
    # Outline first (4-neighbor)
    for dx, dy in pts:
        for ox, oy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            tx, ty = x0 + dx + ox, y0 + dy + oy
            if 0 <= tx < px.size[0] and 0 <= ty < px.size[1]:
                if px.getpixel((tx, ty))[3] == 0:
                    px.putpixel((tx, ty), outline)
    # Foreground pixels
    for dx, dy in pts:
        tx, ty = x0 + dx, y0 + dy
        if 0 <= tx < px.size[0] and 0 <= ty < px.size[1]:
            px.putpixel((tx, ty), fg)


def build_sleep_bubble() -> Image.Image:
    """Create a 4-frame 18x16 floating pixel 'zZ' sleep indicator (72x16 strip)."""
    strip = Image.new("RGBA", (72, 16), (0, 0, 0, 0))
    out_c = (32, 22, 52, 235)
    c1 = (232, 240, 255, 255)   # bright dream white-blue
    c2 = (165, 180, 252, 255)   # soft pastel lavender-blue
    c3 = (129, 140, 248, 225)   # fading dreamy indigo

    frames_spec = [
        # Frame 0: small z rising from bottom-left
        [(2, 10, True, c1)],
        # Frame 1: small z + medium Z appearing
        [(2, 9, True, c2), (7, 4, False, c1)],
        # Frame 2: drifting higher + small top-right z
        [(1, 10, True, c1), (6, 5, False, c2), (12, 1, True, c1)],
        # Frame 3: top Z & z floating away softly
        [(7, 3, False, c3), (12, 0, True, c2)],
    ]
    for idx, items in enumerate(frames_spec):
        frame = Image.new("RGBA", (18, 16), (0, 0, 0, 0))
        for x0, y0, small, col in items:
            draw_pixel_z(frame, x0, y0, small, col, out_c)
        strip.paste(frame, (idx * 18, 0))
    return strip


def main() -> None:
    # 1. Load originals (preserve pristine source copies on first run? We derive nap strips cleanly!)
    # Save nap-upgraded strips as separate *_nap_strip.png so originals remain lossless & idempotent
    base_gemini = Image.open(CHARS_DIR / "gemini_strip.png").convert("RGBA")
    base_chatgpt = Image.open(CHARS_DIR / "chatgpt_strip.png").convert("RGBA")
    base_claude = Image.open(CHARS_DIR / "claude_strip.png").convert("RGBA")

    outputs: dict[str, Image.Image] = {
        "gemini": build_nap_strip(base_gemini),
        "chatgpt": build_nap_strip(base_chatgpt),
        "claude": build_nap_strip(base_claude),
    }
    for variant_name, mapping in GEMINI_HAIR_VARIANTS.items():
        recolored = apply_hair_palette(base_gemini, mapping)
        outputs[variant_name] = build_nap_strip(recolored)

    for name, img in outputs.items():
        out_path = CHARS_DIR / f"{name}_v25_strip.png"
        img.save(out_path)
        print(f"Wrote {out_path.name} ({img.size[0]}x{img.size[1]})")

    sleep_bubble = build_sleep_bubble()
    sleep_path = VFX_DIR / "bubble_sleep.png"
    sleep_bubble.save(sleep_path)
    print(f"Wrote {sleep_path.name} ({sleep_bubble.size[0]}x{sleep_bubble.size[1]})")

    # Generate 8x visual QA sheet showing Nap (frame 0, 2) + Typing (frame 4) + Thinking (frame 8) for all 7 chars + sleep bubble
    qa_dir = Path("/home/zhuelly/.gemini/antigravity/brain/47358ded-72cd-475c-a393-992aaa87d1f9/scratch")
    qa_dir.mkdir(parents=True, exist_ok=True)
    order = ["gemini", "gemini_neon", "gemini_carbon", "gemini_helium", "gemini_hydrogen", "claude", "chatgpt"]
    scale = 6
    cell = 32 * scale
    sheet = Image.new("RGBA", (cell * 4 + 24, cell * len(order) + 96), (26, 20, 38, 255))
    for row_idx, name in enumerate(order):
        strip = outputs[name]
        for col_idx, f_idx in enumerate((0, 2, 4, 8)):
            crop = strip.crop((f_idx * 32, 0, (f_idx + 1) * 32, 32))
            up = crop.resize((cell, cell), Image.NEAREST)
            sheet.paste(up, (12 + col_idx * cell, 12 + row_idx * cell), up)
    # Add 4 frames of sleep bubble at bottom
    for b_idx in range(4):
        bcrop = sleep_bubble.crop((b_idx * 18, 0, (b_idx + 1) * 18, 16))
        bup = bcrop.resize((18 * 5, 16 * 5), Image.NEAREST)
        sheet.paste(bup, (20 + b_idx * 102, 12 + len(order) * cell + 4), bup)

    # Also extract seamless 32x32 floor tile & 224x80 top wall slice per theme for dynamic N-row rooms!
    for th in ("cozy_wood", "cyber_violet", "midnight_neon"):
        rm_dir = ASSETS / "furniture" / th / "room"
        rb = Image.open(rm_dir / "room_base.png").convert("RGBA")
        # Top wall + window light + upper floor (y=0..80, above the rug at y=92)
        rb.crop((0, 0, 224, 80)).save(rm_dir / "room_top.png")
        # Clean unobstructed 32x32 floor tile (x=16..48, y=56..88 is pure floor in all 3 themes)
        rb.crop((16, 56, 48, 88)).save(rm_dir / "floor_tile.png")
        # Crisp bottom rug band (x=40..192, y=92..140 -> 152x48 rug extracted cleanly from room_base)
        rb.crop((40, 92, 192, 140)).save(rm_dir / "rug_band.png")
        print(f"Sliced dynamic room assets for {th}")
    qa_out = qa_dir / "v25_sprites_qa.png"
    sheet.save(qa_out)
    print(f"Saved QA sheet: {qa_out}")


if __name__ == "__main__":
    main()
