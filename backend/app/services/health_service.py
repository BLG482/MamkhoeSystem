from contextlib import contextmanager
from datetime import timezone
from uuid import uuid4

from fastapi import HTTPException

from app.core.database import db_connection, db_transaction
from app.repositories import health_repo as repo


def required(row):
    if not row:
        raise HTTPException(404, "Không tìm thấy dữ liệu.")
    return row


@contextmanager
def owned_transaction(uid):
    # Serialize replacement and retry checks for this account, including first writes.
    with db_transaction() as cur:
        required(repo.lock_owner(cur, uid))
        yield cur


def profile(uid, schema, req=None):
    with (owned_transaction(uid) if req else db_connection()) as cur:
        return required(repo.profile(cur, uid, schema, req))


def preferences(uid, req=None):
    with (owned_transaction(uid) if req else db_connection()) as cur:
        return repo.preferences(cur, uid, req)


def consent(uid, req):
    with owned_transaction(uid) as cur:
        return required(repo.consent(cur, uid, req.training_consent))


def feedback(uid, item_id, req):
    with owned_transaction(uid) as cur:
        target = required(repo.feedback_target(cur, uid, item_id, type(req)))
        row, changed = repo.save_feedback(cur, uid, item_id, req)
        if changed:
            kind = repo.ITEMS[type(req)][0]
            scores = req.model_dump(exclude={"comment", "skip_reason", "reject_reason"}, exclude_none=True)
            repo.insert_event(cur, uid, str(uuid4()), event_type=kind + "_rated",
                              occurred_at=repo.utcnow(), event_data=scores, **target)
        return row


def event(uid, req):
    fields = req.model_dump(mode="json", exclude={"client_event_key"})
    fields["occurred_at"] = req.occurred_at.astimezone(timezone.utc).replace(tzinfo=None)
    key = str(req.client_event_key)
    with owned_transaction(uid) as cur:
        required(repo.owns_plan(cur, uid, fields["request_id"], req.plan_id))
        previous = repo.find_event(cur, uid, key)
        if previous:
            if any(previous[k] != v for k, v in fields.items()):
                raise HTTPException(409, "Khóa sự kiện đã dùng với nội dung khác.")
            return previous["event_id"], False
        return repo.insert_event(cur, uid, key, **fields), True
