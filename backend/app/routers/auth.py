from fastapi import APIRouter, Depends
from fastapi.security import HTTPAuthorizationCredentials

from app.core.deps import bearer_scheme, get_current_user
from app.schemas.auth import (
    ChangePasswordRequest,
    ForgotPasswordRequest,
    LoginRequest,
    RegisterRequest,
    ResendVerificationRequest,
    ResetPasswordRequest,
    VerifyEmailRequest,
)
from app.services import auth_service

router = APIRouter(prefix="/api/auth", tags=["1. Auth & Account"])


@router.post("/register")
def register(req: RegisterRequest):
    return auth_service.register(req)


@router.post("/resend-verification")
def resend_verification(req: ResendVerificationRequest):
    return auth_service.resend_verification(req)


@router.post("/verify-email")
def verify_email(req: VerifyEmailRequest):
    return auth_service.verify_email(req)


@router.post("/login")
def login(req: LoginRequest):
    return auth_service.login(req)


@router.post("/logout")
def logout(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    _user: dict = Depends(get_current_user),
):
    return auth_service.logout(credentials.credentials if credentials else "")


@router.post("/change-password")
def change_password(req: ChangePasswordRequest, current_user: dict = Depends(get_current_user)):
    return auth_service.change_password(current_user["account_id"], req)


@router.post("/forgot-password")
def forgot_password(req: ForgotPasswordRequest):
    return auth_service.forgot_password(req)


@router.post("/reset-password")
def reset_password(req: ResetPasswordRequest):
    return auth_service.reset_password(req)


@router.get("/me")
def me(current_user: dict = Depends(get_current_user)):
    return {
        "account_id": current_user["account_id"],
        "display_name": current_user["display_name"],
        "email": current_user["email"],
        "role": current_user["role"],
        "email_verified": current_user.get("email_verified_at") is not None,
    }
