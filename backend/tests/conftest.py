from contextlib import nullcontext
from unittest.mock import Mock

import pytest


@pytest.fixture
def isolated_api_startup(monkeypatch):
    """Keep the MySQL-only moderation table setup out of SQLite and mocked HTTP tests."""
    from app import main

    cursor = Mock(spec=["execute"])
    monkeypatch.setattr(main, "db_connection", lambda: nullcontext(cursor))


@pytest.fixture
def legacy_nutrition(monkeypatch):
    """Select the V6/V7 engine for its recorded scenarios, independent of the R10 default."""
    monkeypatch.setenv("NUTRITION_514", "false")
