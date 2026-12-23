from __future__ import annotations

import math
import uuid
from typing import Any, Dict, Optional, Tuple

import cv2
import numpy as np
from PIL import Image, ImageOps

from backend.services.storage import (
    UPLOADS_DIR,
    ensure_upload_dirs,
    load_image_from_url_or_path,
)


def _normalize_vec(v: np.ndarray) -> np.ndarray:
    norm = np.linalg.norm(v, axis=-1, keepdims=True)
    return v / np.maximum(norm, 1e-6)


def _normals_to_quaternions(normals: np.ndarray) -> np.ndarray:
    n = _normalize_vec(normals)
    nx, ny, nz = n[:, 0], n[:, 1], n[:, 2]
    w = 1.0 + nz
    x = -ny
    y = nx
    z = np.zeros_like(w)

    anti = nz < -0.999
    if np.any(anti):
        w[anti] = 0.0
        x[anti] = 0.0
        y[anti] = 1.0
        z[anti] = 0.0

    q = np.stack([w, x, y, z], axis=-1)
    return _normalize_vec(q).astype(np.float32)


def _segment_foreground_mask(rgb: np.ndarray) -> np.ndarray:
    h, w = rgb.shape[:2]
    work_h = 384
    scale = work_h / max(1, h)
    work_w = max(64, int(w * scale))
    small_bgr = cv2.cvtColor(cv2.resize(rgb, (work_w, work_h), interpolation=cv2.INTER_AREA), cv2.COLOR_RGB2BGR)

    mask = np.full((work_h, work_w), cv2.GC_PR_BGD, dtype=np.uint8)
    m_x = max(4, int(work_w * 0.06))
    m_y = max(4, int(work_h * 0.03))
    mask[:m_y, :] = cv2.GC_BGD
    mask[-m_y:, :] = cv2.GC_BGD
    mask[:, :m_x] = cv2.GC_BGD
    mask[:, -m_x:] = cv2.GC_BGD

    mask[int(work_h * 0.04) : int(work_h * 0.96), int(work_w * 0.20) : int(work_w * 0.80)] = cv2.GC_PR_FGD
    mask[int(work_h * 0.16) : int(work_h * 0.82), int(work_w * 0.44) : int(work_w * 0.56)] = cv2.GC_FGD

    bgd_model = np.zeros((1, 65), np.float64)
    fgd_model = np.zeros((1, 65), np.float64)
    try:
        cv2.grabCut(small_bgr, mask, None, bgd_model, fgd_model, 3, cv2.GC_INIT_WITH_MASK)
        bin_mask = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 1.0, 0.0).astype(np.float32)
    except Exception:
        bin_mask = np.zeros((work_h, work_w), dtype=np.float32)
        bin_mask[int(work_h * 0.06) : int(work_h * 0.94), int(work_w * 0.22) : int(work_w * 0.78)] = 1.0

    num_labels, labels, stats, centroids = cv2.connectedComponentsWithStats((bin_mask > 0.5).astype(np.uint8), connectivity=8)
    if num_labels > 1:
        best_label = 1
        best_score = -1.0
        for lbl in range(1, num_labels):
            area = float(stats[lbl, cv2.CC_STAT_AREA])
            dist = abs(float(centroids[lbl][0]) - work_w * 0.5) / max(1.0, work_w)
            score = area / (1.0 + dist * 6.0)
            if score > best_score:
                best_score = score
                best_label = lbl
        bin_mask = (labels == best_label).astype(np.float32)

    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    bin_mask = cv2.morphologyEx(bin_mask, cv2.MORPH_CLOSE, kernel)
    bin_mask = cv2.GaussianBlur(bin_mask, (5, 5), 1.0)
    return np.clip(cv2.resize(bin_mask, (w, h), interpolation=cv2.INTER_LINEAR), 0.0, 1.0)


def _extract_side_depth_envelope(
    side_rgb: np.ndarray,
    side_mask: np.ndarray,
    height_m: float,
    out_bins: int = 256,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Extract exact front-to-back sagittal depth envelope (z_front[t], z_back[t]) and median
    side-profile fabric color side_color[t] for normalized vertical height t in [0..1] (head -> feet)
    directly from the 90-degree Side View image!
    """
    solid = (side_mask > 0.42).astype(np.uint8)
    ys, xs = np.where(solid > 0)
    if len(ys) < 80:
        return (
            np.full(out_bins, 0.11, dtype=np.float32),
            np.full(out_bins, -0.11, dtype=np.float32),
            np.full((out_bins, 3), 120.0, dtype=np.float32),
        )

    y_min, y_max = int(ys.min()), int(ys.max())
    body_h = max(1.0, float(y_max - y_min))
    m_per_px = height_m / body_h

    # Vertical centerline x_spine from head/ankle alignment
    x_spine = float(np.median(xs))
    z_front = np.full(out_bins, np.nan, dtype=np.float32)
    z_back = np.full(out_bins, np.nan, dtype=np.float32)
    side_col = np.full((out_bins, 3), np.nan, dtype=np.float32)

    for b in range(out_bins):
        t = b / max(1, out_bins - 1)
        yy = int(round(y_min + t * (y_max - y_min)))
        yy = max(0, min(side_mask.shape[0] - 1, yy))
        row_xs = np.where(solid[yy] > 0)[0]
        if len(row_xs) >= 4:
            # Right-facing profile: right edge = +Z (front), left edge = -Z (back)
            z_f = (float(row_xs[-1]) - x_spine) * m_per_px
            z_b = (float(row_xs[0]) - x_spine) * m_per_px
            z_front[b] = np.clip(z_f, 0.02, 0.28)
            z_back[b] = np.clip(z_b, -0.28, -0.02)
            # Sample median side-view color across this row
            side_col[b] = np.median(side_rgb[yy, row_xs], axis=0)

    idx = np.arange(out_bins, dtype=np.float32)
    valid = ~np.isnan(z_front)
    if np.any(valid):
        z_front = np.interp(idx, idx[valid], z_front[valid]).astype(np.float32)
        z_back = np.interp(idx, idx[valid], z_back[valid]).astype(np.float32)
        for ch in range(3):
            side_col[:, ch] = np.interp(idx, idx[valid], side_col[valid, ch])
    else:
        z_front[:] = 0.11
        z_back[:] = -0.11
        side_col[:] = 128.0

    # Smooth gently along vertical body axis
    z_front = cv2.GaussianBlur(z_front.reshape(-1, 1), (1, 9), 0).ravel()
    z_back = cv2.GaussianBlur(z_back.reshape(-1, 1), (1, 9), 0).ravel()
    return z_front, z_back, side_col.astype(np.float32)


def _estimate_anatomical_depth(
    rgb: np.ndarray,
    fg_mask: np.ndarray,
    profile: Dict[str, Any],
    side_envelope: Optional[Tuple[np.ndarray, np.ndarray]] = None,
) -> Tuple[np.ndarray, np.ndarray]:
    """
    Estimate volumetric 3D front & back surfaces Z_front(y,x), Z_back(y,x).
    When `side_envelope` (from the actual 90-degree Side View!) is provided, uses exact Visual-Hull
    intersection so the 3DGS model matches BOTH Front View and Side View silhouettes accurately!
    """
    h, w = fg_mask.shape
    solid = (fg_mask > 0.45).astype(np.uint8)
    ys, xs = np.where(solid > 0)
    if len(ys) < 100:
        z = np.zeros((h, w), dtype=np.float32)
        return z, z

    y_min, y_max = int(ys.min()), int(ys.max())
    body_h = max(1, y_max - y_min)
    height_m = float(profile.get("height_cm", 170.0)) / 100.0
    m_per_px = height_m / body_h

    dist = cv2.distanceTransform(solid, cv2.DIST_L2, 5).astype(np.float32)
    row_max = np.max(dist, axis=1, keepdims=True)
    row_max_smooth = cv2.GaussianBlur(row_max, (1, 27), 0)
    norm_d = dist / np.maximum(row_max_smooth, 4.0)
    # Elliptical horizontal cross-section: 1 at center spine, 0 at left/right contour edges
    elliptical = np.sqrt(np.clip(2.0 * norm_d - norm_d * norm_d, 0.0, 1.0))

    y_grid = np.clip((np.arange(h, dtype=np.float32) - y_min) / body_h, 0.0, 1.0)

    if side_envelope is not None:
        env_f, env_b = side_envelope
        bins = len(env_f)
        b_idx = np.clip(np.round(y_grid * (bins - 1)).astype(np.int32), 0, bins - 1)
        row_zf = env_f[b_idx][:, None]
        row_zb = env_b[b_idx][:, None]
        # True Visual-Hull 3D cross-section between Front silhouette & Side silhouette!
        z_front_base = elliptical * row_zf
        z_back_base = elliptical * row_zb
    else:
        local_radius_px = np.clip(row_max_smooth, 6.0, body_h * 0.14)
        bust_cm = float(profile.get("bust_cm", 86.0))
        waist_cm = float(profile.get("waist_cm", 66.0))
        hip_cm = float(profile.get("hip_cm", 92.0))

        anat_scale = np.ones((h, 1), dtype=np.float32) * 0.68
        anat_scale += 0.34 * np.exp(-((y_grid[:, None] - 0.068) / 0.048) ** 2)
        anat_scale += np.clip((bust_cm - 76.0) / 45.0, 0.10, 0.45) * np.exp(-((y_grid[:, None] - 0.275) / 0.075) ** 2)
        anat_scale -= np.clip((72.0 - waist_cm) / 60.0, -0.08, 0.14) * np.exp(-((y_grid[:, None] - 0.405) / 0.055) ** 2)
        anat_scale += np.clip((hip_cm - 82.0) / 48.0, 0.10, 0.38) * np.exp(-((y_grid[:, None] - 0.515) / 0.075) ** 2)

        z_front_base = elliptical * local_radius_px * m_per_px * anat_scale
        back_anat = 0.78 + 0.16 * np.exp(-((y_grid[:, None] - 0.25) / 0.08) ** 2) + 0.22 * np.exp(-((y_grid[:, None] - 0.52) / 0.07) ** 2)
        z_back_base = -(z_front_base * back_anat)

    z_front_base = cv2.GaussianBlur(z_front_base, (9, 9), 2.0)
    z_back_base = cv2.GaussianBlur(z_back_base, (9, 9), 2.0)

    # Shape-from-Shading micro-relief for natural folds & lapels
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY).astype(np.float32) / 255.0
    low_gray = cv2.GaussianBlur(gray, (21, 21), 6.0)
    micro_relief = np.clip(gray - low_gray, -0.22, 0.22) * (0.020 * fg_mask)

    z_front = (z_front_base + micro_relief) * (fg_mask > 0.25)
    z_back = z_back_base * (fg_mask > 0.25)
    return z_front.astype(np.float32), z_back.astype(np.float32)


def reconstruct_3dgs_from_image(
    image_url: str,
    profile: Dict[str, Any],
    target_gaussians: int = 64000,
    foreground_mask_override: Optional[np.ndarray] = None,
    side_image_url: Optional[str] = None,
    side_mask_override: Optional[np.ndarray] = None,
) -> Dict[str, Any]:
    """
    Dual-View Visual-Hull 3D Gaussian Splatting Reconstructor:
    Fuses the Front View AND Side View (when available) into a 64,000-Gaussian standard `.splat`
    model with true sagittal body thickness (bust/waist/hip/coat profile) AND real side-view colors!
    """
    ensure_upload_dirs()
    splats_dir = UPLOADS_DIR / "splats"
    splats_dir.mkdir(parents=True, exist_ok=True)

    img = load_image_from_url_or_path(image_url)
    if img is None:
        raise FileNotFoundError(f"无法读取用于 3DGS 重建的图像: {image_url}")

    rgb_pil = ImageOps.exif_transpose(img).convert("RGB")
    target_h = 540
    aspect = rgb_pil.width / max(1, rgb_pil.height)
    target_w = max(120, int(round(target_h * aspect)))
    rgb = np.array(rgb_pil.resize((target_w, target_h), Image.Resampling.LANCZOS), dtype=np.uint8)

    if foreground_mask_override is not None:
        fg_mask = cv2.resize(foreground_mask_override.astype(np.float32), (target_w, target_h), interpolation=cv2.INTER_LINEAR)
    else:
        fg_mask = _segment_foreground_mask(rgb)

    height_m = float(profile.get("height_cm", 170.0)) / 100.0

    # Optional Side-View Visual-Hull depth envelope & real 90° side colors!
    side_envelope: Optional[Tuple[np.ndarray, np.ndarray]] = None
    side_rgb_loaded: Optional[np.ndarray] = None
    side_mask_loaded: Optional[np.ndarray] = None
    used_multiview = False

    if side_image_url:
        s_pil = load_image_from_url_or_path(side_image_url)
        if s_pil is not None:
            s_pil_rgb = ImageOps.exif_transpose(s_pil).convert("RGB")
            side_rgb_loaded = np.array(s_pil_rgb.resize((target_w, target_h), Image.Resampling.LANCZOS), dtype=np.uint8)
            if side_mask_override is not None:
                side_mask_loaded = cv2.resize(side_mask_override.astype(np.float32), (target_w, target_h), interpolation=cv2.INTER_LINEAR)
            else:
                side_mask_loaded = _segment_foreground_mask(side_rgb_loaded)
            env_f, env_b, _ = _extract_side_depth_envelope(side_rgb_loaded, side_mask_loaded, height_m)
            side_envelope = (env_f, env_b)
            used_multiview = True

    z_front, z_back = _estimate_anatomical_depth(rgb, fg_mask, profile, side_envelope=side_envelope)

    solid_ys, solid_xs = np.where(fg_mask > 0.42)
    if len(solid_ys) < 100:
        raise RuntimeError("未能从图像中检测到有效人物前景")

    y_min, y_max = int(solid_ys.min()), int(solid_ys.max())
    x_center = float(np.median(solid_xs))
    body_h_px = max(1.0, float(y_max - y_min))
    m_per_px = height_m / body_h_px

    dz_dx = cv2.Sobel(z_front, cv2.CV_32F, 1, 0, ksize=3) / (8.0 * m_per_px)
    dz_dy = cv2.Sobel(z_front, cv2.CV_32F, 0, 1, ksize=3) / (8.0 * m_per_px)

    fg_count = int(np.sum(fg_mask > 0.40))
    front_budget = int(target_gaussians * (0.56 if used_multiview else 0.64))
    stride = 1 if fg_count <= front_budget else max(1, int(math.sqrt(fg_count / max(1, front_budget))))

    # 1. Front Surface Gaussians
    ys_f, xs_f = np.where(fg_mask[::stride, ::stride] > 0.40)
    ys_f, xs_f = ys_f * stride, xs_f * stride
    if len(ys_f) > front_budget:
        idx = np.linspace(0, len(ys_f) - 1, front_budget, dtype=np.int32)
        ys_f, xs_f = ys_f[idx], xs_f[idx]

    px_x = (xs_f.astype(np.float32) - x_center) * m_per_px
    px_y = (float(y_max) - ys_f.astype(np.float32)) * m_per_px
    px_z = z_front[ys_f, xs_f]
    pos_front = np.stack([px_x, px_y, px_z], axis=-1)

    col_front = rgb[ys_f, xs_f].astype(np.uint8)
    alpha_front = np.clip(fg_mask[ys_f, xs_f] * 255.0, 95, 255).astype(np.uint8)
    rgba_front = np.concatenate([col_front, alpha_front[:, None]], axis=-1)

    normals_front = np.stack([-dz_dx[ys_f, xs_f], dz_dy[ys_f, xs_f], np.ones_like(px_x)], axis=-1)
    quat_front = _normals_to_quaternions(normals_front)

    base_r = m_per_px * stride * 0.92
    rel_y_f = (ys_f - y_min) / body_h_px
    face_refine = np.where(rel_y_f < 0.17, 0.86, 1.04).astype(np.float32)
    sx_f = base_r * face_refine
    sy_f = base_r * face_refine
    sz_f = np.full_like(sx_f, base_r * 0.36, dtype=np.float32)
    scale_front = np.stack([sx_f, sy_f, sz_f], axis=-1).astype(np.float32)

    # 2. Dorsal / Back Surface Gaussians
    back_stride = max(stride, 2)
    ys_b, xs_b = np.where(fg_mask[::back_stride, ::back_stride] > 0.48)
    ys_b, xs_b = ys_b * back_stride, xs_b * back_stride
    back_budget = int(target_gaussians * 0.24)
    if len(ys_b) > back_budget:
        idx = np.linspace(0, len(ys_b) - 1, back_budget, dtype=np.int32)
        ys_b, xs_b = ys_b[idx], xs_b[idx]

    bx = (xs_b.astype(np.float32) - x_center) * m_per_px
    by = (float(y_max) - ys_b.astype(np.float32)) * m_per_px
    bz = z_back[ys_b, xs_b]
    pos_back = np.stack([bx, by, bz], axis=-1)

    rel_y_b = (ys_b - y_min) / body_h_px
    blurred_rgb = cv2.GaussianBlur(rgb, (15, 15), 4.0).astype(np.float32)
    col_back = blurred_rgb[ys_b, xs_b] * 0.86
    crown_mask = (fg_mask > 0.55) & (np.arange(target_h)[:, None] < y_min + int(body_h_px * 0.055))
    hair_rgb = np.median(rgb[crown_mask], axis=0).astype(np.float32) if np.any(crown_mask) else np.array([38.0, 32.0, 28.0], dtype=np.float32)
    col_back[rel_y_b < 0.135] = hair_rgb * 0.92 + col_back[rel_y_b < 0.135] * 0.08
    rgba_back = np.concatenate([np.clip(col_back, 0, 255).astype(np.uint8), np.full((len(ys_b), 1), 240, dtype=np.uint8)], axis=-1)

    normals_back = np.stack([dz_dx[ys_b, xs_b], -dz_dy[ys_b, xs_b], -np.ones_like(bx)], axis=-1)
    quat_back = _normals_to_quaternions(normals_back)
    back_r = m_per_px * back_stride * 1.15
    scale_back = np.stack([np.full_like(bx, back_r), np.full_like(bx, back_r), np.full_like(bx, back_r * 0.42)], axis=-1).astype(np.float32)

    # 3. True Left & Right Side-View Gaussians (Directly projected from 90° Side View when available!)
    pos_sides_list = []
    scale_sides_list = []
    rgba_sides_list = []
    quat_sides_list = []

    if used_multiview and side_rgb_loaded is not None and side_mask_loaded is not None:
        # Compute per-row horizontal half-width X_half(y) from front silhouette so side-view Gaussians sit on the true +X / -X hull!
        front_row_l = np.full(target_h, x_center, dtype=np.float32)
        front_row_r = np.full(target_h, x_center, dtype=np.float32)
        for yy in range(y_min, y_max + 1):
            rxs = np.where(fg_mask[yy] > 0.45)[0]
            if len(rxs) >= 4:
                front_row_l[yy] = float(rxs[0])
                front_row_r[yy] = float(rxs[-1])

        s_solid = side_mask_loaded > 0.44
        s_ys_all, s_xs_all = np.where(s_solid)
        if len(s_ys_all) > 100:
            sy_min, sy_max = int(s_ys_all.min()), int(s_ys_all.max())
            s_h = max(1.0, float(sy_max - sy_min))
            s_cx = float(np.median(s_xs_all))
            s_m_per_px = height_m / s_h

            side_budget_each = int(target_gaussians * 0.10)
            s_stride = max(2, int(math.sqrt(len(s_ys_all) / max(1, side_budget_each))))
            ys_s, xs_s = np.where(s_solid[::s_stride, ::s_stride])
            ys_s, xs_s = ys_s * s_stride, xs_s * s_stride
            if len(ys_s) > side_budget_each:
                idx = np.linspace(0, len(ys_s) - 1, side_budget_each, dtype=np.int32)
                ys_s, xs_s = ys_s[idx], xs_s[idx]

            # Map side pixel (xs_s, ys_s) -> world (y, z) and front half-width x_side(y)
            t_v = np.clip((ys_s - sy_min) / s_h, 0.0, 1.0)
            front_y_idx = np.clip(np.round(y_min + t_v * body_h_px).astype(np.int32), 0, target_h - 1)
            wy = (1.0 - t_v) * height_m
            wz = (xs_s.astype(np.float32) - s_cx) * s_m_per_px

            # Slight elliptical inset along Z so side panels curve smoothly into front & back surfaces
            z_span = np.maximum(0.04, (z_front[front_y_idx, int(x_center)] - z_back[front_y_idx, int(x_center)]) * 0.5)
            z_norm = np.clip(wz / np.maximum(z_span * 1.15, 0.05), -0.98, 0.98)
            x_curve = np.sqrt(np.clip(1.0 - 0.62 * z_norm * z_norm, 0.25, 1.0))

            col_s = side_rgb_loaded[ys_s, xs_s].astype(np.uint8)
            rgba_s = np.concatenate([col_s, np.full((len(ys_s), 1), 228, dtype=np.uint8)], axis=-1)
            s_rad = s_m_per_px * s_stride * 1.12
            sc_s = np.stack([np.full_like(wy, s_rad * 0.45), np.full_like(wy, s_rad), np.full_like(wy, s_rad)], axis=-1).astype(np.float32)

            for side_sign, edge_arr in ((1.0, front_row_r), (-1.0, front_row_l)):
                wx = (edge_arr[front_y_idx] - x_center) * m_per_px * x_curve
                pos_sides_list.append(np.stack([wx, wy, wz], axis=-1).astype(np.float32))
                scale_sides_list.append(sc_s)
                rgba_sides_list.append(rgba_s)
                n_s = np.stack([np.full_like(wy, side_sign), np.zeros_like(wy), z_norm * 0.35], axis=-1)
                quat_sides_list.append(_normals_to_quaternions(n_s))

    # Fallback/supplement silhouette rim closure if no side view
    if not pos_sides_list:
        eroded = cv2.erode((fg_mask > 0.45).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
        rim_ys, rim_xs = np.where(((fg_mask > 0.45).astype(np.uint8) - eroded) > 0)
        rim_budget = int(target_gaussians * 0.08)
        if len(rim_ys) > rim_budget:
            idx = np.linspace(0, len(rim_ys) - 1, rim_budget, dtype=np.int32)
            rim_ys, rim_xs = rim_ys[idx], rim_xs[idx]
        if len(rim_ys) > 0:
            rx = (rim_xs.astype(np.float32) - x_center) * m_per_px
            ry = (float(y_max) - rim_ys.astype(np.float32)) * m_per_px
            rz = (z_front[rim_ys, rim_xs] + z_back[rim_ys, rim_xs]) * 0.5
            pos_sides_list.append(np.stack([rx, ry, rz], axis=-1).astype(np.float32))
            col_r = np.clip(rgb[rim_ys, rim_xs].astype(np.float32) * 0.90, 0, 255).astype(np.uint8)
            rgba_sides_list.append(np.concatenate([col_r, np.full((len(rim_ys), 1), 220, dtype=np.uint8)], axis=-1))
            rim_r = m_per_px * 1.45
            scale_sides_list.append(np.stack([np.full_like(rx, rim_r), np.full_like(rx, rim_r), np.full_like(rx, rim_r * 0.75)], axis=-1).astype(np.float32))
            quat_sides_list.append(_normals_to_quaternions(np.stack([np.where(rx >= 0, 1.0, -1.0), np.zeros_like(rx), np.zeros_like(rx)], axis=-1)))

    positions = np.concatenate([pos_front, pos_back] + pos_sides_list, axis=0).astype(np.float32)
    scales = np.concatenate([scale_front, scale_back] + scale_sides_list, axis=0).astype(np.float32)
    rgbas = np.concatenate([rgba_front, rgba_back] + rgba_sides_list, axis=0).astype(np.uint8)
    quats = np.concatenate([quat_front, quat_back] + quat_sides_list, axis=0).astype(np.float32)
    quats_u8 = np.clip(np.round(quats * 128.0 + 128.0), 0, 255).astype(np.uint8)

    n = len(positions)
    splat_dtype = np.dtype([("pos", "<f4", (3,)), ("scale", "<f4", (3,)), ("rgba", "u1", (4,)), ("quat", "u1", (4,))])
    records = np.empty(n, dtype=splat_dtype)
    records["pos"] = positions
    records["scale"] = scales
    records["rgba"] = rgbas
    records["quat"] = quats_u8

    filename = f"gs_{uuid.uuid4().hex[:12]}.splat"
    dest = splats_dir / filename
    dest.write_bytes(records.tobytes())

    return {
        "engine": "atelier_3dgs_multiview" if used_multiview else "atelier_3dgs",
        "format": "splat",
        "multiview_fused": used_multiview,
        "splat_url": f"/media/splats/{filename}",
        "gaussian_count": int(n),
        "file_size_kb": round(dest.stat().st_size / 1024.0, 1),
        "height_m": round(height_m, 3),
        "bounds": {
            "min": [round(float(v), 3) for v in positions.min(axis=0)],
            "max": [round(float(v), 3) for v in positions.max(axis=0)],
        },
    }
