from fastapi import HTTPException

from app.core.database import db_connection, db_transaction
from app.repositories import account_repo, plan_repo
from app.schemas.admin import LockAccountRequest


def list_accounts(search: str | None = None) -> list[dict]:
    with db_connection() as cur:
        return account_repo.list_accounts_admin(cur, search)


def set_account_lock(account_id: int, req: LockAccountRequest) -> dict:
    with db_transaction() as cur:
        updated = account_repo.set_account_lock(cur, account_id, req.locked, req.lock_reason)
        if not updated:
            raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản.")
        if req.locked:
            account_repo.revoke_all_sessions_for_account(cur, account_id)
    return {
        "account_id": updated["account_id"],
        "email": updated["email"],
        "locked": updated["locked_at"] is not None,
        "lock_reason": updated["lock_reason"],
    }


def list_recommendation_requests(
    domain: str | None = None, execution_status: str | None = None
) -> list[dict]:
    with db_connection() as cur:
        return plan_repo.list_requests_admin(cur, domain, execution_status)
