from __future__ import annotations

import base64
import io
import re
import uuid
from pathlib import Path
from typing import Optional, Tuple

from PIL import Image, ImageOps


BASE_DIR = Path(__file__).resolve().parent.parent
UPLOADS_DIR = BASE_DIR / "uploads"
FRONTEND_PUBLIC_DIR = BASE_DIR.parent / "frontend" / "public"
FRONTEND_DIST_DIR = BASE_DIR.parent / "frontend" / "dist"


def ensure_upload_dirs() -> None:
    for sub in ("faces", "bodies", "garments", "renders", "models3d", "splats"):
        (UPLOADS_DIR / sub).mkdir(parents=True, exist_ok=True)


def save_base64_image(
    data_str: str,
    folder: str = "garments",
    max_dim: int = 1600,
) -> Tuple[str, int, int, str]:
    ensure_upload_dirs()
    raw_b64 = data_str.strip()
    if "," in raw_b64 and raw_b64.startswith("data:"):
        _, raw_b64 = raw_b64.split(",", 1)

    raw_b64 = re.sub(r"\s+", "", raw_b64)
    image_bytes = base64.b64decode(raw_b64)

    img = Image.open(io.BytesIO(image_bytes))
    img = ImageOps.exif_transpose(img)

    has_alpha = img.mode in ("RGBA", "LA") or ("transparency" in img.info)
    if has_alpha:
        img = img.convert("RGBA")
        ext = "png"
        fmt = "PNG"
    else:
        img = img.convert("RGB")
        ext = "jpg"
        fmt = "JPEG"

    if max(img.width, img.height) > max_dim:
        img.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)

    filename = f"{uuid.uuid4().hex[:14]}.{ext}"
    dest = UPLOADS_DIR / folder / filename
    if fmt == "JPEG":
        img.save(dest, format="JPEG", quality=92, optimize=True)
    else:
        img.save(dest, format="PNG", optimize=True)

    return f"/media/{folder}/{filename}", img.width, img.height, fmt


def save_pil_image(img: Image.Image, folder: str = "renders", fmt: str = "JPEG") -> str:
    ensure_upload_dirs()
    ext = "jpg" if fmt.upper() == "JPEG" else "png"
    filename = f"{uuid.uuid4().hex[:14]}.{ext}"
    dest = UPLOADS_DIR / folder / filename
    if fmt.upper() == "JPEG":
        img.convert("RGB").save(dest, format="JPEG", quality=93, optimize=True)
    else:
        img.save(dest, format="PNG", optimize=True)
    return f"/media/{folder}/{filename}"


def save_bytes_file(data: bytes, folder: str, ext: str) -> str:
    ensure_upload_dirs()
    clean_ext = ext.lstrip(".").lower()
    filename = f"{uuid.uuid4().hex[:14]}.{clean_ext}"
    dest = UPLOADS_DIR / folder / filename
    dest.write_bytes(data)
    return f"/media/{folder}/{filename}"


def resolve_local_asset_path(url: Optional[str]) -> Optional[Path]:
    """Resolve /media/... or /assets/... URLs to an existing local file path."""
    if not url:
        return None
    clean = url.split("?")[0].strip()
    if clean.startswith("/media/"):
        rel = clean[len("/media/") :]
        candidate = (UPLOADS_DIR / rel).resolve()
        if str(candidate).startswith(str(UPLOADS_DIR.resolve())) and candidate.exists():
            return candidate
    if clean.startswith("/assets/"):
        rel = clean[len("/assets/") :]
        for root in (FRONTEND_PUBLIC_DIR / "assets", FRONTEND_DIST_DIR / "assets"):
            candidate = (root / rel).resolve()
            if str(candidate).startswith(str(root.resolve())) and candidate.exists():
                return candidate
    return None


def load_image_from_url_or_path(url: Optional[str]) -> Optional[Image.Image]:
    path = resolve_local_asset_path(url)
    if path and path.exists():
        img = Image.open(path)
        return ImageOps.exif_transpose(img)
    return None


def image_to_base64_jpeg(img: Image.Image, max_dim: int = 1024) -> str:
    copy = img.convert("RGB").copy()
    if max(copy.width, copy.height) > max_dim:
        copy.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    copy.save(buf, format="JPEG", quality=90)
    return base64.b64encode(buf.getvalue()).decode("ascii")
