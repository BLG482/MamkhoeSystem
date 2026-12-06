from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.database import db_connection
from app.core.security import hash_token
from app.repositories import account_repo

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict:
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Thiếu token xác thực phiên đăng nhập.",
        )

    token_digest = hash_token(credentials.credentials)
    with db_connection() as cur:
        session_user = account_repo.get_active_session_user(cur, token_digest)

    if not session_user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Phiên đăng nhập không hợp lệ, đã hết hạn hoặc đã bị thu hồi.",
        )

    if session_user.get("locked_at") is not None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Tài khoản đang bị khóa: {session_user.get('lock_reason') or 'Liên hệ quản trị viên.'}",
        )

    return session_user


def require_admin(current_user: dict = Depends(get_current_user)) -> dict:
    if current_user.get("role") != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Chức năng chỉ dành cho Quản trị viên.",
        )
    return current_user
