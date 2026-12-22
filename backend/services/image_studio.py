from __future__ import annotations

from collections import deque
from typing import Any, Dict, List, Optional, Tuple

from PIL import (
    Image,
    ImageChops,
    ImageDraw,
    ImageEnhance,
    ImageFilter,
    ImageOps,
)

from backend.services.storage import load_image_from_url_or_path, save_pil_image


SCENE_ASSETS = {
    "paris_cafe": "/assets/scenes/scene_paris_cafe.jpg",
    "milan_street": "/assets/scenes/scene_milan_street.jpg",
    "art_gallery": "/assets/scenes/scene_art_gallery.jpg",
    "dusk_terrace": "/assets/scenes/scene_dusk_terrace.jpg",
}

LIGHTING_CONFIG = {
    "gallery_soft": {
        "bg_top": (246, 244, 240),
        "bg_bottom": (233, 229, 222),
        "tint": (252, 249, 244),
        "tint_alpha": 0.05,
        "contrast": 1.05,
        "brightness": 1.02,
        "saturation": 0.95,
        "key_pos": (0.38, 0.22),
        "key_strength": 0.14,
        "vignette": 0.11,
    },
    "high_key_vogue": {
        "bg_top": (252, 251, 249),
        "bg_bottom": (241, 239, 235),
        "tint": (255, 254, 252),
        "tint_alpha": 0.04,
        "contrast": 1.09,
        "brightness": 1.06,
        "saturation": 0.92,
        "key_pos": (0.50, 0.18),
        "key_strength": 0.18,
        "vignette": 0.06,
    },
    "warm_champagne": {
        "bg_top": (245, 238, 227),
        "bg_bottom": (224, 213, 198),
        "tint": (232, 206, 168),
        "tint_alpha": 0.10,
        "contrast": 1.06,
        "brightness": 1.01,
        "saturation": 0.96,
        "key_pos": (0.28, 0.24),
        "key_strength": 0.17,
        "vignette": 0.16,
    },
    "sculpted_chiaroscuro": {
        "bg_top": (218, 214, 208),
        "bg_bottom": (178, 173, 166),
        "tint": (205, 208, 214),
        "tint_alpha": 0.07,
        "contrast": 1.16,
        "brightness": 0.96,
        "saturation": 0.86,
        "key_pos": (0.24, 0.20),
        "key_strength": 0.20,
        "vignette": 0.26,
    },
}

SCENE_GRADING = {
    "paris_cafe": {"tint": (246, 224, 192), "alpha": 0.10, "contrast": 1.05, "brightness": 1.01, "sat": 0.95, "shadow_shift": 20},
    "milan_street": {"tint": (228, 229, 232), "alpha": 0.08, "contrast": 1.07, "brightness": 1.00, "sat": 0.91, "shadow_shift": 14},
    "art_gallery": {"tint": (236, 235, 232), "alpha": 0.07, "contrast": 1.05, "brightness": 1.01, "sat": 0.90, "shadow_shift": 8},
    "dusk_terrace": {"tint": (236, 186, 134), "alpha": 0.16, "contrast": 1.10, "brightness": 0.93, "sat": 0.92, "shadow_shift": -16},
}


def _avg_patch(px: Any, x0: int, y0: int, x1: int, y1: int) -> Tuple[float, float, float]:
    sr = sg = sb = cnt = 0
    for y in range(max(0, y0), max(1, y1)):
        for x in range(max(0, x0), max(1, x1)):
            r, g, b = px[x, y][:3]
            sr += r
            sg += g
            sb += b
            cnt += 1
    if cnt == 0:
        return (242.0, 239.0, 234.0)
    return (sr / cnt, sg / cnt, sb / cnt)


def _keep_central_foreground_component(bg_mask: bytearray, ww: int, wh: int) -> bytearray:
    """Keep the primary foreground component near the horizontal center; drop corner wall artifacts."""
    comp_id = [-1] * (ww * wh)
    components: List[Tuple[int, float, int]] = []  # (cid, score, count)
    cid = 0
    center_x = ww * 0.5
    center_y = wh * 0.5

    for y in range(wh):
        row = y * ww
        for x in range(ww):
            idx = row + x
            if bg_mask[idx] == 0 and comp_id[idx] == -1:
                q: deque[Tuple[int, int]] = deque([(x, y)])
                comp_id[idx] = cid
                count = 0
                sx = sy = 0
                while q:
                    cx, cy = q.popleft()
                    count += 1
                    sx += cx
                    sy += cy
                    for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                        if 0 <= nx < ww and 0 <= ny < wh:
                            nidx = ny * ww + nx
                            if bg_mask[nidx] == 0 and comp_id[nidx] == -1:
                                comp_id[nidx] = cid
                                q.append((nx, ny))
                mx = sx / max(1, count)
                my = sy / max(1, count)
                dist = ((mx - center_x) / ww) ** 2 + ((my - center_y) / wh) ** 2 * 0.4
                # Favor large components located near center
                score = count / (1.0 + dist * 6.0)
                components.append((cid, score, count))
                cid += 1

    if not components:
        return bg_mask

    best_cid = max(components, key=lambda item: item[1])[0]
    best_count = max(components, key=lambda item: item[1])[2]
    # Keep best component plus any substantial secondary piece (>12% of best, e.g. disconnected sleeve/shoe)
    keep = {c for c, _, cnt in components if c == best_cid or cnt >= best_count * 0.12}

    cleaned = bytearray(bg_mask)
    for i in range(ww * wh):
        if cleaned[i] == 0 and comp_id[i] not in keep:
            cleaned[i] = 1
    return cleaned


def _extract_subject_rgba(
    img: Image.Image,
    is_garment: bool = False,
    garment_is_light: bool = False,
) -> Image.Image:
    """
    Studio cyclorama gradient-aware matting:
    - Interpolates 4 corner studio colors so subtle wall lighting gradients disappear completely.
    - Keeps only the primary centered foreground component (zero stray wall triangles!).
    - Strips studio drop-shadow halos cleanly from garments.
    """
    rgba = img.convert("RGBA")
    w, h = rgba.size
    work_max = 560
    scale = min(1.0, work_max / max(w, h))
    ww = max(1, int(w * scale))
    wh = max(1, int(h * scale))
    small = rgba.resize((ww, wh), Image.Resampling.BILINEAR)
    px = small.load()

    p = max(6, min(ww, wh) // 24)
    c_tl = _avg_patch(px, 0, 0, p, p)
    c_tr = _avg_patch(px, ww - p, 0, ww, p)
    c_bl = _avg_patch(px, 0, wh - p, p, wh)
    c_br = _avg_patch(px, ww - p, wh - p, ww, wh)

    # Check whether corners look like a clean studio backdrop
    corners = [c_tl, c_tr, c_bl, c_br]
    avg_c = tuple(sum(c[i] for c in corners) / 4.0 for i in range(3))
    max_corner_dev = max(
        abs(c[0] - avg_c[0]) + abs(c[1] - avg_c[1]) + abs(c[2] - avg_c[2]) for c in corners
    )
    if max_corner_dev > 140:
        return _soft_vignette_alpha(rgba)

    def local_bg(x: int, y: int) -> Tuple[float, float, float]:
        tx = x / max(1, ww - 1)
        ty = y / max(1, wh - 1)
        r = (c_tl[0] * (1 - tx) + c_tr[0] * tx) * (1 - ty) + (c_bl[0] * (1 - tx) + c_br[0] * tx) * ty
        g = (c_tl[1] * (1 - tx) + c_tr[1] * tx) * (1 - ty) + (c_bl[1] * (1 - tx) + c_br[1] * tx) * ty
        b = (c_tl[2] * (1 - tx) + c_tr[2] * tx) * (1 - ty) + (c_bl[2] * (1 - tx) + c_br[2] * tx) * ty
        return (r, g, b)

    if is_garment:
        dist_tol = 22.0 if garment_is_light else 44.0
        chroma_tol = 11.0 if garment_is_light else 20.0
    else:
        dist_tol = 24.0
        chroma_tol = 13.0

    def is_bg_pixel(x: int, y: int, extra: float = 0.0) -> bool:
        r, g, b, _ = px[x, y]
        br, bg, bb = local_bg(x, y)
        dr = r - br
        dg = g - bg
        db = b - bb
        dist = (dr * dr + dg * dg + db * db) ** 0.5
        if dist <= dist_tol + extra:
            chroma_diff = abs((r - b) - (br - bb)) + abs((r - g) - (br - bg))
            if chroma_diff <= chroma_tol + extra * 0.45:
                return True
        # For non-light studio garments, also strip soft warm/neutral cast shadows around the garment
        if is_garment and not garment_is_light:
            sat = max(r, g, b) - min(r, g, b)
            luma = 0.299 * r + 0.587 * g + 0.114 * b
            bluma = 0.299 * br + 0.587 * bg + 0.114 * bb
            if sat <= 26 and luma >= bluma - 62 and dist <= 78:
                return True
        return False

    visited = bytearray(ww * wh)
    bg_mask = bytearray(ww * wh)
    q: deque[Tuple[int, int]] = deque()

    # Seed full outer border
    for x in range(ww):
        for y in (0, wh - 1):
            idx = y * ww + x
            if not visited[idx] and is_bg_pixel(x, y, extra=14.0):
                visited[idx] = 1
                bg_mask[idx] = 1
                q.append((x, y))
    for y in range(wh):
        for x in (0, ww - 1):
            idx = y * ww + x
            if not visited[idx] and is_bg_pixel(x, y, extra=14.0):
                visited[idx] = 1
                bg_mask[idx] = 1
                q.append((x, y))

    while q:
        cx, cy = q.popleft()
        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
            if 0 <= nx < ww and 0 <= ny < wh:
                nidx = ny * ww + nx
                if not visited[nidx]:
                    visited[nidx] = 1
                    if is_bg_pixel(nx, ny):
                        bg_mask[nidx] = 1
                        q.append((nx, ny))

    # Clear enclosed backdrop holes (between trouser legs or arms)
    start_y = int(wh * (0.15 if is_garment else 0.55))
    for y in range(start_y, wh - 1):
        row = y * ww
        for x in range(1, ww - 1):
            idx = row + x
            if bg_mask[idx] == 0 and is_bg_pixel(x, y, extra=-6.0):
                bg_mask[idx] = 1

    # Protect center-torso core (below neck) of human model so cream/ivory base top never becomes translucent
    if not is_garment:
        for y in range(int(wh * 0.28), int(wh * 0.50)):
            row = y * ww
            for x in range(int(ww * 0.44), int(ww * 0.56)):
                bg_mask[row + x] = 0

    bg_mask = _keep_central_foreground_component(bg_mask, ww, wh)

    alpha_small = Image.new("L", (ww, wh), 255)
    apx = alpha_small.load()
    for y in range(wh):
        row = y * ww
        for x in range(ww):
            if bg_mask[row + x]:
                apx[x, y] = 0

    if is_garment:
        alpha_small = alpha_small.filter(ImageFilter.MinFilter(5))
        alpha_small = alpha_small.filter(ImageFilter.MinFilter(3))
        alpha_small = alpha_small.filter(ImageFilter.GaussianBlur(radius=1.1))
    else:
        alpha_small = alpha_small.filter(ImageFilter.MinFilter(3))
        alpha_small = alpha_small.filter(ImageFilter.GaussianBlur(radius=1.2))

    alpha_full = alpha_small.resize((w, h), Image.Resampling.BICUBIC)
    orig_alpha = rgba.getchannel("A")
    rgba.putalpha(ImageChops.darker(orig_alpha, alpha_full))
    return rgba


def _soft_vignette_alpha(rgba: Image.Image) -> Image.Image:
    w, h = rgba.size
    mask = Image.new("L", (w, h), 0)
    draw = ImageDraw.Draw(mask)
    pad_x = int(w * 0.08)
    pad_y = int(h * 0.04)
    draw.rounded_rectangle((pad_x, pad_y, w - pad_x, h - pad_y), radius=min(w, h) // 5, fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(radius=max(12, min(w, h) // 22)))
    out = rgba.copy()
    out.putalpha(ImageChops.darker(out.getchannel("A"), mask))
    return out


def _crop_to_nonempty_alpha(rgba: Image.Image, threshold: int = 40) -> Image.Image:
    alpha = rgba.getchannel("A")
    bbox = alpha.point(lambda p: 255 if p > threshold else 0).getbbox()
    if not bbox:
        return rgba
    return rgba.crop(bbox)


def _measure_row_span(rgba: Image.Image, y_ratio: float, fallback_ratio: float = 0.72) -> Tuple[int, int]:
    """Measure the exact opaque left-to-right pixel span of the subject at a given height ratio."""
    w, h = rgba.size
    alpha = rgba.getchannel("A")
    y = max(0, min(h - 1, int(h * y_ratio)))
    left = w
    right = 0
    for yy in range(max(0, y - 4), min(h, y + 5)):
        for x in range(w):
            if alpha.getpixel((x, yy)) > 110:
                if x < left:
                    left = x
                if x > right:
                    right = x
    if right <= left + 16:
        span = int(w * fallback_ratio)
        cx = w // 2
        return (cx - span // 2, cx + span // 2)
    return (left, right)


def _create_studio_backdrop(size: Tuple[int, int], cfg: Dict[str, Any]) -> Image.Image:
    w, h = size
    bg = Image.new("RGB", (w, h), cfg["bg_top"])
    draw = ImageDraw.Draw(bg)
    top = cfg["bg_top"]
    bot = cfg["bg_bottom"]
    for y in range(h):
        t = y / max(1, h - 1)
        curve = t * t if t > 0.72 else t * 0.78
        r = int(top[0] * (1 - curve) + bot[0] * curve)
        g = int(top[1] * (1 - curve) + bot[1] * curve)
        b = int(top[2] * (1 - curve) + bot[2] * curve)
        draw.line([(0, y), (w, y)], fill=(r, g, b))

    glow = Image.new("L", (w, h), 0)
    gdraw = ImageDraw.Draw(glow)
    kx = int(w * cfg["key_pos"][0])
    ky = int(h * cfg["key_pos"][1])
    rad = int(max(w, h) * 0.56)
    gdraw.ellipse((kx - rad, ky - rad, kx + rad, ky + rad), fill=int(255 * cfg["key_strength"]))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=int(w * 0.22)))
    white = Image.new("RGB", (w, h), (255, 253, 250))
    bg = Image.composite(white, bg, glow)
    return bg


def _apply_editorial_grading(
    img: Image.Image,
    tint: Tuple[int, int, int],
    tint_alpha: float,
    contrast: float,
    brightness: float,
    saturation: float,
    vignette: float = 0.14,
) -> Image.Image:
    out = img.convert("RGB")
    out = ImageEnhance.Color(out).enhance(saturation)
    out = ImageEnhance.Contrast(out).enhance(contrast)
    out = ImageEnhance.Brightness(out).enhance(brightness)

    if tint_alpha > 0.005:
        overlay = Image.new("RGB", out.size, tint)
        out = Image.blend(out, overlay, tint_alpha)

    if vignette > 0.01:
        w, h = out.size
        vmask = Image.new("L", (w, h), 0)
        vdraw = ImageDraw.Draw(vmask)
        vdraw.ellipse((int(-w * 0.12), int(-h * 0.08), int(w * 1.12), int(h * 1.08)), fill=255)
        vmask = vmask.filter(ImageFilter.GaussianBlur(radius=int(w * 0.18)))
        inv = ImageOps.invert(vmask)
        inv = inv.point(lambda p: int(p * vignette))
        dark = Image.new("RGB", (w, h), (18, 16, 15))
        out = Image.composite(dark, out, inv)

    out = out.filter(ImageFilter.UnsharpMask(radius=1.1, percent=45, threshold=4))
    return out


def _is_light_hex(hex_color: str) -> bool:
    h = (hex_color or "").lstrip("#")
    if len(h) != 6:
        return False
    try:
        r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
        return (0.299 * r + 0.587 * g + 0.114 * b) > 205
    except ValueError:
        return False


def _compose_body_garment(
    canvas: Image.Image,
    garment: Dict[str, Any],
    subject_box: Tuple[int, int, int, int],
    shoulder_px: int,
    hip_px: int,
) -> None:
    """
    Tailor-fit frontal garments using the actual measured shoulder & hip widths of the standing figure.
    """
    g_img = load_image_from_url_or_path(garment.get("image_url"))
    if g_img is None:
        return

    is_light = _is_light_hex(garment.get("color_hex", ""))
    g_rgba = _extract_subject_rgba(g_img, is_garment=True, garment_is_light=is_light)
    g_rgba = _crop_to_nonempty_alpha(g_rgba, threshold=52)
    if g_rgba.width < 12 or g_rgba.height < 12:
        return

    sx0, sy0, sx1, sy1 = subject_box
    sh = sy1 - sy0
    cx = (sx0 + sx1) // 2

    cat = garment.get("category", "top")
    name_sub = f"{garment.get('name', '')} {garment.get('sub_category', '')}".lower()
    aspect = g_rgba.width / max(1, g_rgba.height)

    if cat == "top":
        is_long_coat = any(k in name_sub for k in ("大衣", "风衣", "coat"))
        is_blazer = any(k in name_sub for k in ("西装", "外套", "blazer"))
        if is_long_coat:
            target_w = int(shoulder_px * 1.32)
            target_h = int(sh * 0.56)
            top_y_r = 0.146
        elif is_blazer:
            target_w = int(shoulder_px * 1.26)
            target_h = int(sh * 0.37)
            top_y_r = 0.148
        else:
            target_w = int(shoulder_px * 1.18)
            target_h = int(sh * 0.34)
            top_y_r = 0.156
        new_w = max(48, target_w)
        natural_h = int(new_w / aspect)
        new_h = max(int(target_h * 0.85), min(int(target_h * 1.15), natural_h))
    elif cat == "bottom":
        target_w = int(hip_px * 1.16)
        target_h = int(sh * 0.50)
        top_y_r = 0.435
        new_w = max(48, target_w)
        natural_h = int(new_w / aspect)
        new_h = max(int(target_h * 0.90), min(int(target_h * 1.08), natural_h))
    elif cat == "onepiece":
        target_w = int(shoulder_px * 1.10)
        target_h = int(sh * 0.76)
        top_y_r = 0.155
        new_w = max(48, target_w)
        natural_h = int(new_w / aspect)
        new_h = max(int(target_h * 0.88), min(int(target_h * 1.10), natural_h))
    elif cat == "dress":
        is_skirt = any(k in name_sub for k in ("半身", "skirt"))
        if is_skirt:
            target_w = int(hip_px * 1.24)
            target_h = int(sh * 0.41)
            top_y_r = 0.435
        else:
            target_w = int(shoulder_px * 0.98)
            target_h = int(sh * 0.66)
            top_y_r = 0.160
        new_w = max(48, target_w)
        natural_h = int(new_w / aspect)
        new_h = max(int(target_h * 0.88), min(int(target_h * 1.12), natural_h))
    elif cat == "hat":
        is_wide = any(k in name_sub for k in ("宽檐", "礼帽", "fedora"))
        new_w = int(shoulder_px * (0.72 if is_wide else 0.44))
        new_h = max(24, int(new_w / aspect))
        top_y_r = -0.040 if is_wide else -0.022
    else:
        return

    fitted = g_rgba.resize((new_w, new_h), Image.Resampling.LANCZOS)
    px = int(cx - new_w / 2)
    py = int(sy0 + sh * top_y_r)

    shadow_alpha = fitted.getchannel("A").point(lambda p: int(p * 0.14))
    shadow = Image.new("RGBA", fitted.size, (26, 22, 18, 0))
    shadow.putalpha(shadow_alpha)
    shadow = shadow.filter(ImageFilter.GaussianBlur(radius=6))
    canvas.alpha_composite(shadow, (px + 3, py + 4))
    canvas.alpha_composite(fitted, (px, py))


def _compose_editorial_detail_cards(
    canvas: Image.Image,
    detail_garments: List[Dict[str, Any]],
) -> None:
    if not detail_garments:
        return

    w, h = canvas.size
    card_size = 112
    gap = 12
    margin_r = 26
    margin_b = 76
    items = detail_garments[:4]
    total_h = len(items) * card_size + (len(items) - 1) * gap
    start_y = h - margin_b - total_h
    start_x = w - margin_r - card_size

    for idx, g in enumerate(items):
        g_img = load_image_from_url_or_path(g.get("image_url"))
        if g_img is None:
            continue
        cy = start_y + idx * (card_size + gap)

        card = Image.new("RGBA", (card_size, card_size), (250, 248, 244, 224))
        thumb = ImageOps.fit(g_img.convert("RGB"), (card_size - 12, card_size - 12), method=Image.Resampling.LANCZOS)
        card.paste(thumb.convert("RGBA"), (6, 6))

        mask = Image.new("L", (card_size, card_size), 0)
        mdraw = ImageDraw.Draw(mask)
        mdraw.rounded_rectangle((0, 0, card_size - 1, card_size - 1), radius=16, fill=255)
        card.putalpha(ImageChops.darker(card.getchannel("A"), mask))

        sh = Image.new("RGBA", (card_size + 16, card_size + 16), (0, 0, 0, 0))
        sdraw = ImageDraw.Draw(sh)
        sdraw.rounded_rectangle((8, 10, card_size + 7, card_size + 9), radius=16, fill=(20, 19, 18, 40))
        sh = sh.filter(ImageFilter.GaussianBlur(radius=6))
        canvas.alpha_composite(sh, (start_x - 8, cy - 6))
        canvas.alpha_composite(card, (start_x, cy))

        border = Image.new("RGBA", (card_size, card_size), (0, 0, 0, 0))
        bdraw = ImageDraw.Draw(border)
        bdraw.rounded_rectangle((0, 0, card_size - 1, card_size - 1), radius=16, outline=(255, 255, 255, 215), width=1)
        canvas.alpha_composite(border, (start_x, cy))


def _blend_face_if_custom(
    subject_rgba: Image.Image,
    profile: Dict[str, Any],
) -> Image.Image:
    face_url = profile.get("face_image_url")
    body_url = profile.get("full_body_image_url")
    if not face_url:
        return subject_rgba
    if body_url and body_url.startswith("/media/"):
        return subject_rgba
    if face_url == body_url or face_url.startswith("/assets/"):
        return subject_rgba

    face_img = load_image_from_url_or_path(face_url)
    if face_img is None:
        return subject_rgba

    out = subject_rgba.copy()
    w, h = out.size

    fw, fh = face_img.size
    side = min(fw, fh)
    left = (fw - side) // 2
    top = int((fh - side) * 0.35)
    face_crop = face_img.crop((left, top, left + side, top + side)).convert("RGBA")

    target_w = int(w * 0.36)
    target_h = int(h * 0.118)
    face_resized = face_crop.resize((target_w, target_h), Image.Resampling.LANCZOS)

    mask = Image.new("L", (target_w, target_h), 0)
    mdraw = ImageDraw.Draw(mask)
    mdraw.ellipse((int(target_w * 0.12), int(target_h * 0.06), int(target_w * 0.88), int(target_h * 0.94)), fill=248)
    mask = mask.filter(ImageFilter.GaussianBlur(radius=max(6, target_w // 9)))
    face_resized.putalpha(mask)

    hx = (w - target_w) // 2
    hy = int(h * 0.015)
    out.alpha_composite(face_resized, (hx, hy))
    return out


def build_tryon_prompt(
    profile: Dict[str, Any],
    garments: List[Dict[str, Any]],
    mode: str,
    framing: str,
    lighting_preset: str,
    scene_preset: str,
    custom_prompt: Optional[str] = None,
) -> str:
    height = int(round(profile.get("height_cm", 168)))
    weight = int(round(profile.get("weight_kg", 52)))
    gender_label = {"female": "female", "male": "male", "neutral": "androgynous"}.get(
        profile.get("gender", "female"), "female"
    )
    garment_desc = ", ".join(
        f"{g['brand_name']} {g['name']} ({g['color_name']}, {g['material']})" for g in garments
    )
    frame_text = "full-body head-to-toe" if framing == "full" else "editorial half-body waist-up"

    if mode == "editorial":
        light_map = {
            "gallery_soft": "soft diffused museum gallery studio lighting on warm ivory cyclorama",
            "high_key_vogue": "high-key Vogue studio strobe lighting on pristine alabaster backdrop",
            "warm_champagne": "warm champagne golden studio key light with delicate rim highlights",
            "sculpted_chiaroscuro": "sculpted architectural studio lighting with refined contrast",
        }
        env_text = light_map.get(lighting_preset, light_map["gallery_soft"])
        style_text = (
            f"High-fashion luxury editorial retouched studio photograph, {frame_text} framing, "
            f"{env_text}, crisp fabric drape, editorial magazine quality (The Row / Vogue aesthetic)."
        )
    else:
        scene_map = {
            "paris_cafe": "candid natural morning sunlight at a Parisian limestone café terrace",
            "milan_street": "natural overcast daylight along a quiet Milanese travertine colonnade street",
            "art_gallery": "soft natural skylight inside a minimalist travertine contemporary art gallery",
            "dusk_terrace": "warm amber twilight dusk on a luxury urban stone rooftop terrace with city bokeh",
        }
        env_text = scene_map.get(scene_preset, scene_map["paris_cafe"])
        style_text = (
            f"Ultra-photorealistic candid real-world fashion photograph, {frame_text} framing, "
            f"taken in {env_text}, authentic natural shadows, realistic skin texture, natural fabric wrinkles, "
            f"medium-format 50mm lens depth of field, indistinguishable from a real photograph."
        )

    prompt = (
        f"Virtual fashion try-on preserving the exact facial identity and proportions of the {gender_label} subject "
        f"(height {height}cm, weight {weight}kg, bust {int(profile.get('bust_cm', 84))}cm, "
        f"waist {int(profile.get('waist_cm', 64))}cm, hips {int(profile.get('hip_cm', 90))}cm). "
        f"Wearing styled ensemble: {garment_desc}. {style_text}"
    )
    if custom_prompt and custom_prompt.strip():
        prompt = f"{prompt} Additional direction: {custom_prompt.strip()}"
    return prompt


def render_local_tryon(
    profile: Dict[str, Any],
    garments: List[Dict[str, Any]],
    mode: str = "editorial",
    framing: str = "full",
    lighting_preset: str = "gallery_soft",
    scene_preset: str = "paris_cafe",
) -> Tuple[str, str, Dict[str, Any]]:
    canvas_w, canvas_h = 900, 1200

    default_model_url = (
        "/assets/models/model_male_full.jpg"
        if profile.get("gender") == "male"
        else "/assets/models/model_female_full.jpg"
    )
    base_url = profile.get("full_body_image_url") or default_model_url
    base_img = load_image_from_url_or_path(base_url)
    if base_img is None:
        base_img = load_image_from_url_or_path(default_model_url)
    if base_img is None:
        base_img = Image.new("RGB", (768, 1024), (242, 239, 234))

    comparison_base_url = base_url

    subject_rgba = _extract_subject_rgba(base_img, is_garment=False)
    subject_rgba = _crop_to_nonempty_alpha(subject_rgba, threshold=42)
    subject_rgba = _blend_face_if_custom(subject_rgba, profile)

    height_cm = float(profile.get("height_cm", 168.0))
    weight_kg = float(profile.get("weight_kg", 52.0))
    bmi = weight_kg / max(1.2, (height_cm / 100.0) ** 2)
    ref_bmi = 21.4 if profile.get("gender") == "male" else 18.8
    width_factor = max(0.90, min(1.14, 1.0 + (bmi - ref_bmi) * 0.02))

    if mode == "realistic":
        scene_url = SCENE_ASSETS.get(scene_preset, SCENE_ASSETS["paris_cafe"])
        bg_raw = load_image_from_url_or_path(scene_url)
        if bg_raw is not None:
            bg_rgb = ImageOps.fit(bg_raw.convert("RGB"), (canvas_w, canvas_h), method=Image.Resampling.LANCZOS)
            bg_rgb = bg_rgb.filter(ImageFilter.GaussianBlur(radius=1.5))
        else:
            bg_rgb = _create_studio_backdrop((canvas_w, canvas_h), LIGHTING_CONFIG["gallery_soft"])
    else:
        cfg = LIGHTING_CONFIG.get(lighting_preset, LIGHTING_CONFIG["gallery_soft"])
        bg_rgb = _create_studio_backdrop((canvas_w, canvas_h), cfg)

    canvas = bg_rgb.convert("RGBA")

    target_subj_h = int(canvas_h * (0.85 if mode == "editorial" else 0.81))
    subj_aspect = (subject_rgba.width * width_factor) / max(1, subject_rgba.height)
    target_subj_w = min(int(canvas_w * 0.48), max(210, int(target_subj_h * subj_aspect)))

    subject_resized = subject_rgba.resize((target_subj_w, target_subj_h), Image.Resampling.LANCZOS)

    # Measure exact anatomical pixel spans on the resized standing model
    sh_l, sh_r = _measure_row_span(subject_resized, 0.22, fallback_ratio=0.92)
    hp_l, hp_r = _measure_row_span(subject_resized, 0.48, fallback_ratio=0.78)
    shoulder_px = max(140, sh_r - sh_l)
    hip_px = max(120, hp_r - hp_l)

    sx0 = (canvas_w - target_subj_w) // 2
    sy0 = int(canvas_h * (0.075 if mode == "editorial" else 0.11))
    subject_box = (sx0, sy0, sx0 + target_subj_w, sy0 + target_subj_h)

    # Realistic ground shadow beneath feet
    shadow_layer = Image.new("RGBA", (canvas_w, canvas_h), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(shadow_layer)
    foot_y = sy0 + target_subj_h - 4
    shadow_shift = SCENE_GRADING.get(scene_preset, {}).get("shadow_shift", 12) if mode == "realistic" else 0
    sdraw.ellipse(
        (
            sx0 + int(target_subj_w * 0.14) + shadow_shift,
            foot_y - 14,
            sx0 + int(target_subj_w * 0.86) + shadow_shift,
            foot_y + 20,
        ),
        fill=(24, 22, 20, 74 if mode == "realistic" else 42),
    )
    shadow_layer = shadow_layer.filter(ImageFilter.GaussianBlur(radius=18))
    canvas.alpha_composite(shadow_layer)

    canvas.alpha_composite(subject_resized, (sx0, sy0))

    body_cats = {"bottom": 1, "dress": 2, "onepiece": 3, "top": 4, "hat": 5}
    body_garments = sorted(
        [g for g in garments if g.get("category") in body_cats],
        key=lambda g: body_cats.get(g.get("category", "top"), 4),
    )
    detail_garments = [g for g in garments if g.get("category") not in body_cats]

    for g in body_garments:
        _compose_body_garment(canvas, g, subject_box, shoulder_px=shoulder_px, hip_px=hip_px)

    final_rgb = canvas.convert("RGB")

    if framing == "half":
        crop_h = int(canvas_h * 0.58)
        crop_w = int(crop_h * 0.75)
        cx0 = (canvas_w - crop_w) // 2
        cy0 = max(0, int(sy0 - canvas_h * 0.03))
        final_rgb = final_rgb.crop((cx0, cy0, cx0 + crop_w, cy0 + crop_h)).resize(
            (canvas_w, canvas_h), Image.Resampling.LANCZOS
        )

    if mode == "realistic":
        sg = SCENE_GRADING.get(scene_preset, SCENE_GRADING["paris_cafe"])
        final_rgb = _apply_editorial_grading(
            final_rgb,
            tint=sg["tint"],
            tint_alpha=sg["alpha"],
            contrast=sg["contrast"],
            brightness=sg["brightness"],
            saturation=sg["sat"],
            vignette=0.14,
        )
    else:
        cfg = LIGHTING_CONFIG.get(lighting_preset, LIGHTING_CONFIG["gallery_soft"])
        final_rgb = _apply_editorial_grading(
            final_rgb,
            tint=cfg["tint"],
            tint_alpha=cfg["tint_alpha"],
            contrast=cfg["contrast"],
            brightness=cfg["brightness"],
            saturation=cfg["saturation"],
            vignette=cfg["vignette"],
        )

    if detail_garments:
        graded_rgba = final_rgb.convert("RGBA")
        _compose_editorial_detail_cards(graded_rgba, detail_garments)
        final_rgb = graded_rgba.convert("RGB")

    result_url = save_pil_image(final_rgb, folder="renders", fmt="JPEG")

    ordered_all = body_garments + detail_garments
    model_3d_meta = {
        "engine": "parametric_3d",
        "height_cm": height_cm,
        "weight_kg": weight_kg,
        "bust_cm": float(profile.get("bust_cm", 84.0)),
        "waist_cm": float(profile.get("waist_cm", 64.0)),
        "hip_cm": float(profile.get("hip_cm", 90.0)),
        "shoulder_cm": float(profile.get("shoulder_cm", 39.0)),
        "gender": profile.get("gender", "female"),
        "skin_tone": profile.get("skin_tone", "ivory"),
        "lighting_preset": lighting_preset,
        "garment_layers": [
            {
                "id": g["id"],
                "name": g["name"],
                "brand_name": g["brand_name"],
                "category": g["category"],
                "sub_category": g.get("sub_category", ""),
                "color_hex": g.get("color_hex", "#8C857B"),
                "image_url": g.get("image_url", ""),
                "material": g.get("material", ""),
            }
            for g in ordered_all
        ],
    }

    return result_url, comparison_base_url, model_3d_meta
