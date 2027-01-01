"""Cloudinary image storage independent from the model's CSV catalog."""
from io import BytesIO
import logging
from uuid import uuid4

from fastapi import HTTPException

from app.core.config import get_settings
from app.core.database import db_connection, db_transaction
from app.repositories import media_repo

MAX_BYTES = 5 * 1024 * 1024
logger = logging.getLogger(__name__)


def list_media(include_sources=False):
    with db_connection() as cur:
        images = media_repo.all_media(cur)
        if include_sources:
            return {"images": images, "credits": media_repo.credits(cur)}
        return images


def _credentials():
    settings = get_settings()
    if not all((settings.CLOUDINARY_CLOUD_NAME, settings.CLOUDINARY_API_KEY, settings.CLOUDINARY_API_SECRET)):
        raise HTTPException(503, "Chưa cấu hình Cloudinary trên máy chủ.")
    return dict(cloud_name=settings.CLOUDINARY_CLOUD_NAME, api_key=settings.CLOUDINARY_API_KEY,
                api_secret=settings.CLOUDINARY_API_SECRET, timeout=20)


def _prepare_image(raw: bytes) -> bytes:
    from PIL import Image, ImageOps

    if len(raw) > MAX_BYTES:
        raise HTTPException(413, "Ảnh phải nhỏ hơn hoặc bằng 5 MB.")
    try:
        with Image.open(BytesIO(raw), formats=["JPEG", "PNG", "WEBP"]) as image:
            if image.width * image.height > 16_000_000 or getattr(image, "is_animated", False):
                raise HTTPException(422, "Chọn ảnh tĩnh có tối đa 16 triệu điểm ảnh.")
            image.thumbnail((1600, 1600))
            normalized = ImageOps.exif_transpose(image).convert("RGBA")
            normalized.info.clear()
            output = BytesIO()
            normalized.save(output, "WEBP", quality=86)
            return output.getvalue()
    except (Image.DecompressionBombError, OSError, SyntaxError, ValueError) as exc:
        raise HTTPException(422, "Ảnh không hợp lệ. Hãy chọn tệp JPG, PNG hoặc WebP.") from exc


def _upload(raw, slot, credentials, *, collection="exercises"):
    from cloudinary import uploader

    data = _prepare_image(raw)
    new_id = f"mamkhoe/{collection}/{uuid4().hex}_{slot}"
    try:
        result = uploader.upload(("image.webp", data), public_id=new_id, resource_type="image",
                                 overwrite=False, **credentials)
        if result.get("public_id") != new_id or not result.get("secure_url", "").startswith("https://"):
            raise ValueError("Invalid Cloudinary response")
        return result
    except Exception as exc:
        raise HTTPException(502, "Cloudinary chưa tải được ảnh. Hãy thử lại.") from exc


def _destroy(public_id, credentials):
    from cloudinary import uploader

    try:
        result = uploader.destroy(public_id, invalidate=True, resource_type="image", **credentials)
        if result.get("result") in ("ok", "not found"):
            return True
    except Exception:
        pass
    logger.warning("Could not remove Cloudinary image %s", public_id)
    return False


def _check(row, previous):
    if not row:
        raise HTTPException(404, "Không tìm thấy bài tập.")
    if (row["media_url"] or "") != previous:
        raise HTTPException(409, "Ảnh đã thay đổi. Hãy tải lại danh mục trước khi tiếp tục.")


def change_media(exercise_id, slot, previous, raw=None):
    credentials = _credentials()
    with db_connection() as cur:
        media_repo.ensure_table(cur)
        _check(media_repo.get_slot(cur, exercise_id, slot), previous)
    # Upload before taking the SQL lock. Check again to prevent stale edits.
    asset = _upload(raw, slot, credentials) if raw is not None else None
    try:
        with db_transaction() as cur:
            prior = media_repo.get_slot(cur, exercise_id, slot, lock=True)
            _check(prior, previous)
            media_repo.replace(cur, exercise_id, slot, asset)
    except Exception:
        if asset:
            _destroy(asset["public_id"], credentials)
        raise
    warning = None
    if prior["public_id"] and not _destroy(prior["public_id"], credentials):
        warning = "Đã cập nhật trên web nhưng chưa xóa được tệp cũ khỏi Cloudinary."
    return {"url": asset["secure_url"] if asset else None, "warning": warning}
