#!/usr/bin/env python3
"""
Generate high-res 2.5-head-tall Q-chibi Pixel Art sprite sheets (64x80 per frame, 20 frames)
for Cyber Pantheon Pet (Gemini/Hajimi, Claude, ChatGPT/Dragon, Grok).

Animations (4 frames each, horizontal strip 1280x80):
  0..3  : idle  (breathing, hair sway, wing/tiara hover)
  4..7  : pet   (blush, happy sway, floating pixel hearts)
  8..11 : feed  (snack prop + happy munch bounce)
  12..15: play  (energetic hop + character prop / wing flutter)
  16..19: poke  (flustered recoil + arms up + pixel ! mark)

Strict AGENTS.md §3 On-Model Guardrails:
  - Gemini (hajimi): Long wavy blue->lavender->pink gradient hair, FLOATING champagne-gold
    starry tiara crown (NOT a plain halo ring), heterochromia (rose-pink right eye, amber-gold
    left eye - rendered dynamically in canvas), starry navy-and-white ruffled outfit, loose
    socks & lavender Mary Janes, NO :3 cat mouth.
  - ChatGPT (dragon): Pure white long wavy hair, silver ringed horns, pure white dragon wings
    (clearly visible), scaled white tail, ivory high-slit dress, pure white strappy shoes,
    NO bare dragon claws, NO clouds.
  - Claude (claude): Warm terracotta orange wavy hair, sunflower starburst hairpiece, gold-laced
    ivory saintess veil, black corset ivory Victorian dress, ivory lace-up boots, NO book.
  - Grok (grok): Golden-blonde twin-tails with black ribbons, sapphire-blue eyes, HUMAN ears
    (NO animal ears), black velvet/lace gothic tiered dress, asymmetric sheer black + fishnet
    thigh-high stockings, black lace-up boots.
"""

import math
import os
from PIL import Image, ImageDraw

FW, FH = 64, 80
FRAMES_PER_ANIM = 4
ANIMS = ["idle", "pet", "feed", "play", "poke"]
TOTAL_FRAMES = FRAMES_PER_ANIM * len(ANIMS)

OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "media", "pixel")


def rgba(hex_str: str, a: int = 255):
    h = hex_str.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


def lerp_color(c1, c2, t: float):
    t = max(0.0, min(1.0, t))
    return tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(4))


OUTLINE = rgba("#22182b")
SKIN = rgba("#ffe7da")
SKIN_SHADE = rgba("#f2c2b0")
SKIN_HI = rgba("#fff4ec")
BLUSH = rgba("#ff8ba7", 190)
WHITE = rgba("#ffffff")
SCLERA = rgba("#f8f9ff")
SCLERA_SHADE = rgba("#dce3f5")


def px(img: Image.Image, x: int, y: int, col):
    if 0 <= x < img.width and 0 <= y < img.height and col[3] > 0:
        if col[3] == 255:
            img.putpixel((x, y), col)
        else:
            bg = img.getpixel((x, y))
            a = col[3] / 255.0
            out_a = a + (bg[3] / 255.0) * (1 - a)
            if out_a <= 0:
                return
            r = int((col[0] * a + bg[0] * (bg[3] / 255.0) * (1 - a)) / out_a)
            g = int((col[1] * a + bg[1] * (bg[3] / 255.0) * (1 - a)) / out_a)
            b = int((col[2] * a + bg[2] * (bg[3] / 255.0) * (1 - a)) / out_a)
            img.putpixel((x, y), (r, g, b, int(out_a * 255)))


def fill_rect(img, x0, y0, x1, y1, col):
    for y in range(int(y0), int(y1) + 1):
        for x in range(int(x0), int(x1) + 1):
            px(img, x, y, col)


def fill_ellipse(img, cx, cy, rx, ry, col, outline=None):
    for y in range(int(cy - ry - 1), int(cy + ry + 2)):
        for x in range(int(cx - rx - 1), int(cx + rx + 2)):
            dx = (x - cx) / max(0.5, rx)
            dy = (y - cy) / max(0.5, ry)
            d = dx * dx + dy * dy
            if d <= 1.0:
                px(img, x, y, col)
            elif outline and d <= 1.28:
                px(img, x, y, outline)


def draw_pixel_heart(img, cx, cy, col):
    pts = [
        (-2, -1), (-1, -2), (1, -2), (2, -1),
        (-2, 0), (-1, 0), (0, -1), (1, 0), (2, 0),
        (-1, 1), (0, 1), (1, 1), (0, 2),
    ]
    for dx, dy in pts:
        px(img, cx + dx, cy + dy, col)
    px(img, cx - 1, cy - 1, WHITE)


def draw_pixel_star(img, cx, cy, col):
    for dx, dy in [(0, -2), (0, -1), (0, 0), (0, 1), (0, 2), (-2, 0), (-1, 0), (1, 0), (2, 0)]:
        px(img, cx + dx, cy + dy, col)
    px(img, cx, cy, WHITE)


def draw_outline_pass(img: Image.Image, outline_col=OUTLINE):
    """Add crisp 1px dark outline around opaque pixels that border transparent pixels."""
    w, h = img.size
    src = img.copy()
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            if src.getpixel((x, y))[3] == 0:
                for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                    if src.getpixel((nx, ny))[3] >= 220:
                        img.putpixel((x, y), outline_col)
                        break


def draw_common_head_and_face(img, cx, head_y, anim, f, hair_fn, char_key):
    """Draw 2.5-head-tall Q-chibi head, ears, cheeks, eye sockets, and natural mouth."""
    # Face oval (24px wide x 22px tall)
    fill_ellipse(img, cx, head_y + 13, 12.2, 10.6, SKIN)
    # Soft chin/temple shading
    for x in range(cx - 10, cx + 11):
        if abs(x - cx) >= 9:
            px(img, x, head_y + 14, SKIN_SHADE)
            px(img, x, head_y + 15, SKIN_SHADE)
    for x in range(cx - 5, cx + 6):
        px(img, x, head_y + 23, SKIN_SHADE)
    # Subtle forehead highlight
    fill_rect(img, cx - 4, head_y + 7, cx + 4, head_y + 8, SKIN_HI)

    # Human ears (explicitly visible for Grok & subtle for all)
    for side in (-1, 1):
        ex = cx + side * 12
        fill_rect(img, ex - 1, head_y + 12, ex + 1, head_y + 16, SKIN)
        px(img, ex, head_y + 14, SKIN_SHADE)

    # Soft cheek blush (brighter during pet/poke)
    blush_a = 225 if anim in ("pet", "poke") else 135
    bcol = (255, 130, 165, blush_a)
    for side in (-1, 1):
        bx = cx + side * 8
        fill_rect(img, bx - 1, head_y + 17, bx + 1, head_y + 18, bcol)

    # Eye sockets (white sclera + upper dark lash; iris/pupil drawn dynamically in JS for mouse tracking!)
    # Left eye center: (cx - 6, head_y + 13), Right eye center: (cx + 6, head_y + 13)
    if anim == "pet":
        # Happy curved closed eyes (^ ^)
        for side in (-1, 1):
            ex = cx + side * 6
            ey = head_y + 13
            for dx, dy in [(-3, 1), (-2, 0), (-1, -1), (0, -1), (1, -1), (2, 0), (3, 1)]:
                px(img, ex + dx, ey + dy, OUTLINE)
                px(img, ex + dx, ey + dy + 1, OUTLINE)
    elif anim == "poke" and f % 2 == 1:
        # Flustered > < eyes
        for side in (-1, 1):
            ex = cx + side * 6
            ey = head_y + 13
            if side == -1:
                pts = [(-2, -2), (-1, -1), (0, 0), (-1, 1), (-2, 2)]
            else:
                pts = [(2, -2), (1, -1), (0, 0), (1, 1), (2, 2)]
            for dx, dy in pts:
                px(img, ex + dx, ey + dy, OUTLINE)
                px(img, ex + dx, ey + dy + 1, OUTLINE)
    else:
        for side in (-1, 1):
            ex = cx + side * 6
            ey = head_y + 13
            # Sclera 7x7 rounded box
            fill_rect(img, ex - 3, ey - 2, ex + 3, ey + 3, SCLERA)
            fill_rect(img, ex - 2, ey - 3, ex + 2, ey - 3, SCLERA_SHADE)
            fill_rect(img, ex - 3, ey - 2, ex + 3, ey - 2, SCLERA_SHADE)
            # Crisp upper eyelash
            fill_rect(img, ex - 3, ey - 3, ex + 3, ey - 3, OUTLINE)
            px(img, ex + side * 4, ey - 2, OUTLINE)
            px(img, ex - side * 3, ey - 2, OUTLINE)
            # Subtle lower lash dot
            fill_rect(img, ex - 2, ey + 4, ex + 2, ey + 4, rgba("#5a4468", 160))

    # Mouth (natural anime smile / happy open / surprised 'o' — STRICTLY NO :3 mouth!)
    my = head_y + 19
    if anim == "feed":
        if f % 2 == 0:
            # Happy open eating 'D'
            fill_rect(img, cx - 2, my, cx + 2, my + 2, rgba("#d95b7a"))
            fill_rect(img, cx - 1, my + 1, cx + 1, my + 2, rgba("#ff8fa8"))
            fill_rect(img, cx - 2, my, cx + 2, my, OUTLINE)
        else:
            # Satisfied munching smile
            fill_rect(img, cx - 2, my + 1, cx + 2, my + 1, rgba("#b85c6e"))
            px(img, cx - 2, my, rgba("#b85c6e"))
            px(img, cx + 2, my, rgba("#b85c6e"))
    elif anim == "poke":
        # Small surprised 'o'
        fill_rect(img, cx - 1, my, cx + 1, my + 2, rgba("#d95b7a"))
        px(img, cx, my + 1, rgba("#ff9eb5"))
    elif anim in ("pet", "play"):
        # Warm happy open smile
        fill_rect(img, cx - 2, my, cx + 2, my + 1, rgba("#e06884"))
        px(img, cx - 2, my, OUTLINE)
        px(img, cx + 2, my, OUTLINE)
        px(img, cx - 1, my + 2, rgba("#d95b7a"))
        px(img, cx, my + 2, rgba("#d95b7a"))
        px(img, cx + 1, my + 2, rgba("#d95b7a"))
    else:
        # Natural gentle anime smile (NO :3)
        px(img, cx - 2, my, rgba("#a65466"))
        px(img, cx - 1, my + 1, rgba("#a65466"))
        px(img, cx, my + 1, rgba("#a65466"))
        px(img, cx + 1, my + 1, rgba("#a65466"))
        px(img, cx + 2, my, rgba("#a65466"))


def draw_gemini_frame(anim: str, f: int) -> Image.Image:
    """Gemini (哈基米): Long wavy blue-lavender-pink gradient hair, FLOATING champagne-gold
    starry tiara crown (NOT plain halo), starry navy-and-white ruffled outfit, loose socks &
    lavender Mary Janes, NO :3 mouth."""
    img = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    cx = 32
    bob = [0, -1, 0, 1][f] if anim == "idle" else ([-1, -2, -1, 0][f] if anim == "pet" else ([0, -2, 0, -1][f] if anim == "feed" else ([0, -4, -2, -5][f] if anim == "play" else [0, -2, 0, -1][f])))
    sway = [0, 1, 0, -1][f] if anim in ("idle", "pet") else ([-2, 2, -2, 2][f] if anim == "poke" else [-1, 1, 2, 0][f])
    head_y = 13 + bob
    body_y = 37 + bob

    c_top = rgba("#5ca8ff")
    c_mid = rgba("#b48cff")
    c_bot = rgba("#ff8ac6")
    c_shade = rgba("#47519c")

    def hair_col(y, shade=False):
        t = (y - 12) / 50.0
        col = lerp_color(c_top, c_mid, t * 2) if t < 0.5 else lerp_color(c_mid, c_bot, (t - 0.5) * 2)
        if shade:
            col = lerp_color(col, c_shade, 0.32)
        return col

    # 1. Back long wavy gradient hair (rounded crown dome + flowing waves down to y=66!)
    fill_ellipse(img, cx, head_y + 11, 14.2, 11.5, c_top)
    for y in range(head_y + 10, body_y + 28):
        wave = int(math.sin((y - head_y) * 0.22 + f * 0.9) * 2.2) + (sway if y > body_y + 6 else 0)
        half_w = 14 + int(max(0, (y - (head_y + 18)) * 0.14))
        for x in range(cx - half_w + wave, cx + half_w + wave + 1):
            is_edge = abs(x - (cx + wave)) >= half_w - 2
            px(img, x, y, hair_col(y, shade=is_edge))

    # 2. Legs, loose white socks & lavender Mary Janes
    leg_lift_l = -2 if (anim == "play" and f in (1, 3)) else 0
    leg_lift_r = -2 if (anim == "play" and f in (2, 3)) else 0
    for side, lift in ((-1, leg_lift_l), (1, leg_lift_r)):
        lx = cx + side * 5
        ly = body_y + 22 + lift
        # Thigh
        fill_rect(img, lx - 2, ly, lx + 2, ly + 4, SKIN)
        # Loose socks (scrunched cream-white)
        fill_rect(img, lx - 3, ly + 5, lx + 3, ly + 11, rgba("#f4f0ff"))
        fill_rect(img, lx - 3, ly + 10, lx + 3, ly + 11, rgba("#d8cff0"))
        # Lavender Mary Janes with ankle strap
        fill_rect(img, lx - 3, ly + 12, lx + 3, ly + 15, rgba("#9f7aea"))
        fill_rect(img, lx - 2, ly + 11, lx + 2, ly + 11, rgba("#7c5cc4"))
        fill_rect(img, lx - 3, ly + 15, lx + 3, ly + 15, rgba("#5d4299"))

    # 3. Starry navy-and-white ruffled outfit
    navy = rgba("#222b5c")
    navy_hi = rgba("#354485")
    gold = rgba("#ffd770")
    # Bodice
    fill_rect(img, cx - 7, body_y + 2, cx + 7, body_y + 11, navy)
    fill_rect(img, cx - 5, body_y + 3, cx + 5, body_y + 9, navy_hi)
    # White sailor/ruffled collar + gold star brooch
    fill_rect(img, cx - 6, body_y + 2, cx + 6, body_y + 5, WHITE)
    fill_rect(img, cx - 2, body_y + 5, cx + 2, body_y + 7, rgba("#ff8ac6"))
    px(img, cx, body_y + 6, gold)
    # Ruffled starry skirt
    for row in range(12):
        sw = 8 + int(row * 0.65)
        y = body_y + 11 + row
        col = WHITE if row >= 10 else (navy_hi if row % 3 == 0 else navy)
        fill_rect(img, cx - sw, y, cx + sw, y, col)
    # Tiny gold stars on skirt
    for sx, sy in [(cx - 7, body_y + 15), (cx + 6, body_y + 16), (cx - 1, body_y + 18)]:
        px(img, sx, sy, gold)

    # 4. Arms (animated per action)
    arm_l_up = anim in ("pet", "play", "poke")
    arm_r_up = anim in ("pet", "feed", "play", "poke")
    for side, up in ((-1, arm_l_up), (1, arm_r_up)):
        ax = cx + side * 9
        ay = body_y + (2 if up else 6)
        if up:
            fill_rect(img, ax - 1, ay - 3, ax + 2, ay + 4, navy_hi)
            fill_rect(img, ax - 1, ay - 5, ax + 1, ay - 3, SKIN)
        else:
            fill_rect(img, ax - 1, ay, ax + 1, ay + 7, navy_hi)
            fill_rect(img, ax - 1, ay + 7, ax + 1, ay + 9, SKIN)

    # 5. Head & Face
    draw_common_head_and_face(img, cx, head_y, anim, f, hair_col, "hajimi")

    # 6. Front wavy gradient bangs & long side locks
    for x in range(cx - 13, cx + 14):
        arch = int(((x - cx) ** 2) * 0.05)
        for y in range(head_y + arch, head_y + 11 - (1 if abs(x - cx) < 4 else 0)):
            if y < head_y + 9 + (abs(x - cx) % 3):
                px(img, x, y, hair_col(y, shade=(abs(x - cx) > 10)))
    # Side locks framing face
    for side in (-1, 1):
        for y in range(head_y + 7, body_y + 15):
            w_off = int(math.sin(y * 0.25 + f * 0.8) * 1.2)
            lx = cx + side * 12 + w_off
            fill_rect(img, lx - 1, y, lx + 1, y, hair_col(y))

    # 7. FLOATING champagne-gold starry tiara crown (explicitly pointed tiara peaks + star gem, NOT a plain halo ring!)
    tiara_y = head_y - 5 + ([0, -1, 0, 1][f])
    champagne = rgba("#f5d78e")
    champ_hi = rgba("#fff2c2")
    champ_sh = rgba("#c99d44")
    # Curved base band (open crescent tiara, NOT a closed oval ring)
    for dx in range(-8, 9):
        curve = int((dx * dx) * 0.03)
        px(img, cx + dx, tiara_y + 3 + curve, champ_sh)
        px(img, cx + dx, tiara_y + 2 + curve, champagne)
    # 5 pointed tiara peaks (center tallest with star jewel)
    peaks = [(-6, 1), (-3, 2), (0, 4), (3, 2), (6, 1)]
    for pdx, ph in peaks:
        for h_i in range(ph + 1):
            px(img, cx + pdx, tiara_y + 2 - h_i, champ_hi if h_i == ph else champagne)
        if ph >= 2:
            px(img, cx + pdx - 1, tiara_y + 1, champagne)
            px(img, cx + pdx + 1, tiara_y + 1, champagne)
    # Center star jewel on tiara
    px(img, cx, tiara_y - 2, rgba("#ff8ac6"))
    px(img, cx, tiara_y - 3, WHITE)
    px(img, cx - 3, tiara_y, rgba("#7dd3fc"))
    px(img, cx + 3, tiara_y, rgba("#7dd3fc"))

    # 8. Event-specific Pixel Props & VFX
    if anim == "pet":
        draw_pixel_heart(img, cx - 14, head_y - 2 - (f % 2), rgba("#ff77aa"))
        draw_pixel_heart(img, cx + 15, head_y + 1 - ((f + 1) % 2), rgba("#ffd166"))
    elif anim == "feed":
        # Golden crispy fish snack near mouth/right hand
        fx, fy = cx + 10, body_y + 1 - (f % 2)
        fill_rect(img, fx - 3, fy - 1, fx + 2, fy + 1, rgba("#f59e0b"))
        fill_rect(img, fx - 2, fy - 2, fx + 1, fy + 2, rgba("#fbbf24"))
        px(img, fx + 3, fy - 1, rgba("#f59e0b"))
        px(img, fx + 3, fy + 1, rgba("#f59e0b"))
        px(img, fx - 2, fy, OUTLINE)
    elif anim == "play":
        # Starry feather wand
        wx, wy = cx + 14, body_y - 4 - (f % 2) * 2
        for k in range(10):
            px(img, wx - k // 2, wy + k, rgba("#e2e8f0"))
        draw_pixel_star(img, wx, wy - 2, rgba("#fde047"))
        px(img, wx + 2, wy - 3, rgba("#ff8ac6"))
        px(img, wx - 2, wy - 3, rgba("#38bdf8"))
    elif anim == "poke":
        # Pixel ! surprise mark (no manga text!)
        ex, ey = cx + 15, head_y - 1
        fill_rect(img, ex, ey - 4, ex + 1, ey, rgba("#ff5c7c"))
        fill_rect(img, ex, ey + 2, ex + 1, ey + 3, rgba("#ff5c7c"))

    draw_outline_pass(img)
    return img


def draw_dragon_frame(anim: str, f: int) -> Image.Image:
    """ChatGPT (龍娘): Pure white long wavy hair, silver ringed horns, PURE WHITE DRAGON WINGS
    (visible!), scaled white tail, ivory high-slit dress, PURE WHITE STRAPPY SHOES,
    STRICTLY NO bare dragon claws, STRICTLY NO clouds."""
    img = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    cx = 32
    bob = [0, -1, 0, 1][f] if anim == "idle" else ([-1, -2, -1, 0][f] if anim == "pet" else ([0, -2, 0, -1][f] if anim == "feed" else ([0, -4, -2, -5][f] if anim == "play" else [0, -2, 0, -1][f])))
    head_y = 12 + bob
    body_y = 36 + bob

    w_hair = rgba("#f7f9fc")
    w_shade = rgba("#cbd5e1")
    silver = rgba("#94a3b8")
    silver_hi = rgba("#e2e8f0")
    ivory = rgba("#faf7f0")
    ivory_sh = rgba("#dcd4c4")
    gold_trim = rgba("#d4af37")

    # 1. PURE WHITE DRAGON WINGS (clearly visible graceful white dragon wings behind shoulders!)
    wing_flap = [0, -2, 0, 1][f] if anim != "play" else [-4, 1, -5, 0][f]
    for side in (-1, 1):
        for k in range(16):
            wx = cx + side * (11 + k)
            wy = body_y + 2 - int(math.sin(k / 15.0 * math.pi) * 11) + wing_flap
            h_span = max(2, 12 - int(k * 0.65))
            # Scalloped lower dragon wing edge
            if k in (6, 11):
                h_span += 2
            fill_rect(img, wx, wy, wx, wy + h_span, WHITE)
            px(img, wx, wy, w_shade)
            px(img, wx, wy + h_span, w_shade)

    # 2. Scaled white dragon tail curving out to the right
    tail_sway = [0, 1, 2, 1][f]
    for k in range(15):
        tx = cx + 8 + k
        ty = body_y + 20 + int(math.sin(k * 0.35 + f) * 2) - k // 4 + tail_sway
        thick = max(1, 3 - k // 5)
        fill_rect(img, tx, ty - thick, tx, ty + thick, w_hair)
        if k % 3 == 0:
            px(img, tx, ty - thick, w_shade)

    # 3. Back pure white long wavy hair (rounded crown dome)
    fill_ellipse(img, cx, head_y + 11, 13.6, 11.2, w_hair)
    for y in range(head_y + 10, body_y + 25):
        wave = int(math.sin((y - head_y) * 0.2 + f * 0.8) * 1.8)
        half_w = 13 + int(max(0, (y - (head_y + 18)) * 0.1))
        for x in range(cx - half_w + wave, cx + half_w + wave + 1):
            px(img, x, y, w_shade if abs(x - (cx + wave)) >= half_w - 2 else w_hair)

    # 4. Legs + PURE WHITE STRAPPY SHOES (NO bare claws!)
    for side in (-1, 1):
        lx = cx + side * 5
        ly = body_y + 22
        fill_rect(img, lx - 2, ly, lx + 2, ly + 10, SKIN)
        # Pure white strappy shoes (delicate ankle straps + white heel/sole)
        fill_rect(img, lx - 2, ly + 9, lx + 2, ly + 9, WHITE)   # ankle strap
        fill_rect(img, lx - 2, ly + 11, lx + 2, ly + 11, WHITE) # mid strap
        fill_rect(img, lx - 3, ly + 12, lx + 3, ly + 15, WHITE) # shoe body
        fill_rect(img, lx - 3, ly + 15, lx + 3, ly + 15, w_shade)

    # 5. Ivory high-slit dress with subtle gold trim
    fill_rect(img, cx - 7, body_y + 2, cx + 7, body_y + 11, ivory)
    fill_rect(img, cx - 7, body_y + 2, cx + 7, body_y + 3, gold_trim)
    for row in range(14):
        sw = 7 + int(row * 0.45)
        y = body_y + 11 + row
        fill_rect(img, cx - sw, y, cx + sw, y, ivory if row % 4 != 3 else ivory_sh)
        # High-slit showing right thigh cleanly
        if row >= 6:
            fill_rect(img, cx + 2, y, cx + 6, y, SKIN)
    # Gold sash at waist
    fill_rect(img, cx - 7, body_y + 10, cx + 7, body_y + 11, gold_trim)

    # 6. Arms
    for side in (-1, 1):
        up = anim in ("pet", "play", "poke") or (anim == "feed" and side == 1)
        ax = cx + side * 9
        ay = body_y + (2 if up else 6)
        fill_rect(img, ax - 1, ay, ax + 1, ay + 8, SKIN)
        fill_rect(img, ax - 2, ay, ax + 2, ay + 3, ivory)

    # 7. Head & Face
    draw_common_head_and_face(img, cx, head_y, anim, f, lambda y, s=False: w_hair, "dragon")

    # 8. Pure white wavy bangs + side locks
    for x in range(cx - 12, cx + 13):
        arch = int(((x - cx) ** 2) * 0.05)
        for y in range(head_y + arch, head_y + 10):
            if y < head_y + 8 + (abs(x - cx) % 3):
                px(img, x, y, w_shade if abs(x - cx) > 10 else w_hair)
    for side in (-1, 1):
        for y in range(head_y + 7, body_y + 15):
            lx = cx + side * 12
            fill_rect(img, lx - 1, y, lx + 1, y, w_hair)

    # 9. Silver ringed dragon horns curving gracefully upward
    for side in (-1, 1):
        for k in range(8):
            hx = cx + side * (6 + k // 2)
            hy = head_y + 1 - k
            col = silver_hi if k % 2 == 0 else silver
            fill_rect(img, hx - 1, hy, hx + 1, hy, col)

    # 10. Event-specific Pixel Props (STRICTLY NO clouds!)
    if anim == "pet":
        draw_pixel_heart(img, cx - 15, head_y - 2 - (f % 2), rgba("#93c5fd"))
        draw_pixel_heart(img, cx + 15, head_y + 1 - ((f + 1) % 2), rgba("#fde047"))
    elif anim == "feed":
        # Pastel cupcake (no clouds)
        fx, fy = cx + 11, body_y + 1 - (f % 2)
        fill_rect(img, fx - 2, fy + 1, fx + 2, fy + 3, rgba("#f472b6"))
        fill_rect(img, fx - 3, fy - 1, fx + 3, fy, WHITE)
        px(img, fx, fy - 2, rgba("#ef4444"))
    elif anim == "play":
        # Golden starlight sparkles (NO clouds!)
        draw_pixel_star(img, cx - 17, head_y + 2 - (f % 2) * 2, rgba("#38bdf8"))
        draw_pixel_star(img, cx + 17, head_y - 1 + (f % 2) * 2, rgba("#fde047"))
    elif anim == "poke":
        ex, ey = cx + 15, head_y - 1
        fill_rect(img, ex, ey - 4, ex + 1, ey, rgba("#60a5fa"))
        fill_rect(img, ex, ey + 2, ex + 1, ey + 3, rgba("#60a5fa"))

    draw_outline_pass(img)
    return img


def draw_claude_frame(anim: str, f: int) -> Image.Image:
    """Claude (小克): Warm terracotta orange wavy hair, sunflower starburst hairpiece,
    gold-laced ivory saintess veil, black corset ivory Victorian dress, ivory lace-up boots,
    NO reference book."""
    img = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    cx = 32
    bob = [0, -1, 0, 1][f] if anim == "idle" else ([-1, -2, -1, 0][f] if anim == "pet" else ([0, -2, 0, -1][f] if anim == "feed" else ([0, -4, -2, -5][f] if anim == "play" else [0, -2, 0, -1][f])))
    head_y = 12 + bob
    body_y = 36 + bob

    terra = rgba("#d96b38")
    terra_hi = rgba("#f29457")
    terra_sh = rgba("#9c4221")
    ivory = rgba("#f8f3e6")
    ivory_sh = rgba("#dcd3be")
    gold = rgba("#e6b84c")
    corset = rgba("#261f2e")

    # 1. Gold-laced ivory saintess veil flowing behind hair (rounded crown)
    fill_ellipse(img, cx, head_y + 11, 14.8, 12.0, ivory, outline=gold)
    for y in range(head_y + 10, body_y + 22):
        wave = int(math.sin((y - head_y) * 0.18 + f * 0.7) * 1.5)
        hw = 14 + int(max(0, (y - (head_y + 14)) * 0.1))
        for x in range(cx - hw + wave, cx + hw + wave + 1):
            if abs(x - (cx + wave)) >= hw - 1:
                px(img, x, y, gold)
            else:
                px(img, x, y, ivory_sh if abs(x - (cx + wave)) >= hw - 3 else ivory)

    # 2. Back terracotta wavy hair (rounded crown)
    fill_ellipse(img, cx, head_y + 11, 13.2, 10.8, terra)
    for y in range(head_y + 10, body_y + 20):
        wave = int(math.sin((y - head_y) * 0.22 + f * 0.8) * 1.5)
        hw = 13
        for x in range(cx - hw + wave, cx + hw + wave + 1):
            px(img, x, y, terra_sh if abs(x - (cx + wave)) >= hw - 2 else terra)

    # 3. Legs & ivory lace-up Victorian boots
    for side in (-1, 1):
        lx = cx + side * 5
        ly = body_y + 22
        fill_rect(img, lx - 2, ly, lx + 2, ly + 4, SKIN)
        # Ivory lace-up boots
        fill_rect(img, lx - 3, ly + 5, lx + 3, ly + 15, ivory)
        fill_rect(img, lx - 3, ly + 14, lx + 3, ly + 15, ivory_sh)
        for by in (ly + 7, ly + 9, ly + 11):
            px(img, lx, by, gold)

    # 4. Black corset ivory Victorian dress
    fill_rect(img, cx - 7, body_y + 2, cx + 7, body_y + 11, ivory)
    fill_rect(img, cx - 5, body_y + 5, cx + 5, body_y + 11, corset)
    # Corset gold lacing
    for cy_l in (body_y + 6, body_y + 8, body_y + 10):
        px(img, cx, cy_l, gold)
    # Tiered Victorian ivory skirt with gold hem
    for row in range(13):
        sw = 8 + int(row * 0.65)
        y = body_y + 11 + row
        col = gold if row == 11 else (ivory_sh if row % 4 == 3 else ivory)
        fill_rect(img, cx - sw, y, cx + sw, y, col)

    # 5. Arms (puffy ivory Victorian sleeves)
    for side in (-1, 1):
        up = anim in ("pet", "play", "poke") or (anim == "feed" and side == 1)
        ax = cx + side * 9
        ay = body_y + (2 if up else 6)
        fill_rect(img, ax - 2, ay, ax + 2, ay + 4, ivory)
        fill_rect(img, ax - 1, ay + 4, ax + 1, ay + 8, SKIN)

    # 6. Head & Face
    draw_common_head_and_face(img, cx, head_y, anim, f, lambda y, s=False: terra, "claude")

    # 7. Terracotta wavy bangs & side locks
    for x in range(cx - 12, cx + 13):
        arch = int(((x - cx) ** 2) * 0.05)
        for y in range(head_y + arch, head_y + 10):
            if y < head_y + 8 + (abs(x - cx) % 3):
                col = terra_hi if (y == head_y + 4 and abs(x - cx) < 7) else (terra_sh if abs(x - cx) > 10 else terra)
                px(img, x, y, col)
    for side in (-1, 1):
        for y in range(head_y + 7, body_y + 12):
            lx = cx + side * 12
            fill_rect(img, lx - 1, y, lx + 1, y, terra)

    # 8. Sunflower starburst hairpiece on right temple (vivid golden petals + warm center)
    sx, sy = cx + 10, head_y + 4
    for dx, dy in [(-3, 0), (3, 0), (0, -3), (0, 3), (-2, -2), (2, -2), (-2, 2), (2, 2), (-1, -2), (1, 2)]:
        px(img, sx + dx, sy + dy, rgba("#fbbf24"))
    fill_rect(img, sx - 1, sy - 1, sx + 1, sy + 1, rgba("#92400e"))
    px(img, sx, sy, rgba("#fde047"))

    # 9. Event-specific Pixel Props (NO book!)
    if anim == "pet":
        draw_pixel_heart(img, cx - 15, head_y - 2 - (f % 2), rgba("#fb923c"))
        draw_pixel_heart(img, cx + 16, head_y - ((f + 1) % 2), rgba("#fde047"))
    elif anim == "feed":
        # Warm teacup with steam
        tx, ty = cx + 12, body_y + 2 - (f % 2)
        fill_rect(img, tx - 2, ty, tx + 2, ty + 3, WHITE)
        fill_rect(img, tx - 1, ty, tx + 1, ty, rgba("#b45309"))
        px(img, tx + 3, ty + 1, WHITE)
        px(img, tx, ty - 2 - (f % 2), rgba("#fde68a", 200))
    elif anim == "play":
        draw_pixel_star(img, cx - 16, head_y + 1 - (f % 2) * 2, rgba("#fbbf24"))
        draw_pixel_star(img, cx + 16, head_y - 2 + (f % 2) * 2, rgba("#fb923c"))
    elif anim == "poke":
        ex, ey = cx + 15, head_y - 1
        fill_rect(img, ex, ey - 4, ex + 1, ey, rgba("#fb923c"))
        fill_rect(img, ex, ey + 2, ex + 1, ey + 3, rgba("#fb923c"))

    draw_outline_pass(img)
    return img


def draw_grok_frame(anim: str, f: int) -> Image.Image:
    """Grok: Golden-blonde twin-tails with black ribbons, sapphire-blue eyes, HUMAN ears
    (NO animal ears), black velvet/lace gothic tiered dress, asymmetric sheer black +
    fishnet thigh-high stockings, black lace-up boots."""
    img = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    cx = 32
    bob = [0, -1, 0, 1][f] if anim == "idle" else ([-1, -2, -1, 0][f] if anim == "pet" else ([0, -2, 0, -1][f] if anim == "feed" else ([0, -4, -2, -5][f] if anim == "play" else [0, -2, 0, -1][f])))
    head_y = 12 + bob
    body_y = 36 + bob

    blonde = rgba("#f6d365")
    blonde_hi = rgba("#fff1a8")
    blonde_sh = rgba("#c99834")
    velvet = rgba("#1e1b29")
    velvet_hi = rgba("#332e45")
    lace = rgba("#cbd5e1")
    sheer = rgba("#2d283e")

    # 1. Golden-blonde TWIN-TAILS flowing down both sides (with lively sway!)
    for side in (-1, 1):
        for y in range(head_y + 6, body_y + 24):
            prog = (y - (head_y + 6)) / 42.0
            wave = int(math.sin(y * 0.25 + f * 0.9) * 1.8)
            tx = cx + side * int(14 + prog * 6) + wave
            tw = 3 + (1 if prog > 0.35 and prog < 0.85 else 0)
            for dx in range(-tw, tw + 1):
                col = blonde_hi if dx == 0 else (blonde_sh if abs(dx) == tw else blonde)
                px(img, tx + dx, y, col)

    # 2. Legs: ASYMMETRIC sheer black (left) + fishnet (right) thigh-high stockings + black lace-up boots
    # Left leg (sheer black thigh-high)
    lx = cx - 5
    ly = body_y + 22
    fill_rect(img, lx - 2, ly, lx + 2, ly + 1, SKIN)
    fill_rect(img, lx - 2, ly + 2, lx + 2, ly + 8, sheer)
    fill_rect(img, lx - 3, ly + 9, lx + 3, ly + 15, velvet)
    px(img, lx, ly + 10, lace)
    px(img, lx, ly + 12, lace)

    # Right leg (fishnet thigh-high: checkerboard pixel pattern over skin!)
    rx = cx + 5
    ry = body_y + 22
    fill_rect(img, rx - 2, ry, rx + 2, ry + 8, SKIN)
    for fy in range(ry + 2, ry + 9):
        for fx in range(rx - 2, rx + 3):
            if (fx + fy) % 2 == 0:
                px(img, fx, fy, velvet)
    fill_rect(img, rx - 3, ry + 9, rx + 3, ry + 15, velvet)
    px(img, rx, ry + 10, lace)
    px(img, rx, ry + 12, lace)

    # 3. Black velvet/lace gothic tiered dress
    fill_rect(img, cx - 7, body_y + 2, cx + 7, body_y + 11, velvet)
    fill_rect(img, cx - 4, body_y + 3, cx + 4, body_y + 7, velvet_hi)
    # White gothic lace collar
    fill_rect(img, cx - 5, body_y + 2, cx + 5, body_y + 3, lace)
    px(img, cx, body_y + 5, rgba("#3b82f6"))  # sapphire brooch
    # Tiered skirt with lace trim
    for row in range(13):
        sw = 8 + int(row * 0.65)
        y = body_y + 11 + row
        col = lace if row in (5, 11) else (velvet_hi if row % 3 == 0 else velvet)
        fill_rect(img, cx - sw, y, cx + sw, y, col)

    # 4. Arms
    for side in (-1, 1):
        up = anim in ("pet", "play", "poke") or (anim == "feed" and side == 1)
        ax = cx + side * 9
        ay = body_y + (2 if up else 6)
        fill_rect(img, ax - 1, ay, ax + 1, ay + 4, velvet)
        fill_rect(img, ax - 1, ay + 4, ax + 1, ay + 8, SKIN)

    # 5. Head & Face (with clear human ears, NO animal ears!)
    draw_common_head_and_face(img, cx, head_y, anim, f, lambda y, s=False: blonde, "grok")

    # 6. Golden-blonde bangs + side locks
    for x in range(cx - 12, cx + 13):
        arch = int(((x - cx) ** 2) * 0.05)
        for y in range(head_y + arch, head_y + 10):
            if y < head_y + 8 + (abs(x - cx) % 3):
                col = blonde_hi if (y == head_y + 4 and abs(x - cx) < 7) else (blonde_sh if abs(x - cx) > 10 else blonde)
                px(img, x, y, col)

    # 7. Black gothic ribbons tying the twin-tails
    for side in (-1, 1):
        bx = cx + side * 13
        by = head_y + 6
        fill_rect(img, bx - 2, by - 1, bx + 2, by + 1, velvet)
        px(img, bx, by, velvet_hi)
        px(img, bx + side * 2, by + 2, velvet)

    # 8. Event-specific Pixel Props
    if anim == "pet":
        draw_pixel_heart(img, cx - 16, head_y - 2 - (f % 2), rgba("#3b82f6"))
        draw_pixel_heart(img, cx + 16, head_y - ((f + 1) % 2), rgba("#f6d365"))
    elif anim == "feed":
        # Dark berry macaron
        fx, fy = cx + 12, body_y + 2 - (f % 2)
        fill_rect(img, fx - 2, fy - 1, fx + 2, fy + 1, rgba("#7c3aed"))
        fill_rect(img, fx - 2, fy, fx + 2, fy, rgba("#f472b6"))
    elif anim == "play":
        draw_pixel_star(img, cx - 17, head_y + 1 - (f % 2) * 2, rgba("#38bdf8"))
        draw_pixel_star(img, cx + 17, head_y - 2 + (f % 2) * 2, rgba("#f6d365"))
    elif anim == "poke":
        ex, ey = cx + 15, head_y - 1
        fill_rect(img, ex, ey - 4, ex + 1, ey, rgba("#ef4444"))
        fill_rect(img, ex, ey + 2, ex + 1, ey + 3, rgba("#ef4444"))

    draw_outline_pass(img)
    return img


GENERATORS = {
    "hajimi": draw_gemini_frame,
    "claude": draw_claude_frame,
    "dragon": draw_dragon_frame,
    "grok": draw_grok_frame,
}

# Preview eye iris colors for QA contact sheet (actual runtime eyes track mouse in JS!)
PREVIEW_EYES = {
    "hajimi": (rgba("#f472b6"), rgba("#f59e0b")),   # rose-pink right (viewer left) & amber-gold left
    "claude": (rgba("#10b981"), rgba("#10b981")),   # gentle emerald-amber
    "dragon": (rgba("#38bdf8"), rgba("#38bdf8")),   # sky-blue
    "grok": (rgba("#2563eb"), rgba("#2563eb")),     # sapphire-blue
}


def stamp_preview_eyes(img: Image.Image, key: str, head_y: int = 12):
    """Stamp preview iris pixels onto idle frame for visual QA sheet only."""
    cx = 32
    ey = head_y + 13
    c_l, c_r = PREVIEW_EYES[key]
    for side, col in ((-1, c_l), (1, c_r)):
        ex = cx + side * 6
        fill_rect(img, ex - 2, ey - 1, ex + 1, ey + 2, col)
        fill_rect(img, ex - 1, ey, ex, ey + 1, OUTLINE)
        px(img, ex - 1, ey - 1, WHITE)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    preview_rows = []
    for key, gen in GENERATORS.items():
        strip = Image.new("RGBA", (FW * TOTAL_FRAMES, FH), (0, 0, 0, 0))
        row_preview = Image.new("RGBA", (FW * len(ANIMS), FH), (24, 19, 38, 255))
        for a_idx, anim in enumerate(ANIMS):
            for f in range(FRAMES_PER_ANIM):
                frame = gen(anim, f)
                strip.paste(frame, ((a_idx * FRAMES_PER_ANIM + f) * FW, 0))
                if f == 0:
                    pf = frame.copy()
                    if anim != "pet":
                        stamp_preview_eyes(pf, key, 13 if key == "hajimi" else 12)
                    row_preview.paste(pf, (a_idx * FW, 0), pf)
        out_path = os.path.join(OUT_DIR, f"{key}_sheet.png")
        strip.save(out_path)
        preview_rows.append(row_preview)
        print(f"Generated {out_path} ({strip.size[0]}x{strip.size[1]})")

    # Save 4x zoomed QA contact sheet (all 4 chars x 5 animations)
    qa = Image.new("RGBA", (FW * len(ANIMS), FH * len(preview_rows)), (24, 19, 38, 255))
    for i, r in enumerate(preview_rows):
        qa.paste(r, (0, i * FH))
    qa_4x = qa.resize((qa.width * 4, qa.height * 4), Image.Resampling.NEAREST)
    qa_path = os.path.join(OUT_DIR, "qa_contact_sheet@4x.png")
    qa_4x.save(qa_path)
    print(f"Generated QA sheet {qa_path} ({qa_4x.size[0]}x{qa_4x.size[1]})")


if __name__ == "__main__":
    main()
