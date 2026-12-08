"""Langfuse tracing of report generation — one named trace per report run.

No network: the real Langfuse SDK is pointed at an in-memory OpenTelemetry
exporter, so these tests read exactly the span attributes that would be sent
to Langfuse. That checks the contract the dashboard relies on — every model
call of one run shares a trace named ``report-<period>`` carrying the user id,
the report id and the period — against the installed SDK, not a mock of it.
"""

import asyncio
from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from langchain_core.language_models.fake_chat_models import FakeListChatModel
from langchain_core.messages import HumanMessage
from langfuse import Langfuse
from langfuse.langchain import CallbackHandler
from langgraph.graph import END, START, StateGraph
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter
from typing_extensions import TypedDict

from src.core import observability
from src.core.observability import _mask, report_trace, report_trace_name
from src.db.models import Report, User
from src.db.session import get_async_sessionmaker
from src.rag import db, scheduler
from src.rag.summarizer import generate_goal_summaries

DIARY_TEXT = "Secret diary line that must never leave the process"
WEEK_START = date(2026, 8, 3)
WEEK_END = date(2026, 8, 9)


def _trace_kwargs(**over):
    kwargs = dict(
        user_id=7,
        period="month",
        report_id=42,
        attempt=2,
        period_start=date(2026, 8, 1),
        period_end=date(2026, 8, 31),
    )
    kwargs.update(over)
    return kwargs


def _config(**over):
    with report_trace(**_trace_kwargs(**over)) as config:
        return config


async def _run_traced(graph) -> None:
    """Enter the trace in the awaiting task, exactly as the scheduler does."""
    with report_trace(**_trace_kwargs()) as config:
        await graph.ainvoke({}, config=config)


# --- config shape -----------------------------------------------------------


def test_trace_config_names_the_run_after_the_report(monkeypatch):
    monkeypatch.setattr(observability, "get_langfuse_callbacks", lambda: [])
    config = _config()

    assert report_trace_name("week") == "report-week"
    assert config["run_name"] == "report-month"
    meta = config["metadata"]
    assert meta["langfuse_trace_name"] == "report-month"
    assert meta["langfuse_user_id"] == "7"
    assert meta["langfuse_session_id"] == "report-42"
    assert set(meta["langfuse_tags"]) == {"period:month", "report:42"}
    # Trace-level only (propagate_attributes), not copied onto every child run.
    assert set(meta) == {
        "langfuse_trace_name", "langfuse_user_id", "langfuse_session_id", "langfuse_tags",
    }


def test_trace_config_is_inert_without_langfuse(monkeypatch):
    """No keys → no callbacks; the pipeline runs exactly as before."""
    monkeypatch.setattr(
        observability, "get_settings",
        lambda: SimpleNamespace(langfuse_public_key="", langfuse_secret_key="", langfuse_base_url=""),
    )
    observability._client.cache_clear()
    try:
        assert _config()["callbacks"] == []
    finally:
        observability._client.cache_clear()


def test_trace_metadata_survives_propagation(monkeypatch):
    """Propagated trace metadata must be strings ≤200 chars, or the SDK drops it."""
    monkeypatch.setattr(observability, "get_langfuse_callbacks", lambda: [])
    for key, value in _config()["metadata"].items():
        if key == "langfuse_tags":
            assert all(isinstance(tag, str) for tag in value)
        else:
            assert isinstance(value, str) and value.isascii() and len(value) <= 200, key


# --- what actually reaches Langfuse ----------------------------------------


@pytest.fixture()
def langfuse_spans(monkeypatch):
    """A real Langfuse client exporting to memory; yields a span reader."""
    exporter = InMemorySpanExporter()
    client = Langfuse(
        public_key="pk-lf-report-tracing-test",
        secret_key="sk-lf-report-tracing-test",
        base_url="http://127.0.0.1:9",
        mask=_mask,
        tracer_provider=TracerProvider(),
        span_exporter=exporter,
    )
    monkeypatch.setattr(
        observability, "get_langfuse_callbacks",
        lambda: [CallbackHandler(public_key="pk-lf-report-tracing-test")],
    )

    def read():
        client.flush()
        return exporter.get_finished_spans()

    yield read
    client.shutdown()


class _State(TypedDict, total=False):
    done: bool


def _mini_pipeline(llm):
    """Same shape as the real month path: parallel goal summaries, then one final call."""

    async def summarize(_state):
        reports = [
            SimpleNamespace(
                period_start=date(2026, 8, 3),
                final_report={"goals": [
                    {"goal_id": 11, "name": "Run", "summary": DIARY_TEXT},
                    {"goal_id": 12, "name": "Read", "summary": DIARY_TEXT},
                ]},
            )
        ]
        await generate_goal_summaries(reports, "week", "English", llm)
        return {}

    async def create(_state):
        await llm.ainvoke([HumanMessage(content=DIARY_TEXT)], config={"run_name": "create_month_report"})
        return {"done": True}

    graph = StateGraph(_State)
    graph.add_node("generate_summary", summarize)
    graph.add_node("create_report", create)
    graph.add_edge(START, "generate_summary")
    graph.add_edge("generate_summary", "create_report")
    graph.add_edge("create_report", END)
    return graph.compile()


def test_every_model_call_of_a_run_lands_in_one_named_trace(langfuse_spans):
    llm = FakeListChatModel(responses=["summary"] * 3)
    asyncio.run(_run_traced(_mini_pipeline(llm)))

    spans = langfuse_spans()
    assert spans, "nothing was exported"

    assert len({span.context.trace_id for span in spans}) == 1, "the run split into several traces"
    # Every observation, not just the root: the generations are where the cost is.
    for span in spans:
        attrs = span.attributes
        assert attrs["langfuse.trace.name"] == "report-month", span.name
        assert attrs["user.id"] == "7", span.name
        assert attrs["session.id"] == "report-42", span.name
        assert attrs["langfuse.trace.metadata.report_id"] == "42", span.name
        assert attrs["langfuse.trace.metadata.period"] == "month", span.name
        assert attrs["langfuse.trace.metadata.period_start"] == "2026-08-01", span.name
        assert attrs["langfuse.trace.metadata.period_end"] == "2026-08-31", span.name
        assert attrs["langfuse.trace.metadata.attempt"] == "2", span.name

    generations = [s for s in spans if s.attributes.get("langfuse.observation.type") == "generation"]
    names = sorted(s.name for s in generations)
    assert names == ["create_month_report", "goal_summary", "goal_summary"]

    goal_ids = {
        int(s.attributes["langfuse.observation.metadata.goal_id"])
        for s in generations if s.name == "goal_summary"
    }
    assert goal_ids == {11, 12}


def test_diary_text_is_still_masked(langfuse_spans):
    llm = FakeListChatModel(responses=["summary"] * 3)
    asyncio.run(_run_traced(_mini_pipeline(llm)))

    for span in langfuse_spans():
        for value in span.attributes.values():
            assert "Secret diary" not in str(value), span.name


# --- the scheduler wires the claimed report into the trace -----------------


@pytest.fixture()
def arun():
    loop = asyncio.new_event_loop()
    yield loop.run_until_complete

    from src.db import session as session_module

    if session_module._engine is not None:
        loop.run_until_complete(session_module._engine.dispose())
        session_module._engine = None
        session_module._async_sessionmaker = None
    loop.close()


async def _make_user(email: str) -> int:
    async with get_async_sessionmaker()() as session:
        user = User(name="Tracing", email=email, language="English")
        session.add(user)
        await session.commit()
        await session.refresh(user)
        return user.id


async def _report_id(user_id: int) -> int:
    async with get_async_sessionmaker()() as session:
        rows = (await session.execute(
            Report.__table__.select().where(Report.user_id == user_id)
        )).all()
        assert len(rows) == 1
        return rows[0].id


def test_scheduler_traces_a_run_with_its_report_id(arun, monkeypatch):
    user_id = arun(_make_user("tracing@example.com"))
    seen: list[dict] = []
    traced: list[dict] = []

    def _recording_trace(**kwargs):
        traced.append(kwargs)
        return report_trace(**kwargs)

    class _Pipeline:
        async def ainvoke(self, _inputs, config):
            seen.append(config)
            raise RuntimeError("stop after the config is captured")

    async def _one_entry(*_args):
        return 1

    monkeypatch.setattr(scheduler, "pipeline", _Pipeline())
    monkeypatch.setattr(scheduler, "report_trace", _recording_trace)
    monkeypatch.setattr(scheduler.db, "count_entries", _one_entry)

    date_dict = {"year": 2026, "month": 8, "day": 3}
    for _ in range(2):  # a failed attempt, then its retry
        arun(scheduler._generate_one(user_id, "week", date_dict, WEEK_START, WEEK_END))

    report_id = arun(_report_id(user_id))
    assert [t["attempt"] for t in traced] == [1, 2]
    for trace in traced:
        assert trace["report_id"] == report_id
        assert trace["user_id"] == user_id
        assert trace["period"] == "week"
        assert (trace["period_start"], trace["period_end"]) == (WEEK_START, WEEK_END)
    assert len(seen) == 2
    for config in seen:
        meta = config["metadata"]
        assert config["run_name"] == "report-week"
        assert meta["langfuse_trace_name"] == "report-week"
        assert meta["langfuse_user_id"] == str(user_id)
        # Both attempts share one session: the report's full cost, retries included.
        assert meta["langfuse_session_id"] == f"report-{report_id}"


def test_claim_returns_the_row_it_took(arun):
    user_id = arun(_make_user("claim-id@example.com"))
    kwargs = dict(
        user_id=user_id, period="week", period_start=WEEK_START, period_end=WEEK_END,
        stale_before=datetime.now(timezone.utc) - timedelta(hours=2), max_attempts=5,
    )
    claim = arun(db.claim_report(**kwargs))
    assert claim is not None
    assert claim.report_id == arun(_report_id(user_id))
    assert claim.attempt == 1
    assert arun(db.claim_report(**kwargs)) is None  # live claim, not retaken
