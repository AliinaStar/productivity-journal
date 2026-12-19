"""The 'report is ready' push carries enough to open that exact report.

The app opens the report the notification is about when it is tapped. To do
that it needs the period and its start date (the key ``GET /reports`` uses),
and the end date to cache the report locally. Old app builds only read
``type`` and ``period``, so those must stay exactly as they were.
"""

import asyncio
import json
from datetime import date
from types import SimpleNamespace

import pytest

from src.rag import scheduler


@pytest.fixture()
def sent(monkeypatch):
    """Capture pushes instead of calling Expo; the user is a plain stand-in."""
    calls: list[dict] = []

    async def _fake_send_push(**kwargs) -> None:
        calls.append(kwargs)

    async def _fake_get_user(user_id: int):
        return SimpleNamespace(
            id=user_id, expo_push_token="ExponentPushToken[test]", language="Ukrainian"
        )

    monkeypatch.setattr(scheduler, "send_push", _fake_send_push)
    monkeypatch.setattr(scheduler.db, "get_user", _fake_get_user)
    return calls


def _run(coro):
    return asyncio.run(coro)


def test_push_data_names_the_report(sent):
    _run(scheduler._notify_report_ready(1, "week", date(2026, 12, 7), date(2026, 12, 13)))

    assert len(sent) == 1
    assert sent[0]["data"] == {
        "type": "report_ready",
        "period": "week",
        "period_start": "2026-12-07",
        "period_end": "2026-12-13",
        "user_id": 1,
    }


def test_push_data_keeps_the_keys_old_builds_read(sent):
    _run(scheduler._notify_report_ready(1, "month", date(2026, 11, 1), date(2026, 11, 30)))

    data = sent[0]["data"]
    assert data["type"] == "report_ready"
    assert data["period"] == "month"
    # Expo sends data as JSON; dates must already be strings.
    json.dumps(data)


def test_no_push_without_a_device_token(monkeypatch, sent):
    async def _no_token(user_id: int):
        return SimpleNamespace(id=user_id, expo_push_token=None, language="English")

    monkeypatch.setattr(scheduler.db, "get_user", _no_token)
    _run(scheduler._notify_report_ready(1, "year", date(2025, 1, 1), date(2025, 12, 31)))

    assert sent == []


def test_generated_report_push_carries_its_own_period(monkeypatch, sent):
    """The scheduler hands the period it just saved to the push, not another one."""

    async def _claim(*_a, **_k) -> bool:
        return True

    async def _count(*_a, **_k) -> int:
        return 3

    async def _save(**_k) -> None:
        return None

    async def _invoke(*_a, **_k) -> dict:
        return {"final_report": json.dumps({"title": "t"}), "active_days": 3}

    monkeypatch.setattr(scheduler.db, "claim_report", _claim)
    monkeypatch.setattr(scheduler.db, "count_entries", _count)
    monkeypatch.setattr(scheduler.db, "save_report", _save)
    monkeypatch.setattr(scheduler.pipeline, "ainvoke", _invoke)
    # Explicit, so the test never depends on Langfuse being unconfigured here.
    monkeypatch.setattr(scheduler, "get_langfuse_callbacks", lambda: [])

    _run(
        scheduler._generate_one(
            1,
            "week",
            {"start": "2026-12-07", "end": "2026-12-13"},  # type: ignore[arg-type]
            date(2026, 12, 7),
            date(2026, 12, 13),
        )
    )

    assert [c["data"]["period_start"] for c in sent] == ["2026-12-07"]
    assert sent[0]["data"]["period_end"] == "2026-12-13"
