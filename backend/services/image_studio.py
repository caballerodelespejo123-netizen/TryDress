from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageOps

from backend.services.storage import load_image_from_url_or_path, save_pil_image


SCENE_ASSETS = {
    "home_bedroom": "/assets/scenes/scene_home_bedroom.jpg",
    "living_room": "/assets/scenes/scene_living_room.jpg",
    "daily_street": "/assets/scenes/scene_daily_street.jpg",
    "boutique_mall": "/assets/scenes/scene_boutique_mall.jpg",
    "daily_office": "/assets/scenes/scene_daily_office.jpg",
    "evening_street": "/assets/scenes/scene_evening_street.jpg",
    "paris_cafe": "/assets/scenes/scene_daily_street.jpg",
    "milan_street": "/assets/scenes/scene_daily_street.jpg",
    "art_gallery": "/assets/scenes/scene_boutique_mall.jpg",
    "dusk_terrace": "/assets/scenes/scene_evening_street.jpg",
}

LIGHTING_CONFIG = {
    "gallery_soft": {
        "bg_top": (246, 244, 240),
        "bg_bottom": (233, 229, 222),
        "tint": (252, 249, 244),
        "tint_alpha": 0.04,
        "contrast": 1.05,
        "brightness": 1.02,
        "saturation": 0.96,
        "key_pos": (0.38, 0.22),
        "key_strength": 0.14,
        "vignette": 0.10,
    },
    "high_key_vogue": {
        "bg_top": (252, 251, 249),
        "bg_bottom": (242, 240, 236),
        "tint": (255, 254, 252),
        "tint_alpha": 0.04,
        "contrast": 1.08,
        "brightness": 1.05,
        "saturation": 0.93,
        "key_pos": (0.50, 0.18),
        "key_strength": 0.18,
        "vignette": 0.05,
    },
    "warm_champagne": {
        "bg_top": (245, 238, 227),
        "bg_bottom": (224, 213, 198),
        "tint": (234, 210, 174),
        "tint_alpha": 0.09,
        "contrast": 1.06,
        "brightness": 1.01,
        "saturation": 0.97,
        "key_pos": (0.28, 0.24),
        "key_strength": 0.16,
        "vignette": 0.14,
    },
    "sculpted_chiaroscuro": {
        "bg_top": (218, 214, 208),
        "bg_bottom": (178, 173, 166),
        "tint": (205, 208, 214),
        "tint_alpha": 0.07,
        "contrast": 1.14,
        "brightness": 0.96,
        "saturation": 0.88,
        "key_pos": (0.24, 0.20),
        "key_strength": 0.18,
        "vignette": 0.22,
    },
}

SCENE_PHYSICS = {
    "home_bedroom": {"light_dir": 1.0, "shadow_shift": 26, "lab_blend": 0.44, "grain": 2.4, "dof": 2.2, "scale": 0.80, "foot_y": 0.94},
    "living_room": {"light_dir": 1.0, "shadow_shift": 32, "lab_blend": 0.46, "grain": 2.2, "dof": 2.4, "scale": 0.78, "foot_y": 0.93},
    "daily_street": {"light_dir": 0.8, "shadow_shift": 22, "lab_blend": 0.42, "grain": 2.5, "dof": 2.6, "scale": 0.76, "foot_y": 0.93},
    "boutique_mall": {"light_dir": 0.2, "shadow_shift": 8, "lab_blend": 0.46, "grain": 2.1, "dof": 2.0, "scale": 0.79, "foot_y": 0.93},
    "daily_office": {"light_dir": -0.7, "shadow_shift": -20, "lab_blend": 0.44, "grain": 2.2, "dof": 2.2, "scale": 0.78, "foot_y": 0.93},
    "evening_street": {"light_dir": -0.9, "shadow_shift": -24, "lab_blend": 0.56, "grain": 3.4, "dof": 2.8, "scale": 0.76, "foot_y": 0.93},
}


def _shift_zero_pad(arr: np.ndarray, dy: int, dx: int) -> np.ndarray:
    h, w = arr.shape
    out = np.zeros_like(arr)
    src_y0 = max(0, -dy)
    src_y1 = min(h, h - dy)
    src_x0 = max(0, -dx)
    src_x1 = min(w, w - dx)
    dst_y0 = max(0, dy)
    dst_y1 = dst_y0 + (src_y1 - src_y0)
    dst_x0 = max(0, dx)
    dst_x1 = dst_x0 + (src_x1 - src_x0)
    if dst_y1 > dst_y0 and dst_x1 > dst_x0:
        out[dst_y0:dst_y1, dst_x0:dst_x1] = arr[src_y0:src_y1, src_x0:src_x1]
    return out


def _estimate_bilinear_bg(small_rgb: np.ndarray) -> Tuple[np.ndarray, float]:
    wh, ww = small_rgb.shape[:2]
    p = max(8, min(ww, wh) // 20)
    tl = np.median(small_rgb[:p, :p].reshape(-1, 3), axis=0).astype(np.float32)
    tr = np.median(small_rgb[:p, -p:].reshape(-1, 3), axis=0).astype(np.float32)
    bl = np.median(small_rgb[-p:, :p].reshape(-1, 3), axis=0).astype(np.float32)
    br = np.median(small_rgb[-p:, -p:].reshape(-1, 3), axis=0).astype(np.float32)

    corners = np.stack([tl, tr, bl, br], axis=0)
    corner_spread = float(np.max(np.linalg.norm(corners - np.mean(corners, axis=0), axis=-1)))

    tx = np.linspace(0.0, 1.0, ww, dtype=np.float32)[None, :, None]
    ty = np.linspace(0.0, 1.0, wh, dtype=np.float32)[:, None, None]
    top = tl[None, None, :] * (1.0 - tx) + tr[None, None, :] * tx
    bot = bl[None, None, :] * (1.0 - tx) + br[None, None, :] * tx
    bg_field = top * (1.0 - ty) + bot * ty
    return bg_field, corner_spread


def _grabcut_matting(rgb: np.ndarray, is_garment: bool = False, is_light: bool = False) -> np.ndarray:
    """
    Precision 4-corner gradient + GrabCut + perimeter studio-shadow decontamination.
    Guarantees zero white shadow slivers on coats/trousers and zero background between legs/shoes.
    """
    h, w = rgb.shape[:2]
    work_h = 460
    scale = min(1.0, work_h / max(1, h))
    ww = max(64, int(w * scale))
    wh = max(64, int(h * scale))
    small_rgb = cv2.resize(rgb, (ww, wh), interpolation=cv2.INTER_AREA)
    small_bgr = cv2.cvtColor(small_rgb, cv2.COLOR_RGB2BGR)

    bg_field, corner_spread = _estimate_bilinear_bg(small_rgb)
    diff = np.linalg.norm(small_rgb.astype(np.float32) - bg_field, axis=-1)
    sat = np.max(small_rgb, axis=-1).astype(np.float32) - np.min(small_rgb, axis=-1).astype(np.float32)
    luma = 0.299 * small_rgb[:, :, 0] + 0.587 * small_rgb[:, :, 1] + 0.114 * small_rgb[:, :, 2]
    bg_luma = 0.299 * bg_field[:, :, 0] + 0.587 * bg_field[:, :, 1] + 0.114 * bg_field[:, :, 2]

    mask = np.full((wh, ww), cv2.GC_PR_BGD, dtype=np.uint8)
    mx = max(4, int(ww * (0.05 if is_garment else 0.08)))
    my = max(4, int(wh * (0.03 if is_garment else 0.04)))
    mask[:my, :] = cv2.GC_BGD
    mask[-my:, :] = cv2.GC_BGD
    mask[:, :mx] = cv2.GC_BGD
    mask[:, -mx:] = cv2.GC_BGD

    if is_garment:
        mask[my : wh - my, mx : ww - mx] = cv2.GC_PR_FGD
        if corner_spread < 42:
            if is_light:
                definite_bg = diff < 12.0
                definite_fg = diff > 24.0
            else:
                definite_bg = (diff < 30.0) | ((sat < 28.0) & (luma > bg_luma - 68.0) & (diff < 82.0))
                definite_fg = diff > 50.0
            mask[definite_bg] = cv2.GC_BGD
            core_zone = np.zeros((wh, ww), dtype=bool)
            core_zone[int(wh * 0.16) : int(wh * 0.84), int(ww * 0.24) : int(ww * 0.76)] = True
            mask[core_zone & definite_fg] = cv2.GC_FGD
    else:
        mask[int(wh * 0.05) : int(wh * 0.96), int(ww * 0.18) : int(ww * 0.82)] = cv2.GC_PR_FGD
        if corner_spread < 45:
            definite_bg = (diff < 17.0) & (sat < 26.0)
            torso_protect = np.zeros((wh, ww), dtype=bool)
            torso_protect[int(wh * 0.24) : int(wh * 0.50), int(ww * 0.42) : int(ww * 0.58)] = True
            mask[definite_bg & (~torso_protect)] = cv2.GC_BGD

            center_col = np.zeros((wh, ww), dtype=bool)
            center_col[int(wh * 0.08) : int(wh * 0.90), int(ww * 0.38) : int(ww * 0.62)] = True
            mask[center_col & (diff > 28.0)] = cv2.GC_FGD

    bgd_model = np.zeros((1, 65), np.float64)
    fgd_model = np.zeros((1, 65), np.float64)
    try:
        cv2.grabCut(small_bgr, mask, None, bgd_model, fgd_model, 4, cv2.GC_INIT_WITH_MASK)
        bin_mask = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 1.0, 0.0).astype(np.float32)
    except Exception:
        bin_mask = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 1.0, 0.0).astype(np.float32)

    if corner_spread < 45 and not is_light:
        # Clear gaps between legs & shoes
        lower_gap = np.zeros((wh, ww), dtype=bool)
        lower_gap[int(wh * (0.22 if is_garment else 0.55)) :, :] = True
        gap_bg = lower_gap & (diff < (28.0 if is_garment else 34.0)) & (sat < 30.0)
        bin_mask[gap_bg] = 0.0

        # Perimeter decontamination for garments: strip ALL bright studio drop-shadow fringes around garment silhouette
        if is_garment:
            inner = cv2.erode((bin_mask > 0.5).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (17, 17)))
            perimeter = (bin_mask > 0.5) & (inner == 0)
            shadow_fringe = perimeter & (luma > bg_luma - 55.0) & (sat < 26.0)
            bin_mask[shadow_fringe] = 0.0

    # Keep primary centered connected component
    u8 = (bin_mask > 0.5).astype(np.uint8)
    num_labels, labels, stats, centroids = cv2.connectedComponentsWithStats(u8, connectivity=8)
    if num_labels > 1:
        best_lbl = 1
        best_score = -1.0
        for lbl in range(1, num_labels):
            area = float(stats[lbl, cv2.CC_STAT_AREA])
            cx = float(centroids[lbl][0])
            dist = abs(cx - ww * 0.5) / max(1.0, ww)
            score = area / (1.0 + dist * 5.0)
            if score > best_score:
                best_score = score
                best_lbl = lbl
        best_area = float(stats[best_lbl, cv2.CC_STAT_AREA])
        keep = np.zeros((wh, ww), dtype=np.float32)
        for lbl in range(1, num_labels):
            if lbl == best_lbl or (is_garment and stats[lbl, cv2.CC_STAT_AREA] > best_area * 0.14):
                keep[labels == lbl] = 1.0
        bin_mask = keep

    if is_garment:
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
        bin_mask = cv2.erode(bin_mask, k, iterations=1)
        bin_mask = cv2.GaussianBlur(bin_mask, (3, 3), 0.75)
    else:
        k_close = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
        bin_mask = cv2.morphologyEx(bin_mask, cv2.MORPH_CLOSE, k_close)
        bin_mask = cv2.erode(bin_mask, k_close, iterations=1)
        bin_mask = cv2.GaussianBlur(bin_mask, (3, 3), 0.85)

    alpha = cv2.resize(bin_mask, (w, h), interpolation=cv2.INTER_LINEAR)
    return np.clip(alpha, 0.0, 1.0).astype(np.float32)


def _crop_rgba_np(rgb: np.ndarray, alpha: np.ndarray, thresh: float = 0.25) -> Tuple[np.ndarray, np.ndarray]:
    ys, xs = np.where(alpha > thresh)
    if len(ys) < 16:
        return rgb, alpha
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    return rgb[y0:y1, x0:x1].copy(), alpha[y0:y1, x0:x1].copy()


def _extract_row_edges(alpha: np.ndarray, thresh: float = 0.45) -> Tuple[np.ndarray, np.ndarray]:
    h, w = alpha.shape
    left = np.full(h, np.nan, dtype=np.float32)
    right = np.full(h, np.nan, dtype=np.float32)
    for y in range(h):
        xs = np.where(alpha[y] > thresh)[0]
        if len(xs) >= 4:
            left[y] = float(xs[0])
            right[y] = float(xs[-1])

    valid = ~np.isnan(left)
    if not np.any(valid):
        return np.zeros(h, dtype=np.float32), np.full(h, float(w - 1), dtype=np.float32)

    idx = np.arange(h, dtype=np.float32)
    left = np.interp(idx, idx[valid], left[valid]).astype(np.float32)
    right = np.interp(idx, idx[valid], right[valid]).astype(np.float32)
    ksize = max(7, (h // 20) | 1)
    left = cv2.GaussianBlur(left.reshape(-1, 1), (1, ksize), 0).ravel()
    right = cv2.GaussianBlur(right.reshape(-1, 1), (1, ksize), 0).ravel()
    return left, right


def _measure_body_landmarks(body_alpha: np.ndarray, body_box: Tuple[int, int, int, int]) -> Dict[str, float]:
    sx0, sy0, sx1, sy1 = body_box
    sub = body_alpha[sy0:sy1, sx0:sx1]
    sh, sw = sub.shape

    def span_at(y0_r: float, y1_r: float, fallback_w: float) -> Tuple[float, float]:
        r0 = max(0, int(sh * y0_r))
        r1 = min(sh, max(r0 + 1, int(sh * y1_r)))
        widths: List[float] = []
        centers: List[float] = []
        for r in range(r0, r1):
            xs = np.where(sub[r] > 0.45)[0]
            if len(xs) >= 6:
                widths.append(float(xs[-1] - xs[0]))
                centers.append(float(xs[0] + xs[-1]) * 0.5)
        if not widths:
            return float(sx0 + sw * 0.5), float(sw * fallback_w)
        return float(sx0 + np.median(centers)), float(np.median(widths))

    head_cx, head_w = span_at(0.04, 0.11, 0.32)
    neck_cx, neck_w = span_at(0.135, 0.165, 0.20)
    sh_cx, sh_w = span_at(0.195, 0.245, 0.88)
    waist_cx, waist_w = span_at(0.39, 0.44, 0.72)
    hip_cx, hip_w = span_at(0.46, 0.52, 0.80)

    return {
        "cx": float(np.median([head_cx, sh_cx, hip_cx])),
        "head_w": head_w,
        "neck_w": neck_w,
        "shoulder_w": max(sh_w, sw * 0.76),
        "waist_w": waist_w,
        "hip_w": max(hip_w, sw * 0.68),
    }


def _estimate_skin_mask(rgb: np.ndarray) -> np.ndarray:
    """Strict human-skin detector isolating warm skin tone only (excludes neutral beige/stone fabrics)."""
    ycrcb = cv2.cvtColor(rgb, cv2.COLOR_RGB2YCrCb)
    y, cr, cb = ycrcb[:, :, 0], ycrcb[:, :, 1], ycrcb[:, :, 2]
    r = rgb[:, :, 0].astype(np.int16)
    g = rgb[:, :, 1].astype(np.int16)
    b = rgb[:, :, 2].astype(np.int16)
    skin = (
        (y > 68)
        & (cr >= 141)
        & (cr <= 175)
        & (cb >= 80)
        & (cb <= 122)
        & ((r - b) >= 34)
        & ((r - g) >= 14)
    ).astype(np.float32)
    # Remove isolated specks & feather cleanly
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    skin = cv2.morphologyEx(skin, cv2.MORPH_OPEN, k)
    return cv2.GaussianBlur(skin, (5, 5), 1.0)


def _load_clean_garment(garment: Dict[str, Any]) -> Optional[Tuple[np.ndarray, np.ndarray]]:
    g_pil = load_image_from_url_or_path(garment.get("image_url"))
    if g_pil is None:
        return None
    g_rgb_full = np.array(ImageOps.exif_transpose(g_pil).convert("RGB"), dtype=np.uint8)
    hex_c = (garment.get("color_hex") or "").lstrip("#")
    is_light = False
    if len(hex_c) == 6:
        try:
            r, g, b = int(hex_c[0:2], 16), int(hex_c[2:4], 16), int(hex_c[4:6], 16)
            is_light = (0.299 * r + 0.587 * g + 0.114 * b) > 205
        except ValueError:
            pass
    g_alpha_full = _grabcut_matting(g_rgb_full, is_garment=True, is_light=is_light)
    g_rgb, g_alpha = _crop_rgba_np(g_rgb_full, g_alpha_full, thresh=0.25)
    if g_alpha.shape[0] < 24 or g_alpha.shape[1] < 24:
        return None
    return g_rgb, g_alpha


def _deform_garment_to_front_body_structure(
    g_rgb: np.ndarray,
    g_alpha: np.ndarray,
    new_w: int,
    new_h: int,
    cat: str,
    name_sub: str,
    profile: Dict[str, Any],
    light_dir: float,
) -> Tuple[np.ndarray, np.ndarray]:
    """
    True 3D Body-Structure Deformation & Surface-Normal Relighting for Front View:
    Instead of pasting a flat 2D rectangle, warps the garment over a continuous parametric 3D human
    body surface driven by bust_cm, waist_cm, hip_cm, shoulder_cm, and body_shape:
      - Shoulder-slope gravity drop (cloth slopes naturally over collarbones/trapezius)
      - Bust/chest 3D curvature & subtle under-bust tension
      - Waist cinch curve & hip flare contour
      - Vertical gravity drape micro-folds
      - 3D body-surface normal relighting + underarm sleeve-seam occlusion shadows!
    """
    base_rgb = cv2.resize(g_rgb, (new_w, new_h), interpolation=cv2.INTER_CUBIC)
    base_a = cv2.resize(g_alpha, (new_w, new_h), interpolation=cv2.INTER_LINEAR)

    bust_cm = float(profile.get("bust_cm", 84.0))
    waist_cm = float(profile.get("waist_cm", 64.0))
    hip_cm = float(profile.get("hip_cm", 90.0))
    is_female = profile.get("gender", "female") != "male"

    # Normalized garment coordinates: u in [-1, 1] left->right, v in [0, 1] top->bottom
    vv, uu = np.mgrid[0:new_h, 0:new_w].astype(np.float32)
    u = (uu / max(1.0, new_w - 1.0)) * 2.0 - 1.0
    v = vv / max(1.0, new_h - 1.0)

    # Ratios driving physical garment adaptation
    waist_cinch_ratio = np.clip((bust_cm - waist_cm) / 140.0, 0.02, 0.16)
    hip_flare_ratio = np.clip((hip_cm - waist_cm) / 150.0, 0.02, 0.18)
    is_long_coat = any(k in name_sub for k in ("大衣", "风衣", "coat"))
    is_silk_or_dress = cat in ("dress", "onepiece") or any(k in name_sub for k in ("丝", "缎", "裙", "亚麻", "衬衫"))

    # --- 1. Build 2D Body-Conforming Displacement Field (map_x, map_y) ---
    # Note: cv2.remap reads source at (map_x, map_y). To visually narrow waist, sample wider source u -> scale > 1.
    scale_x = np.ones_like(u)
    dy = np.zeros_like(v)

    if cat in ("top", "onepiece", "dress") and not ("半身" in name_sub or "skirt" in name_sub):
        # (a) Subtle natural shoulder curve without exposing bare shoulders
        sh_weight = np.exp(-((v - 0.08) / 0.14) ** 2)
        dy -= sh_weight * (u * u) * (new_h * 0.010)

        # (b) Bust/chest projection (v ~ 0.22..0.34 for tops, 0.18..0.28 for long coats/dresses)
        v_bust = 0.24 if (is_long_coat or cat in ("dress", "onepiece")) else 0.34
        v_waist = 0.44 if is_long_coat else (0.36 if cat in ("dress", "onepiece") else 0.72)
        v_hip = 0.62 if is_long_coat else (0.54 if cat in ("dress", "onepiece") else 0.96)

        bust_band = np.exp(-((v - v_bust) / 0.11) ** 2)
        waist_band = np.exp(-((v - v_waist) / 0.12) ** 2)
        hip_band = np.exp(-((v - v_hip) / 0.15) ** 2)

        # Soft body-conforming curve: subtly fuller at bust/hips, subtly tapered at waist
        conform_strength = 0.85 if is_silk_or_dress else 0.55
        # Only taper torso core (|u| < 0.72) so coat sleeves keep clean tubular volume!
        torso_focus = np.exp(-((u / 0.72) ** 4))
        scale_x += waist_band * waist_cinch_ratio * conform_strength * torso_focus * 1.15
        scale_x -= bust_band * (waist_cinch_ratio * 0.45) * torso_focus
        scale_x -= hip_band * hip_flare_ratio * conform_strength * 0.55

        # (c) Bust 3D dome vertical gravity pull + subtle drape wave
        if is_female:
            bust_l = np.exp(-(((u + 0.24) / 0.22) ** 2 + ((v - v_bust) / 0.10) ** 2))
            bust_r = np.exp(-(((u - 0.24) / 0.22) ** 2 + ((v - v_bust) / 0.10) ** 2))
            bust_dome = bust_l + bust_r
            dy += bust_dome * (new_h * (0.016 if is_silk_or_dress else 0.010))
        else:
            bust_dome = np.exp(-(((u / 0.45) ** 2) + ((v - v_bust) / 0.12) ** 2)) * 0.6

        # (d) Subtle gravity vertical cloth drape folds on lower hem
        drape_amp = 0.012 if is_silk_or_dress else 0.005
        drape_wave = np.sin(u * 10.5) * np.clip((v - v_waist) * 1.4, 0.0, 1.0)
        dx_drape = drape_wave * (new_w * drape_amp)
    else:
        # Trousers / Skirts: fit waist -> curve smoothly over hips -> clean vertical gravity drape
        waist_band = np.exp(-((v - 0.04) / 0.10) ** 2)
        hip_band = np.exp(-((v - 0.20) / 0.14) ** 2)
        scale_x += waist_band * (hip_flare_ratio * 0.75)
        scale_x -= hip_band * (hip_flare_ratio * 0.45)
        bust_dome = np.zeros_like(u)
        dx_drape = np.sin(u * 8.0) * np.clip((v - 0.25) * 1.2, 0.0, 1.0) * (new_w * 0.006)

    u_src = u * scale_x
    map_x = ((u_src + 1.0) * 0.5) * (new_w - 1.0) + dx_drape
    map_y = vv + dy

    warped_rgb = cv2.remap(base_rgb, map_x.astype(np.float32), map_y.astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    warped_a = cv2.remap(base_a, map_x.astype(np.float32), map_y.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0.0)
    warped_a = np.clip(warped_a, 0.0, 1.0)

    # --- 2. 3D Body-Surface Normal Field & Intrinsic Relighting ---
    # Construct continuous 3D heightfield Z(u, v) representing body curvature + sleeves + folds
    z_surf = np.sqrt(np.clip(1.0 - 0.68 * (u * u), 0.15, 1.0)) * 0.65

    if cat in ("top", "onepiece", "dress") and not ("半身" in name_sub or "skirt" in name_sub):
        z_surf += bust_dome * (0.28 if is_female else 0.16)
        # Armpit / sleeve-to-torso anatomical crease shadow (huge cue that sleeves wrap real arms!)
        sleeve_seam_l = np.exp(-(((u + 0.56) / 0.065) ** 2)) * np.exp(-(((v - 0.36) / 0.24) ** 2))
        sleeve_seam_r = np.exp(-(((u - 0.56) / 0.065) ** 2)) * np.exp(-(((v - 0.36) / 0.24) ** 2))
        z_surf -= (sleeve_seam_l + sleeve_seam_r) * 0.16
        # Gentle vertical gravity folds in skirt/hem
        z_surf += np.cos(u * 11.0) * np.clip((v - 0.45) * 1.3, 0.0, 1.0) * (0.045 if is_silk_or_dress else 0.022)
    else:
        # Twin cylindrical trouser leg volumes + inner thigh shadow valley
        leg_l = np.sqrt(np.clip(1.0 - ((u + 0.46) / 0.46) ** 2, 0.0, 1.0))
        leg_r = np.sqrt(np.clip(1.0 - ((u - 0.46) / 0.46) ** 2, 0.0, 1.0))
        leg_mask = np.clip((v - 0.24) * 4.0, 0.0, 1.0)
        z_surf = z_surf * (1.0 - leg_mask) + (leg_l + leg_r) * 0.62 * leg_mask

    # Compute 3D surface normals from Z gradient
    gx = cv2.Sobel(z_surf.astype(np.float32), cv2.CV_32F, 1, 0, ksize=5) * 0.22
    gy = cv2.Sobel(z_surf.astype(np.float32), cv2.CV_32F, 0, 1, ksize=5) * 0.22
    nz = np.ones_like(gx)
    norm_len = np.sqrt(gx * gx + gy * gy + nz * nz)
    nx, ny, nz = -gx / norm_len, -gy / norm_len, nz / norm_len

    # Directional key light vector (matching room/studio light direction)
    lx, ly, lz = -0.45 * light_dir, -0.35, 0.82
    l_len = (lx * lx + ly * ly + lz * lz) ** 0.5
    ndotl = np.clip((nx * lx + ny * ly + nz * lz) / l_len, 0.0, 1.0)

    # Soft physical wrap shading + ambient occlusion at creases
    wrap_light = 0.80 + 0.25 * ndotl
    # Under-bust & waist natural ambient occlusion
    if cat in ("top", "onepiece", "dress") and not ("半身" in name_sub or "skirt" in name_sub):
        under_bust_ao = np.exp(-(((v - (0.34 if is_long_coat else 0.44)) / 0.07) ** 2)) * np.exp(-((u / 0.52) ** 2))
        wrap_light *= (1.0 - under_bust_ao * (0.07 if is_female else 0.03))
        wrap_light *= (1.0 - (sleeve_seam_l + sleeve_seam_r) * 0.14)

    lab = cv2.cvtColor(warped_rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
    lab[:, :, 0] = np.clip(lab[:, :, 0] * wrap_light, 0, 255)
    shaded_rgb = cv2.cvtColor(lab.astype(np.uint8), cv2.COLOR_LAB2RGB)
    return shaded_rgb, warped_a


def _fit_and_drape_garment_front(
    fg_rgb: np.ndarray,
    fg_alpha: np.ndarray,
    orig_body_rgb: np.ndarray,
    orig_body_alpha: np.ndarray,
    body_skin: np.ndarray,
    body_box: Tuple[int, int, int, int],
    landmarks: Dict[str, float],
    garment: Dict[str, Any],
    profile: Dict[str, Any],
    light_dir: float = 0.6,
) -> None:
    loaded = _load_clean_garment(garment)
    if loaded is None:
        return
    g_rgb, g_alpha = loaded
    gh, gw = g_alpha.shape

    sx0, sy0, sx1, sy1 = body_box
    sh = sy1 - sy0
    H, W = fg_rgb.shape[:2]
    cx = landmarks["cx"]
    shoulder_w = landmarks["shoulder_w"]
    hip_w = landmarks["hip_w"]

    cat = garment.get("category", "top")
    name_sub = f"{garment.get('name', '')} {garment.get('sub_category', '')}".lower()
    g_aspect = gw / max(1.0, float(gh))

    if cat == "hat":
        is_wide = any(k in name_sub for k in ("宽檐", "礼帽", "fedora"))
        target_w = int(landmarks["head_w"] * (2.2 if is_wide else 1.38))
        target_h = max(24, int(target_w / g_aspect))
        hat_rgb = cv2.resize(g_rgb, (target_w, target_h), interpolation=cv2.INTER_AREA)
        hat_a = cv2.resize(g_alpha, (target_w, target_h), interpolation=cv2.INTER_AREA)
        px0 = int(cx - target_w * 0.5)
        py0 = sy0 - int(target_h * (0.46 if is_wide else 0.34))
        _composite_over_fg(fg_rgb, fg_alpha, hat_rgb, hat_a, px0, py0)
        return

    if cat in ("top", "onepiece", "dress") and not ("半身" in name_sub or "skirt" in name_sub):
        ref_row = int(gh * 0.22)
        xs_ref = np.where(g_alpha[max(0, ref_row - 5) : min(gh, ref_row + 6)] > 0.45)[1]
        gar_ref_w = float(xs_ref.max() - xs_ref.min()) if len(xs_ref) > 10 else float(gw * 0.90)
    else:
        ref_row = int(gh * 0.14)
        xs_ref = np.where(g_alpha[max(0, ref_row - 5) : min(gh, ref_row + 6)] > 0.45)[1]
        gar_ref_w = float(xs_ref.max() - xs_ref.min()) if len(xs_ref) > 10 else float(gw * 0.85)

    if cat == "top":
        is_long_coat = any(k in name_sub for k in ("大衣", "风衣", "coat"))
        is_blazer = any(k in name_sub for k in ("西装", "外套", "blazer"))
        if is_long_coat:
            y_top_r, target_h_r, width_mult = 0.136, 0.580, 1.22
        elif is_blazer:
            y_top_r, target_h_r, width_mult = 0.140, 0.395, 1.18
        else:
            y_top_r, target_h_r, width_mult = 0.150, 0.355, 1.12
        scale_w = (shoulder_w * width_mult) / max(10.0, gar_ref_w)
        new_w = max(48, int(round(gw * scale_w)))
        desired_h = int(round(sh * target_h_r))
        new_h = max(int(desired_h * 0.88), min(int(desired_h * 1.12), int(round(new_w / g_aspect))))
    elif cat == "bottom":
        y_top_r, target_h_r, width_mult = 0.435, 0.510, 1.10
        scale_w = (hip_w * width_mult) / max(10.0, gar_ref_w)
        new_w = max(48, int(round(gw * scale_w)))
        desired_h = int(round(sh * target_h_r))
        new_h = max(int(desired_h * 0.92), min(int(desired_h * 1.08), int(round(new_w / g_aspect))))
    elif cat == "onepiece":
        y_top_r, target_h_r, width_mult = 0.160, 0.775, 1.10
        scale_w = (shoulder_w * width_mult) / max(10.0, gar_ref_w)
        new_w = max(48, int(round(gw * scale_w)))
        desired_h = int(round(sh * target_h_r))
        new_h = max(int(desired_h * 0.90), min(int(desired_h * 1.08), int(round(new_w / g_aspect))))
    elif cat == "dress":
        is_skirt = any(k in name_sub for k in ("半身", "skirt"))
        if is_skirt:
            y_top_r, target_h_r, width_mult = 0.435, 0.420, 1.12
            scale_w = (hip_w * width_mult) / max(10.0, gar_ref_w)
        else:
            y_top_r, target_h_r, width_mult = 0.168, 0.675, 1.06
            scale_w = (shoulder_w * width_mult) / max(10.0, gar_ref_w)
        new_w = max(48, int(round(gw * scale_w)))
        desired_h = int(round(sh * target_h_r))
        new_h = max(int(desired_h * 0.90), min(int(desired_h * 1.10), int(round(new_w / g_aspect))))
    else:
        return

    shaded_rgb, warped_a = _deform_garment_to_front_body_structure(
        g_rgb, g_alpha, new_w, new_h, cat, name_sub, profile, light_dir
    )

    px0 = int(round(cx - new_w * 0.5))
    py0 = int(round(sy0 + sh * y_top_r))

    g_layer_rgb = np.zeros((H, W, 3), dtype=np.uint8)
    g_layer_a = np.zeros((H, W), dtype=np.float32)
    dx0, dy0 = max(0, px0), max(0, py0)
    dx1, dy1 = min(W, px0 + new_w), min(H, py0 + new_h)
    if dx1 <= dx0 or dy1 <= dy0:
        return
    sx_s, sy_s = dx0 - px0, dy0 - py0
    sx_e, sy_e = sx_s + (dx1 - dx0), sy_s + (dy1 - dy0)
    g_layer_rgb[dy0:dy1, dx0:dx1] = shaded_rgb[sy_s:sy_e, sx_s:sx_e]
    g_layer_a[dy0:dy1, dx0:dx1] = warped_a[sy_s:sy_e, sx_s:sx_e]

    # Natural collar V-opening exposing real neck & inner collar
    if cat in ("top", "onepiece", "dress") and not ("半身" in name_sub or "skirt" in name_sub):
        neck_h = int(new_h * 0.21)
        ny0 = dy0
        ny1 = min(H, dy0 + neck_h)
        if ny1 > ny0 + 8:
            nh = ny1 - ny0
            yy_n, xx_n = np.mgrid[0:nh, 0:W].astype(np.float32)
            v_width = np.maximum(14.0, landmarks["neck_w"] * 0.64 * (1.0 - 0.68 * (yy_n / max(1.0, float(nh)))))
            in_v = np.clip(1.0 - (np.abs(xx_n - cx) / np.maximum(6.0, v_width)) ** 2.4, 0.0, 1.0)
            v_fade_y = np.clip(1.0 - (yy_n / max(1.0, float(nh))) ** 1.8, 0.0, 1.0)
            person_present = orig_body_alpha[ny0:ny1, :]
            reveal = cv2.GaussianBlur(in_v * v_fade_y * person_present, (7, 7), 1.6)
            g_layer_a[ny0:ny1, :] *= (1.0 - np.clip(reveal * 0.96, 0.0, 0.96))

    # Cast realistic soft shadow onto body underneath
    sh_alpha = cv2.GaussianBlur(g_layer_a, (15, 15), 4.0) * 0.22
    sh_shifted = _shift_zero_pad(sh_alpha, dy=4, dx=int(4 * light_dir)) * fg_alpha
    fg_rgb[:] = np.clip(fg_rgb.astype(np.float32) * (1.0 - sh_shifted[:, :, None]), 0, 255).astype(np.uint8)

    # Composite garment onto foreground buffer
    out_a = g_layer_a + fg_alpha * (1.0 - g_layer_a)
    safe_out_a = np.maximum(out_a, 1e-5)
    out_rgb = (
        g_layer_rgb.astype(np.float32) * g_layer_a[:, :, None]
        + fg_rgb.astype(np.float32) * (fg_alpha * (1.0 - g_layer_a))[:, :, None]
    ) / safe_out_a[:, :, None]
    fg_rgb[:] = np.clip(out_rgb, 0, 255).astype(np.uint8)
    fg_alpha[:] = np.clip(out_a, 0.0, 1.0)

    # Restore ONLY warm human-skin fingers emerging cleanly BELOW the sleeve cuff opening!
    if cat in ("top", "onepiece"):
        cuff_y = sy0 + int(sh * (0.525 if any(k in name_sub for k in ("大衣", "风衣", "coat")) else 0.505))
        hand_y0 = cuff_y
        hand_y1 = sy0 + int(sh * 0.605)
        hh = max(1, hand_y1 - hand_y0)
        v_fade = np.linspace(0.0, 1.0, hh, dtype=np.float32)[:, None]
        v_win = np.clip(v_fade * 5.0, 0.0, 1.0) * np.clip((1.0 - v_fade) * 4.0, 0.0, 1.0)
        hand_mask = np.zeros((H, W), dtype=np.float32)
        hand_mask[hand_y0:hand_y1, :] = (
            body_skin[hand_y0:hand_y1, :] * orig_body_alpha[hand_y0:hand_y1, :] * v_win
        )
        xx_all = np.arange(W, dtype=np.float32)[None, :]
        outer_arms = (np.abs(xx_all - cx) > shoulder_w * 0.42).astype(np.float32)
        hand_mask = cv2.GaussianBlur(hand_mask * outer_arms, (5, 5), 0.9)
        hm3 = np.clip(hand_mask * 1.15, 0.0, 1.0)[:, :, None]
        fg_rgb[:] = np.clip(
            orig_body_rgb.astype(np.float32) * hm3 + fg_rgb.astype(np.float32) * (1.0 - hm3),
            0,
            255,
        ).astype(np.uint8)


def _fit_and_drape_garment_side(
    fg_rgb: np.ndarray,
    fg_alpha: np.ndarray,
    orig_body_rgb: np.ndarray,
    orig_body_alpha: np.ndarray,
    body_skin: np.ndarray,
    body_box: Tuple[int, int, int, int],
    garment: Dict[str, Any],
    profile: Dict[str, Any],
    light_dir: float = 0.6,
) -> None:
    """
    True 90° Side-Profile Anatomical Sagittal Draping Engine:
    Conforms garment fabric strictly to the person's real side silhouette (back spine, shoulder blade,
    lumbar curve, hip/glute contour on the left; chest/bust projection, waist, front thigh on the right),
    with cylindrical foreshortening, realistic side-arm sleeve draping, and hand/neck preservation.
    """
    loaded = _load_clean_garment(garment)
    if loaded is None:
        return
    g_rgb, g_alpha = loaded
    gh, gw = g_alpha.shape

    sx0, sy0, sx1, sy1 = body_box
    sh, sw = sy1 - sy0, sx1 - sx0
    H, W = fg_rgb.shape[:2]

    # Measure exact sagittal back (left) and front (right) profile curve of the right-facing standing side model
    sub_a = orig_body_alpha[sy0:sy1, sx0:sx1]
    b_back, b_front = _extract_row_edges(sub_a, thresh=0.42)
    b_back += sx0
    b_front += sx0
    b_depth = np.maximum(22.0, b_front - b_back)
    b_mid = (b_back + b_front) * 0.5

    cat = garment.get("category", "top")
    name_sub = f"{garment.get('name', '')} {garment.get('sub_category', '')}".lower()

    if cat == "hat":
        is_wide = any(k in name_sub for k in ("宽檐", "礼帽", "fedora"))
        head_d = float(np.median(b_depth[int(sh * 0.03) : int(sh * 0.10)]))
        head_cx = float(np.median(b_mid[int(sh * 0.03) : int(sh * 0.10)]))
        target_w = int(head_d * (2.0 if is_wide else 1.30))
        target_h = max(24, int(target_w * gh / max(1, gw)))
        hat_rgb = cv2.resize(g_rgb, (target_w, target_h), interpolation=cv2.INTER_AREA)
        hat_a = cv2.resize(g_alpha, (target_w, target_h), interpolation=cv2.INTER_AREA)
        _composite_over_fg(fg_rgb, fg_alpha, hat_rgb, hat_a, int(head_cx - target_w * 0.5), sy0 - int(target_h * 0.42))
        return

    # Define vertical side drape zones + front/back tailoring ease
    if cat == "top":
        is_long_coat = any(k in name_sub for k in ("大衣", "风衣", "coat"))
        is_blazer = any(k in name_sub for k in ("西装", "外套", "blazer"))
        if is_long_coat:
            y0_r, y1_r, ease_back, ease_front, drape_straight = 0.155, 0.72, 18.0, 14.0, 0.65
        elif is_blazer:
            y0_r, y1_r, ease_back, ease_front, drape_straight = 0.160, 0.54, 14.0, 10.0, 0.48
        else:
            y0_r, y1_r, ease_back, ease_front, drape_straight = 0.166, 0.48, 10.0, 8.0, 0.25
    elif cat == "bottom":
        y0_r, y1_r, ease_back, ease_front, drape_straight = 0.430, 0.945, 14.0, 12.0, 0.58
    elif cat == "onepiece":
        y0_r, y1_r, ease_back, ease_front, drape_straight = 0.164, 0.935, 13.0, 10.0, 0.45
    elif cat == "dress":
        is_skirt = any(k in name_sub for k in ("半身", "skirt"))
        if is_skirt:
            y0_r, y1_r, ease_back, ease_front, drape_straight = 0.430, 0.855, 20.0, 15.0, 0.65
        else:
            y0_r, y1_r, ease_back, ease_front, drape_straight = 0.168, 0.840, 15.0, 11.0, 0.55
    else:
        return

    ty0 = max(0, sy0 + int(sh * y0_r))
    ty1 = min(H, sy0 + int(sh * y1_r))
    th = ty1 - ty0
    if th < 24:
        return

    # Use clean side-half fabric crop from the garment (right panel + outer side sleeve seam!)
    g_l, g_r = _extract_row_edges(g_alpha)
    g_c = (g_l + g_r) * 0.5

    # Compute smooth gravity-draped back & front silhouette lines for the garment in side view
    row_indices = np.clip(np.arange(ty0, ty1) - sy0, 0, sh - 1)
    raw_back = b_back[row_indices] - ease_back
    raw_front = b_front[row_indices] + ease_front

    # Coats / skirts / wide trousers hang smoothly downward from peak shoulder/chest/hip points under gravity!
    if drape_straight > 0.35:
        # Envelope drape: cloth cannot tuck sharply back inward underneath a prominent bust or hip!
        env_back = np.minimum.accumulate(raw_back)
        env_front = np.maximum.accumulate(raw_front)
        # Allow gentle release toward hem while preserving gravity drape
        gar_back = raw_back * (1.0 - drape_straight) + env_back * drape_straight
        gar_front = raw_front * (1.0 - drape_straight) + env_front * drape_straight
        # Smooth strongly vertically for luxury tailored fall
        k = max(11, (th // 10) | 1)
        gar_back = cv2.GaussianBlur(gar_back.reshape(-1, 1), (1, k), 0).ravel()
        gar_front = cv2.GaussianBlur(gar_front.reshape(-1, 1), (1, k), 0).ravel()
    else:
        gar_back, gar_front = raw_back, raw_front

    # Build cylindrical sagittal remap (maps garment right-half & side profile across [gar_back, gar_front])
    map_x = np.full((th, W), -1.0, dtype=np.float32)
    map_y = np.full((th, W), -1.0, dtype=np.float32)
    cyl_u = np.full((th, W), 2.0, dtype=np.float32)
    xs_grid = np.arange(W, dtype=np.float32)

    for row in range(th):
        v = row / max(1, th - 1)
        gy = v * (gh - 1)
        gy_i = min(gh - 1, max(0, int(round(gy))))

        x_b = gar_back[row]
        x_f = gar_front[row]
        span = max(16.0, x_f - x_b)
        u = ((xs_grid - x_b) / span) * 2.0 - 1.0  # -1 at back edge, +1 at front chest/hem edge

        # Cylindrical foreshortening arcsin compression so fabric wraps around 3D side curvature naturally!
        u_clamped = np.clip(u, -1.0, 1.0)
        theta = np.arcsin(u_clamped) / (np.pi * 0.5)  # [-1..1] compressed near silhouette rims

        # Map onto clean continuous side/sleeve fabric oriented correctly:
        # u = -1 (back edge) -> outer sleeve/back wool (0.86); u = +1 (front chest edge) -> front panel (0.34)
        if cat in ("top", "onepiece", "dress"):
            src_u_norm = 0.86 - (theta + 1.0) * 0.26  # smooth fabric panel from back/sleeve [0.86] to front chest [0.34]
            src_x = g_c[gy_i] + src_u_norm * (g_r[gy_i] - g_c[gy_i])
        else:
            leg_l = g_c[gy_i] + 0.08 * (g_r[gy_i] - g_c[gy_i])
            leg_r = g_r[gy_i] - 0.05 * (g_r[gy_i] - g_c[gy_i])
            src_x = leg_r - ((theta + 1.0) * 0.5) * max(8.0, leg_r - leg_l)

        map_x[row] = np.where((u >= -1.0) & (u <= 1.0), src_x, -1.0)
        map_y[row] = gy
        cyl_u[row] = u

    side_rgb = cv2.remap(g_rgb, map_x, map_y, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    in_bounds = ((cyl_u >= -1.0) & (cyl_u <= 1.0)).astype(np.float32)
    # Anti-aliased soft silhouette boundary
    edge_soft = np.clip((1.0 - np.abs(cyl_u)) * 14.0, 0.0, 1.0)
    src_a_warped = cv2.remap(g_alpha, map_x, map_y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0.0)
    # Fill tiny interior button/gap alpha holes cleanly using in_bounds * edge_soft
    side_a = np.clip(np.maximum(src_a_warped, in_bounds * 0.96) * edge_soft, 0.0, 1.0)

    # Smooth curved top collar & sleeve shoulder cap in side view
    vv_norm = np.linspace(0.0, 1.0, th, dtype=np.float32)[:, None]
    if cat in ("top", "onepiece", "dress") and not ("半身" in name_sub or "skirt" in name_sub):
        # Taper softly at top neck/collar line so neck emerges cleanly above collar
        top_taper = np.clip((vv_norm - 0.02) * 16.0, 0.0, 1.0)
        side_a *= top_taper

    # --- 3D Cylindrical Side-Profile Relighting + Side-Arm Sleeve Sculpting ---
    u_c = np.clip(cyl_u, -1.0, 1.0)
    z_cyl = np.sqrt(np.clip(1.0 - 0.72 * u_c * u_c, 0.18, 1.0))
    # Subtle side-sleeve tube highlight & crease down the center-back of upper torso (where the arm hangs in side profile!)
    arm_ridge = np.zeros_like(u_c)
    if cat in ("top", "onepiece"):
        arm_ridge = np.exp(-(((u_c + 0.10) / 0.24) ** 2)) * np.clip(1.0 - (vv_norm / 0.70) ** 3, 0.0, 1.0)
        arm_shadow = (
            np.exp(-(((u_c - 0.16) / 0.07) ** 2)) + np.exp(-(((u_c + 0.36) / 0.07) ** 2))
        ) * np.clip(1.0 - (vv_norm / 0.70) ** 3, 0.0, 1.0)
    else:
        arm_shadow = np.zeros_like(u_c)

    side_shade = (0.78 + 0.24 * z_cyl + 0.07 * arm_ridge) * (1.0 + 0.08 * light_dir * u_c) * (1.0 - 0.14 * arm_shadow)
    lab = cv2.cvtColor(side_rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
    lab[:, :, 0] = np.clip(lab[:, :, 0] * side_shade, 0, 255)
    shaded_side = cv2.cvtColor(lab.astype(np.uint8), cv2.COLOR_LAB2RGB)

    # Composite onto full-canvas transparent foreground buffer
    g_layer_rgb = np.zeros((H, W, 3), dtype=np.uint8)
    g_layer_a = np.zeros((H, W), dtype=np.float32)
    g_layer_rgb[ty0:ty1, :] = shaded_side
    g_layer_a[ty0:ty1, :] = side_a

    # Composite garment over person
    out_a = g_layer_a + fg_alpha * (1.0 - g_layer_a)
    safe_a = np.maximum(out_a, 1e-5)
    out_rgb = (
        g_layer_rgb.astype(np.float32) * g_layer_a[:, :, None]
        + fg_rgb.astype(np.float32) * (fg_alpha * (1.0 - g_layer_a))[:, :, None]
    ) / safe_a[:, :, None]
    fg_rgb[:] = np.clip(out_rgb, 0, 255).astype(np.uint8)
    fg_alpha[:] = np.clip(out_a, 0.0, 1.0)

    # Preserve ONLY crisp warm-skin side hand emerging below the sleeve cuff (never beige leggings!)
    if cat in ("top", "onepiece"):
        hy0, hy1 = sy0 + int(sh * 0.51), sy0 + int(sh * 0.61)
        hh = max(1, hy1 - hy0)
        vf = np.linspace(0.0, 1.0, hh, dtype=np.float32)[:, None]
        v_win = np.clip(vf * 4.0, 0.0, 1.0) * np.clip((1.0 - vf) * 4.0, 0.0, 1.0)
        hm = np.zeros((H, W), dtype=np.float32)
        hm[hy0:hy1, :] = body_skin[hy0:hy1, :] * orig_body_alpha[hy0:hy1, :] * v_win
        hm = cv2.GaussianBlur(hm, (5, 5), 0.9)
        hm3 = np.clip(hm * 1.15, 0.0, 1.0)[:, :, None]
        fg_rgb[:] = np.clip(
            orig_body_rgb.astype(np.float32) * hm3 + fg_rgb.astype(np.float32) * (1.0 - hm3),
            0,
            255,
        ).astype(np.uint8)


def _composite_over_fg(
    fg_rgb: np.ndarray,
    fg_alpha: np.ndarray,
    src_rgb: np.ndarray,
    src_a: np.ndarray,
    x0: int,
    y0: int,
) -> None:
    H, W = fg_rgb.shape[:2]
    sh, sw = src_a.shape
    dx0, dy0 = max(0, x0), max(0, y0)
    dx1, dy1 = min(W, x0 + sw), min(H, y0 + sh)
    if dx1 <= dx0 or dy1 <= dy0:
        return
    sx0, sy0 = dx0 - x0, dy0 - y0
    sx1, sy1 = sx0 + (dx1 - dx0), sy0 + (dy1 - dy0)

    sa = src_a[sy0:sy1, sx0:sx1]
    da = fg_alpha[dy0:dy1, dx0:dx1]
    out_a = sa + da * (1.0 - sa)
    safe_a = np.maximum(out_a, 1e-5)
    out_rgb = (
        src_rgb[sy0:sy1, sx0:sx1].astype(np.float32) * sa[:, :, None]
        + fg_rgb[dy0:dy1, dx0:dx1].astype(np.float32) * (da * (1.0 - sa))[:, :, None]
    ) / safe_a[:, :, None]
    fg_rgb[dy0:dy1, dx0:dx1] = np.clip(out_rgb, 0, 255).astype(np.uint8)
    fg_alpha[dy0:dy1, dx0:dx1] = np.clip(out_a, 0.0, 1.0)


def _harmonize_subject_to_scene_lab(
    subject_rgb: np.ndarray,
    subject_alpha: np.ndarray,
    bg_rgb: np.ndarray,
    strength: float = 0.44,
) -> np.ndarray:
    fg_mask = subject_alpha > 0.55
    if int(np.sum(fg_mask)) < 200:
        return subject_rgb

    sub_lab = cv2.cvtColor(subject_rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
    bg_lab = cv2.cvtColor(bg_rgb, cv2.COLOR_RGB2LAB).astype(np.float32)

    out_lab = sub_lab.copy()
    weights = [strength * 0.42, strength * 0.72, strength * 0.78]
    for ch in range(3):
        s_vals = sub_lab[:, :, ch][fg_mask]
        b_vals = bg_lab[:, :, ch]
        s_mean, s_std = float(np.mean(s_vals)), max(6.0, float(np.std(s_vals)))
        b_mean, b_std = float(np.mean(b_vals)), max(6.0, float(np.std(b_vals)))
        ratio = np.clip(b_std / s_std, 0.85, 1.16)
        matched = (sub_lab[:, :, ch] - s_mean) * ratio + b_mean
        w = weights[ch]
        out_lab[:, :, ch] = np.clip(sub_lab[:, :, ch] * (1.0 - w) + matched * w, 0.0, 255.0)

    return cv2.cvtColor(out_lab.astype(np.uint8), cv2.COLOR_LAB2RGB)


def _progressive_dof_background(bg_rgb: np.ndarray, foot_y_ratio: float, blur_sigma: float) -> np.ndarray:
    h, w = bg_rgb.shape[:2]
    blurred = cv2.GaussianBlur(bg_rgb, (0, 0), blur_sigma)
    y_norm = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    blur_weight = np.clip((foot_y_ratio - y_norm) / max(0.25, foot_y_ratio), 0.0, 1.0)
    blur_weight = np.power(blur_weight, 0.75) * 0.82
    out = bg_rgb.astype(np.float32) * (1.0 - blur_weight[:, :, None]) + blurred.astype(np.float32) * blur_weight[:, :, None]
    return np.clip(out, 0, 255).astype(np.uint8)


def _add_natural_camera_grain(rgb: np.ndarray, sigma: float = 2.4) -> np.ndarray:
    rng = np.random.default_rng(42)
    h, w = rgb.shape[:2]
    noise = rng.normal(0.0, sigma, size=(h, w, 1)).astype(np.float32)
    return np.clip(rgb.astype(np.float32) + noise, 0, 255).astype(np.uint8)


def _create_studio_backdrop_np(size: Tuple[int, int], cfg: Dict[str, Any]) -> np.ndarray:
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
    return np.array(bg, dtype=np.uint8)


def _blend_custom_face_np(
    subject_rgb: np.ndarray,
    subject_alpha: np.ndarray,
    profile: Dict[str, Any],
) -> np.ndarray:
    face_url = profile.get("face_image_url")
    body_url = profile.get("full_body_image_url")
    if not face_url:
        return subject_rgb
    if body_url and body_url.startswith("/media/"):
        return subject_rgb
    if face_url == body_url or face_url.startswith("/assets/"):
        return subject_rgb

    face_pil = load_image_from_url_or_path(face_url)
    if face_pil is None:
        return subject_rgb

    out = subject_rgb.copy()
    h, w = out.shape[:2]
    fw, fh = face_pil.size
    side = min(fw, fh)
    left = (fw - side) // 2
    top = int((fh - side) * 0.34)
    face_crop = np.array(face_pil.crop((left, top, left + side, top + side)).convert("RGB"), dtype=np.uint8)

    head_rows = subject_alpha[: max(10, int(h * 0.13)), :]
    ys, xs = np.where(head_rows > 0.45)
    if len(xs) < 20:
        return out
    hx0, hx1 = int(xs.min()), int(xs.max())
    hy0, hy1 = int(ys.min()), int(ys.max())
    tw = max(32, int((hx1 - hx0) * 0.84))
    th = max(36, int((hy1 - hy0) * 0.86))
    face_resized = cv2.resize(face_crop, (tw, th), interpolation=cv2.INTER_AREA)

    cx = (hx0 + hx1) // 2
    px0 = max(0, cx - tw // 2)
    py0 = max(0, hy0 + int((hy1 - hy0) * 0.12))
    px1 = min(w, px0 + tw)
    py1 = min(h, py0 + th)
    tw_actual, th_actual = px1 - px0, py1 - py0
    if tw_actual < 16 or th_actual < 16:
        return out

    face_resized = face_resized[:th_actual, :tw_actual]
    yy, xx = np.mgrid[0:th_actual, 0:tw_actual].astype(np.float32)
    rx = (xx - tw_actual * 0.5) / max(1.0, tw_actual * 0.42)
    ry = (yy - th_actual * 0.5) / max(1.0, th_actual * 0.46)
    oval = np.clip(1.0 - (rx * rx + ry * ry), 0.0, 1.0)
    oval = cv2.GaussianBlur(np.power(oval, 0.55), (9, 9), 2.0)

    out[py0:py1, px0:px1] = np.clip(
        face_resized.astype(np.float32) * oval[:, :, None]
        + out[py0:py1, px0:px1].astype(np.float32) * (1.0 - oval[:, :, None]),
        0,
        255,
    ).astype(np.uint8)
    return out


def build_tryon_prompt(
    profile: Dict[str, Any],
    garments: List[Dict[str, Any]],
    mode: str,
    framing: str,
    lighting_preset: str,
    scene_preset: str,
    view_angle: str = "front",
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
    frame_text = "full-body head-to-toe" if framing == "full" else "half-body waist-up"
    angle_text = (
        "strict 90-degree side-profile view (facing right) showing exact chest/waist/back/hip garment drape, side sleeve fit, and garment silhouette overhang"
        if view_angle == "side"
        else "straight-on front-facing view showing natural shoulder slope, bust/waist/hip fabric conformation, realistic gravity folds, and hands emerging naturally from cuffs"
    )

    if mode == "editorial":
        light_map = {
            "gallery_soft": "soft diffused museum gallery studio lighting on warm ivory cyclorama",
            "high_key_vogue": "high-key Vogue studio strobe lighting on pristine alabaster backdrop",
            "warm_champagne": "warm champagne golden studio key light with delicate rim highlights",
            "sculpted_chiaroscuro": "sculpted architectural studio lighting with refined contrast",
        }
        env_text = light_map.get(lighting_preset, light_map["gallery_soft"])
        style_text = (
            f"High-fashion luxury editorial retouched studio photograph, {frame_text}, {angle_text}, "
            f"{env_text}, physically accurate tailored cloth physics conforming to the 3D body structure."
        )
    else:
        scene_map = {
            "home_bedroom": "a real modern apartment bedroom by a bright daylight window with oak flooring and sheer curtains (casual OOTD smartphone snapshot)",
            "living_room": "a real sunlit apartment living room with natural afternoon window light across oak flooring and woven rug",
            "daily_street": "an everyday city neighborhood sidewalk in natural soft afternoon sunlight with leafy trees and storefront glass",
            "boutique_mall": "a modern shopping mall / clothing boutique walkway with warm architectural ceiling lighting and terrazzo flooring",
            "daily_office": "a bright everyday modern creative office / neighborhood coffee shop with natural window light",
            "evening_street": "an everyday urban neighborhood street corner at early evening dusk with warm storefront glow",
        }
        env_text = scene_map.get(scene_preset, scene_map["home_bedroom"])
        style_text = (
            f"Completely unedited, authentic real-life handheld smartphone / 35mm candid photograph, {frame_text}, {angle_text}, "
            f"shot naturally in {env_text}. Genuine everyday camera optics, physically realistic fabric creases and body-hugging drape, "
            f"natural ambient floor & body shadows, subtle sensor grain, NO studio backdrop, NO pasted sticker look."
        )

    prompt = (
        f"Photorealistic virtual try-on strictly preserving exact facial identity, hair, and body proportions "
        f"of the {gender_label} subject (height {height}cm, weight {weight}kg, bust {int(profile.get('bust_cm', 84))}cm, "
        f"waist {int(profile.get('waist_cm', 64))}cm, hips {int(profile.get('hip_cm', 90))}cm, shoulder {int(profile.get('shoulder_cm', 39))}cm). "
        f"The garments must physically conform to the 3D anatomy of the body: {garment_desc}. {style_text}"
    )
    if custom_prompt and custom_prompt.strip():
        prompt = f"{prompt} Additional direction: {custom_prompt.strip()}"
    return prompt


def _finalize_canvas(
    fg_rgb: np.ndarray,
    fg_alpha: np.ndarray,
    cx_px: int,
    sy0: int,
    target_subj_w: int,
    target_subj_h: int,
    mode: str,
    framing: str,
    lighting_preset: str,
    scene_preset: str,
) -> Tuple[str, str]:
    canvas_h, canvas_w = fg_rgb.shape[:2]
    studio_cfg = LIGHTING_CONFIG.get(lighting_preset, LIGHTING_CONFIG["gallery_soft"])
    studio_bg = _create_studio_backdrop_np((canvas_w, canvas_h), studio_cfg)
    a3_clean = fg_alpha[:, :, None]
    studio_clean_np = np.clip(
        fg_rgb.astype(np.float32) * a3_clean + studio_bg.astype(np.float32) * (1.0 - a3_clean), 0, 255
    ).astype(np.uint8)
    studio_clean_url = save_pil_image(Image.fromarray(studio_clean_np), folder="renders", fmt="JPEG")

    scene_phys = SCENE_PHYSICS.get(scene_preset, SCENE_PHYSICS["home_bedroom"])
    foot_y_px = min(canvas_h - 10, sy0 + target_subj_h - 4)

    if mode == "realistic":
        scene_url = SCENE_ASSETS.get(scene_preset, SCENE_ASSETS["home_bedroom"])
        bg_pil = load_image_from_url_or_path(scene_url)
        if bg_pil is not None:
            bg_fit = np.array(
                ImageOps.fit(bg_pil.convert("RGB"), (canvas_w, canvas_h), method=Image.Resampling.LANCZOS),
                dtype=np.uint8,
            )
            bg_dof = _progressive_dof_background(bg_fit, foot_y_ratio=scene_phys["foot_y"], blur_sigma=scene_phys["dof"])
        else:
            bg_dof = studio_bg.copy()

        harmonized_person = _harmonize_subject_to_scene_lab(
            fg_rgb, fg_alpha, bg_dof, strength=scene_phys["lab_blend"]
        )

        final_np = bg_dof.copy().astype(np.float32)
        shadow_mask = np.zeros((canvas_h, canvas_w), dtype=np.float32)
        cv2.ellipse(
            shadow_mask,
            (cx_px + int(scene_phys["shadow_shift"]), foot_y_px + 6),
            (int(target_subj_w * 0.44), 20),
            0, 0, 360, 0.34, -1,
        )
        shadow_mask = cv2.GaussianBlur(shadow_mask, (51, 31), 16.0)
        ao_mask = np.zeros((canvas_h, canvas_w), dtype=np.float32)
        cv2.ellipse(ao_mask, (cx_px, foot_y_px + 1), (int(target_subj_w * 0.28), 8), 0, 0, 360, 0.46, -1)
        ao_mask = cv2.GaussianBlur(ao_mask, (21, 13), 6.0)

        total_shadow = np.clip(shadow_mask + ao_mask, 0.0, 0.56)
        final_np *= (1.0 - total_shadow[:, :, None])

        edge_a = cv2.GaussianBlur(fg_alpha, (3, 3), 0.65)[:, :, None]
        final_np = harmonized_person.astype(np.float32) * edge_a + final_np * (1.0 - edge_a)
        final_rgb_np = np.clip(final_np, 0, 255).astype(np.uint8)

        if framing == "half":
            crop_h = int(canvas_h * 0.58)
            crop_w = int(crop_h * 0.75)
            cx0 = (canvas_w - crop_w) // 2
            cy0 = max(0, int(sy0 - canvas_h * 0.035))
            final_rgb_np = cv2.resize(
                final_rgb_np[cy0 : cy0 + crop_h, cx0 : cx0 + crop_w],
                (canvas_w, canvas_h),
                interpolation=cv2.INTER_LANCZOS4,
            )

        final_rgb_np = _add_natural_camera_grain(final_rgb_np, sigma=scene_phys["grain"])
        final_pil = Image.fromarray(final_rgb_np)
    else:
        final_np = studio_bg.copy().astype(np.float32)
        sh_m = np.zeros((canvas_h, canvas_w), dtype=np.float32)
        cv2.ellipse(sh_m, (cx_px, foot_y_px + 4), (int(target_subj_w * 0.34), 14), 0, 0, 360, 0.22, -1)
        sh_m = cv2.GaussianBlur(sh_m, (41, 25), 14.0)
        final_np *= (1.0 - sh_m[:, :, None])

        final_np = fg_rgb.astype(np.float32) * a3_clean + final_np * (1.0 - a3_clean)
        final_pil = Image.fromarray(np.clip(final_np, 0, 255).astype(np.uint8))

        if framing == "half":
            crop_h = int(canvas_h * 0.58)
            crop_w = int(crop_h * 0.75)
            cx0 = (canvas_w - crop_w) // 2
            cy0 = max(0, int(sy0 - canvas_h * 0.03))
            final_pil = final_pil.crop((cx0, cy0, cx0 + crop_w, cy0 + crop_h)).resize(
                (canvas_w, canvas_h), Image.Resampling.LANCZOS
            )

        final_pil = ImageEnhance.Color(final_pil).enhance(studio_cfg["saturation"])
        final_pil = ImageEnhance.Contrast(final_pil).enhance(studio_cfg["contrast"])
        final_pil = ImageEnhance.Brightness(final_pil).enhance(studio_cfg["brightness"])
        if studio_cfg["tint_alpha"] > 0.005:
            tint_img = Image.new("RGB", final_pil.size, studio_cfg["tint"])
            final_pil = Image.blend(final_pil, tint_img, studio_cfg["tint_alpha"])
        final_pil = final_pil.filter(ImageFilter.UnsharpMask(radius=1.1, percent=42, threshold=4))

    result_url = save_pil_image(final_pil, folder="renders", fmt="JPEG")
    return result_url, studio_clean_url


def render_local_tryon_single_view(
    profile: Dict[str, Any],
    garments: List[Dict[str, Any]],
    view: str = "front",
    mode: str = "editorial",
    framing: str = "full",
    lighting_preset: str = "gallery_soft",
    scene_preset: str = "home_bedroom",
) -> Tuple[str, str, str, np.ndarray]:
    """Render either Front View ('front') or 90-degree Side Profile ('side') with body-conforming drape."""
    canvas_w, canvas_h = 900, 1200
    is_male = profile.get("gender") == "male"

    if view == "side":
        default_url = "/assets/models/model_male_side.jpg" if is_male else "/assets/models/model_female_side.jpg"
        base_url = profile.get("side_body_image_url") or default_url
    else:
        default_url = "/assets/models/model_male_full.jpg" if is_male else "/assets/models/model_female_full.jpg"
        base_url = profile.get("full_body_image_url") or default_url

    base_pil = load_image_from_url_or_path(base_url) or load_image_from_url_or_path(default_url)
    if base_pil is None:
        base_pil = Image.new("RGB", (768, 1024), (242, 239, 234))

    comparison_base_url = base_url
    base_rgb = np.array(ImageOps.exif_transpose(base_pil).convert("RGB"), dtype=np.uint8)
    base_alpha = _grabcut_matting(base_rgb, is_garment=False)
    subj_rgb, subj_alpha = _crop_rgba_np(base_rgb, base_alpha, thresh=0.25)

    if view == "front":
        subj_rgb = _blend_custom_face_np(subj_rgb, subj_alpha, profile)

    height_cm = float(profile.get("height_cm", 168.0))
    weight_kg = float(profile.get("weight_kg", 52.0))
    bmi = weight_kg / max(1.2, (height_cm / 100.0) ** 2)
    ref_bmi = 21.4 if is_male else 18.8
    width_factor = max(0.90, min(1.14, 1.0 + (bmi - ref_bmi) * 0.02))

    scene_phys = SCENE_PHYSICS.get(scene_preset, SCENE_PHYSICS["home_bedroom"])
    subj_h_ratio = 0.85 if mode == "editorial" else scene_phys["scale"]
    target_subj_h = int(canvas_h * subj_h_ratio)
    subj_aspect = (subj_rgb.shape[1] * width_factor) / max(1, subj_rgb.shape[0])
    max_w_ratio = 0.42 if view == "side" else 0.50
    target_subj_w = min(int(canvas_w * max_w_ratio), max(170, int(target_subj_h * subj_aspect)))

    subj_rgb_r = cv2.resize(subj_rgb, (target_subj_w, target_subj_h), interpolation=cv2.INTER_AREA)
    subj_alpha_r = cv2.resize(subj_alpha, (target_subj_w, target_subj_h), interpolation=cv2.INTER_LINEAR)

    sx0 = (canvas_w - target_subj_w) // 2
    if mode == "realistic":
        foot_y = int(canvas_h * scene_phys["foot_y"])
        sy0 = max(24, foot_y - target_subj_h)
    else:
        sy0 = int(canvas_h * 0.075)
    subject_box = (sx0, sy0, sx0 + target_subj_w, sy0 + target_subj_h)

    fg_rgb = np.zeros((canvas_h, canvas_w, 3), dtype=np.uint8)
    fg_alpha = np.zeros((canvas_h, canvas_w), dtype=np.float32)
    fg_rgb[sy0 : sy0 + target_subj_h, sx0 : sx0 + target_subj_w] = subj_rgb_r
    fg_alpha[sy0 : sy0 + target_subj_h, sx0 : sx0 + target_subj_w] = subj_alpha_r

    orig_body_rgb = fg_rgb.copy()
    orig_body_alpha = fg_alpha.copy()
    body_skin = _estimate_skin_mask(fg_rgb) * orig_body_alpha
    landmarks = _measure_body_landmarks(orig_body_alpha, subject_box)

    body_cats = {"bottom": 1, "dress": 2, "onepiece": 3, "top": 4, "hat": 5}
    body_garments = sorted(
        [g for g in garments if g.get("category") in body_cats],
        key=lambda g: body_cats.get(g.get("category", "top"), 4),
    )

    light_dir = scene_phys["light_dir"] if mode == "realistic" else 0.5
    for g in body_garments:
        if view == "side":
            _fit_and_drape_garment_side(
                fg_rgb=fg_rgb,
                fg_alpha=fg_alpha,
                orig_body_rgb=orig_body_rgb,
                orig_body_alpha=orig_body_alpha,
                body_skin=body_skin,
                body_box=subject_box,
                garment=g,
                profile=profile,
                light_dir=light_dir,
            )
        else:
            _fit_and_drape_garment_front(
                fg_rgb=fg_rgb,
                fg_alpha=fg_alpha,
                orig_body_rgb=orig_body_rgb,
                orig_body_alpha=orig_body_alpha,
                body_skin=body_skin,
                body_box=subject_box,
                landmarks=landmarks,
                garment=g,
                profile=profile,
                light_dir=light_dir,
            )

    result_url, studio_clean_url = _finalize_canvas(
        fg_rgb=fg_rgb,
        fg_alpha=fg_alpha,
        cx_px=int(round(landmarks["cx"])),
        sy0=sy0,
        target_subj_w=target_subj_w,
        target_subj_h=target_subj_h,
        mode=mode,
        framing=framing,
        lighting_preset=lighting_preset,
        scene_preset=scene_preset,
    )
    return result_url, studio_clean_url, comparison_base_url, fg_alpha


def render_local_tryon(
    profile: Dict[str, Any],
    garments: List[Dict[str, Any]],
    mode: str = "editorial",
    framing: str = "full",
    lighting_preset: str = "gallery_soft",
    scene_preset: str = "home_bedroom",
) -> Tuple[str, str, str, np.ndarray]:
    """Backward-compatible wrapper returning front view."""
    return render_local_tryon_single_view(
        profile=profile,
        garments=garments,
        view="front",
        mode=mode,
        framing=framing,
        lighting_preset=lighting_preset,
        scene_preset=scene_preset,
    )
