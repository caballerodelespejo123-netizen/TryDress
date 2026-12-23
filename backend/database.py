from __future__ import annotations

import json
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from backend.seed_data import SEED_BRANDS, SEED_GARMENTS, SEED_PROFILES


DATA_DIR = Path(__file__).resolve().parent / "data"
DB_PATH = DATA_DIR / "trydress.db"


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_conn() -> sqlite3.Connection:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db() -> None:
    conn = get_conn()
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS profiles (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                gender TEXT NOT NULL DEFAULT 'female',
                height_cm REAL NOT NULL DEFAULT 168.0,
                weight_kg REAL NOT NULL DEFAULT 52.0,
                bust_cm REAL NOT NULL DEFAULT 84.0,
                waist_cm REAL NOT NULL DEFAULT 64.0,
                hip_cm REAL NOT NULL DEFAULT 90.0,
                shoulder_cm REAL NOT NULL DEFAULT 39.0,
                shoe_size_eu REAL NOT NULL DEFAULT 38.0,
                skin_tone TEXT NOT NULL DEFAULT 'ivory',
                body_shape TEXT NOT NULL DEFAULT 'rectangle',
                face_image_url TEXT,
                full_body_image_url TEXT,
                side_body_image_url TEXT,
                is_default INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS brands (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                origin TEXT NOT NULL DEFAULT '',
                category_tag TEXT NOT NULL DEFAULT '',
                description TEXT NOT NULL DEFAULT '',
                monogram TEXT NOT NULL DEFAULT 'AT',
                accent_color TEXT NOT NULL DEFAULT '#C2A882',
                website_url TEXT DEFAULT '',
                is_custom INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS garments (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                brand_id TEXT NOT NULL,
                category TEXT NOT NULL,
                sub_category TEXT NOT NULL DEFAULT '',
                color_name TEXT NOT NULL DEFAULT '',
                color_hex TEXT NOT NULL DEFAULT '#8C857B',
                material TEXT NOT NULL DEFAULT '',
                season TEXT NOT NULL DEFAULT '',
                price_display TEXT NOT NULL DEFAULT '',
                image_url TEXT NOT NULL,
                style_tags TEXT NOT NULL DEFAULT '[]',
                is_custom INTEGER NOT NULL DEFAULT 0,
                fit_notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                FOREIGN KEY (brand_id) REFERENCES brands(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS tryon_sessions (
                id TEXT PRIMARY KEY,
                profile_id TEXT NOT NULL,
                mode TEXT NOT NULL,
                framing TEXT NOT NULL,
                view_angle TEXT NOT NULL DEFAULT 'dual',
                lighting_preset TEXT NOT NULL,
                scene_preset TEXT NOT NULL,
                garment_ids TEXT NOT NULL,
                garments_snapshot TEXT NOT NULL,
                result_image_url TEXT NOT NULL,
                side_result_image_url TEXT,
                comparison_base_url TEXT NOT NULL,
                side_comparison_base_url TEXT,
                model_3d_url TEXT,
                model_3d_meta TEXT NOT NULL DEFAULT '{}',
                provider_used TEXT NOT NULL,
                prompt_used TEXT NOT NULL,
                ai_notes TEXT NOT NULL DEFAULT '',
                is_favorite INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            """
        )

        now = utc_now_iso()

        # Safe schema migrations for existing SQLite databases
        prof_cols = {r["name"] for r in conn.execute("PRAGMA table_info(profiles)").fetchall()}
        if "side_body_image_url" not in prof_cols:
            conn.execute("ALTER TABLE profiles ADD COLUMN side_body_image_url TEXT")
            conn.execute(
                "UPDATE profiles SET side_body_image_url = '/assets/models/model_female_side.jpg' WHERE id = 'profile-default-female'"
            )
            conn.execute(
                "UPDATE profiles SET side_body_image_url = '/assets/models/model_male_side.jpg' WHERE id = 'profile-default-male'"
            )

        sess_cols = {r["name"] for r in conn.execute("PRAGMA table_info(tryon_sessions)").fetchall()}
        if "view_angle" not in sess_cols:
            conn.execute("ALTER TABLE tryon_sessions ADD COLUMN view_angle TEXT NOT NULL DEFAULT 'front'")
        if "side_result_image_url" not in sess_cols:
            conn.execute("ALTER TABLE tryon_sessions ADD COLUMN side_result_image_url TEXT")
        if "side_comparison_base_url" not in sess_cols:
            conn.execute("ALTER TABLE tryon_sessions ADD COLUMN side_comparison_base_url TEXT")

        # Seed profiles if empty
        if conn.execute("SELECT COUNT(*) FROM profiles").fetchone()[0] == 0:
            for p in SEED_PROFILES:
                conn.execute(
                    """
                    INSERT INTO profiles (
                        id, name, gender, height_cm, weight_kg, bust_cm, waist_cm, hip_cm,
                        shoulder_cm, shoe_size_eu, skin_tone, body_shape,
                        face_image_url, full_body_image_url, side_body_image_url, is_default, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        p["id"], p["name"], p["gender"], p["height_cm"], p["weight_kg"],
                        p["bust_cm"], p["waist_cm"], p["hip_cm"], p["shoulder_cm"],
                        p["shoe_size_eu"], p["skin_tone"], p["body_shape"],
                        p["face_image_url"], p["full_body_image_url"], p.get("side_body_image_url"),
                        p["is_default"], now, now,
                    ),
                )

        # Seed brands if empty
        if conn.execute("SELECT COUNT(*) FROM brands").fetchone()[0] == 0:
            for b in SEED_BRANDS:
                conn.execute(
                    """
                    INSERT INTO brands (
                        id, name, origin, category_tag, description, monogram,
                        accent_color, website_url, is_custom, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        b["id"], b["name"], b["origin"], b["category_tag"], b["description"],
                        b["monogram"], b["accent_color"], b["website_url"], b["is_custom"], now,
                    ),
                )

        # Seed garments if empty
        if conn.execute("SELECT COUNT(*) FROM garments").fetchone()[0] == 0:
            for g in SEED_GARMENTS:
                conn.execute(
                    """
                    INSERT INTO garments (
                        id, name, brand_id, category, sub_category, color_name, color_hex,
                        material, season, price_display, image_url, style_tags, is_custom,
                        fit_notes, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        g["id"], g["name"], g["brand_id"], g["category"], g["sub_category"],
                        g["color_name"], g["color_hex"], g["material"], g["season"],
                        g["price_display"], g["image_url"], json.dumps(g["style_tags"], ensure_ascii=False),
                        g["is_custom"], g["fit_notes"], now,
                    ),
                )

        # Seed default AI settings if missing
        default_settings = {
            "tryon_provider": "local_studio",
            "tryon_api_key": "",
            "tryon_base_url": "",
            "tryon_model": "gemini-2.5-flash-image-preview",
            "model3d_provider": "atelier_3dgs",
            "model3d_api_key": "",
            "model3d_base_url": "",
            "auto_fallback_demo": "true",
        }
        for k, v in default_settings.items():
            conn.execute(
                "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)",
                (k, v),
            )
        # Migrate legacy parametric_3d setting to atelier_3dgs
        conn.execute(
            "UPDATE settings SET value = 'atelier_3dgs' WHERE key = 'model3d_provider' AND value = 'parametric_3d'"
        )

        conn.commit()
    finally:
        conn.close()


def _row_to_profile(row: sqlite3.Row) -> Dict[str, Any]:
    d = dict(row)
    d["is_default"] = bool(d.get("is_default", 0))
    return d


def list_profiles() -> List[Dict[str, Any]]:
    conn = get_conn()
    try:
        rows = conn.execute("SELECT * FROM profiles ORDER BY is_default DESC, updated_at DESC").fetchall()
        return [_row_to_profile(r) for r in rows]
    finally:
        conn.close()


def get_profile(profile_id: str) -> Optional[Dict[str, Any]]:
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM profiles WHERE id = ?", (profile_id,)).fetchone()
        return _row_to_profile(row) if row else None
    finally:
        conn.close()


def create_profile(payload: Dict[str, Any]) -> Dict[str, Any]:
    conn = get_conn()
    try:
        pid = f"profile-{uuid.uuid4().hex[:10]}"
        now = utc_now_iso()
        conn.execute(
            """
            INSERT INTO profiles (
                id, name, gender, height_cm, weight_kg, bust_cm, waist_cm, hip_cm,
                shoulder_cm, shoe_size_eu, skin_tone, body_shape,
                face_image_url, full_body_image_url, side_body_image_url, is_default, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
            """,
            (
                pid, payload["name"], payload["gender"], payload["height_cm"], payload["weight_kg"],
                payload["bust_cm"], payload["waist_cm"], payload["hip_cm"], payload["shoulder_cm"],
                payload["shoe_size_eu"], payload["skin_tone"], payload["body_shape"],
                payload.get("face_image_url"), payload.get("full_body_image_url"),
                payload.get("side_body_image_url"), now, now,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM profiles WHERE id = ?", (pid,)).fetchone()
        return _row_to_profile(row)
    finally:
        conn.close()


def update_profile(profile_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    conn = get_conn()
    try:
        existing = conn.execute("SELECT * FROM profiles WHERE id = ?", (profile_id,)).fetchone()
        if not existing:
            return None
        allowed = {
            "name", "gender", "height_cm", "weight_kg", "bust_cm", "waist_cm", "hip_cm",
            "shoulder_cm", "shoe_size_eu", "skin_tone", "body_shape",
            "face_image_url", "full_body_image_url", "side_body_image_url",
        }
        fields = {k: v for k, v in updates.items() if k in allowed and v is not None}
        # Allow explicitly clearing photo fields if empty string passed
        for img_key in ("face_image_url", "full_body_image_url", "side_body_image_url"):
            if img_key in updates and updates[img_key] == "":
                fields[img_key] = None
        fields["updated_at"] = utc_now_iso()
        set_clause = ", ".join(f"{k} = ?" for k in fields)
        values = list(fields.values()) + [profile_id]
        conn.execute(f"UPDATE profiles SET {set_clause} WHERE id = ?", values)
        conn.commit()
        row = conn.execute("SELECT * FROM profiles WHERE id = ?", (profile_id,)).fetchone()
        return _row_to_profile(row)
    finally:
        conn.close()


def list_brands() -> List[Dict[str, Any]]:
    conn = get_conn()
    try:
        rows = conn.execute(
            """
            SELECT b.*, COUNT(g.id) AS item_count
            FROM brands b
            LEFT JOIN garments g ON g.brand_id = b.id
            GROUP BY b.id
            ORDER BY b.is_custom ASC, b.created_at ASC
            """
        ).fetchall()
        result = []
        for r in rows:
            d = dict(r)
            d["is_custom"] = bool(d.get("is_custom", 0))
            result.append(d)
        return result
    finally:
        conn.close()


def create_brand(payload: Dict[str, Any]) -> Dict[str, Any]:
    conn = get_conn()
    try:
        bid = f"brand-custom-{uuid.uuid4().hex[:8]}"
        now = utc_now_iso()
        monogram = (payload.get("monogram") or payload["name"][:2]).upper()[:4]
        conn.execute(
            """
            INSERT INTO brands (
                id, name, origin, category_tag, description, monogram,
                accent_color, website_url, is_custom, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
            """,
            (
                bid, payload["name"], payload.get("origin", "Custom Atelier"),
                payload.get("category_tag", "自建品牌"), payload.get("description", ""),
                monogram, payload.get("accent_color", "#C2A882"),
                payload.get("website_url") or "", now,
            ),
        )
        conn.commit()
        row = conn.execute(
            "SELECT b.*, 0 AS item_count FROM brands b WHERE b.id = ?", (bid,)
        ).fetchone()
        d = dict(row)
        d["is_custom"] = True
        return d
    finally:
        conn.close()


def delete_brand(brand_id: str) -> bool:
    conn = get_conn()
    try:
        row = conn.execute("SELECT is_custom FROM brands WHERE id = ?", (brand_id,)).fetchone()
        if not row or not row["is_custom"]:
            return False
        conn.execute("DELETE FROM brands WHERE id = ?", (brand_id,))
        conn.commit()
        return True
    finally:
        conn.close()


def _row_to_garment(row: sqlite3.Row) -> Dict[str, Any]:
    d = dict(row)
    d["is_custom"] = bool(d.get("is_custom", 0))
    try:
        d["style_tags"] = json.loads(d.get("style_tags") or "[]")
    except json.JSONDecodeError:
        d["style_tags"] = []
    return d


def list_garments(
    category: Optional[str] = None,
    brand_id: Optional[str] = None,
    search: Optional[str] = None,
    custom_only: bool = False,
) -> List[Dict[str, Any]]:
    conn = get_conn()
    try:
        clauses: List[str] = []
        params: List[Any] = []
        if category and category != "all":
            clauses.append("g.category = ?")
            params.append(category)
        if brand_id and brand_id != "all":
            clauses.append("g.brand_id = ?")
            params.append(brand_id)
        if custom_only:
            clauses.append("(g.is_custom = 1 OR b.is_custom = 1)")
        if search:
            clauses.append("(g.name LIKE ? OR b.name LIKE ? OR g.material LIKE ? OR g.style_tags LIKE ?)")
            like = f"%{search.strip()}%"
            params.extend([like, like, like, like])

        where = ("WHERE " + " AND ".join(clauses)) if clauses else ""
        sql = f"""
            SELECT g.*, b.name AS brand_name
            FROM garments g
            JOIN brands b ON b.id = g.brand_id
            {where}
            ORDER BY g.is_custom DESC, g.created_at DESC
        """
        rows = conn.execute(sql, params).fetchall()
        return [_row_to_garment(r) for r in rows]
    finally:
        conn.close()


def get_garments_by_ids(garment_ids: List[str]) -> List[Dict[str, Any]]:
    if not garment_ids:
        return []
    conn = get_conn()
    try:
        placeholders = ",".join("?" for _ in garment_ids)
        rows = conn.execute(
            f"""
            SELECT g.*, b.name AS brand_name
            FROM garments g
            JOIN brands b ON b.id = g.brand_id
            WHERE g.id IN ({placeholders})
            """,
            garment_ids,
        ).fetchall()
        by_id = {r["id"]: _row_to_garment(r) for r in rows}
        return [by_id[gid] for gid in garment_ids if gid in by_id]
    finally:
        conn.close()


def create_garment(payload: Dict[str, Any]) -> Dict[str, Any]:
    conn = get_conn()
    try:
        gid = f"g-custom-{uuid.uuid4().hex[:10]}"
        now = utc_now_iso()
        conn.execute(
            """
            INSERT INTO garments (
                id, name, brand_id, category, sub_category, color_name, color_hex,
                material, season, price_display, image_url, style_tags, is_custom,
                fit_notes, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
            """,
            (
                gid, payload["name"], payload["brand_id"], payload["category"],
                payload.get("sub_category", "精选单品"), payload.get("color_name", "暖灰"),
                payload.get("color_hex", "#8C857B"), payload.get("material", "天然面料"),
                payload.get("season", "FW 26"), payload.get("price_display", "Private Collection"),
                payload["image_url"], json.dumps(payload.get("style_tags", []), ensure_ascii=False),
                payload.get("fit_notes", "标准合身"), now,
            ),
        )
        conn.commit()
        row = conn.execute(
            """
            SELECT g.*, b.name AS brand_name
            FROM garments g
            JOIN brands b ON b.id = g.brand_id
            WHERE g.id = ?
            """,
            (gid,),
        ).fetchone()
        return _row_to_garment(row)
    finally:
        conn.close()


def delete_garment(garment_id: str) -> bool:
    conn = get_conn()
    try:
        row = conn.execute("SELECT is_custom FROM garments WHERE id = ?", (garment_id,)).fetchone()
        if not row or not row["is_custom"]:
            return False
        conn.execute("DELETE FROM garments WHERE id = ?", (garment_id,))
        conn.commit()
        return True
    finally:
        conn.close()


def _row_to_session(row: sqlite3.Row) -> Dict[str, Any]:
    d = dict(row)
    d["garment_ids"] = json.loads(d.get("garment_ids") or "[]")
    d["garments_snapshot"] = json.loads(d.get("garments_snapshot") or "[]")
    d["model_3d_meta"] = json.loads(d.get("model_3d_meta") or "{}")
    d["is_favorite"] = bool(d.get("is_favorite", 0))
    return d


def create_tryon_session(payload: Dict[str, Any]) -> Dict[str, Any]:
    conn = get_conn()
    try:
        sid = f"look-{uuid.uuid4().hex[:12]}"
        now = utc_now_iso()
        conn.execute(
            """
            INSERT INTO tryon_sessions (
                id, profile_id, mode, framing, view_angle, lighting_preset, scene_preset,
                garment_ids, garments_snapshot, result_image_url, side_result_image_url,
                comparison_base_url, side_comparison_base_url,
                model_3d_url, model_3d_meta, provider_used, prompt_used, ai_notes,
                is_favorite, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
            """,
            (
                sid, payload["profile_id"], payload["mode"], payload["framing"],
                payload.get("view_angle", "dual"),
                payload["lighting_preset"], payload["scene_preset"],
                json.dumps(payload["garment_ids"], ensure_ascii=False),
                json.dumps(payload["garments_snapshot"], ensure_ascii=False),
                payload["result_image_url"], payload.get("side_result_image_url"),
                payload["comparison_base_url"], payload.get("side_comparison_base_url"),
                payload.get("model_3d_url"),
                json.dumps(payload.get("model_3d_meta", {}), ensure_ascii=False),
                payload["provider_used"], payload["prompt_used"],
                payload.get("ai_notes", ""), now,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM tryon_sessions WHERE id = ?", (sid,)).fetchone()
        return _row_to_session(row)
    finally:
        conn.close()


def list_tryon_sessions(limit: int = 30) -> List[Dict[str, Any]]:
    conn = get_conn()
    try:
        rows = conn.execute(
            "SELECT * FROM tryon_sessions ORDER BY created_at DESC LIMIT ?", (limit,)
        ).fetchall()
        return [_row_to_session(r) for r in rows]
    finally:
        conn.close()


def toggle_session_favorite(session_id: str) -> Optional[Dict[str, Any]]:
    conn = get_conn()
    try:
        row = conn.execute("SELECT is_favorite FROM tryon_sessions WHERE id = ?", (session_id,)).fetchone()
        if not row:
            return None
        new_val = 0 if row["is_favorite"] else 1
        conn.execute("UPDATE tryon_sessions SET is_favorite = ? WHERE id = ?", (new_val, session_id))
        conn.commit()
        updated = conn.execute("SELECT * FROM tryon_sessions WHERE id = ?", (session_id,)).fetchone()
        return _row_to_session(updated)
    finally:
        conn.close()


def delete_tryon_session(session_id: str) -> bool:
    conn = get_conn()
    try:
        cur = conn.execute("DELETE FROM tryon_sessions WHERE id = ?", (session_id,))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


def get_raw_settings() -> Dict[str, str]:
    conn = get_conn()
    try:
        rows = conn.execute("SELECT key, value FROM settings").fetchall()
        return {r["key"]: r["value"] for r in rows}
    finally:
        conn.close()


def _mask_secret(secret: str) -> str:
    if not secret:
        return ""
    if len(secret) <= 8:
        return "•" * len(secret)
    return f"{secret[:4]}{'•' * 8}{secret[-4:]}"


def get_public_settings() -> Dict[str, Any]:
    raw = get_raw_settings()
    tryon_key = raw.get("tryon_api_key", "")
    m3d_key = raw.get("model3d_api_key", "")
    return {
        "tryon_provider": raw.get("tryon_provider", "local_studio"),
        "has_tryon_key": bool(tryon_key),
        "tryon_key_masked": _mask_secret(tryon_key),
        "tryon_base_url": raw.get("tryon_base_url", ""),
        "tryon_model": raw.get("tryon_model", "gemini-2.5-flash-image-preview"),
        "model3d_provider": raw.get("model3d_provider", "parametric_3d"),
        "has_model3d_key": bool(m3d_key),
        "model3d_key_masked": _mask_secret(m3d_key),
        "model3d_base_url": raw.get("model3d_base_url", ""),
        "auto_fallback_demo": raw.get("auto_fallback_demo", "true").lower() == "true",
    }


def update_settings(updates: Dict[str, Any]) -> Dict[str, Any]:
    conn = get_conn()
    try:
        for k in (
            "tryon_provider",
            "tryon_base_url",
            "tryon_model",
            "model3d_provider",
            "model3d_base_url",
        ):
            if k in updates and updates[k] is not None:
                conn.execute(
                    "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
                    (k, str(updates[k]).strip()),
                )
        for secret_k in ("tryon_api_key", "model3d_api_key"):
            if secret_k in updates and updates[secret_k] is not None:
                val = str(updates[secret_k]).strip()
                # Empty string clears key only if explicitly sent as "__CLEAR__"
                if val == "__CLEAR__":
                    conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, '')", (secret_k,))
                elif val != "" and "•" not in val:
                    conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", (secret_k, val))
        if "auto_fallback_demo" in updates and updates["auto_fallback_demo"] is not None:
            conn.execute(
                "INSERT OR REPLACE INTO settings (key, value) VALUES ('auto_fallback_demo', ?)",
                ("true" if updates["auto_fallback_demo"] else "false",),
            )
        conn.commit()
    finally:
        conn.close()
    return get_public_settings()
