from datetime import datetime, timedelta, timezone
from math import ceil
from secrets import compare_digest, randbelow
import uuid
from fastapi import HTTPException, status

from app.core.config import get_settings
from app.core.database import db_transaction
from app.core.mailer import send_verification_email
from app.core.security import (
    generate_session_token,
    generate_verification_code,
    hash_password,
    hash_token,
    normalize_email,
    verify_password,
)
from app.repositories import account_repo, otp_repo
from app.schemas.auth import (
    ChangePasswordRequest,
    ForgotPasswordRequest,
    LoginRequest,
    RegisterRequest,
    ResendVerificationRequest,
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


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


_SEND_INTERVAL = timedelta(seconds=60)
_SEND_WINDOW = timedelta(hours=1)
_MAX_SENDS = 5
_MAX_FAILURES = 5
_LOCK_DURATION = timedelta(minutes=15)
_CODE_LIFETIME = timedelta(minutes=30)


def _send_wait(sent: list[datetime], now: datetime) -> int:
    if not sent:
        return 0
    retry_at = sent[-1] + _SEND_INTERVAL
    if len(sent) >= _MAX_SENDS:
        retry_at = max(retry_at, sent[0] + _SEND_WINDOW)
    return max(0, ceil((retry_at - now).total_seconds()))


def _limited(seconds: int, *, locked: bool, send_wait: int = 0) -> HTTPException:
    message = (
        f"Bạn đã nhập sai mã {_MAX_FAILURES} lần. Mã cũ đã bị hủy. Hãy chờ để yêu cầu mã mới."
        if locked else "Bạn cần chờ trước khi gửi lại mã."
    )
    return HTTPException(
        status_code=429,
        detail={"code": "OTP_LOCKED" if locked else "OTP_SEND_LIMIT", "message": message,
                "retry_after_seconds": seconds, "resend_after_seconds": max(seconds, send_wait)},
        headers={"Retry-After": str(seconds)},
    )


def _otp_state(cur, email: str, purpose: str, *, sending: bool = False):
    if sending and randbelow(100) == 0:
        otp_repo.purge_expired(cur)
    key = hash_token(email)
    sent, locked_until = otp_repo.lock_limits(cur, key, purpose)
    acc = account_repo.get_account_by_email(cur, email, for_update=True)
    # MySQL's accent-insensitive collation can match a different email address.
    if acc and normalize_email(acc["email"]) != email:
        raise HTTPException(status_code=400, detail="Địa chỉ email không hợp lệ.")
    now = _utcnow()
    sent = [t for t in sent if t > now - _SEND_WINDOW]
    wait = _send_wait(sent, now)
    if locked_until and locked_until > now:
        raise _limited(ceil((locked_until - now).total_seconds()), locked=True, send_wait=wait)
    if sending:
        if wait:
            raise _limited(wait, locked=False)
        sent.append(now)
        # A delivery error rolls back the reservation along with the code.
        otp_repo.record_send(cur, key, purpose, sent)
    return acc, now, _send_wait(sent, now)


def _set_code(cur, acc: dict, purpose: str, code_hash: str, now: datetime) -> None:
    # Reissuing an active code must not replenish the remaining guesses.
    active = (acc["verification_purpose"] == purpose and acc["verification_code_hash"]
              and acc["verification_expires_at"] and acc["verification_expires_at"] > now)
    account_repo.set_verification_code(
        cur, acc["account_id"], purpose, code_hash, now + _CODE_LIFETIME,
        acc["verification_failed_attempts"] if active else 0,
    )


def _check_code(cur, email: str, purpose: str, code: str) -> tuple[dict, HTTPException | None]:
    acc, now, wait = _otp_state(cur, email, purpose)
    reset = purpose == "reset_password"
    if (not acc or bool(acc["email_verified_at"]) != reset
            or acc["verification_purpose"] != purpose or not acc["verification_code_hash"]):
        raise HTTPException(status_code=400, detail="Mã không hợp lệ. Vui lòng yêu cầu mã mới.")
    if not acc["verification_expires_at"] or acc["verification_expires_at"] <= now:
        raise HTTPException(status_code=400, detail="Mã đã hết hạn. Vui lòng yêu cầu mã mới.")
    expected = hash_token(("reset:" if reset else "") + code.strip())
    if compare_digest(acc["verification_code_hash"], expected):
        return acc, None

    failures = acc["verification_failed_attempts"] + 1
    locked = failures >= _MAX_FAILURES
    account_repo.record_verification_failure(cur, acc["account_id"], failures, invalidate=locked)
    # Return the error so the caller commits the failed attempt before raising it.
    if locked:
        otp_repo.lock_otp(cur, hash_token(email), purpose, now + _LOCK_DURATION)
        return acc, _limited(int(_LOCK_DURATION.total_seconds()), locked=True, send_wait=wait)
    return acc, HTTPException(status_code=400, detail=f"Mã không đúng. Bạn còn {_MAX_FAILURES - failures} lần thử.")


def register(req: RegisterRequest) -> dict:
    email = normalize_email(req.email)
    display_name = req.display_name.strip()
    code = generate_verification_code()

    with db_transaction() as cur:
        existing, now, wait = _otp_state(cur, email, "register", sending=True)
        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Email này đã được đăng ký. Hãy đăng nhập để tiếp tục xác minh nếu cần.",
            )
        account_id = account_repo.create_account(
            cur,
            display_name=display_name,
            email=email,
            password_hash=hash_password(req.password),
            verification_code_hash=hash_token(code),
            verification_expires_at=now + _CODE_LIFETIME,
        )
        delivery = send_verification_email(email, display_name, code, purpose="register")
        acc = account_repo.get_account_by_id(cur, account_id)

    return {
        "account": _format_account(acc),
        "resend_after_seconds": wait,
        "email_sent": delivery["sent"],
        "delivery_mode": delivery["mode"],
        "verification_demo_code": None if delivery["sent"] else code,
        "message": (
            f"Đã gửi mã xác minh đến {email}. Vui lòng kiểm tra hộp thư Gmail (hoặc thư rác)."
            if delivery["sent"]
            else "Chưa cấu hình Gmail SMTP trên máy chủ — đang hiển thị mã thử nghiệm để tiếp tục."
        ),
    }


def resend_verification(req: ResendVerificationRequest) -> dict:
    email = normalize_email(req.email)
    code = generate_verification_code()

    with db_transaction() as cur:
        acc, now, wait = _otp_state(cur, email, "register", sending=True)
        if not acc:
            raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản.")
        if acc.get("email_verified_at") is not None:
            raise HTTPException(status_code=400, detail="Email này đã được xác minh trước đó.")
        _set_code(cur, acc, "register", hash_token(code), now)
        delivery = send_verification_email(email, acc.get("display_name") or "", code, purpose="register")

    return {
        "sent": True,
        "resend_after_seconds": wait,
        "email_sent": delivery["sent"],
        "delivery_mode": delivery["mode"],
        "verification_demo_code": None if delivery["sent"] else code,
        "message": (
            f"Đã gửi lại mã xác minh mới đến {email}."
            if delivery["sent"]
            else "Chưa cấu hình Gmail SMTP trên máy chủ — mã thử nghiệm mới đã được tạo."
        ),
    }


def verify_email(req: VerifyEmailRequest) -> dict:
    email = normalize_email(req.email)
    with db_transaction() as cur:
        acc, error = _check_code(cur, email, "register", req.code)
        if not error:
            account_repo.mark_email_verified(cur, acc["account_id"])
    if error:
        raise error
    return {"verified": True, "email": email}


def login(req: LoginRequest) -> dict:
    email = normalize_email(req.email)
    settings = get_settings()
    token = generate_session_token()
    session_id = str(uuid.uuid4())
    expires_at = _utcnow() + timedelta(hours=settings.SESSION_TTL_HOURS)

    with db_transaction() as cur:
        acc = account_repo.get_account_by_email(cur, email)
        if not acc or not verify_password(req.password, acc["password_hash"]):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Email hoặc mật khẩu không chính xác.",
            )
        if acc.get("email_verified_at") is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "EMAIL_NOT_VERIFIED", "message": "Tài khoản chưa xác minh email."},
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


def _require_reset_mail() -> None:
    if not get_settings().smtp_configured:
        raise HTTPException(status_code=503, detail="Tạm thời chưa thể gửi email khôi phục mật khẩu. Vui lòng liên hệ quản trị viên.")


def forgot_password(req: ForgotPasswordRequest) -> dict:
    _require_reset_mail()
    email = normalize_email(req.email)
    code = generate_verification_code()
    with db_transaction() as cur:
        acc, now, wait = _otp_state(cur, email, "reset_password", sending=True)
        if not acc or not acc.get("email_verified_at"):
            return {"sent": True, "resend_after_seconds": wait}
        # Keep reset tokens separate from registration and previously issued demo codes.
        _set_code(cur, acc, "reset_password", hash_token("reset:" + code), now)
        delivery = send_verification_email(email, acc.get("display_name") or "", code, purpose="reset_password")
        if not delivery["sent"]:
            raise HTTPException(status_code=503, detail="Chưa gửi được email khôi phục mật khẩu.")
    return {"sent": True, "resend_after_seconds": wait}


def reset_password(req: ResetPasswordRequest) -> dict:
    _require_reset_mail()
    email = normalize_email(req.email)
    with db_transaction() as cur:
        acc, error = _check_code(cur, email, "reset_password", req.code)
        if not error:
            account_repo.update_password(cur, acc["account_id"], hash_password(req.new_password))
            account_repo.revoke_all_sessions_for_account(cur, acc["account_id"])
    if error:
        raise error
    return {"password_reset": True}
