from fastapi import HTTPException, Request

from app.services.media_service import MAX_BYTES


async def read_image(request: Request) -> bytes:
    if request.headers.get("content-type") not in ("image/jpeg", "image/png", "image/webp"):
        raise HTTPException(415, "Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP.")
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > MAX_BYTES:
            raise HTTPException(413, "Ảnh phải nhỏ hơn hoặc bằng 5 MB.")
        data.extend(chunk)
    return bytes(data)
