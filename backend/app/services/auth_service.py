from datetime import datetime, timedelta, timezone
import uuid
from fastapi import HTTPException, status

from app.core.config import get_settings
from app.core.database import db_transaction
from app.core.security import (
    generate_session_token,
    generate_verification_code,
    hash_password,
    hash_token,
    normalize_email,
    verify_password,
)
from app.repositories import account_repo
from app.schemas.auth import (
    ChangePasswordRequest,
    ForgotPasswordRequest,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    VerifyEmailRequest,
)


def _format_account(acc: dict) -> dict:
    return {
        "account_id": acc["account_id"],
        "display_name": acc["display_name"],
        "email": acc["email"],
        "role": acc["role"],
        "email_verified": acc.get("email_verified_at") is not None,
        "locked": acc.get("locked_at") is not None,
    }


def register(req: RegisterRequest) -> dict:
    email = normalize_email(req.email)
    code = generate_verification_code()
    expires_at = datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(minutes=30)

    with db_transaction() as cur:
        existing = account_repo.get_account_by_email(cur, email)
        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Email này đã được đăng ký.",
            )
        account_id = account_repo.create_account(
            cur,
            display_name=req.display_name.strip(),
            email=email,
            password_hash=hash_password(req.password),
            verification_code_hash=hash_token(code),
            verification_expires_at=expires_at,
        )
        acc = account_repo.get_account_by_id(cur, account_id)

    return {
        "account": _format_account(acc),
        "verification_demo_code": code,
        "message": "Đăng ký thành công. Dùng mã xác minh để hoàn tất UC-06.",
    }


def verify_email(req: VerifyEmailRequest) -> dict:
    email = normalize_email(req.email)
    with db_transaction() as cur:
        acc = account_repo.get_account_by_email(cur, email)
        if not acc:
            raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản.")
        if acc["verification_code_hash"] != hash_token(req.code.strip()):
            raise HTTPException(status_code=400, detail="Mã xác minh không đúng.")
        account_repo.mark_email_verified(cur, acc["account_id"])
    return {"verified": True, "email": email}


def login(req: LoginRequest) -> dict:
    email = normalize_email(req.email)
    settings = get_settings()
    token = generate_session_token()
    session_id = str(uuid.uuid4())
    expires_at = datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(
        hours=settings.SESSION_TTL_HOURS
    )

    with db_transaction() as cur:
        acc = account_repo.get_account_by_email(cur, email)
        if not acc or not verify_password(req.password, acc["password_hash"]):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Email hoặc mật khẩu không chính xác.",
            )
        if acc.get("locked_at") is not None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Tài khoản đang bị khóa: {acc.get('lock_reason') or 'Liên hệ quản trị viên.'}",
            )
        account_repo.create_session(
            cur,
            session_id=session_id,
            account_id=acc["account_id"],
            token_hash=hash_token(token),
            expires_at=expires_at,
        )

    return {
        "token": token,
        "expires_at": expires_at.isoformat(),
        "account": _format_account(acc),
    }


def logout(token: str) -> dict:
    with db_transaction() as cur:
        account_repo.revoke_session_by_token_hash(cur, hash_token(token))
    return {"logged_out": True}


def change_password(account_id: int, req: ChangePasswordRequest) -> dict:
    with db_transaction() as cur:
        acc = account_repo.get_account_by_id(cur, account_id)
        if not acc or not verify_password(req.current_password, acc["password_hash"]):
            raise HTTPException(status_code=400, detail="Mật khẩu hiện tại không đúng.")
        account_repo.update_password(cur, account_id, hash_password(req.new_password))
        account_repo.revoke_all_sessions_for_account(cur, account_id)
    return {"password_changed": True, "sessions_revoked": True}


def forgot_password(req: ForgotPasswordRequest) -> dict:
    email = normalize_email(req.email)
    code = generate_verification_code()
    expires_at = datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(minutes=30)
    with db_transaction() as cur:
        acc = account_repo.get_account_by_email(cur, email)
        if not acc:
            return {"sent": True}
        account_repo.set_reset_code(cur, acc["account_id"], hash_token(code), expires_at)
    return {"sent": True, "reset_demo_code": code}


def reset_password(req: ResetPasswordRequest) -> dict:
    email = normalize_email(req.email)
    with db_transaction() as cur:
        acc = account_repo.get_account_by_email(cur, email)
        if not acc or acc.get("verification_code_hash") != hash_token(req.code.strip()):
            raise HTTPException(status_code=400, detail="Mã khôi phục không hợp lệ.")
        account_repo.update_password(cur, acc["account_id"], hash_password(req.new_password))
        account_repo.revoke_all_sessions_for_account(cur, acc["account_id"])
    return {"password_reset": True}
